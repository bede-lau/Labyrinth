// Heat model version 14 (D-056, tasks/10-heat-field/MODEL.md "Version 14"), ported from the Python reference
// main/labyrinth_main/features/heatfield/event.py: W7-X's PREDICTED toroidal-current overload of the edge tiles (never
// measured as an event) and the DC control coils as the fix.
//
// The net toroidal (bootstrap) current I_tor(t) = I_∞(1 − exp(−t/τ)) moves the strike line along the target element
// towards the pumping gap while it is below I_∞. In the target coordinate s (m, the distance from the pumping gap along
// the element; s < 0 is the gap) the footprint is a Gaussian of integral width λ_int (σ_s = λ_int/√(2π)) centred at
//     s_k = s_43 − k_I·(I_∞ − I_tor) − k_cc·I_cc,k
// with its peak the version-12 plate load q_plate,k of divertor k (coils off, full correction, t = 0, the state's f).
// Each zone (edge tile, top-end tile, main area) is compared with its rating: pass/fail is heat flux, not temperature.
//
// The loop (`eventCommand`, the reference policy, literally as event.command) forecasts the coils-off strike line over
// [max(t, t_0), t + H], commands the least negative I_cc in [−cap, 0] that keeps every zone at or below m × rating at
// every forecast time (if none does, the least negative one that does so at the earliest forecast time), ramps towards it
// at coilRampRate, and asks for seeding (the v12 backup) only while the coils at the cap could not hold the UNSEEDED load.
// Before t_0 only window times are forecast, so the loop pre-sets I_cc during the limited phase, which is not modelled.
//
// Every input is read from the artifact (model.parameters); the only numbers here are those of the formulas and two
// tolerances event.py also uses. Pure TypeScript: no DOM.
import { createModel, paramsOf, type HeatModel, type Params } from './model';
import type { HeatfieldArtifact } from './types';

/** The zones in order from the gap, with their rating parameter (event.ZONES). */
export const ZONES = [
  { id: 'edge', label: 'end tile', rating: 'ratingEdge' },
  { id: 'topEnd', label: 'top-end tile', rating: 'ratingTopEnd' },
  { id: 'main', label: 'main area', rating: 'ratingMain' },
] as const;
export type ZoneId = (typeof ZONES)[number]['id'];
export type ZoneValues = Record<ZoneId, number>;

/** The modelled divertors of the event (D1…D4). */
export const EVENT_DIVERTORS = 4;
/** kA: the coils-off summary rows (event.SUMMARY_CURRENTS). */
export const SUMMARY_CURRENTS = [22, 27, 32, 37, 42] as const;
/** kA: "overloaded at 22–32 kA" is checked at every kA (event.FIXTURE_CURRENTS). */
export const FIXTURE_CURRENTS = Array.from({ length: 11 }, (_, i) => 22 + i);
/** Every 10th event step goes into the build's series (event.SERIES_EVERY). */
export const SERIES_EVERY = 10;
/** kA: |I_cc| within this of the cap counts as at the cap (event.CAP_TOLERANCE). */
export const CAP_TOLERANCE = 1e-9;
/** m: a strike line within this of a forbidden interval's end counts as outside it (event.SAFE_TOLERANCE). */
export const SAFE_TOLERANCE = 1e-12;
/** Time-grid rounding guard of event.time_grid. */
const GRID_EPS = 1e-9;

/** A point of the sourced band: s_43 (m), k_I (m/kA), k_cc (m/kA). */
export interface Band {
  s43: number;
  kI: number;
  kcc: number;
}

export const midpointBand = (p: Params): Band => ({ s43: p.strikeAt43, kI: p.strikeShift, kcc: p.coilShift });

/** The 8 corners of the sourced band, in event.corner_bands' order. */
export function cornerBands(p: Params): Band[] {
  const out: Band[] = [];
  for (const s43 of [p.strikeAt43Low, p.strikeAt43High])
    for (const kI of [p.strikeShiftLow, p.strikeShiftHigh])
      for (const kcc of [p.coilShift, p.coilShiftHigh]) out.push({ s43, kI, kcc });
  return out;
}

// ---- closed forms ------------------------------------------------------------------------------------------------
/** σ_s = λ_int/√(2π): a Gaussian of peak q has the integral q·λ_int. */
export const sigmaS = (p: Params) => p.footprintWidth / Math.sqrt(2 * Math.PI);

/** [a, b] of each zone along s (m): the edge tile [0, L], the top-end tile [L, 2L], the main area [2L, L_el]. */
export function zoneBounds(p: Params): [number, number][] {
  const t = p.edgeTileLength;
  return [[0, t], [t, 2 * t], [2 * t, p.elementLength]];
}

export const zoneRatings = (p: Params): number[] => ZONES.map((z) => p[z.rating]);

/** I_tor(t) = I_∞(1 − exp(−t/τ)) (kA). */
export const toroidalCurrent = (p: Params, t: number) => p.currentInf * (1 - Math.exp(-t / p.currentTau));

/** t at which I_tor = itor < I_∞: −τ·ln(1 − itor/I_∞) (s). */
export const timeAtCurrent = (p: Params, itor: number) => -p.currentTau * Math.log(1 - itor / p.currentInf);

/** t_0: the time at which I_tor reaches currentWindowStart (s). */
export const windowStart = (p: Params) => timeAtCurrent(p, p.currentWindowStart);

/** t_end = eventEndTau·τ (s). */
export const eventEnd = (p: Params) => p.eventEndTau * p.currentTau;

/** s_k = s_43 − k_I(I_∞ − I_tor) − k_cc·I_cc (m): linear in both currents (an estimate). */
export const strikePosition = (p: Params, band: Band, itor: number, icc = 0) => band.s43 - band.kI * (p.currentInf - itor) - band.kcc * icc;

/** The largest load of a footprint of peak q centred at s inside each zone (MW/m²). */
export function zonePeaks(p: Params, q: number, s: number): [number, number, number] {
  const sig = sigmaS(p);
  const out = zoneBounds(p).map(([a, b]) => {
    const d = s < a ? a - s : s > b ? s - b : 0;
    return q * Math.exp(-(d * d) / (2 * sig * sig));
  });
  return out as [number, number, number];
}

/** erfc(x), to about 1e-15 relative: the positive series of erf below |x| = 2, Laplace's continued fraction above. */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return x;
  if (x < 0) return 2 - erfc(-x);
  if (x < 2) {
    // erf(x) = 2/√π · exp(−x²) · Σ 2ⁿ x^(2n+1) / (1·3·…·(2n+1)): every term positive.
    let term = x;
    let sum = x;
    for (let n = 1; n < 200 && term > 1e-17 * sum; n++) {
      term *= (2 * x * x) / (2 * n + 1);
      sum += term;
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * Math.exp(-x * x) * sum;
  }
  // erfc(x) = exp(−x²)/√π · 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + …)))), evaluated from the tail.
  let t = x;
  for (let n = 120; n >= 1; n--) t = x + n / 2 / t;
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / t;
}

/** Φ(x) = erfc(−x/√2)/2. */
export const normalCdf = (x: number) => 0.5 * erfc(-x / Math.SQRT2);

/** Fractions of a footprint's power centred at s: in the pumping gap (s' < 0), on the element, beyond its far end. */
export function fractions(p: Params, s: number): { gap: number; target: number; beyond: number } {
  const sig = sigmaS(p);
  const gap = normalCdf(-s / sig);
  const beyond = normalCdf(-(p.elementLength - s) / sig);
  return { gap, target: 1 - gap - beyond, beyond };
}

/** The 1-D display grid: nodes s_i = i·L_el/N_s, i = 0…N_s (the zone edges are nodes). */
export function targetGrid(p: Params): Float64Array {
  const n = Math.round(p.targetCells);
  return Float64Array.from({ length: n + 1 }, (_, i) => (p.elementLength * i) / n);
}

/** q(s) = q_peak·exp(−(s − s_k)²/(2σ_s²)) on the grid (MW/m²). */
export function footprint(p: Params, qPeak: number, centre: number, s: ArrayLike<number> = targetGrid(p)): Float64Array {
  const sig = sigmaS(p);
  return Float64Array.from({ length: s.length }, (_, i) => qPeak * Math.exp(-((s[i]! - centre) ** 2) / (2 * sig * sig)));
}

/**
 * The open intervals of s in which a footprint of peak q would put some zone above m × rating: zone [a, b] with
 * q > m·r forbids (a − d, b + d), d = σ_s·√(2·ln(q/(m·r))).
 */
export function forbiddenIntervals(p: Params, q: number, margin: number = p.loopMargin): [number, number][] {
  const sig = sigmaS(p);
  const r = zoneRatings(p);
  const out: [number, number][] = [];
  zoneBounds(p).forEach(([a, b], z) => {
    if (q > margin * r[z]!) {
      const d = sig * Math.sqrt(2 * Math.log(q / (margin * r[z]!)));
      out.push([a - d, b + d]);
    }
  });
  return out;
}

/**
 * The loop's command for one divertor at one step (event.command, the reference policy). s0w: the coils-off strike
 * line at the forecast times (s0w[0] the earliest). Returns the target I_cc (kA, ≤ 0) and whether seeding is needed
 * (the coils at the cap cannot hold this load even now).
 */
export function eventCommand(p: Params, q: number, s0w: ArrayLike<number>, kcc: number): { target: number; seeding: boolean } {
  const cap = p.coilCurrentMax;
  const bad = forbiddenIntervals(p, q);
  if (!bad.length) return { target: 0, seeding: false };
  const raw: number[] = [0, -cap];
  for (const [, h] of bad) for (let i = 0; i < s0w.length; i++) raw.push(-(h - s0w[i]!) / kcc);
  // np.unique(np.clip(...))[::-1]: clipped to [−cap, 0], exact duplicates removed, least negative first.
  const clipped = raw.map((v) => Math.min(0, Math.max(-cap, v))).sort((x, y) => y - x);
  const cands = clipped.filter((v, i) => i === 0 || v !== clipped[i - 1]);
  const unsafeAt = (c: number, i: number) => {
    const s = s0w[i]! - kcc * c;
    return bad.some(([lo, h]) => s > lo + SAFE_TOLERANCE && s < h - SAFE_TOLERANCE);
  };
  for (const c of cands) {
    let ok = true;
    for (let i = 0; i < s0w.length && ok; i++) if (unsafeAt(c, i)) ok = false;
    if (ok) return { target: c, seeding: false };
  }
  for (const c of cands) if (!unsafeAt(c, 0)) return { target: c, seeding: false };
  return { target: -cap, seeding: true };
}

/** q_of_f: the four version-12 plate loads (coils off, full correction, t = 0) at radiated fraction f, cached by f. */
export function platePeaks(model: HeatModel): (f: number) => Float64Array {
  const off = Array<number>(model.nDiverters).fill(0);
  const cache = new Map<number, Float64Array>();
  return (f: number) => {
    let q = cache.get(f);
    if (!q) {
      q = Float64Array.from(model.edge(0, off, f, 'full').qPlate);
      if (cache.size > 64) cache.clear();
      cache.set(f, q);
    }
    return q;
  };
}

/** The event's inputs: the four-divertor model of the artifact as written (never a display copy) and its parameters. */
export interface EventInputs {
  p: Params;
  qOfF: (f: number) => Float64Array;
  model: HeatModel;
}

const inputsCache = new WeakMap<HeatfieldArtifact, EventInputs>();
/** The event's inputs for an artifact (one model per artifact). It must be the artifact as built: four divertors. */
export function eventInputs(art: HeatfieldArtifact): EventInputs {
  let e = inputsCache.get(art);
  if (!e) {
    const model = createModel(art);
    e = { p: paramsOf(art), qOfF: platePeaks(model), model };
    inputsCache.set(art, e);
  }
  return e;
}

// ---- the time grid and the stepper --------------------------------------------------------------------------------
/** Window step indices: n = 0 at t_0, nEnd the last step ≤ t_end; nPre the steps back to the pulse start (t ≥ 0). */
export function eventGrid(p: Params): { t0: number; dt: number; nEnd: number; nPre: number; horizon: number } {
  const t0 = windowStart(p), dt = p.eventStep;
  return {
    t0,
    dt,
    nEnd: Math.floor((eventEnd(p) - t0) / dt + GRID_EPS),
    nPre: Math.floor(t0 / dt + GRID_EPS),
    horizon: Math.round(p.loopHorizon / dt),
  };
}

/** One sampled state of the event: what is in force at step n (before the step's ramp). */
export interface EventSample {
  /** Window step index (0 at t_0; negative before the window, in the limited phase). */
  n: number;
  /** Time in the pulse (s). */
  t: number;
  /** I_tor (kA). */
  itor: number;
  /** Per divertor: I_cc (kA), the strike line s (m), the plate peak q (MW/m²), zone loads (MW/m²), load/rating, gap fraction. */
  icc: number[];
  s: number[];
  q: number[];
  loads: [number, number, number][];
  ratio: [number, number, number][];
  gap: number[];
  /** The radiated fraction f, and whether the loop's last decision (the step before) asked for seeding. */
  f: number;
  seeding: boolean;
  /** Whether the loop is on at this step. */
  loop: boolean;
}

/**
 * The event, one step of Δt_ev at a time: the single stepper behind the headless runs (`runEvent`) and the view
 * (`EventSim`). `loop` false: the target is 0 (the coils ramp back to 0 at the ramp rate; in a coils-off run they are
 * never on) and f relaxes to fRad; true: the reference policy.
 */
export class EventStepper {
  readonly p: Params;
  readonly band: Band;
  readonly grid: ReturnType<typeof eventGrid>;
  /** Window step of the state now. */
  n: number;
  icc: number[];
  f: number;
  loop: boolean;
  private readonly qOfF: (f: number) => Float64Array;
  private readonly qUnseeded: Float64Array;
  /** The coils-off strike line at window steps 0…nEnd (forecasts read it). */
  private readonly sOff: Float64Array;
  private seedingNow = false;

  constructor(inputs: Pick<EventInputs, 'p' | 'qOfF'>, band: Band, opts: { loop: boolean; fromStep?: number }) {
    this.p = inputs.p;
    this.band = band;
    this.qOfF = inputs.qOfF;
    this.grid = eventGrid(this.p);
    this.n = opts.fromStep ?? 0;
    this.icc = Array<number>(EVENT_DIVERTORS).fill(0);
    this.f = this.p.fRad;
    this.loop = opts.loop;
    this.qUnseeded = this.qOfF(this.p.fRad);
    this.sOff = Float64Array.from({ length: this.grid.nEnd + 1 }, (_, i) => strikePosition(this.p, band, toroidalCurrent(this.p, this.time(i))));
  }

  /** Time in the pulse of window step n: t_0 + n·Δt_ev (never accumulated). */
  time(n: number): number {
    return this.grid.t0 + n * this.grid.dt;
  }

  get done(): boolean {
    return this.n > this.grid.nEnd;
  }

  /** Targets and the seeding request for the state now (all zero and false with the loop off). */
  private decide(q: Float64Array): { target: number[]; seeding: boolean } {
    const target = Array<number>(EVENT_DIVERTORS).fill(0);
    let seeding = false;
    if (!this.loop) return { target, seeding };
    const lo = Math.max(this.n, 0);
    const hi = Math.min(this.n + this.grid.horizon, this.grid.nEnd);
    if (lo > hi) return { target, seeding };
    const s0w = this.sOff.subarray(lo, hi + 1);
    for (let k = 0; k < EVENT_DIVERTORS; k++) {
      const c = eventCommand(this.p, q[k]!, s0w, this.band.kcc);
      target[k] = c.target;
      // Seeding (the v12 backup) is decided on the UNSEEDED load: no chatter as f falls back.
      const unseeded = q[k] === this.qUnseeded[k] ? c : eventCommand(this.p, this.qUnseeded[k]!, s0w, this.band.kcc);
      seeding = seeding || unseeded.seeding;
    }
    return { target, seeding };
  }

  /** The state now (what is in force at step n), without stepping. */
  sample(): EventSample {
    const p = this.p;
    const t = this.time(this.n);
    const itor = toroidalCurrent(p, t);
    const q = this.qOfF(this.f);
    const ratings = zoneRatings(p);
    const s = this.icc.map((i) => strikePosition(p, this.band, itor) - this.band.kcc * i);
    const loads = s.map((sk, k) => {
      const z = zonePeaks(p, 1, sk);
      return [z[0] * q[k]!, z[1] * q[k]!, z[2] * q[k]!] as [number, number, number];
    });
    return {
      n: this.n,
      t,
      itor,
      icc: [...this.icc],
      s,
      q: Array.from(q),
      loads,
      ratio: loads.map((l) => l.map((v, z) => v / ratings[z]!) as [number, number, number]),
      gap: s.map((sk) => fractions(p, sk).gap),
      f: this.f,
      seeding: this.seedingNow,
      loop: this.loop,
    };
  }

  /**
   * One step n → n+1: decide on the state at n, then ramp I_cc and relax f (event.run_event). Returns the decision taken
   * at n (the targets and the seeding request, which belong to the sample at n).
   */
  step(): { target: number[]; seeding: boolean } {
    const p = this.p;
    const q = this.qOfF(this.f);
    const decision = this.decide(q);
    const { target, seeding } = decision;
    this.seedingNow = seeding;
    const dI = p.coilRampRate * this.grid.dt;
    const cap = p.coilCurrentMax;
    this.icc = this.icc.map((i, k) => Math.min(cap, Math.max(-cap, i + Math.min(dI, Math.max(-dI, target[k]! - i)))));
    // The Python reference relaxes f only in a loop run (a coils-off run stays at fRad, so this is the same there).
    const r = seeding ? p.fRadMax : p.fRad;
    this.f = this.f + (r - this.f) * (1 - Math.exp(-this.grid.dt / p.tauRad));
    this.n++;
    return decision;
  }
}

// ---- headless runs (event.run_event) --------------------------------------------------------------------------------
export interface EventRun {
  /** Window samples t_0 … t_end. */
  t: Float64Array;
  itor: Float64Array;
  /** [k][n] */
  icc: Float64Array[];
  s: Float64Array[];
  gap: Float64Array[];
  /** [k][n][zone] load/rating. */
  ratio: Float64Array[][];
  f: Float64Array;
  seeding: boolean[];
}

/**
 * One event run. loop false: every I_cc = 0, f = fRad. loop true: the reference policy, from the pulse start when
 * `preramp` (forecasting window times only, so I_cc is pre-set before t_0), else switched on at t_0 with I_cc = 0.
 * Returns the window samples. `observe` is called with every window sample (the view's chart decimates).
 */
export function runEvent(inputs: Pick<EventInputs, 'p' | 'qOfF'>, band: Band, loop: boolean, preramp = true): EventRun {
  const grid = eventGrid(inputs.p);
  const st = new EventStepper(inputs, band, { loop, fromStep: loop && preramp ? -grid.nPre : 0 });
  const N = grid.nEnd + 1;
  const run: EventRun = {
    t: new Float64Array(N),
    itor: new Float64Array(N),
    icc: Array.from({ length: EVENT_DIVERTORS }, () => new Float64Array(N)),
    s: Array.from({ length: EVENT_DIVERTORS }, () => new Float64Array(N)),
    gap: Array.from({ length: EVENT_DIVERTORS }, () => new Float64Array(N)),
    ratio: Array.from({ length: EVENT_DIVERTORS }, () => Array.from({ length: 3 }, () => new Float64Array(N))),
    f: new Float64Array(N),
    seeding: Array<boolean>(N).fill(false),
  };
  while (!st.done) {
    const x = st.n >= 0 ? st.sample() : null;
    // The seeding flag of step n is the request decided at n.
    const { seeding } = st.step();
    if (x) {
      const i = x.n;
      run.t[i] = x.t;
      run.itor[i] = x.itor;
      for (let k = 0; k < EVENT_DIVERTORS; k++) {
        run.icc[k]![i] = x.icc[k]!;
        run.s[k]![i] = x.s[k]!;
        run.gap[k]![i] = x.gap[k]!;
        for (let z = 0; z < 3; z++) run.ratio[k]![z]![i] = x.ratio[k]![z]!;
      }
      run.f[i] = x.f;
      run.seeding[i] = seeding;
    }
  }
  return run;
}

// ---- reports (event.off_report, loop_report, case, corner_summary) ---------------------------------------------------
const zoneDict = (v: ArrayLike<number>): ZoneValues => ({ edge: v[0]!, topEnd: v[1]!, main: v[2]! });

export interface OverSpan {
  firstT: number;
  firstItor: number;
  lastT: number;
  lastItor: number;
  duration: number;
}

/** The steady state at a fixed I_tor (and I_cc): per divertor zone loads, load/rating and the gap fraction. */
export function steadyState(p: Params, band: Band, q: ArrayLike<number>, itor: number, icc = 0) {
  const s = strikePosition(p, band, itor, icc);
  const r = zoneRatings(p);
  const loads = Array.from({ length: EVENT_DIVERTORS }, (_, k) => zonePeaks(p, q[k]!, s));
  return { itor, s, loads, ratio: loads.map((l) => l.map((v, z) => v / r[z]!)), gap: fractions(p, s).gap };
}

/** (a) coils off: the summary rows, the first and last time over rating per divertor and zone, the 43 kA end state. */
export function offReport(p: Params, band: Band, run: EventRun, q: ArrayLike<number>) {
  const N = run.t.length;
  const summary = SUMMARY_CURRENTS.map((itor) => {
    const st = steadyState(p, band, q, itor);
    return { itor, t: timeAtCurrent(p, itor), s: st.s, gapFraction: st.gap, loadRatio: st.ratio.map(zoneDict), load: st.loads.map(zoneDict) };
  });
  const overRating = run.ratio.map((zones) => {
    const out = {} as Record<ZoneId, OverSpan | null>;
    ZONES.forEach(({ id }, z) => {
      const r = zones[z]!;
      let first = -1, last = -1, count = 0;
      for (let i = 0; i < N; i++) if (r[i]! > 1) { if (first < 0) first = i; last = i; count++; }
      out[id] = first < 0 ? null : { firstT: run.t[first]!, firstItor: run.itor[first]!, lastT: run.t[last]!, lastItor: run.itor[last]!, duration: count * p.eventStep };
    });
    return out;
  });
  const maxLoadRatio = run.ratio.map((zones) => zoneDict(zones.map((r) => r.reduce((m, v) => Math.max(m, v), -Infinity))));
  const anyOverRating = maxLoadRatio.some((d) => Object.values(d).some((v) => v > 1));
  const end = steadyState(p, band, q, p.currentInf);
  return {
    summary,
    maxLoadRatio,
    overRating,
    anyOverRating,
    end43: { itor: end.itor, s: end.s, gapFraction: end.gap, loadRatio: end.ratio.map(zoneDict), overRating: end.ratio.some((r) => r.some((v) => v > 1)) },
    runEnd: { t: run.t[N - 1]!, itor: run.itor[N - 1]!, loadRatio: run.ratio.map((zones) => zoneDict(zones.map((r) => r[N - 1]!))), gapFraction: run.gap[0]![N - 1]! },
    gapFraction: { atStart: run.gap[0]![0]!, max: Math.max(...run.gap[0]!), atEnd: run.gap[0]![N - 1]! },
  };
}

/** Time (s) at which some zone of some divertor is over its rating, and the largest load/rating of a run. */
export function overRatingTime(p: Params, run: EventRun): { maxLoadRatio: number; timeOverRating: number } {
  const N = run.t.length;
  let max = -Infinity, over = 0;
  for (let i = 0; i < N; i++) {
    let any = false;
    for (const zones of run.ratio) for (const r of zones) {
      max = Math.max(max, r[i]!);
      if (r[i]! > 1) any = true;
    }
    if (any) over++;
  }
  return { maxLoadRatio: max, timeOverRating: over * p.eventStep };
}

/** (b) with the loop: max load/rating, the I_cc used, time at the cap, seeding, release, the gap fraction. */
export function loopReport(p: Params, run: EventRun) {
  const N = run.t.length;
  const cap = p.coilCurrentMax, dt = p.eventStep;
  const perDivertor = run.icc.map((i, k) => {
    let lastOn = -1, atCap = 0;
    for (let n = 0; n < N; n++) {
      if (i[n]! < 0) lastOn = n;
      if (Math.abs(i[n]!) >= cap - CAP_TOLERANCE) atCap++;
    }
    return {
      maxLoadRatio: zoneDict(run.ratio[k]!.map((r) => r.reduce((m, v) => Math.max(m, v), -Infinity))),
      iccMin: Math.min(...i),
      iccAtStart: i[0]!,
      iccAtEnd: i[N - 1]!,
      timeAtCap: atCap * dt,
      releasedAt: lastOn >= 0 && lastOn + 1 < N ? run.t[lastOn + 1]! : null,
    };
  });
  const { maxLoadRatio, timeOverRating } = overRatingTime(p, run);
  const seeded = run.seeding.filter(Boolean).length;
  return {
    perDivertor,
    maxLoadRatio,
    withinRating: !(maxLoadRatio > 1),
    timeOverRating,
    iccMin: Math.min(...perDivertor.map((d) => d.iccMin)),
    timeAtCap: Math.max(...perDivertor.map((d) => d.timeAtCap)),
    seedingUsed: seeded > 0,
    timeSeeded: seeded * dt,
    gapFraction: { atStart: Math.max(...run.gap.map((g) => g[0]!)), max: Math.max(...run.gap.map((g) => Math.max(...g))) },
  };
}

/** (a) and (b) at one band point, plus the entry without the pre-ramp (event.case). */
export function eventCase(inputs: Pick<EventInputs, 'p' | 'qOfF'>, band: Band) {
  const { p } = inputs;
  const q0 = inputs.qOfF(p.fRad);
  const offRun = runEvent(inputs, band, false);
  const loopRun = runEvent(inputs, band, true);
  const entryRun = runEvent(inputs, band, true, false);
  const off = offReport(p, band, offRun, q0);
  const loop = loopReport(p, loopRun);
  return {
    band,
    startS: offRun.s[0]![0]!,
    coilsOff: off,
    loop,
    entryWithoutPreramp: overRatingTime(p, entryRun),
    // D-057 (event.computed): "pass" means the event could be computed; an overload is reported, never required.
    pass: computed(offRun, loopRun, entryRun),
    runs: { off: offRun, loop: loopRun },
  };
}

/** event.computed: every run's time, current, strike line, coil current, gap fraction and zone load/rating is finite. */
export function computed(...runs: EventRun[]): boolean {
  const fin = (a: ArrayLike<number>) => Array.prototype.every.call(a, Number.isFinite) as boolean;
  return runs.every((r) => fin(r.t) && fin(r.itor) && [...r.icc, ...r.s, ...r.gap, ...r.ratio.flat()].every(fin));
}

/** A corner's summary (event.corner_summary), without the failure wording (the build's is shown). */
export function cornerSummary(c: ReturnType<typeof eventCase>) {
  const first = c.coilsOff.overRating.map((o) => o.edge?.firstItor ?? null).filter((v): v is number => v !== null);
  return {
    band: c.band,
    startS: c.startS,
    coilsOffOverRating: c.coilsOff.anyOverRating,
    edgeFirstOverItor: first.length ? Math.min(...first) : null,
    end43OverRating: c.coilsOff.end43.overRating,
    coilsOffMaxLoadRatio: Math.max(...c.coilsOff.maxLoadRatio.map((d) => Math.max(d.edge, d.topEnd, d.main))),
    loopMaxLoadRatio: c.loop.maxLoadRatio,
    loopWithinRating: c.loop.withinRating,
    loopTimeOverRating: c.loop.timeOverRating,
    iccMin: c.loop.iccMin,
    timeAtCap: c.loop.timeAtCap,
    seedingUsed: c.loop.seedingUsed,
    pass: c.pass,
  };
}

/** The coils-off state as Hölbe/Lore state it (event.overload_state). */
export function overloadState(p: Params, band: Band, q: ArrayLike<number>): string {
  const over = FIXTURE_CURRENTS.map((i) => steadyState(p, band, q, i).ratio.some((r) => r[0]! > 1));
  const first = over.every(Boolean) ? 'overloaded at 22–32 kA' : !over.some(Boolean) ? 'not overloaded at 22–32 kA' : 'partly overloaded at 22–32 kA';
  const end = steadyState(p, band, q, p.currentInf);
  return `${first}, ${end.ratio.some((r) => r.some((v) => v > 1)) ? 'overloaded at 43 kA' : 'acceptable at 43 kA'}`;
}

/** The computed side of the event fixtures, by id (event.event_fixtures), in cm or as the state string. */
export function eventFixtureValues(p: Params, q: ArrayLike<number>): Record<string, number | string> {
  const band = midpointBand(p);
  const shift = (dI: number) => 100 * (strikePosition(p, band, p.currentInf) - strikePosition(p, band, p.currentInf - dI));
  return {
    'holbe-lore-edge-overload': overloadState(p, band, q),
    'lore-shift-5kA': shift(5),
    'lore-shift-transform': shift(13.5),
    'sleczka-peak-to-peak': 100 * (strikePosition(p, band, p.currentInf, -0.6) - strikePosition(p, band, p.currentInf, 0.6)),
  };
}
