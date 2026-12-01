// Power moved between divertors (D-039; version 10, D-051). Display-only arithmetic on the model's own power shares: no
// new physics, no new parameters. Heat never jumps from one plate to another: the error field (and, with η > 0, a coil)
// changes where the scrape-off-layer power lands, so the power one divertor sheds is taken up by the others through the
// plasma edge. The coils' AC sweep has η = 0 (D-045) and moves no power on average.
import type { Coils, HeatModel, Params } from './model';
import { DEFAULT_CORRECTION, type Correction } from './types';

export interface PowerTransfer {
  /** Each divertor's power share now (MW): the model's P_k at t_n with the applied coils and the correction in force. */
  shares: Float64Array;
  /**
   * The symmetric split (MW): every coil off and full error-field correction (every e_k = 1) at the same t_n and f, the
   * split the heating alone gives.
   */
  base: Float64Array;
  /** shares − base (MW); sums to zero (power is moved, not made). */
  delta: Float64Array;
  /** flows[k·n + j]: MW moved from divertor k to divertor j (≥ 0; only from a loser to a gainer). */
  flows: Float64Array;
  /** Total power moved (MW): the sum of the losses, equal to the sum of the gains. */
  moved: number;
}

/**
 * Who sends power to whom, against the symmetric split. The shares are P_k = P·u_k e_k f_k Σu/Σ(u e f) with
 * f_k = 1 − η c_k (MODEL.md v6) and e_k the error-field weight (v10): a divertor whose weight drops sheds power, and it
 * is renormalised over every divertor in proportion to its weight. This attributes each loser's shed power to the gainers
 * in proportion to their gains, flows[k→j] = L_k·G_j / ΣG. That is exact for one loser; with several it is a
 * proportional attribution, one of many that move the same total; every row sums to the loser's loss and every column to
 * the gainer's gain. Both splits use the same radiated fraction f (the state's f_n; undefined: fRad), so seeding never
 * reads as a transfer. The power goes through the plasma edge, never from plate to plate.
 */
export function powerTransfer(model: HeatModel, n: number, coils: Coils, f?: number, correction: Correction = DEFAULT_CORRECTION): PowerTransfer {
  const nDiv = model.nDiverters;
  const shares = Float64Array.from(model.edge(n, coils, f, correction).shares);
  const base = Float64Array.from(model.edge(n, new Array<number>(nDiv).fill(0), f, 'full').shares);
  const delta = Float64Array.from(shares, (s, k) => s - base[k]!);
  let gain = 0;
  for (const d of delta) if (d > 0) gain += d;
  const flows = new Float64Array(nDiv * nDiv);
  if (gain > 0)
    for (let k = 0; k < nDiv; k++) {
      if (!(delta[k]! < 0)) continue;
      for (let j = 0; j < nDiv; j++) if (delta[j]! > 0) flows[k * nDiv + j] = (-delta[k]! * delta[j]!) / gain;
    }
  return { shares, base, delta, flows, moved: gain };
}

/** The flows above `minMW`, largest first, as [from, to, MW]. */
export function largestFlows(t: PowerTransfer, minMW = 0): [number, number, number][] {
  const n = t.shares.length;
  const out: [number, number, number][] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) if (t.flows[k * n + j]! > minMW) out.push([k, j, t.flows[k * n + j]!]);
  return out.sort((a, b) => b[2] - a[2]);
}

/** A divertor's target regime (version 11, D-052): no power, attached, attached but near detachment, or detached. */
export type TargetRegime = 'none' | 'attached' | 'near' | 'detached';

/**
 * Each divertor's regime from one edge solution: "detached" past the closure's fold (T_t held at T* = E_ion/γ, the
 * upstream density is the output); "near" attached with T_t below parameters.tTargetMin (8 eV), where the momentum and
 * volume losses the reduced closure omits start to matter; "attached" otherwise; "none" while it takes no more than
 * `minMW` (no plasma to judge).
 */
export function targetRegimes(edge: { shares: ArrayLike<number>; Tt: ArrayLike<number>; detached: readonly boolean[] }, params: Pick<Params, 'tTargetMin'>, minMW = 0): TargetRegime[] {
  return Array.from(edge.Tt, (tt, k) =>
    !(edge.shares[k]! > minMW) ? 'none' : edge.detached[k] ? 'detached' : tt < params.tTargetMin ? 'near' : 'attached');
}

/** Phases of one sweep period sampled (8: every 45° of the 5 Hz sweep). */
const SWEEP_SAMPLES = 8;

/**
 * Each divertor's regime over one coil-sweep period (MODEL.md: the build judges "at the coldest point of the sweep"), so
 * a marker does not strobe with the sweep: detached if the closure is past its fold at any sampled phase, near if it stays
 * attached but its coldest T_t is below tTargetMin. The period is the last one before step n (from step 0, the first
 * after it), sampled at SWEEP_SAMPLES phases; with every coil off there is no sweep and this is the regime now. Also
 * returns the coldest T_t and the lowest upstream density the closure gives over the period (n_u,out, m⁻³).
 */
export function sweepRegimes(model: HeatModel, n: number, coils: Coils, f: number | undefined, correction: Correction, minMW = 0) {
  const p = model.params;
  const period = Math.max(1, Math.round(1 / (p.sweepFrequency * p.dt)));
  const step = Math.max(1, Math.round(period / SWEEP_SAMPLES));
  const now = model.edge(n, coils, f, correction);
  const coldest = Float64Array.from(now.Tt);
  const nUpOut = Float64Array.from(now.nUpOut);
  const detached = [...now.detached];
  if (coils.some((c) => c !== 0)) {
    for (let j = 1; j < SWEEP_SAMPLES; j++) {
      const m = n >= period ? n - j * step : n + j * step;
      const e = model.edge(m, coils, f, correction);
      for (let k = 0; k < coldest.length; k++) {
        coldest[k] = Math.min(coldest[k]!, e.Tt[k]!);
        if (e.Gamma[k]! > 0) nUpOut[k] = Math.min(nUpOut[k]!, e.nUpOut[k]!);
        detached[k] = detached[k]! || e.detached[k]!;
      }
    }
  }
  return { coldest, nUpOut, regimes: targetRegimes({ shares: now.shares, Tt: coldest, detached }, p, minMW) };
}
