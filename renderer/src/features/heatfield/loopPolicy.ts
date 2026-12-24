// The control loop's decision, as one pure function of a snapshot of the running model. The React component, the
// forecast worker and the headless run all call it, so they cannot disagree.
//
// What it does, every decision (the cadence is the caller's; since D-066 only the tests run it):
//  1. Forecast the tiles ahead with the controls the model has NOW (each coil in its present state, the cross-fade
//     in progress, the seeding target in force and the radiated fraction f where it is now, following its lag) --
//     not with every coil off. A diverter that is cool only because its coil is on (or the edge radiates) therefore
//     stays cool in the forecast, and its coil is not switched off.
//     The guard look-ahead is the decision interval PLUS the coil response time PLUS `guardSlackS`: a coil commanded
//     now is fully in only `responseSteps` later, and the next decision may come up to one frame after the horizon.
//     A crossing seen only inside the plain horizon could no longer be prevented (review 2026-11-24, finding 1).
//     Peaks are sampled every FORECAST_SAMPLE steps of a forecast (and at its end), not every step.
//  2. (a) If any diverter is predicted above the tile limit, every coil is switched on and stays on. Coils that are
//     already on in a hot diverter are never touched. This is yielded as soon as it is known, before the guard
//     forecast ends, so a caller running the decision over several frames can switch the coils on at once.
//     (b) If the guard forecast with EVERY coil on (the forecast of step 1 when they are all on already, else a second
//     guard forecast with them commanded now) is still over the limit, the seeding target is raised, in one step, to
//     fRadMax (D-047): impurity seeding makes the edge radiate. It is yielded as early as the coils are. One step,
//     not graded: the guard look-ahead (~0.65 s) is ~7 τ_rad, so the lag already gives the physical response; a graded
//     staircase would add a decision interval (0.25 s) per grade on top of τ_rad, a second lag the model must not
//     have (τ_rad already stands for W7-X's own closed radiated-power loop, which this supervisory loop only gives a
//     setpoint). fRadMax is D-047's ceiling, not a tuned setpoint (since version 12, D-053, every divertor is detached already at
//     the intrinsic fRad, so 0.6 has no physical basis: an open owner decision), and the stored-energy cost of seeding
//     that a graded setpoint would trade against is not modelled. Two levels (fRad or fRadMax) also keep the
//     hysteresis below simple: it cannot chatter between grades.
//  3. Release, in order, one control per decision, after the same minimum on-time and with the same hysteresis:
//     (a) seeding first: only if every tile stays below the release temperature over the guard forecast and a longer look-ahead with the
//     seeding target back at fRad (f decaying with its lag, the coils as they are) keeps EVERY tile below it. While
//     seeding is on, no coil is released.
//     (b) then the coils, as before: a coil that is on goes off only if a longer look-ahead with it off keeps EVERY
//     tile below the release temperature (hysteresis: on above the limit, off below ~1000 deg C). Release is
//     all-or-nothing by design: one diverter still between the release temperature and the limit keeps every
//     ready coil on.
//     Probing costs a few seconds of model time, so it is not repeated more often than `probeRetryS`, and a request
//     may forbid it (`allowProbe: false`) for a quick guard-only decision.
// The controls are the coils (each sweeps its strike line; with η > 0 it also shifts part of its divertor's power to
// the others, D-035) and the seeding target (the radiated fraction, D-047). Nothing pipes heat directly from one target
// to another (D-031). The error-field correction (version 10, D-051) is NOT a control: it is a per-discharge DC setting,
// so the loop never changes it, but every forecast runs with the correction in force (request.correction).
import { controlRamp, type AppliedControls, type RampSpec } from './controlRamp';
import type { HeatModel, ModelState } from './model';
import type { Simulation } from './sim';
import { DEFAULT_CORRECTION, type Correction } from './types';

export interface LoopConfig {
  /** A control may be released only if every tile stays this far below the limit (deg C) in the release look-ahead. */
  releaseMarginC: number;
  /** A coil or the seeding, once on, stays on at least this long (s of model time). */
  minOnS: number;
  /** Length of the look-ahead that decides whether a control may be released (s). */
  releaseHorizonS: number;
  /** Shortest interval between release look-aheads (s). */
  probeRetryS: number;
  /** Extra guard look-ahead beyond horizon + coil response, for a decision that lands a frame late (s). */
  guardSlackS: number;
}

export const DEFAULT_LOOP_CONFIG: LoopConfig = {
  releaseMarginC: 200, // release below 1000 deg C for the 1200 deg C tile limit
  minOnS: 5,
  releaseHorizonS: 3,
  probeRetryS: 5,
  guardSlackS: 0.05,
};

/** What the loop remembers between decisions: when each control was switched on, and when it may next try a release. */
export interface LoopMemory {
  /** Solver step at which coil k was switched on, or -1 while it is off. */
  onSince: number[];
  /** Solver step at which the seeding target was raised above fRad, or -1 while there is no seeding. */
  seededSince: number;
  /** No release look-ahead before this step. */
  nextProbe: number;
}

/** Everything a decision reads: plain data, so it can be posted to a worker (the state carries f, the target its seeding). */
export interface LoopRequest {
  state: ModelState;
  applied: AppliedControls;
  target: AppliedControls;
  ramp?: RampSpec;
  responseSteps: number;
  horizonSteps: number;
  memory: LoopMemory;
  config: LoopConfig;
  /** false: never run a release look-ahead in this decision (a quick guard check). Default true. */
  allowProbe?: boolean;
  /** The error-field correction in force (version 10), held over every forecast; the loop never changes it. Default "full". */
  correction?: Correction;
}

export interface LoopOutcome {
  coils: number[];
  /** The seeding target to command: fRad (no seeding) or fRadMax. */
  seeding: number;
  /**
   * Peak tile temperature of each diverter over the guard look-ahead with the controls the model had when asked
   * (deg C), sampled every FORECAST_SAMPLE steps.
   */
  peakTileC: number[];
  nextProbe: number;
  /** Whether a release look-ahead was run (it is the costly part of a decision). */
  probed: boolean;
  /** Set on an outcome yielded before the decision ended (an escalation): safe to apply, not the decision itself. */
  provisional?: true;
}

/** Peaks are noted every this many forecast steps. Fixed, so the decision does not depend on how work is chunked. */
export const FORECAST_SAMPLE = 50;
/** Default steps advanced between yields; the work between two yields is what a frame-paced caller budgets. */
export const FORECAST_CHUNK = 50;

/**
 * What a decision yields while it runs: the forecast steps it has advanced so far (a number, for a caller that budgets
 * real work), or a provisional outcome to apply now.
 */
export type LoopProgress = LoopOutcome | number;

interface Plan {
  coils: readonly number[];
  ramp?: (step: number) => AppliedControls;
  /** The seeding target held over the forecast (a step target: the model's lag is the response). */
  seeding: number;
  /** The error-field correction held over the forecast (version 10). */
  correction: Correction;
}

/** Per-diverter peak tile temperature over a forecast, the starting state included. */
interface Forecast {
  max: number[];
}

interface Work {
  /** Forecast steps advanced so far in this decision. */
  steps: number;
}

/**
 * `onSample` is called with the peaks so far at every sample; an outcome it returns is yielded at once (the early
 * escalation: a crossing near the start of the look-ahead must not wait for the whole forecast to be computed).
 */
function* forecastMax(model: HeatModel, from: ModelState, plan: Plan, steps: number, chunk: number, work: Work,
  onSample?: (peaks: readonly number[]) => LoopOutcome | undefined): Generator<LoopProgress, Forecast> {
  const { nDiverters: nDiv, nTheta } = model;
  const peaks = Array<number>(nDiv).fill(-Infinity);
  const note = (st: ModelState, into: number[]) => {
    for (let k = 0; k < nDiv; k++) {
      for (let i = 0; i < nTheta; i++) into[k] = Math.max(into[k]!, st.tiles[k * nTheta + i]!);
    }
  };
  let st = from;
  note(st, peaks);
  for (let done = 0; done < steps;) {
    // Never cross a sample boundary inside one piece: the peaks are the same however the work is chunked.
    const toSample = FORECAST_SAMPLE - (done % FORECAST_SAMPLE);
    const piece = Math.min(chunk, toSample, steps - done);
    st = model.advance(st, plan.coils, piece, plan.ramp, plan.seeding, plan.correction);
    done += piece;
    work.steps += piece;
    if (done % FORECAST_SAMPLE === 0 || done === steps) {
      note(st, peaks);
      const early = onSample?.(peaks);
      if (early) yield early;
    }
    if (done < steps) yield work.steps;
  }
  return { max: peaks };
}

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Steps the guard forecast looks ahead: the decision interval, the coil response, and a frame of slack. */
export function guardSteps(model: HeatModel, req: Pick<LoopRequest, 'horizonSteps' | 'responseSteps' | 'config'>): number {
  return req.horizonSteps + req.responseSteps + Math.max(0, Math.round(req.config.guardSlackS / model.params.dt));
}

/**
 * The decision. A generator so a caller can spread the forecasting over frames (`chunk` steps of model work between
 * yields); run it out with `decideLoop`. A yielded number is progress (forecast steps so far). A yielded outcome is
 * provisional and safe to apply at once: an escalation (every coil on, then seeding at fRadMax), at the first sample
 * of a guard forecast that is over the limit. The returned outcome is final.
 */
export function* decideSteps(model: HeatModel, req: LoopRequest, chunk = FORECAST_CHUNK): Generator<LoopProgress, LoopOutcome> {
  const { state, target, memory, config } = req;
  const { dt, tileLimit: limit, fRad, fRadMax } = model.params;
  const releaseC = limit - config.releaseMarginC;
  const secondsToSteps = (s: number) => Math.max(1, Math.round(s / dt));
  const horizonSteps = guardSteps(model, req);
  const step = Math.max(1, Math.round(chunk));
  const seedNow = model.seedingTarget(target.seeding);
  const correction = req.correction ?? target.correction ?? DEFAULT_CORRECTION;

  const keep: Plan = req.ramp
    ? { coils: target.coils, ramp: controlRamp(req.ramp.start, req.ramp.end, req.ramp.first, req.ramp.steps), seeding: seedNow, correction }
    : { coils: target.coils, seeding: seedNow, correction };
  // "Command these coils now": cross-fade from what is applied now, as Simulation.setCoils would.
  const command = (coils: readonly number[], seeding = seedNow): Plan =>
    req.responseSteps > 0
      ? { coils, ramp: controlRamp(req.applied, { coils }, state.n, req.responseSteps), seeding, correction }
      : { coils, seeding, correction };

  const work: Work = { steps: 0 };
  const allOn = target.coils.map(() => 1);
  const coilsAllOn = same(allOn, target.coils);
  // What is in force or already yielded: an escalation is yielded once, the moment a guard sample is over the limit.
  let shown = { coils: target.coils.map(Number), seeding: seedNow };
  const escalate = (coils: readonly number[], seeding: number) => (sampled: readonly number[]): LoopOutcome | undefined => {
    if (!sampled.some((p) => p > limit)) return undefined;
    if (same(coils, shown.coils) && seeding <= shown.seeding) return undefined; // nothing new to switch on
    shown = { coils: [...coils], seeding: Math.max(seeding, shown.seeding) };
    return { coils: [...shown.coils], seeding: shown.seeding, peakTileC: [...sampled], nextProbe: memory.nextProbe, probed: false, provisional: true };
  };

  // 1. Forecast with the controls in force. When every coil is on already, this is the every-coil-on forecast of 2b.
  const base = yield* forecastMax(model, state, keep, horizonSteps, step, work, escalate(allOn, coilsAllOn ? fRadMax : seedNow));
  const peaks = base.max;
  const anyHot = peaks.some((p) => p > limit);
  const coils = target.coils.map(Number);
  let seeding = seedNow;
  let nextProbe = memory.nextProbe;
  let probed = false;

  if (anyHot) {
    // 2a. Every coil on while any diverter is predicted hot (already yielded provisionally).
    coils.fill(1);
    // 2b. Still hot with every coil on: seeding at fRadMax.
    if (seedNow < fRadMax) {
      let onHot = true;
      if (!coilsAllOn) {
        const on = yield* forecastMax(model, state, command(allOn), horizonSteps, step, work, escalate(allOn, fRadMax));
        onHot = on.max.some((p) => p > limit);
      }
      if (onHot) seeding = fRadMax;
    }
  } else if (req.allowProbe !== false && state.n >= memory.nextProbe) {
    const minOn = secondsToSteps(config.minOnS);
    if (seedNow > fRad) {
      // 3a. Seeding is released first, and while it is on no coil is.
      const ready = memory.seededSince >= 0 && state.n - memory.seededSince >= minOn && peaks.every((p) => p < releaseC);
      if (ready) {
        const result = yield* forecastMax(model, state, { ...keep, seeding: fRad }, secondsToSteps(config.releaseHorizonS), step, work);
        probed = true;
        if (result.max.every((p) => p < releaseC)) seeding = fRad;
        else nextProbe = state.n + secondsToSteps(config.probeRetryS);
      }
    } else {
      // 3b. Which coils have been on long enough, and are cool, so that they may go off?
      const ready = coils.map((on, k) => on === 1 && memory.onSince[k]! >= 0 && state.n - memory.onSince[k]! >= minOn && peaks[k]! < releaseC);
      if (ready.some(Boolean)) {
        const candidate = coils.map((on, k) => (ready[k] ? 0 : on));
        const result = yield* forecastMax(model, state, command(candidate), secondsToSteps(config.releaseHorizonS), step, work);
        probed = true;
        if (result.max.every((p) => p < releaseC)) {
          candidate.forEach((on, k) => { coils[k] = on; });
        } else {
          nextProbe = state.n + secondsToSteps(config.probeRetryS);
        }
      }
    }
  }
  return { coils, seeding, peakTileC: peaks, nextProbe, probed };
}

/** Run a decision to the end in one go (worker, synchronous fallback, headless runs). */
export function decideLoop(model: HeatModel, req: LoopRequest): LoopOutcome {
  const run = decideSteps(model, req);
  for (;;) {
    const r = run.next();
    if (r.done) return r.value;
  }
}

/** Per-simulation bookkeeping around `decideSteps`: builds requests from the live model and applies outcomes. */
export class LoopController {
  memory: LoopMemory;
  constructor(
    readonly sim: Simulation,
    readonly horizonS: number,
    readonly config: LoopConfig = DEFAULT_LOOP_CONFIG,
  ) {
    this.memory = this.fresh();
  }

  /** Forget everything: a control already on counts as switched on now, so a minimum on-time starts counting. */
  fresh(): LoopMemory {
    const n = this.sim.state.n;
    return { onSince: this.sim.commandedCoils.map((on) => (on ? n : -1)), seededSince: this.sim.seeded ? n : -1, nextProbe: n };
  }

  reset(): void {
    this.memory = this.fresh();
  }

  get horizonSteps(): number {
    return Math.max(1, Math.round(this.horizonS / this.sim.model.params.dt));
  }

  request(allowProbe = true): LoopRequest {
    const { sim } = this;
    // Controls may have been switched by hand since the last decision: one found on counts as on from now.
    sim.commandedCoils.forEach((on, k) => {
      if (!on) this.memory.onSince[k] = -1;
      else if (this.memory.onSince[k]! < 0) this.memory.onSince[k] = sim.state.n;
    });
    if (!sim.seeded) this.memory.seededSince = -1;
    else if (this.memory.seededSince < 0) this.memory.seededSince = sim.state.n;
    return {
      state: sim.state,
      applied: sim.appliedControls,
      target: sim.commandedControls,
      ramp: sim.ongoingRamp,
      responseSteps: sim.responseSteps,
      horizonSteps: this.horizonSteps,
      memory: this.memory,
      config: this.config,
      allowProbe,
      correction: sim.correction,
    };
  }

  /** Decide synchronously from the model as it is now. */
  decide(): LoopOutcome {
    return decideLoop(this.sim.model, this.request());
  }

  /** Command the outcome and remember it. Returns how many controls changed state (each coil, and the seeding). */
  apply(outcome: LoopOutcome): number {
    const { sim, memory } = this;
    const before = sim.commandedCoils;
    let flips = 0;
    outcome.coils.forEach((on, k) => {
      if (Boolean(on) !== Boolean(before[k])) flips++;
      memory.onSince[k] = on ? (before[k] && memory.onSince[k]! >= 0 ? memory.onSince[k]! : sim.state.n) : -1;
    });
    const seeding = sim.model.seedingTarget(outcome.seeding);
    const seeded = seeding > sim.model.params.fRad;
    if (seeding !== sim.seeding) flips++;
    memory.seededSince = seeded ? (sim.seeded && memory.seededSince >= 0 ? memory.seededSince : sim.state.n) : -1;
    memory.nextProbe = Math.max(memory.nextProbe, outcome.nextProbe);
    if (flips) {
      sim.setCoils(outcome.coils);
      sim.setSeeding(seeding);
    }
    return flips;
  }
}
