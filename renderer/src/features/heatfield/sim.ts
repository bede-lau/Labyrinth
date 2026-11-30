// The view's running model: one state, the coil switches and the seeding target the user (or the control loop) set,
// and listeners (the 3D scene redraws on every change; React refreshes at ~10 Hz). Pure TypeScript; the playback
// loop lives in usePlayback.
import { controlRamp, type AppliedControls, type RampSpec } from './controlRamp';
import { cloneState, type Diagnostics, type HeatModel, type ModelState } from './model';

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
  private ramp?: (step: number) => AppliedControls;
  private rampSpec?: RampSpec;
  private endStep = 0;
  controlTime = 0;
  get commandedCoils() { return this.target.coils; }
  /** What is applied at the current solver step (mid-ramp the coils lie between the old and the commanded levels). */
  get appliedControls(): AppliedControls { return { coils: this.applied.coils, seeding: this.seed }; }
  /** What was last commanded: the controls the model is heading for. */
  get commandedControls(): AppliedControls { return { coils: this.target.coils, seeding: this.seed }; }
  /** The coil cross-fade still running toward the commanded coils, if any. */
  get ongoingRamp(): RampSpec | undefined { return this.rampSpec; }
  /** Solver steps one change of coils takes to apply in full. */
  get responseSteps(): number { return Math.round(this.responseSeconds / this.model.params.dt); }
  private listeners = new Set<() => void>();
  private fieldCache: { n: number; key: string; B: Float64Array } | null = null;
  /** Bumped on every change, so derived values can be cached by it. */
  version = 0;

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
    this.st = this.model.advance(this.st, this.coils, steps, this.ramp, this.seed);
    if (this.ramp) {
      this.applied = this.ramp(this.st.n);
      if (this.st.n >= this.endStep) this.ramp = this.rampSpec = undefined;
    }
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

  /** Back to the spun-up start with every coil off and no seeding (f back to the start's). */
  reset(): void {
    this.st = cloneState(this.start);
    this.applied = this.target = {coils: this.coils.map(() => 0)};
    this.seed = this.model.seedingTarget();
    this.ramp = this.rampSpec = undefined;
    this.controlTime = 0;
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
    return this.model.diagnostics(this.st, this.coils);
  }

  /**
   * Run a copy of the current state `steps` ahead with `coils` (default: unchanged, the cross-fade included) and the
   * seeding target `seeding` (default: the current one); the running state is untouched.
   */
  predict(steps: number, coils?: readonly number[], seeding: number = this.seed): Diagnostics {
    const ongoing = !coils || coils === this.coils;
    const controls = ongoing ? this.applied : {coils};
    const ramp = ongoing ? this.ramp : undefined;
    const ahead = this.model.advance(this.st, controls.coils, steps, ramp, seeding);
    const end = ramp?.(ahead.n) ?? controls;
    return this.model.diagnostics(ahead, end.coils);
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
