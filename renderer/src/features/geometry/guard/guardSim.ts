// The control panel's simulation in the W7-X ECRH 3.6 MW scenario (D-065; the former Demo's, unchanged physics): the TM5h
// controller (tm5hLoop.ts) with the two switches (heating, control loop), the plain-word status, the countdown and a trace.
// No physics here: every equation is tm5hLoop.ts's. In the view it rides on the 3D model's clock (tm5hLoopSim.ts), so the
// switches, thermometers, chart and 3D scene all read this one state.
import { ECRH_HEATING_MW } from '../heatedEdge';
import { TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_PEAK_RANGE_MW_M2, TM5H_EMC3_UNIT_MW, TM5H_LIMIT_C, TM5H_RATING_MW_M2, W7X_DIVERTOR_UNITS } from '../middleTarget';
import { CC_ON_A, CC_PATTERN, GAO_ECRH_MW, SHARES_TRIM, SHARES_TRIM_CC, TIME_ACCEL, TM5H_TAU_S, Tm5hController, UNIT_IDS, sharesAt, tm5hOnsetMW, tm5hSteady } from '../tm5hLoop';

export { CC_ON_A, ECRH_HEATING_MW, GAO_ECRH_MW, TIME_ACCEL, TM5H_LIMIT_C, TM5H_RATING_MW_M2, TM5H_TAU_S, UNIT_IDS };

export type GuardStatus = 'overheating' | 'recovering' | 'warning' | 'protected' | 'safe' | 'cooling';

export interface LoopEvent {
  /** Experiment time (s) of the switch. */
  t: number;
  on: boolean;
}

export interface TracePoint {
  /** Experiment (discharge) time, s. */
  t: number;
  /** Hottest divertor now, °C. */
  hottestC: number;
  /** Its forecast settled value with the coil current in force, °C. */
  forecastC: number;
  /** Control-coil current, A. */
  icc: number;
}

/** For a few seconds after a switch: does a divertor now get less or more heat (null: about the same)? */
export type HeatChangeCue = 'less' | 'more' | null;
/** The smallest change in a divertor's power, as a fraction of the largest, that earns a change cue. */
const CUE_MIN_CHANGE = 0.08;

/** "Divertor 5 (top)": the plain name of unit u (share order 1l..5l, 1u..5u). */
export function unitName(u: number): string {
  return `Divertor ${(u % 5) + 1} (${u >= 5 ? 'top' : 'bottom'})`;
}

const argmax = (v: ArrayLike<number>) => {
  let k = 0;
  for (let i = 1; i < v.length; i++) if (v[i]! > v[k]!) k = i;
  return k;
};

/** Trace spacing (s of experiment time) and how much of it is kept. */
export const TRACE_STEP_S = 1;
export const TRACE_MAX = 3600;

export class GuardSim {
  readonly Tcool: number;
  /** The intrinsic radiated fraction: the scenario's reference (the widest stream, the How it works numbers). */
  readonly fRad: number;
  /** The radiated fraction now (the 3D model's live f, which seeding raises); fRad unless the view sets it. */
  f: number;
  /** Each unit's power (MW) just before the last switch, while its change cues show. */
  private before: number[] | null = null;
  ctl: Tm5hController;
  heating = true;
  /** Experiment times (s) at which the user switched the control loop on. */
  loopOnTimes: number[] = [];
  /** Every switch of the control loop, on and off, in order (experiment time, s). */
  loopEvents: LoopEvent[] = [];
  trace: TracePoint[] = [];

  constructor(Tcool: number, fRad: number, opts: { heating?: boolean; loop?: boolean } = {}) {
    this.Tcool = Tcool;
    this.fRad = this.f = fRad;
    this.ctl = new Tm5hController(Tcool);
    this.restart(opts.heating ?? true, opts.loop ?? false);
  }

  /** Back to cold at t = 0 with the given switches. */
  restart(heating: boolean = this.heating, loop: boolean = this.ctl.loop): void {
    this.ctl = new Tm5hController(this.Tcool);
    this.heating = heating;
    this.f = this.fRad; // seeding ends with the run
    this.loopOnTimes = [];
    this.loopEvents = [];
    this.before = null;
    this.trace = [this.sample()];
    if (loop) this.setLoop(true);
  }

  /** Power to the divertors (MW): P_SOL = P_heat (1 − f_rad) with heating on, 0 with it off. */
  get pSol(): number {
    return this.heating ? ECRH_HEATING_MW * (1 - this.f) : 0;
  }

  /** The largest power one divertor takes in this scenario (MW): heating on, loop off, the hottest unit's share. */
  get maxUnitPowerMW(): number {
    return (ECRH_HEATING_MW * (1 - this.fRad) * Math.max(...SHARES_TRIM)) / UNIT_IDS.length;
  }

  get t(): number {
    return this.ctl.t;
  }

  get loop(): boolean {
    return this.ctl.loop;
  }

  get icc(): number {
    return this.ctl.icc;
  }

  /** Unit temperatures now (°C), share order. */
  get temps(): number[] {
    return Array.from(this.ctl.T);
  }

  /** Advance by `dt` seconds of experiment time with the switches as they are (exact: the power is constant over it). */
  advance(dt: number): void {
    if (!(dt > 0)) return;
    const end = this.ctl.t + dt;
    // Record at whole trace steps so the chart does not depend on the frame rate.
    let next = (Math.floor(this.ctl.t / TRACE_STEP_S) + 1) * TRACE_STEP_S;
    while (next <= end) {
      this.ctl.advanceTo(next, this.pSol);
      this.record();
      next += TRACE_STEP_S;
    }
    this.ctl.advanceTo(end, this.pSol);
  }

  /** Advance by `wallS` seconds of wall time: experiment time runs TIME_ACCEL × faster. */
  advanceWall(wallS: number): void {
    this.advance(wallS * TIME_ACCEL);
  }

  private sample(): TracePoint {
    return { t: this.ctl.t, hottestC: Math.max(...this.ctl.T), forecastC: Math.max(...this.forecast()), icc: this.ctl.icc };
  }

  private record(): void {
    this.trace.push(this.sample());
    if (this.trace.length > TRACE_MAX) this.trace.splice(0, this.trace.length - TRACE_MAX);
  }

  /**
   * The control-loop switch: the loop decides at once and the coil current takes the command at once, also while paused
   * (the coils' ≈ 25 ms ramp is shorter than a frame; as Tm5hLoopSim).
   */
  setLoop(on: boolean): void {
    if (this.ctl.loop === on) return;
    this.ctl.loop = on;
    this.ctl.setCommand(this.ctl.decide(this.pSol));
    this.ctl.icc = this.ctl.command;
    if (on) this.loopOnTimes.push(this.ctl.t);
    this.loopEvents.push({ t: this.ctl.t, on });
  }

  /** The heating switch. The loop (if on) re-decides at once with the new power, and the current follows at once. */
  setHeating(on: boolean): void {
    if (this.heating === on) return;
    this.heating = on;
    if (this.ctl.loop) {
      this.ctl.setCommand(this.ctl.decide(this.pSol));
      this.ctl.icc = this.ctl.command;
    }
  }

  /** Where every unit would settle with the switches and coil current as they are now (°C). */
  forecast(): number[] {
    return Array.from(this.ctl.forecast(this.ctl.icc, this.pSol));
  }

  /** Each unit's share of the power with the coil current in force (mean 1). */
  shares(): number[] {
    return Array.from(sharesAt(this.ctl.icc));
  }

  /** Each unit's power now (MW): share × P_SOL / 10. */
  unitPowersMW(): number[] {
    return this.shares().map((s) => (s * this.pSol) / UNIT_IDS.length);
  }

  /** Remember the powers in force, just before a switch; cues() compares against them until clearCues(). */
  markCues(): void {
    this.before = this.unitPowersMW();
  }

  clearCues(): void {
    this.before = null;
  }

  /** Which units now get less or more heat than before the last switch (undefined: no switch to compare with). */
  cues(): HeatChangeCue[] | undefined {
    const before = this.before;
    return before ? this.unitPowersMW().map((p, u) => {
      const d = (p - before[u]!) / this.maxUnitPowerMW;
      return d <= -CUE_MIN_CHANGE ? 'less' : d >= CUE_MIN_CHANGE ? 'more' : null;
    }) : undefined;
  }

  /** Control-coil current per module (A): the n = 2 pattern times the current in force. */
  coilCurrentsA(): number[] {
    return CC_PATTERN.map((c) => c * this.ctl.icc);
  }

  hottest(): { unit: number; tempC: number } {
    const u = argmax(this.ctl.T);
    return { unit: u, tempC: this.ctl.T[u]! };
  }

  /** The plain-words state the banner shows. */
  status(): GuardStatus {
    if (this.hottest().tempC >= TM5H_LIMIT_C) {
      // Over the limit, but every unit is forecast to settle under it (coils on, or heating off): it is coming back down.
      return Math.max(...this.forecast()) < TM5H_LIMIT_C ? 'recovering' : 'overheating';
    }
    if (!this.heating) return 'cooling';
    if (this.ctl.loop && this.ctl.icc > 0) return 'protected';
    if (!this.ctl.loop && Math.max(...this.forecast()) >= TM5H_LIMIT_C) return 'warning';
    return 'safe';
  }

  /** The unit the forecast names as the hottest (for the amber warning). */
  forecastHottestUnit(): number {
    return argmax(this.forecast());
  }

  /**
   * The unit the banner names for a status (null when it names none): when warning, the unit that crosses 650 °C first (the
   * one the countdown and the chart's dot time), else the hottest now.
   */
  bannerUnit(status: GuardStatus = this.status()): number | null {
    if (status === 'warning') return this.limitCrossing()?.unit ?? this.forecastHottestUnit();
    if (status === 'overheating' || status === 'recovering') return this.hottest().unit;
    return null;
  }

  /**
   * Seconds of experiment time until the 650 °C limit is crossed with the switches as they are, from the model's own
   * relaxation T(t) = T_ss + (T0 − T_ss) e^(−t/τ) per unit (the loop holds its command meanwhile, so this is exact):
   * with every unit under the limit, the first one to pass it; with some over it, the time until all are back under.
   * Null when that never happens (or nothing is heading across).
   */
  secondsToLimit(): number | null {
    return this.limitCrossing()?.s ?? null;
  }

  /** The crossing secondsToLimit() times and the unit that makes it (the last one back under, or the first one over). */
  limitCrossing(): { unit: number; s: number } | null {
    const T = this.temps, ss = this.forecast();
    const cross = (u: number) => ({ unit: u, s: TM5H_TAU_S * Math.log((T[u]! - ss[u]!) / (TM5H_LIMIT_C - ss[u]!)) });
    const units = UNIT_IDS.map((_, u) => u);
    const over = units.filter((u) => T[u]! >= TM5H_LIMIT_C);
    if (over.length) {
      // As status(): back under only if every unit settles under the limit.
      if (Math.max(...ss) >= TM5H_LIMIT_C) return null;
      return over.map(cross).reduce((a, b) => (b.s > a.s ? b : a));
    }
    const rising = units.filter((u) => ss[u]! > TM5H_LIMIT_C);
    return rising.length ? rising.map(cross).reduce((a, b) => (b.s < a.s ? b : a)) : null;
  }

  /** The model's forecast of the hottest divertor `dt` seconds from now (°C), with the switches as they are. */
  predictHottest(dt: number): number {
    const T = this.temps, ss = this.forecast();
    const k = Math.exp(-Math.max(0, dt) / TM5H_TAU_S);
    return Math.max(...ss.map((s, u) => s + (T[u]! - s) * k));
  }
}

/** The heat load (MW/m²) on the hottest unit's middle tile, for a given P_SOL and sharing. */
function unitLoad(pSol: number, shares: ArrayLike<number>): number {
  return (TM5H_EMC3_PEAK_MW_M2 * (pSol / W7X_DIVERTOR_UNITS) * Math.max(...Array.from(shares))) / TM5H_EMC3_UNIT_MW;
}

/**
 * The numbers the "How it works" tab states, computed from the same functions the simulation runs (never typed in):
 * the settled hottest unit with the loop off and on, and across the 2.5–3.5 MW/m² reading of the tile load.
 */
export function guardNumbers(Tcool: number, fRad: number) {
  const pSol = ECRH_HEATING_MW * (1 - fRad);
  const hot = (shares: ArrayLike<number>, peak?: number) => Math.max(...tm5hSteady(pSol, shares, Tcool, peak));
  const band = (shares: ArrayLike<number>) => TM5H_EMC3_PEAK_RANGE_MW_M2.map((pk) => hot(shares, pk)) as [number, number];
  return {
    pSol,
    settled: { off: hot(SHARES_TRIM), on: hot(SHARES_TRIM_CC) },
    band: { off: band(SHARES_TRIM), on: band(SHARES_TRIM_CC) },
    peak: TM5H_EMC3_PEAK_MW_M2,
    peakRange: TM5H_EMC3_PEAK_RANGE_MW_M2,
    /** Heating power (MW) at which the hottest middle tile settles at 650 °C: trim coils only, and with the control coils. */
    onsetMW: { trim: tm5hOnsetMW(SHARES_TRIM, fRad, Tcool), cc: tm5hOnsetMW(SHARES_TRIM_CC, fRad, Tcool) },
    /** The hottest middle tile's load (MW/m²): peak × (P_SOL/10) × s_max / unit power, loop off (.036) and on (.051). */
    loadMWm2: { off: unitLoad(pSol, SHARES_TRIM), on: unitLoad(pSol, SHARES_TRIM_CC) },
    ratingMWm2: TM5H_RATING_MW_M2,
  };
}
