// The view's running model: one state, the coil switches and the seeding target the user (or the control loop) set,
// and listeners (the 3D scene redraws on every change; React refreshes at ~10 Hz). Pure TypeScript; the playback
// loop lives in usePlayback.
import { controlRamp, type AppliedControls, type RampSpec } from './controlRamp';
import { checkCorrection, cloneState, type Diagnostics, type EdgeSolution, type HeatModel, type ModelState } from './model';
import { DEFAULT_CORRECTION, type Correction } from './types';
import { EventStepper, eventEnd, midpointBand, windowStart, type Band, type EventInputs, type EventSample } from './event';

export class Simulation {
  readonly model: HeatModel;
  /** The spun-up starting state (the view's t = 0). */
  readonly start: ModelState;
  private st: ModelState;
  /** Coils only: the coil cross-fade's start, end and current levels. */
  private applied: AppliedControls;
  private target: AppliedControls;
  /** The seeding target r (clamped to [fRad, fRadMax]): a step target, never cross-faded (D-047). */
  private seed: number;
  /**
   * The error-field correction in force (MODEL.md version 10, D-051): a per-discharge DC setting on W7-X, not part of the
   * control loop. Changing it applies from the current step, as a schedule entry would.
   */
  private corr: Correction = DEFAULT_CORRECTION;
  private ramp?: (step: number) => AppliedControls;
  private rampSpec?: RampSpec;
  private endStep = 0;
  controlTime = 0;
  get commandedCoils() { return this.target.coils; }
  /** What is applied at the current solver step (mid-ramp the coils lie between the old and the commanded levels). */
  get appliedControls(): AppliedControls { return { coils: this.applied.coils, seeding: this.seed, correction: this.corr }; }
  /** What was last commanded: the controls the model is heading for (with the error-field correction in force). */
  get commandedControls(): AppliedControls { return { coils: this.target.coils, seeding: this.seed, correction: this.corr }; }
  /** The coil cross-fade still running toward the commanded coils, if any. */
  get ongoingRamp(): RampSpec | undefined { return this.rampSpec; }
  /** Solver steps one change of coils takes to apply in full. */
  get responseSteps(): number { return Math.round(this.responseSeconds / this.model.params.dt); }
  private listeners = new Set<() => void>();
  private fieldCache: { n: number; key: string; B: Float64Array } | null = null;
  /** Bumped on every change, so derived values can be cached by it. */
  version = 0;
  /**
   * Version 14 (D-056): the predicted edge-tile event, if attached. It runs on its own coordinate and clock (pulse time =
   * t_0 + this simulation's time) and is advanced with every step of this simulation and reset with it.
   */
  event: EventSim | null = null;

  /** Attach the event (it starts at t_0 with the coils off) and keep it in step with this simulation. */
  attachEvent(event: EventSim): EventSim {
    this.event = event;
    event.advanceTo(this.time);
    return event;
  }

  constructor(model: HeatModel, start: ModelState, private readonly responseSeconds = 0) {
    this.model = model;
    this.start = cloneState(start);
    this.st = cloneState(start);
    this.applied = this.target = {coils: Array<number>(model.nDiverters).fill(0)};
    this.seed = model.seedingTarget();
  }

  get state(): ModelState {
    return this.st;
  }

  /** Applied coil amplitudes at the current solver step. */
  get coils(): readonly number[] {
    return this.applied.coils;
  }

  /** The seeding target r now (the radiated fraction f follows it with the lag τ_rad); fRad means no seeding. */
  get seeding(): number {
    return this.seed;
  }

  /** The error-field correction in force: "full" (default), "trim" or "none". */
  get correction(): Correction {
    return this.corr;
  }

  /**
   * Set the error-field correction (version 10): it applies from the current step, to the loads, the tiles and the LCFS
   * map, as the schedule's errorFieldCorrection does. Not a control-loop action: the loop reads it, never sets it.
   */
  setCorrection(mode: Correction): void {
    const c = checkCorrection(mode);
    if (c === this.corr) return;
    this.corr = c;
    this.changed();
  }

  /** The radiated fraction f_n of the current state. */
  get f(): number {
    return this.st.f;
  }

  /** Whether impurity seeding is commanded (a target above the intrinsic fRad). */
  get seeded(): boolean {
    return this.seed > this.model.params.fRad;
  }

  /** Model time since the spun-up start (s). */
  get time(): number {
    return (this.st.n - this.start.n) * this.model.params.dt;
  }

  /** Model time since the initial condition (s): the coil phase runs on this clock. */
  get absoluteTime(): number {
    return this.model.time(this.st.n);
  }

  advance(steps: number): void {
    if (steps <= 0) return;
    this.st = this.model.advance(this.st, this.coils, steps, this.ramp, this.seed, this.corr);
    if (this.ramp) {
      this.applied = this.ramp(this.st.n);
      if (this.st.n >= this.endStep) this.ramp = this.rampSpec = undefined;
    }
    this.event?.advanceTo(this.time);
    this.changed();
  }

  /** Tell the listeners that something drawn with this simulation changed, without a time step (also while paused). */
  refresh(): void {
    this.changed();
  }

  /** Switch the field adjustment (control coil) of diverter k; takes effect at the current model time. */
  setCoil(k: number, on: boolean): void {
    if (Boolean(this.target.coils[k]) === on) return;
    this.setCoils(this.target.coils.map((v, i) => i === k ? Number(on) : v));
  }

  setCoils(coils: readonly number[]): void {
    const levels = coils.map(Number);
    if (levels.every((v,i) => v === this.target.coils[i])) return;
    this.target = {coils: levels};
    this.controlTime = this.time;
    const steps = Math.round(this.responseSeconds / this.model.params.dt);
    if (steps > 0) {
      this.endStep = this.st.n + steps;
      this.rampSpec = {start: this.applied, end: this.target, first: this.st.n, steps};
      this.ramp = controlRamp(this.applied, this.target, this.st.n, steps);
    } else {
      this.ramp = this.rampSpec = undefined;
      this.applied = this.target;
    }
    this.changed();
  }

  /**
   * Command the seeding target r (clamped to [fRad, fRadMax]; undefined or fRad: no seeding). It applies from the
   * current step as a step target; f follows it with the model's lag τ_rad.
   */
  setSeeding(r?: number): void {
    const target = this.model.seedingTarget(r);
    if (target === this.seed) return;
    this.seed = target;
    this.controlTime = this.time;
    this.changed();
  }

  /** Back to the spun-up start with every coil off, no seeding (f back to the start's) and full error-field correction. */
  reset(): void {
    this.st = cloneState(this.start);
    this.applied = this.target = {coils: this.coils.map(() => 0)};
    this.seed = this.model.seedingTarget();
    this.corr = DEFAULT_CORRECTION;
    this.ramp = this.rampSpec = undefined;
    this.controlTime = 0;
    this.event?.reset();
    this.changed();
  }

  /** |B| on the LCFS now (T), with the coil perturbation of the current coils (cached per state and coils). */
  field(): Float64Array {
    const key = this.coils.join(',');
    const fc = this.fieldCache;
    if (fc && fc.n === this.st.n && fc.key === key) return fc.B;
    const B = this.model.field(this.coils, this.st.n);
    this.fieldCache = { n: this.st.n, key, B };
    return B;
  }

  peakTileC(k: number): number {
    const n = this.model.nTheta;
    return Math.max(...this.st.tiles.subarray(k*n, (k+1)*n));
  }

  diagnostics(): Diagnostics {
    return this.model.diagnostics(this.st, this.coils, this.corr);
  }

  /** The edge now (steps 6a–10): each divertor's power, peak target load and two-point temperatures, with the coils, f and correction in force. */
  edge(): EdgeSolution {
    return this.model.edge(this.st.n, this.coils, this.st.f, this.corr);
  }

  /** The strip loads Q_k[i] now (MW/m²), with the coils, f and correction in force. */
  stripLoads(): Float64Array {
    return this.model.stripLoads(this.st, this.coils, this.corr);
  }

  /** The cross-section fields of plane j now, with the coils, f and correction in force. */
  crossSection(j: number): ReturnType<HeatModel['crossSection']> {
    return this.model.crossSection(this.st, this.coils, j, this.corr);
  }

  /**
   * Run a copy of the current state `steps` ahead with `coils` (default: unchanged, the cross-fade included) and the
   * seeding target `seeding` (default: the current one), with the correction in force; the running state is untouched.
   */
  predict(steps: number, coils?: readonly number[], seeding: number = this.seed): Diagnostics {
    const ongoing = !coils || coils === this.coils;
    const controls = ongoing ? this.applied : {coils};
    const ramp = ongoing ? this.ramp : undefined;
    const ahead = this.model.advance(this.st, controls.coils, steps, ramp, seeding, this.corr);
    const end = ramp?.(ahead.n) ?? controls;
    return this.model.diagnostics(ahead, end.coils, this.corr);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Listeners subscribed now (a component that unmounts must leave none behind). */
  get listenerCount(): number {
    return this.listeners.size;
  }

  private changed(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }
}

/**
 * Version 14 (D-056): the predicted toroidal-current event as the view runs it, on the event's own clock. Pulse time is
 * t_0 + the view's model time (t_0 ≈ 28.7 s, I_tor = 22 kA: below it the configuration is limited and not modelled),
 * advanced in whole event steps Δt_ev with the reference stepper (event.ts), so the view's numbers are the headless
 * run's. The loop is the control-loop switch. On when the plasma starts, the view calls `preRamp`: the policy runs from
 * the pulse start and pre-sets I_cc before t_0, as the build's loop does. Switched on during the pulse it starts from the
 * coil current in force (0 at first), ramp-limited, with no pre-ramp. Switched off,
 * the coils ramp back to 0 at the ramp rate. Past t_end the event holds its last state (the modelled window ends).
 */
export class EventSim {
  readonly inputs: EventInputs;
  readonly band: Band;
  private stepper: EventStepper;
  private now: EventSample;
  private listeners = new Set<() => void>();

  constructor(inputs: EventInputs, band: Band = midpointBand(inputs.p)) {
    this.inputs = inputs;
    this.band = band;
    this.stepper = new EventStepper(inputs, band, { loop: false });
    this.now = this.stepper.sample();
  }

  get p() {
    return this.inputs.p;
  }

  /** The window start t_0 and end t_end (s, time in the pulse). */
  get window(): { t0: number; tEnd: number } {
    return { t0: windowStart(this.p), tEnd: eventEnd(this.p) };
  }

  /** The state in force now (I_tor, per divertor I_cc, s, zone loads and load/rating, gap fraction, f). */
  get sample(): EventSample {
    return this.now;
  }

  get loop(): boolean {
    return this.stepper.loop;
  }

  /** Whether the pulse clock has passed the end of the modelled window. */
  get ended(): boolean {
    return this.stepper.n >= this.stepper.grid.nEnd;
  }

  private preRampedAtStart = false;
  /** The I_cc,k the pre-ramp left at t_0 (empty without a pre-ramp): latched, so later loop action does not rewrite it. */
  private presetIcc: readonly number[] = [];
  private startedRun = false;

  /** The I_cc,k (kA) the pre-ramp had set at t_0, latched at the start (empty without a pre-ramp). */
  get presetAtStart(): readonly number[] {
    return this.presetIcc;
  }

  /**
   * Whether the plasma has been started since the last reset. Before it, the event's sample is only the coils-off state
   * the run would start from, so the view does not show it as the plasma's state (display gate).
   */
  get started(): boolean {
    return this.startedRun;
  }

  /** The plasma is started: pre-ramp if the loop is on (`preRamp`), and show the event from now on. */
  start(): boolean {
    const ramped = this.preRamp();
    if (!this.startedRun) {
      this.startedRun = true;
      this.changed();
    }
    return ramped;
  }

  /** Whether the loop was on when the pulse started, so it pre-set I_cc before t_0 (`preRamp`). */
  get preRamped(): boolean {
    return this.preRampedAtStart;
  }

  /**
   * The loop on at the start of the run: run the reference policy from the pulse start (t ≥ 0) to t_0 with the same
   * stepper the build uses (forecasting window times only), so each I_cc,k starts at its pre-ramped value. This is the
   * limited phase below 22 kA, which the model does not cover (D-056). Only at t_0, before the event has advanced, and
   * only with the loop on; returns whether it pre-ramped.
   */
  preRamp(): boolean {
    if (!this.stepper.loop || this.stepper.n !== 0 || this.preRampedAtStart) return false;
    const st = new EventStepper(this.inputs, this.band, { loop: true, fromStep: -this.stepper.grid.nPre });
    while (st.n < 0) st.step();
    this.stepper = st;
    this.preRampedAtStart = true;
    this.presetIcc = Array.from(st.sample().icc);
    this.now = st.sample();
    this.changed();
    return true;
  }

  /** The loop on or off from the step in force (switched on mid-run there is no pre-ramp: it was not forecasting before). */
  setLoop(on: boolean): void {
    if (this.stepper.loop === on) return;
    this.stepper.loop = on;
    this.now = this.stepper.sample();
    this.changed();
  }

  /** Advance to `seconds` after t_0 (whole event steps; never backwards; held at t_end). */
  advanceTo(seconds: number): void {
    const g = this.stepper.grid;
    const target = Math.min(g.nEnd, Math.floor(seconds / g.dt + 1e-9));
    if (target <= this.stepper.n) return;
    while (this.stepper.n < target) this.stepper.step();
    this.now = this.stepper.sample();
    this.changed();
  }

  /** Back to t_0, every I_cc 0, f = fRad; the loop stays as switched (the switch is not part of the state). */
  reset(): void {
    this.stepper = new EventStepper(this.inputs, this.band, { loop: this.stepper.loop });
    this.preRampedAtStart = false;
    this.presetIcc = [];
    this.startedRun = false;
    this.now = this.stepper.sample();
    this.changed();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }
}
