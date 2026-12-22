// The Demo view (owner's request, for audiences who do not know physics): two switches (heating, control loop), a status
// banner in plain words (with a draining countdown to the limit while one is coming), a schematic, ten thermometers and a
// small chart with the model's forecast; "How it works" in a second tab. The physics is tm5hLoop.ts's, driven standalone by
// demoSim.ts on a wall clock sped up ×TIME_ACCEL.
import { useEffect, useId, useReducer, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, StatusPill, type IconName } from '../../design';
import { useArtifact } from '../../lib/artifacts';
import { useViewActive } from '../../lib/viewActive';
import { ArtifactGate } from '../../shell/ArtifactGate';
import { checkHeatfield, type HeatfieldArtifact } from '../heatfield/types';
import { DemoSim, TIME_ACCEL, TM5H_LIMIT_C, unitName, type DemoStatus } from './demoSim';
import { HowItWorks } from './HowItWorks';
import { HottestChart, Thermometers, clock } from './Readouts';
import { Schematic, type HeatChangeCue, type TargetTone } from './Schematic';
import './demo.css';

/** The animation clock: injectable so tests can step it. */
export interface DemoClock {
  /** Milliseconds. */
  now(): number;
  request(cb: () => void): number;
  cancel(id: number): void;
  /** Run `cb` once after `ms` (wall time); returns a cancel function. Change cues expire by it, also while paused. */
  later(cb: () => void, ms: number): () => void;
}
const rafClock: DemoClock = {
  now: () => performance.now(),
  request: (cb) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : Number(setTimeout(cb, 16))),
  cancel: (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id)),
  later: (cb, ms) => {
    const id = setTimeout(cb, ms);
    return () => clearTimeout(id);
  },
};
/** The longest wall-time step taken in one frame (s): a background tab resumes where it paused instead of jumping. */
const MAX_FRAME_S = 0.25;
/** How long (wall ms) the change cues (ghost of the old stream width, tile halo) show after a switch. */
const CUE_MS = 4000;
/** The smallest change in a divertor's power, as a fraction of the largest, that earns a change cue. */
const CUE_MIN_CHANGE = 0.08;

export function DemoView() {
  const state = useArtifact<HeatfieldArtifact>('heatfield');
  return (
    <ArtifactGate state={state} view="Demo" file="artifacts/heatfield.json" validate={checkHeatfield}>
      {(art) => <DemoContent Tcool={art.model.parameters.Tcool.value} fRad={art.model.parameters.fRad.value} mainLimitC={art.model.parameters.tileLimit.value} />}
    </ArtifactGate>
  );
}

function Switch({ label, on, onChange, onWords, offWords, note, noteSlot = false, nudge = false }: {
  label: string; on: boolean; onChange: (on: boolean) => void; onWords: string; offWords: string; note?: string | null;
  /** This switch can carry a note: on the narrowest screens, where the note wraps, its room is reserved so it never grows. */
  noteSlot?: boolean;
  /** Glow (pulsing unless reduced motion) to point at the switch that fixes the state the banner shows. */
  nudge?: boolean;
}) {
  // The note is a description, not part of the name: the switch's name stays its label.
  const noteId = useId();
  return (
    <button type="button" role="switch" aria-checked={on} className={`demo-switch${on ? ' is-on' : ''}${noteSlot ? ' demo-switch--note-slot' : ''}${nudge ? ' demo-switch--nudge' : ''}`} onClick={() => onChange(!on)}
      aria-label={label} aria-describedby={note ? noteId : undefined}>
      <span className="demo-switch__text">
        <span className="demo-switch__label">{label}</span>
        {note && <span className="demo-switch__note" id={noteId} data-testid="demo-switch-note">{note}</span>}
      </span>
      <span className="demo-switch__track" aria-hidden="true"><span className="demo-switch__thumb" /></span>
      <span className="demo-switch__state" aria-hidden="true">{on ? onWords : offWords}</span>
    </button>
  );
}

/** A thermometer with a falling arrow: the banner's icon while a tile over the limit is cooling back under it. */
function CoolingDownIcon() {
  return (
    <svg viewBox="0 0 16 16" width={28} height={28} aria-hidden="true" focusable="false" className="lab-icon demo-banner__icon" data-icon="cooling-down"
      fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 2.5a1.5 1.5 0 0 1 3 0v6.3a2.75 2.75 0 1 1-3 0z" />
      <path d="M12 3v8.5M10 9.5l2 2 2-2" />
    </svg>
  );
}

const BANNER: Record<DemoStatus, { tone: 'danger' | 'warn' | 'recover' | 'safe' | 'off'; icon: IconName | 'cooling-down' }> = {
  overheating: { tone: 'danger', icon: 'alert' },
  recovering: { tone: 'recover', icon: 'cooling-down' },
  warning: { tone: 'warn', icon: 'warn' },
  protected: { tone: 'safe', icon: 'check' },
  safe: { tone: 'safe', icon: 'check' },
  cooling: { tone: 'off', icon: 'info' },
};

const LIMIT = `${TM5H_LIMIT_C} °C`;

export function bannerWords(sim: DemoSim, status: DemoStatus): { title: string; detail: ReactNode } {
  const hot = sim.hottest();
  switch (status) {
    case 'overheating': {
      const over = `Its middle tile is over its ${LIMIT} limit.`;
      return {
        title: `${unitName(hot.unit)} is overheating!`,
        // Loop on with the coils on and still overheating means the forecast stays over the limit even with them.
        detail: sim.loop && sim.icc > 0
          ? `${over} The coils are on, but it stays over.`
          : !sim.heating ? `${over} The heating is off: it is cooling down.` : `${over} Switch on the control loop.`,
      };
    }
    case 'recovering':
      return {
        title: `Cooling back down — ${unitName(hot.unit).replace('Divertor', 'divertor')}`,
        detail: `Its middle tile is over its ${LIMIT} limit. ${!sim.heating ? 'The heating is off' : 'The coils are on'}: it is cooling down.`,
      };
    case 'warning': {
      const u = sim.bannerUnit('warning')!;
      return { title: `Heating up — forecast: divertor ${(u % 5) + 1} (${u >= 5 ? 'top' : 'bottom'}) will overheat`, detail: `Unless something changes, it will pass its ${LIMIT} limit.` };
    }
    case 'protected':
      return { title: 'Control loop is protecting the divertors', detail: `The coils reshaped the magnetic field: heat is spread out, all stay under ${LIMIT}.` };
    case 'safe':
      return { title: 'All divertors safe', detail: `Every divertor is under its ${LIMIT} limit and will stay there.` };
    case 'cooling':
      return { title: 'Heating off — cooling down', detail: 'No heat reaches the divertors.' };
  }
}

export function DemoContent({ Tcool, fRad, mainLimitC = null, clockImpl = rafClock }: { Tcool: number; fRad: number; mainLimitC?: number | null; clockImpl?: DemoClock }) {
  const simRef = useRef<DemoSim | null>(null);
  simRef.current ??= new DemoSim(Tcool, fRad);
  const sim = simRef.current;
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const [running, setRunning] = useState(true);
  const [tab, setTab] = useState<'demo' | 'how'>('demo');
  const active = useViewActive();
  const tabRefs = { demo: useRef<HTMLButtonElement>(null), how: useRef<HTMLButtonElement>(null) };
  const cueRef = useRef<{ before: number[]; until: number; seq: number; cancel: () => void } | null>(null);
  /** Counts switches and restarts: a new one restarts the change cues' fade and the countdown bar. */
  const seqRef = useRef(0);
  /** The countdown bar's full length: the seconds left when the countdown began (status and switches unchanged since). */
  const countdownRef = useRef<{ key: string; totalS: number; atS: number } | null>(null);
  const clearCues = () => {
    cueRef.current?.cancel();
    cueRef.current = null;
  };
  useEffect(() => () => cueRef.current?.cancel(), []);

  useEffect(() => {
    // Runs only while the Demo tab is shown: How it works pauses it, and returning resumes it if it was running.
    if (!running || !active || tab !== 'demo') return;
    let last = clockImpl.now();
    let id = 0;
    const frame = () => {
      const now = clockImpl.now();
      sim.advanceWall(Math.min(MAX_FRAME_S, Math.max(0, (now - last) / 1000)));
      last = now;
      redraw();
      id = clockImpl.request(frame);
    };
    id = clockImpl.request(frame);
    return () => clockImpl.cancel(id);
  }, [running, active, tab, sim, clockImpl]);

  const act = (f: () => void) => { f(); redraw(); };
  /** Run a switch, remembering each unit's power before it so the schematic can show what changed. */
  const withCues = (f: () => void) => act(() => {
    clearCues();
    const cue = {
      before: sim.unitPowersMW(),
      until: clockImpl.now() + CUE_MS,
      seq: ++seqRef.current,
      // Expire by a timer, so the cues also go while paused (no frames then).
      cancel: clockImpl.later(() => {
        if (cueRef.current === cue) {
          cueRef.current = null;
          redraw();
        }
      }, CUE_MS),
    };
    cueRef.current = cue;
    f();
  });
  const switchLoop = (on: boolean) => withCues(() => sim.setLoop(on));
  const switchHeating = (on: boolean) => withCues(() => sim.setHeating(on));
  // Loop on with the coils at 0 A: no heat to spread (heating off, or the forecast is under the limit at 0 A).
  const loopNote = sim.loop && sim.icc === 0 ? 'standing by — no heat to spread' : null;
  const powers = sim.unitPowersMW();
  const h = cueRef.current;
  const cues: HeatChangeCue[] | undefined = h && clockImpl.now() < h.until
    ? powers.map((p, u) => { const d = (p - h.before[u]!) / sim.maxUnitPowerMW; return d <= -CUE_MIN_CHANGE ? 'less' : d >= CUE_MIN_CHANGE ? 'more' : null; })
    : undefined;
  const status = sim.status();
  const banner = BANNER[status];
  const words = bannerWords(sim, status);
  const targetUnit = sim.bannerUnit(status);
  const target = targetUnit === null ? null : { unit: targetUnit, tone: status as TargetTone };
  // Time (experiment s) until the limit is crossed: in amber until the forecast unit passes it, while recovering until all are
  // back under. The bar drains from the value it had when this countdown began.
  const toLimitS = sim.secondsToLimit();
  const countdownS = (status === 'warning' || status === 'recovering') && toLimitS !== null ? toLimitS : null;
  const countdownKey = `${status}|${seqRef.current}|${targetUnit}`;
  if (countdownS === null) countdownRef.current = null;
  else if (countdownRef.current?.key !== countdownKey) countdownRef.current = { key: countdownKey, totalS: countdownS, atS: sim.t + countdownS };
  // For screen readers, in place of the (hidden) ticking countdown: one sentence, fixed when the countdown begins.
  const countdownWords = countdownRef.current === null ? ''
    : `The model forecasts it ${status === 'warning' ? 'passes the limit' : 'is back under the limit'} at ${clock(Math.ceil(countdownRef.current.atS))} experiment time.`;
  const countdownFrac = countdownS === null || !countdownRef.current || countdownRef.current.totalS <= 0
    ? 0 : Math.max(0, Math.min(1, countdownS / countdownRef.current.totalS));
  // Point at the switch that fixes it: the loop is off and a divertor is heading over, or is over, the limit.
  const nudgeLoop = !sim.loop && sim.heating && (status === 'warning' || status === 'overheating');
  const choose = (next: 'demo' | 'how', focus = false) => {
    setTab(next);
    if (focus) tabRefs[next].current?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next = e.key === 'Home' ? 'demo' : e.key === 'End' ? 'how' : tab === 'demo' ? 'how' : 'demo';
      choose(next, true);
    }
  };

  return (
    <div className="demo">
      <div className="demo-tabbar">
      <div className="demo-tabs" role="tablist" aria-label="Demo sections" onKeyDown={onTabKey}>
        <button ref={tabRefs.demo} type="button" role="tab" id="demo-tab-demo" aria-controls="demo-panel-demo" aria-selected={tab === 'demo'}
          tabIndex={tab === 'demo' ? 0 : -1} className="demo-tab" onClick={() => choose('demo')}>Demo</button>
        <button ref={tabRefs.how} type="button" role="tab" id="demo-tab-how" aria-controls="demo-panel-how" aria-selected={tab === 'how'}
          tabIndex={tab === 'how' ? 0 : -1} className="demo-tab" onClick={() => choose('how')}>How it works</button>
      </div>
      </div>

      {/* No tabindex: its first content (the heating switch) takes focus itself (ARIA tabs pattern). */}
      <div role="tabpanel" id="demo-panel-demo" aria-labelledby="demo-tab-demo" hidden={tab !== 'demo'} className="demo-panel">
        <div className="demo-controls">
          <Switch label="Heating power" on={sim.heating} onWords="ON" offWords="OFF" onChange={switchHeating} />
          <Switch label="Control loop" on={sim.loop} onWords="ON" offWords="OFF" onChange={switchLoop} note={loopNote} noteSlot nudge={nudgeLoop} />
          {/* After the switches in tab order; drawn at the top right, beside the tabs, on wide screens. */}
          <div className="demo-tools">
            <span className="demo-clock lab-num" data-testid="demo-clock">Experiment time {clock(sim.t)}</span>
            <button type="button" className="demo-button" onClick={() => setRunning(!running)}>{running ? 'Pause' : 'Resume'}</button>
            {/* A fresh start replays the story: cold, heating on, loop off. */}
            <button type="button" className="demo-button" onClick={() => act(() => { clearCues(); seqRef.current++; sim.restart(true, false); })}>Restart</button>
          </div>
          {/* A fixed grid (title, then detail and countdown slot), so the panels below never move when the status changes. */}
          <div className={`demo-banner demo-banner--${banner.tone}`} role="status" aria-live="polite" data-testid="demo-banner" data-status={status}>
            {banner.icon === 'cooling-down' ? <CoolingDownIcon /> : <Icon name={banner.icon} size={28} className="demo-banner__icon" />}
            <strong className="demo-banner__title" title={words.title}>{words.title}</strong>{' '}
            <span className="demo-banner__detail">{words.detail}</span>
            {/* Visual only (the live region must not tick every frame): a bar draining to the crossing, and m:ss of experiment time. */}
            {countdownWords && <span className="lab-visually-hidden" data-testid="demo-countdown-words">{countdownWords}</span>}
            {countdownS !== null
              ? <span className="demo-countdown" data-testid="demo-countdown" aria-hidden="true"
                title={`Experiment time until ${status === 'warning' ? 'the limit is passed' : 'back under the limit'} (model forecast)`}>
                <svg viewBox="0 0 16 16" className="demo-countdown__icon"><circle cx="8" cy="9" r="5.5" /><path d="M8 9V6.2M6.5 2h3M8 2v1.5" /></svg>
                <span className="demo-countdown__track"><span className="demo-countdown__fill" data-testid="demo-countdown-fill" style={{ width: `${(countdownFrac * 100).toFixed(2)}%` }} /></span>
                <span className="demo-countdown__time lab-num" data-testid="demo-countdown-time">{clock(Math.ceil(countdownS))}</span>
              </span>
              : <span className="demo-countdown demo-countdown--empty" aria-hidden="true" />}
          </div>
        </div>

        <div className="demo-main">
          <Schematic temps={sim.temps} powersMW={powers} refMW={sim.maxUnitPowerMW} coilsA={sim.coilCurrentsA()} icc={sim.icc} heating={sim.heating}
            cues={cues} beforeMW={cues ? h!.before : undefined} changeSeq={h?.seq ?? 0} target={target} />
          <div className="demo-side">
            <Thermometers temps={sim.temps} target={target} />
            <HottestChart trace={sim.trace} events={sim.loopEvents} nowS={sim.t} forecast={{ predict: (dt) => sim.predictHottest(dt), crossS: toLimitS, tone: status === 'recovering' ? 'recovering' : 'warning' }} />
          </div>
        </div>

        <p className="demo-footnote" data-testid="demo-footnote">
          <StatusPill status="model" size="sm" />{' '}
          Model built from W7-X measurements, not a live machine · time sped up ×{TIME_ACCEL} ·{' '}
          <button type="button" className="demo-link" onClick={() => choose('how', true)}>How it works →</button>
        </p>
      </div>

      {/* Focusable: it holds only text, so keyboard users can reach and scroll it (ARIA tabs pattern). */}
      <div role="tabpanel" id="demo-panel-how" aria-labelledby="demo-tab-how" hidden={tab !== 'how'} tabIndex={0} className="demo-panel">
        <HowItWorks Tcool={Tcool} fRad={fRad} mainLimitC={mainLimitC} />
      </div>
    </div>
  );
}
