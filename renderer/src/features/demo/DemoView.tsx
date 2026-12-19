// The Demo view (owner's request, for audiences who do not know physics): two switches (heating, control loop), a status
// banner in plain words, a schematic, ten thermometers and a small chart; "How it works" in a second tab. The physics is
// tm5hLoop.ts's, driven standalone by demoSim.ts on a wall clock sped up ×TIME_ACCEL.
import { useEffect, useId, useReducer, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, StatusPill, type IconName } from '../../design';
import { useArtifact } from '../../lib/artifacts';
import { useViewActive } from '../../lib/viewActive';
import { ArtifactGate } from '../../shell/ArtifactGate';
import { checkHeatfield, type HeatfieldArtifact } from '../heatfield/types';
import { DemoSim, TIME_ACCEL, TM5H_LIMIT_C, unitName, type DemoStatus } from './demoSim';
import { HowItWorks } from './HowItWorks';
import { HottestChart, Thermometers, clock } from './Readouts';
import { Schematic, type HeatHint } from './Schematic';
import './demo.css';

/** The animation clock: injectable so tests can step it. */
export interface DemoClock {
  /** Milliseconds. */
  now(): number;
  request(cb: () => void): number;
  cancel(id: number): void;
  /** Run `cb` once after `ms` (wall time); returns a cancel function. Hints expire by it, also while paused. */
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
const HINT_MS = 4000;
/** A change in a divertor's power, as a fraction of the largest, that earns a hint. */
const HINT_MIN = 0.08;

export function DemoView() {
  const state = useArtifact<HeatfieldArtifact>('heatfield');
  return (
    <ArtifactGate state={state} view="Demo" file="artifacts/heatfield.json" validate={checkHeatfield}>
      {(art) => <DemoContent Tcool={art.model.parameters.Tcool.value} fRad={art.model.parameters.fRad.value} mainLimitC={art.model.parameters.tileLimit.value} />}
    </ArtifactGate>
  );
}

function Switch({ label, on, onChange, onWords, offWords, note }: {
  label: string; on: boolean; onChange: (on: boolean) => void; onWords: string; offWords: string; note?: string | null;
}) {
  // The note is a description, not part of the name: the switch's name stays its label.
  const noteId = useId();
  return (
    <button type="button" role="switch" aria-checked={on} className={`demo-switch${on ? ' is-on' : ''}`} onClick={() => onChange(!on)}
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

const BANNER: Record<DemoStatus, { tone: 'danger' | 'warn' | 'safe' | 'off'; icon: IconName }> = {
  overheating: { tone: 'danger', icon: 'alert' },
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
        detail: sim.loop && sim.icc > 0
          ? `${over} The coils are on: it is cooling down.`
          : !sim.heating ? `${over} The heating is off: it is cooling down.` : `${over} Switch on the control loop.`,
      };
    }
    case 'warning': {
      const u = sim.forecastHottestUnit();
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
  const hintRef = useRef<{ before: number[]; until: number; seq: number; cancel: () => void } | null>(null);
  const seqRef = useRef(0);
  const clearHints = () => {
    hintRef.current?.cancel();
    hintRef.current = null;
  };
  useEffect(() => () => hintRef.current?.cancel(), []);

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
  const withHints = (f: () => void) => act(() => {
    clearHints();
    const hint = {
      before: sim.unitPowersMW(),
      until: clockImpl.now() + HINT_MS,
      seq: ++seqRef.current,
      // Expire by a timer, so the hints also go while paused (no frames then).
      cancel: clockImpl.later(() => {
        if (hintRef.current === hint) {
          hintRef.current = null;
          redraw();
        }
      }, HINT_MS),
    };
    hintRef.current = hint;
    f();
  });
  const switchLoop = (on: boolean) => withHints(() => sim.setLoop(on));
  const switchHeating = (on: boolean) => withHints(() => sim.setHeating(on));
  // Loop on with the coils at 0 A: no heat to spread (heating off, or the forecast is under the limit at 0 A).
  const loopNote = sim.loop && sim.icc === 0 ? 'standing by — no heat to spread' : null;
  const powers = sim.unitPowersMW();
  const h = hintRef.current;
  const hints: HeatHint[] | undefined = h && clockImpl.now() < h.until
    ? powers.map((p, u) => { const d = (p - h.before[u]!) / sim.maxUnitPowerMW; return d <= -HINT_MIN ? 'less' : d >= HINT_MIN ? 'more' : null; })
    : undefined;
  const status = sim.status();
  const banner = BANNER[status];
  const words = bannerWords(sim, status);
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

      <div role="tabpanel" id="demo-panel-demo" aria-labelledby="demo-tab-demo" hidden={tab !== 'demo'} tabIndex={0} className="demo-panel">
        <div className="demo-controls">
          <Switch label="Heating power" on={sim.heating} onWords="ON" offWords="OFF" onChange={switchHeating} />
          <Switch label="Control loop" on={sim.loop} onWords="ON" offWords="OFF" onChange={switchLoop} note={loopNote} />
          {/* After the switches in tab order; drawn at the top right, beside the tabs, on wide screens. */}
          <div className="demo-tools">
            <span className="demo-clock lab-num" data-testid="demo-clock">Experiment time {clock(sim.t)}</span>
            <button type="button" className="demo-button" onClick={() => setRunning(!running)}>{running ? 'Pause' : 'Resume'}</button>
            <button type="button" className="demo-button" onClick={() => act(() => { clearHints(); sim.restart(); })}>Restart</button>
          </div>
          <div className={`demo-banner demo-banner--${banner.tone}`} role="status" aria-live="polite" data-testid="demo-banner" data-status={status}>
            <Icon name={banner.icon} size={28} className="demo-banner__icon" />
            <p><strong className="demo-banner__title">{words.title}</strong> <span className="demo-banner__detail">{words.detail}</span></p>
          </div>
        </div>

        <div className="demo-main">
          <Schematic temps={sim.temps} powersMW={powers} refMW={sim.maxUnitPowerMW} coilsA={sim.coilCurrentsA()} icc={sim.icc} heating={sim.heating} hints={hints} beforeMW={hints ? h!.before : undefined} changeSeq={h?.seq ?? 0} />
          <div className="demo-side">
            <Thermometers temps={sim.temps} />
            <HottestChart trace={sim.trace} events={sim.loopEvents} nowS={sim.t} />
          </div>
        </div>

        <p className="demo-footnote" data-testid="demo-footnote">
          <StatusPill status="model" size="sm" />{' '}
          Model built from W7-X measurements, not a live machine · time sped up ×{TIME_ACCEL} ·{' '}
          <button type="button" className="demo-link" onClick={() => choose('how', true)}>How it works →</button>
        </p>
      </div>

      <div role="tabpanel" id="demo-panel-how" aria-labelledby="demo-tab-how" hidden={tab !== 'how'} tabIndex={0} className="demo-panel">
        <HowItWorks Tcool={Tcool} fRad={fRad} mainLimitC={mainLimitC} />
      </div>
    </div>
  );
}
