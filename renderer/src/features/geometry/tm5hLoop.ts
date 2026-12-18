// D-061: the control loop protects TM5h, W7-X's middle target, by switching on the control coils' error-field correction,
// at a W7-X ECRH power (3.6 MW), from MEASURED unit shares. A renderer-only layer on D-059's TM5h load (middleTarget.ts):
// the model's main-tile physics (model.ts) is not changed; only its correction setting follows the control-coil current.
//
// Sources:
// - Unit shares: Gao et al., Nucl. Fusion 66 (2026) 076015, Fig. 7 legend fits "a0_A1_φ1_A2_φ2" (eq. 6,
//   P(φg) = a0 + A1 cos(φg − φ1) + A2 cos(2φg − φ2)), evaluated at the module centres and normalised by the ten-unit
//   mean. Discharges of 2024-09-18, forward field: .036 trim coils at their best phase (b22 left), .051 trim + control
//   coils (480 A, n = 2 pattern at 54°), .032 the worst trim phase (a reading check only). Measured at 1.8 MW ECRH.
// - TM5h load and temperature: D-059 (Naujoks et al., Contrib. Plasma Phys. 2026, Fig. 5 and l.137).
// - TM5h warm-up: Naujoks et al. 2026 l.88, TM5h/TM6h reach thermal equilibrium "within about 3 min" (the CFC targets in
//   about 3 s); read as 3τ (95 %), τ_5 = 60 s.
// - Control-coil slope: Śleczka et al., EPS 2018: 600 A AC at 5 Hz, a slope of up to 2π·5 Hz·600 A ≈ 18.8 kA/s.
import type { Correction, HeatfieldArtifact } from '../heatfield/types';
import type { Simulation } from '../heatfield/sim';
import { scenarioCoreEnergy, type HeatingChoice } from './heatedEdge';
import { TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_UNIT_MW, TM5H_LIMIT_C, W7X_DIVERTOR_UNITS, middleTargetResistance } from './middleTarget';

/** A Gao et al. 2026 Fig. 7 legend fit, as printed: [a0 (kW), A1 (kW), φ1 (°), A2 (kW), φ2 (°)]. */
export type GaoFit = readonly [number, number, number, number, number];
export type GaoDischarge = '20240918.036' | '20240918.051' | '20240918.032';

/** The legend fits as printed in Gao et al. 2026, Fig. 7 (lower and upper divertor population of each discharge). */
export const GAO_FITS: Record<GaoDischarge, { lower: GaoFit; upper: GaoFit }> = {
  /** Trim coils at their best phase ("loop off" here). Legend "123_1_45_45_132" / "148_9_-150_57_-159". */
  '20240918.036': { lower: [123, 1, 45, 45, 132], upper: [148, 9, -150, 57, -159] },
  /** Trim + control coils, 480 A at 54° ("loop on" here). Legend "122_5_-42_10_-156" / "148_8_-179_13_-175". */
  '20240918.051': { lower: [122, 5, -42, 10, -156], upper: [148, 8, -179, 13, -175] },
  /** The worst trim-coil phase: a reading check only (its printed Rstd is 0.75). */
  '20240918.032': { lower: [123, 92, -168, 97, 91], upper: [173, 131, 69, 122, 168] },
};
/** The Rstd Gao et al. 2026 print for these discharges (eq. 7), and their global error bar. */
export const GAO_RSTD_PRINTED: Record<GaoDischarge, number> = { '20240918.036': 0.27, '20240918.051': 0.067, '20240918.032': 0.75 };
export const GAO_RSTD_ERROR = 0.03;
/** The ECRH power of these discharges (MW): the shares are measured at it and assumed to keep their pattern at 3.6 MW. */
export const GAO_ECRH_MW = 1.8;
/** The module centres φ_g (°) of modules 1–5 (the view's D1–D5). */
export const MODULE_CENTRES_DEG = [0, 72, 144, -144, -72] as const;
/** Unit labels in share order: lower 1l–5l, then upper 1u–5u. */
export const UNIT_IDS = ['1l', '2l', '3l', '4l', '5l', '1u', '2u', '3u', '4u', '5u'] as const;
/** Index of module k's upper unit in the share order (the view draws each module as its upper unit). */
export const upperUnit = (k: number) => 5 + k;

/** Gao eq. 6: a population's power (kW) at the toroidal angle φ_g (°). */
export function gaoUnitPower(fit: GaoFit, phiDeg: number): number {
  const r = Math.PI / 180;
  const [a0, a1, p1, a2, p2] = fit;
  return a0 + a1 * Math.cos((phiDeg - p1) * r) + a2 * Math.cos((2 * phiDeg - p2) * r);
}

/** The ten unit powers (kW), lower 1l–5l then upper 1u–5u, from the legend fits at the module centres. */
export function gaoUnitPowers(d: GaoDischarge): number[] {
  const f = GAO_FITS[d];
  return [...MODULE_CENTRES_DEG.map((g) => gaoUnitPower(f.lower, g)), ...MODULE_CENTRES_DEG.map((g) => gaoUnitPower(f.upper, g))];
}

/** Each unit's share: its power over the ten-unit mean (mean 1). */
export function gaoUnitShares(d: GaoDischarge): Float64Array {
  const p = gaoUnitPowers(d);
  const mean = p.reduce((a, b) => a + b, 0) / p.length;
  return Float64Array.from(p, (v) => v / mean);
}

const popRstd = (v: readonly number[]) => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m;
};
/** Gao eq. 7: the mean of the upper and lower populations' std/mean (population std). */
export function gaoRstd(d: GaoDischarge): number {
  const p = gaoUnitPowers(d);
  return (popRstd(p.slice(0, 5)) + popRstd(p.slice(5))) / 2;
}

/** The shares with trim coils only (.036) and with trim + control coils (.051). */
export const SHARES_TRIM = gaoUnitShares('20240918.036');
export const SHARES_TRIM_CC = gaoUnitShares('20240918.051');
/** The control-coil current of .051 (A, n = 2 pattern at 54°, Gao et al. 2026): the "on" level of the loop. */
export const CC_ON_A = 480;
/**
 * The drawn n = 2 distribution of the control-coil current over the five modules: I_k = I·cos(2φ_k − φ_b22), φ_b22 = 54°
 * (Gao et al. 2026, Table 1/3: .051 at 480 A, φ_b22 = 54°; Fig. 3: the currents follow cos 2φ). The mapping of the field
 * phase onto this drawing's coils and signs is an ASSUMED convention (Gao gives the field phase, not this mapping).
 * The five factors sum to 0: no n = 0 part.
 */
export const CC_PHASE_DEG = 54;
export const CC_PATTERN = MODULE_CENTRES_DEG.map((phi) => Math.cos(((2 * phi - CC_PHASE_DEG) * Math.PI) / 180));
/** How the view labels the drawn control-coil currents. */
export const CC_PATTERN_WORDS = `n = 2 pattern, ${CC_ON_A} A amplitude; per-coil sign by an assumed phase convention (Gao 2026 gives the field phase, ${CC_PHASE_DEG}°, not this drawing's mapping)`;
/** The trim coils' per-discharge current (A), kept in force throughout (the model's trimCurrent). The same in .036 and
 * .051 (Gao et al. 2026, Table 1: −109 A at −18°); only the control coils differ between the two discharges. */
export const TRIM_A = 109;
/** The control coils' demonstrated slope (A/s): 2π·5 Hz·600 A (Śleczka et al., EPS 2018). 0 → 480 A in ≈ 25 ms. */
export const CC_RAMP_A_PER_S = 2 * Math.PI * 5 * 600;
/** TM5h's thermal time constant (s): equilibrium "within about 3 min" (Naujoks et al. 2026 l.88) read as 3τ. */
export const TM5H_TAU_S = 60;
/**
 * The view's TM5h clock: real time for the first CLOCK_REAL_S of model time (the heating's start-up: heaters on at
 * 0.2 s and the core filled to 99.9 % by 2 s, τ_E ≈ 0.23 s at 3.6 MW), then TIME_ACCEL × faster, so TM5h's minutes-long
 * warm-up plays in seconds. The plasma and the main tiles (equilibrium within seconds) always run in model time.
 */
export const CLOCK_REAL_S = 2;
export const TIME_ACCEL = 20;
/** The discharge time (s) the TM5h layer is at when the model's clock reads `simTime`. */
export const dischargeTime = (simTime: number) => (simTime <= CLOCK_REAL_S ? simTime : CLOCK_REAL_S + TIME_ACCEL * (simTime - CLOCK_REAL_S));
/** How long the chart and the headless runs go (s of discharge). */
export const RUN_END_S = 300;

/**
 * The unit shares at control-coil current I (A): linear between .036 (0 A) and .051 (480 A) in x = I/480, clamped to
 * [0, 1]. A stated assumption: the residual b22 the control coils cancel, and so the shares, respond linearly to the
 * current (as the model's step 6a).
 */
export function sharesAt(iccA: number): Float64Array {
  const x = Math.max(0, Math.min(1, iccA / CC_ON_A));
  return SHARES_TRIM.map((s, u) => (1 - x) * s + x * SHARES_TRIM_CC[u]!);
}

/**
 * Settled TM5h temperature of every unit (°C): q_u = peak·(P_SOL/10)·s_u / 0.9976 MW (D-059's load per unit, P_SOL =
 * P_heat(1 − f), shared by the measured shares), T_ss,u = T_cool + q_u·R_5.
 */
export function tm5hSteady(pSolMW: number, shares: ArrayLike<number>, Tcool: number, peak: number = TM5H_EMC3_PEAK_MW_M2): Float64Array {
  const r5 = middleTargetResistance(Tcool);
  return Float64Array.from(shares as ArrayLike<number>, (s) => Tcool + ((peak * (pSolMW / W7X_DIVERTOR_UNITS) * s) / TM5H_EMC3_UNIT_MW) * r5);
}

/** dT/dt = (T_ss − T)/τ_5, exact over an interval with T_ss constant (so the result does not depend on the step size). */
export function tm5hRelax(T: number, Tss: number, dt: number, tau: number = TM5H_TAU_S): number {
  return Tss + (T - Tss) * Math.exp(-dt / tau);
}

/** The P_heat (MW) at which the hottest unit settles at 650 °C, at radiated fraction f. */
export function tm5hOnsetMW(shares: ArrayLike<number>, f: number, Tcool: number, peak: number = TM5H_EMC3_PEAK_MW_M2): number {
  const hottest = Math.max(...Array.from(shares as ArrayLike<number>));
  const qAtLimit = (TM5H_LIMIT_C - Tcool) / middleTargetResistance(Tcool);
  return (qAtLimit * W7X_DIVERTOR_UNITS * TM5H_EMC3_UNIT_MW) / (peak * hottest * (1 - f));
}

const argmax = (v: ArrayLike<number>) => {
  let k = 0;
  for (let i = 1; i < v.length; i++) if (v[i]! > v[k]!) k = i;
  return k;
};

export interface Tm5hSample {
  /** Discharge time (s). */
  t: number;
  /** Hottest unit's temperature now (°C). */
  hottestC: number;
  /** Its forecast settled value with the coil current in force (°C). */
  forecastC: number;
  /** Control-coil current (A). */
  icc: number;
}

/**
 * The TM5h layer and its control loop, without the main model: unit temperatures, the control-coil current and the loop's
 * rule. Watching: the forecast is the settled T_ss of every unit with the current in force; when its hottest is ≥ 650 °C
 * the loop commands 480 A. It releases (commands 0 A) only once the settled value at 0 A is under 650 °C, so the coils do
 * not chatter (at 480 A the forecast is under the limit while the cause is still there). Loop off: 0 A. The current moves
 * toward the command at the demonstrated slope.
 */
export class Tm5hController {
  readonly Tcool: number;
  /** Unit temperatures (°C), share order. */
  T: Float64Array;
  /** Control-coil current in force (A) and commanded (A). */
  icc = 0;
  command = 0;
  loop = false;
  /** Discharge time (s) of the state. */
  t = 0;
  /** The P_SOL (MW) last used: the forecast's power. */
  pSol = 0;
  /** Discharge time (s) at which the loop last commanded the coils on (null: never). */
  switchedOnAt: number | null = null;

  constructor(Tcool: number) {
    this.Tcool = Tcool;
    this.T = new Float64Array(UNIT_IDS.length).fill(Tcool);
  }

  /** The settled temperature of every unit at the current P_SOL and control-coil current `icc` (default: in force). */
  forecast(icc: number = this.icc, pSol: number = this.pSol): Float64Array {
    return tm5hSteady(pSol, sharesAt(icc), this.Tcool);
  }

  /** The loop's command for the state now (0 A when off). */
  decide(pSol: number = this.pSol): number {
    if (!this.loop) return 0;
    if (Math.max(...this.forecast(this.icc, pSol)) >= TM5H_LIMIT_C) return CC_ON_A;
    if (Math.max(...this.forecast(0, pSol)) < TM5H_LIMIT_C) return 0;
    return this.command;
  }

  /** Command the coils (A); remembers when the loop last switched them on. */
  setCommand(next: number): void {
    if (next === CC_ON_A && this.command !== CC_ON_A) this.switchedOnAt = this.t;
    this.command = next;
  }

  /**
   * Advance to discharge time `t` with P_SOL = `pSol` (MW) held over the interval (exact for a piecewise-constant power).
   * The loop decides at the start of the interval; while the current ramps the shares use its mean over the ramp
   * (T_ss is linear in the current), which over the ≈ 25 ms ramp against τ_5 = 60 s is exact to ~1e-4 °C.
   */
  advanceTo(t: number, pSol: number): void {
    const dt = t - this.t;
    this.pSol = pSol;
    if (!(dt > 0)) return;
    this.setCommand(this.decide(pSol));
    const gap = this.command - this.icc;
    const rampS = Math.abs(gap) / CC_RAMP_A_PER_S;
    const relaxAll = (icc: number, h: number) => {
      const ss = tm5hSteady(pSol, sharesAt(icc), this.Tcool);
      for (let u = 0; u < this.T.length; u++) this.T[u] = tm5hRelax(this.T[u]!, ss[u]!, h);
    };
    if (rampS === 0) relaxAll(this.icc, dt);
    else if (rampS >= dt) {
      const end = this.icc + Math.sign(gap) * CC_RAMP_A_PER_S * dt;
      relaxAll((this.icc + end) / 2, dt);
      this.icc = end;
    } else {
      relaxAll((this.icc + this.command) / 2, rampS);
      this.icc = this.command;
      relaxAll(this.icc, dt - rampS);
    }
    this.t = t;
  }

  /** The hottest unit now: its index (share order), temperature and forecast. */
  hottest(): { unit: number; tempC: number; forecastC: number; forecastUnit: number } {
    const f = this.forecast();
    const u = argmax(this.T), v = argmax(f);
    return { unit: u, tempC: this.T[u]!, forecastC: f[v]!, forecastUnit: v };
  }

  sample(): Tm5hSample {
    const h = this.hottest();
    return { t: this.t, hottestC: h.tempC, forecastC: h.forecastC, icc: this.icc };
  }
}

/** The main tiles' correction for a control-coil current: "trim" below half of 480 A, "full" from it (stated). */
export const mainCorrectionFor = (icc: number): Correction => (icc >= CC_ON_A / 2 ? 'full' : 'trim');

export interface Tm5hRun {
  t: number[];
  hottestC: number[];
  icc: number[];
  /** First discharge time (s) the hottest unit is at or over 650 °C (null: never). */
  crossS: number | null;
  final: Tm5hSample;
}

/**
 * A headless TM5h run of the scenario, as the view's chart draws it: the scenario's power crossing the LCFS (the 0-D core
 * balance, scenarioCoreEnergy) times (1 − f) with f = fRad, on the view's TM5h clock (model time for the first
 * CLOCK_REAL_S, then ×TIME_ACCEL); the loop on from `loopOnAt` (s of discharge; null: off throughout).
 * `stepS`: the discharge-time step after the start-up (the start-up is followed on the model's own time step).
 */
export function tm5hRun(art: HeatfieldArtifact, scenario: HeatingChoice, loopOnAt: number | null, endS: number = RUN_END_S, stepS = 0.25): Tm5hRun {
  const p = art.model.parameters;
  const Tcool = p.Tcool.value, fRad = p.fRad.value, dt = p.dt.value;
  const core = scenarioCoreEnergy(art, scenario);
  const c = new Tm5hController(Tcool);
  const out: Tm5hRun = { t: [0], hottestC: [Tcool], icc: [0], crossS: null, final: c.sample() };
  const record = () => {
    const s = c.sample();
    out.t.push(s.t);
    out.hottestC.push(s.hottestC);
    out.icc.push(s.icc);
    if (out.crossS === null && s.hottestC >= TM5H_LIMIT_C) out.crossS = s.t;
  };
  const go = (simT: number) => {
    const td = dischargeTime(simT);
    if (loopOnAt !== null && td > loopOnAt && !c.loop) {
      c.advanceTo(loopOnAt, core.lossPower(simT) * (1 - fRad));
      c.loop = true;
    }
    c.advanceTo(td, core.lossPower(simT) * (1 - fRad));
  };
  const nReal = Math.round(CLOCK_REAL_S / dt);
  for (let n = 1; n <= nReal; n++) {
    go(n * dt);
    if (n % 20 === 0) record();
  }
  for (let td = CLOCK_REAL_S + stepS; td <= endS + 1e-9; td += stepS) {
    go(CLOCK_REAL_S + (td - CLOCK_REAL_S) / TIME_ACCEL);
    record();
  }
  out.final = c.sample();
  return out;
}

/**
 * The TM5h layer attached to the view's running simulation (D-061 scenario only). On every change of the simulation it
 * advances to the discharge time of the model's clock with P_SOL = (power crossing the LCFS)·(1 − f), f the model's
 * live radiated fraction (so seeding lowers it), lets the loop decide, and sets the main tiles' correction from the
 * control-coil current. It keeps a short trace for the live chart.
 */
export class Tm5hLoopSim {
  readonly ctl: Tm5hController;
  readonly trace: Tm5hSample[] = [];
  private lastSim = 0;
  private busy = false;
  private listeners = new Set<() => void>();
  private readonly lossPower: (t: number) => number;
  /** Bumped on every change. */
  version = 0;

  constructor(readonly sim: Simulation, art: HeatfieldArtifact, scenario: HeatingChoice) {
    this.ctl = new Tm5hController(sim.model.params.Tcool);
    this.lossPower = scenarioCoreEnergy(art, scenario).lossPower;
    this.lastSim = sim.time;
    this.ctl.t = dischargeTime(sim.time);
    this.trace.push(this.ctl.sample());
    sim.setCorrection(mainCorrectionFor(this.ctl.icc));
    sim.subscribe(() => this.update());
  }

  /** The model's power to the divertors now (MW): the core's loss power times (1 − f) (= Σ of the model's shares). */
  pSolNow(): number {
    return this.lossPower(this.sim.time) * (1 - this.sim.f);
  }

  get dischargeTime(): number {
    return this.ctl.t;
  }

  get loop(): boolean {
    return this.ctl.loop;
  }

  /** The control-loop switch: on, the loop acts at once on the state in force; off, the coils return to 0 A. */
  setLoop(on: boolean): void {
    if (this.ctl.loop === on) return;
    this.ctl.loop = on;
    this.ctl.setCommand(this.ctl.decide(this.pSolNow()));
    if (!on) {
      // Off: 0 A at once, also while paused (the 25 ms ramp is shorter than a frame), and the main tiles back to trim.
      this.ctl.icc = 0;
      this.sim.setCorrection(mainCorrectionFor(0));
    }
    this.changed();
  }

  private update(): void {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = this.sim.time;
      // Reset (the clock went back, or a reset at t = 0 after the layer had moved on): back to cold, 0 A.
      if (now < this.lastSim || (now === 0 && (this.ctl.t > 0 || this.ctl.icc !== 0))) {
        // Reset: back to cold.
        const loop = this.ctl.loop;
        this.ctl.T.fill(this.ctl.Tcool);
        this.ctl.icc = this.ctl.command = 0;
        this.ctl.switchedOnAt = null;
        this.ctl.loop = loop;
        this.ctl.t = dischargeTime(now);
        this.trace.length = 0;
        this.trace.push(this.ctl.sample());
      }
      if (now === this.lastSim) {
        // No time step (a reset at t = 0, or another control changed): keep the main tiles on the loop's correction.
        this.sim.setCorrection(mainCorrectionFor(this.ctl.icc));
        return;
      }
      this.lastSim = now;
      this.ctl.advanceTo(dischargeTime(now), this.pSolNow());
      this.sim.setCorrection(mainCorrectionFor(this.ctl.icc));
      const last = this.trace[this.trace.length - 1]!;
      if (this.ctl.t - last.t >= 1 || this.ctl.icc !== last.icc) {
        this.trace.push(this.ctl.sample());
        if (this.trace.length > 4000) this.trace.splice(0, this.trace.length - 4000);
      }
      this.changed();
    } finally {
      this.busy = false;
    }
  }

  /** The control-coil current (kA) on each of the five modules' drawn coils: the n = 2 pattern (CC_PATTERN, assumed mapping). */
  coilCurrentsKA(): number[] {
    return CC_PATTERN.map((c) => (this.ctl.icc * c) / 1000);
  }

  /** Each drawn divertor's TM5h (°C): module k's upper unit. */
  divertorTemps(): number[] {
    return MODULE_CENTRES_DEG.map((_, k) => this.ctl.T[upperUnit(k)]!);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }
}

/**
 * The 3D scene's D1–D5 labels in the ECRH scenario: each divertor's module upper-unit TM5h, "D5 TM5h 741°C", in the
 * warning style at or over 650 °C (with the temperature labels hidden: "D5 TM5h").
 */
export function tm5hPlateReadings(loop: Tm5hLoopSim, ids: readonly string[], showTemperatures = true): { text: string; hot: boolean }[] {
  return loop.divertorTemps().map((T, k) => ({
    text: `${ids[k] ?? 'D' + (k + 1)} TM5h` + (showTemperatures ? ` ${T.toFixed(0)}°C` : ''),
    hot: T >= TM5H_LIMIT_C,
  }));
}

const attached = new WeakMap<Simulation, Tm5hLoopSim>();
/** Attach the TM5h layer and loop to a simulation of the D-061 scenario (once per simulation). */
export function attachTm5hLoop(sim: Simulation, art: HeatfieldArtifact, scenario: HeatingChoice): Tm5hLoopSim {
  let l = attached.get(sim);
  if (!l) {
    l = new Tm5hLoopSim(sim, art, scenario);
    attached.set(sim, l);
  }
  return l;
}
/** The TM5h loop attached to a simulation, if any (the scene's coil glow and the field-change layer read its current). */
export const tm5hLoopOf = (sim: Simulation): Tm5hLoopSim | undefined => attached.get(sim);
