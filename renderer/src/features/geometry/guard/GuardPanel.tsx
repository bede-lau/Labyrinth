// The W7-X Model view's control panel (D-065; the former Demo tab's, for audiences who do not know physics): two switches
// (heating, control loop), a status banner in plain words (with a bar that drains until the limit is crossed), the 3D model,
// ten thermometers and a small chart with the model's prediction, then the experts' details; "How it works" in a second tab.
// It shows and switches the running simulation's TM5h state (tm5hLoopSim.ts), which the 3D scene reads too; the view owns the clock.
import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, StatusPill, type IconName } from '../../../design';
import { GuardSim, TIME_ACCEL, TM5H_LIMIT_C, unitName, type GuardStatus } from './guardSim';
import { shownCues } from './cues';
import { HowItWorks } from './HowItWorks';
import { HottestChart, Thermometers, clock } from './Readouts';
import { SceneFrame } from './SceneFrame';
import './guard.css';

/** How long (wall ms) the change cues show after a switch. */
export const CUE_MS = 4000;

function Switch({ label, on, onChange, onWords, offWords, note, nudge = false }: {
  label: string; on: boolean; onChange: (on: boolean) => void; onWords: string; offWords: string; note?: string | null;
  /** Glow (pulsing unless reduced motion) to point at the switch that fixes the state the banner shows. */
  nudge?: boolean;
}) {
  // The note is a description, not part of the name: the switch's name stays its label.
  const noteId = useId();
  return (
    <button type="button" role="switch" aria-checked={on} className={`guard-switch${on ? ' is-on' : ''}${nudge ? ' guard-switch--nudge' : ''}`} onClick={() => onChange(!on)}
      aria-label={label} aria-describedby={note ? noteId : undefined}>
      <span className="guard-switch__text">
        <span className="guard-switch__label">{label}</span>
        {note && <span className="guard-switch__note" id={noteId} data-testid="guard-switch-note">{note}</span>}
      </span>
      <span className="guard-switch__track" aria-hidden="true"><span className="guard-switch__thumb" /></span>
      <span className="guard-switch__state" aria-hidden="true">{on ? onWords : offWords}</span>
    </button>
  );
}

/** A thermometer with a falling arrow: the banner's icon while a tile over the limit is cooling back under it. */
function CoolingDownIcon() {
  return (
    <svg viewBox="0 0 16 16" width={28} height={28} aria-hidden="true" focusable="false" className="lab-icon guard-banner__icon" data-icon="cooling-down"
      fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 2.5a1.5 1.5 0 0 1 3 0v6.3a2.75 2.75 0 1 1-3 0z" />
      <path d="M12 3v8.5M10 9.5l2 2 2-2" />
    </svg>
  );
}

const BANNER: Record<GuardStatus, { tone: 'danger' | 'warn' | 'recover' | 'safe' | 'off'; icon: IconName | 'cooling-down' }> = {
  overheating: { tone: 'danger', icon: 'alert' },
  recovering: { tone: 'recover', icon: 'cooling-down' },
  warning: { tone: 'warn', icon: 'warn' },
  protected: { tone: 'safe', icon: 'check' },
  safe: { tone: 'safe', icon: 'check' },
  cooling: { tone: 'off', icon: 'info' },
};

const LIMIT = `${TM5H_LIMIT_C} °C`;

/** The banner's title and at most one short line under it. */
export function bannerWords(sim: GuardSim, status: GuardStatus): { title: string; detail: string | null } {
  switch (status) {
    case 'warning':
      return { title: `${unitName(sim.bannerUnit('warning')!)} will overheat`, detail: 'Turn on the control loop.' };
    case 'overheating':
      return {
        title: `${unitName(sim.hottest().unit)} is too hot!`,
        // With the coils on, "overheating" means the model predicts it stays over the limit even with them.
        detail: !sim.heating ? null : sim.icc > 0 ? 'The coils are not enough.' : sim.loop ? null : 'Turn on the control loop.',
      };
    case 'recovering':
      return { title: 'Cooling down', detail: `Still over ${LIMIT}.` };
    case 'protected':
      return { title: 'Safe: the heat is spread out', detail: 'The coils changed the magnetic field.' };
    case 'safe':
      return { title: 'All divertors are safe', detail: null };
    case 'cooling':
      return { title: 'Heating off, cooling down', detail: null };
  }
}

export interface GuardPanelProps {
  sim: GuardSim;
  /** Called on every change of the simulation, also while paused. */
  subscribe: (fn: () => void) => () => void;
  /** A number that changes with every such change. */
  version: () => number;
  /** Switches: they act on the simulation at once. */
  onHeating: (on: boolean) => void;
  onLoop: (on: boolean) => void;
  onRestart: () => void;
  /** Redraw what shows the change cues (they appear and expire without a time step). */
  onCues: () => void;
  running: boolean;
  setRunning: (on: boolean) => void;
  mainLimitC?: number | null;
  /** The 3D model. */
  children: ReactNode;
  /** The experts' details, under the dashboard on the Model tab. */
  details?: ReactNode;
}

export function GuardPanel({ sim, subscribe, version, onHeating, onLoop, onRestart, onCues, running, setRunning, mainLimitC = null, children, details }: GuardPanelProps) {
  // Read synchronously, so the read-outs show the same instant as the 3D scene in every frame.
  useSyncExternalStore(subscribe, version);
  const [tab, setTab] = useState<'model' | 'how'>('model');
  const tabRefs = { model: useRef<HTMLButtonElement>(null), how: useRef<HTMLButtonElement>(null) };
  const cueTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Counts switches and restarts: a new one restarts the countdown bar. */
  const seqRef = useRef(0);
  /** The countdown bar's full length: the seconds left when the countdown began (status and switches unchanged since). */
  const countdownRef = useRef<{ key: string; totalS: number; atS: number } | null>(null);
  useEffect(() => () => clearTimeout(cueTimer.current), []);
  /** Whether the simulation was running when How it works paused it. */
  const resume = useRef(false);

  /** Run a switch, remembering each unit's power before it so the scene can show what changed (by a timer: also while paused). */
  const withCues = (f: () => void) => {
    clearTimeout(cueTimer.current);
    seqRef.current++;
    sim.markCues();
    f();
    cueTimer.current = setTimeout(() => { sim.clearCues(); onCues(); }, CUE_MS);
  };
  const restart = () => {
    clearTimeout(cueTimer.current);
    seqRef.current++;
    onRestart();
    setRunning(true); // Restart replays the story, also from a pause
  };
  // Loop on with the coils at 0 A: no heat to spread (heating off, or the forecast is under the limit at 0 A).
  const loopNote = sim.loop && sim.icc === 0 ? 'standing by' : null;
  const status = sim.status();
  const banner = BANNER[status];
  const words = bannerWords(sim, status);
  const targetUnit = sim.bannerUnit(status);
  const target = targetUnit === null ? null : { unit: targetUnit, tone: status };
  // Time (model s) until the limit is crossed: in amber until the forecast unit passes it, while recovering until all are back
  // under. The bar drains from the value it had when this countdown began; it carries no digits (they would run ×20).
  const toLimitS = sim.secondsToLimit();
  const countdownS = (status === 'warning' || status === 'recovering') && toLimitS !== null ? toLimitS : null;
  const countdownKey = `${status}|${seqRef.current}|${targetUnit}`;
  if (countdownS === null) countdownRef.current = null;
  else if (countdownRef.current?.key !== countdownKey) countdownRef.current = { key: countdownKey, totalS: countdownS, atS: sim.t + countdownS };
  // For screen readers, in place of the (hidden) draining bar: one sentence, fixed when the countdown begins.
  const countdownWords = countdownRef.current === null ? ''
    : `The model predicts ${status === 'warning' ? `it passes ${LIMIT}` : `every divertor is back under ${LIMIT}`} at ${clock(Math.ceil(countdownRef.current.atS))} on the chart.`;
  const countdownFrac = countdownS === null || !countdownRef.current || countdownRef.current.totalS <= 0
    ? 0 : Math.max(0, Math.min(1, countdownS / countdownRef.current.totalS));
  // Point at the switch that fixes it: the loop is off and a divertor is heading over, or is over, the limit.
  const nudgeLoop = !sim.loop && sim.heating && (status === 'warning' || status === 'overheating');
  const choose = (next: 'model' | 'how', focus = false) => {
    if (next !== tab) {
      // How it works pauses the simulation; going back resumes it if it was running.
      if (next === 'how') resume.current = running;
      setRunning(next === 'model' && resume.current);
      setTab(next);
    }
    if (focus) tabRefs[next].current?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next = e.key === 'Home' ? 'model' : e.key === 'End' ? 'how' : tab === 'model' ? 'how' : 'model';
      choose(next, true);
    }
  };

  return (
    <div className="guard">
      <div className="guard-tabbar">
      <div className="guard-tabs" role="tablist" aria-label="W7-X model sections" onKeyDown={onTabKey}>
        <button ref={tabRefs.model} type="button" role="tab" id="guard-tab-model" aria-controls="guard-panel-model" aria-selected={tab === 'model'}
          tabIndex={tab === 'model' ? 0 : -1} className="guard-tab" onClick={() => choose('model')}>Model</button>
        <button ref={tabRefs.how} type="button" role="tab" id="guard-tab-how" aria-controls="guard-panel-how" aria-selected={tab === 'how'}
          tabIndex={tab === 'how' ? 0 : -1} className="guard-tab" onClick={() => choose('how')}>How it works</button>
      </div>
      </div>

      {/* No tabindex: its first content (the heating switch) takes focus itself (ARIA tabs pattern). */}
      <div role="tabpanel" id="guard-panel-model" aria-labelledby="guard-tab-model" hidden={tab !== 'model'} className="guard-panel">
        <div className="guard-controls">
          <Switch label="Heating power" on={sim.heating} onWords="ON" offWords="OFF" onChange={(on) => withCues(() => onHeating(on))} />
          <Switch label="Control loop" on={sim.loop} onWords="ON" offWords="OFF" onChange={(on) => withCues(() => onLoop(on))} note={loopNote} nudge={nudgeLoop} />
          {/* After the switches in tab order; drawn at the top right, beside the tabs, on wide screens. */}
          <div className="guard-tools">
            <button type="button" className="guard-button" onClick={() => setRunning(!running)}>{running ? 'Pause' : 'Resume'}</button>
            {/* A fresh start replays the story: cold, heating on, loop off. */}
            <button type="button" className="guard-button" onClick={restart}>Restart</button>
          </div>
          {/* A fixed grid (title, detail and bar slots), so the panels below never move when the status changes. */}
          <div className={`guard-banner guard-banner--${banner.tone}`} role="status" aria-live="polite" data-testid="guard-banner" data-status={status}>
            {banner.icon === 'cooling-down' ? <CoolingDownIcon /> : <Icon name={banner.icon} size={28} className="guard-banner__icon" />}
            <strong className="guard-banner__title" title={words.title}>{words.title}</strong>{' '}
            {words.detail && <span className="guard-banner__detail">{words.detail}</span>}
            {/* Visual only (the live region must not tick every frame): a bar draining to the crossing. */}
            {countdownWords && <span className="lab-visually-hidden" data-testid="guard-countdown-words">{countdownWords}</span>}
            {countdownS !== null
              ? <span className="guard-countdown" data-testid="guard-countdown" aria-hidden="true"
                title={status === 'warning' ? 'Time left until the limit is passed' : 'Time left until all are back under the limit'}>
                <svg viewBox="0 0 16 16" className="guard-countdown__icon"><circle cx="8" cy="9" r="5.5" /><path d="M8 9V6.2M6.5 2h3M8 2v1.5" /></svg>
                <span className="guard-countdown__track"><span className="guard-countdown__fill" data-testid="guard-countdown-fill" style={{ width: `${(countdownFrac * 100).toFixed(2)}%` }} /></span>
              </span>
              : <span className="guard-countdown guard-countdown--empty" aria-hidden="true" />}
          </div>
        </div>

        <div className="guard-main">
          <SceneFrame sim={sim}>{children}</SceneFrame>
          <div className="guard-side">
            <Thermometers temps={sim.temps} cues={shownCues(sim.cues())} target={target} />
            <HottestChart trace={sim.trace} events={sim.loopEvents} nowS={sim.t} forecast={{ predict: (dt) => sim.predictHottest(dt), crossS: toLimitS, tone: status === 'recovering' ? 'recovering' : 'warning' }} />
          </div>
        </div>

        <p className="guard-footnote" data-testid="guard-footnote">
          <StatusPill status="model" size="sm" />{' '}
          Based on measurements from Wendelstein 7-X (W7-X), a fusion machine in Germany. Not live. {TIME_ACCEL}× faster than real.{' '}
          <button type="button" className="guard-link" onClick={() => choose('how', true)}>How it works</button>
        </p>
        {details}
      </div>

      {/* Focusable: it holds only text, so keyboard users can reach and scroll it (ARIA tabs pattern). */}
      <div role="tabpanel" id="guard-panel-how" aria-labelledby="guard-tab-how" hidden={tab !== 'how'} tabIndex={0} className="guard-panel">
        <HowItWorks Tcool={sim.Tcool} fRad={sim.fRad} mainLimitC={mainLimitC} />
      </div>
    </div>
  );
}
