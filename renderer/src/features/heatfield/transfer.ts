// Power moved between divertors (D-039; version 10, D-051). Display-only arithmetic on the model's own power shares: no
// new physics, no new parameters. Heat never jumps from one plate to another: the error field (and, with η > 0, a coil)
// changes where the scrape-off-layer power lands, so the power one divertor sheds is taken up by the others through the
// plasma edge. The coils' AC sweep has η = 0 (D-045) and moves no power on average.
import type { Coils, EdgeSolution, HeatModel, Params } from './model';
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

/**
 * Divertors outside the attached two-point model (MODEL.md version 10, D-051): those that take power (more than
 * `minMW`) with a target temperature T_t below parameters.tTargetMin. Their numbers are shown as computed (never clamped)
 * but are not valid there: below ~10 eV volume losses and detachment dominate, which the model leaves out.
 */
export function outsideAttached(edge: Pick<EdgeSolution, 'shares' | 'Tt'>, params: Pick<Params, 'tTargetMin'>, minMW = 0): boolean[] {
  return Array.from(edge.Tt, (tt, k) => edge.shares[k]! > minMW && tt < params.tTargetMin);
}

/** Phases of one sweep period sampled for the coldest target temperature (8: every 45° of the 5 Hz sweep). */
const SWEEP_SAMPLES = 8;

/**
 * The coldest two-point target temperature of every divertor over one coil-sweep period (MODEL.md version 10: the
 * attached validity is judged "at the coldest point of the sweep", as the build reports it), with the coils, f and
 * correction given, and which divertors are then outside the attached model. The period is the last one before step n
 * (from step 0 on, the first one after it), sampled at SWEEP_SAMPLES phases; with every coil off there is no sweep and
 * this is the target temperature now. A divertor counts only while it takes power (more than `minMW` at step n).
 */
export function sweepOutside(model: HeatModel, n: number, coils: Coils, f: number | undefined, correction: Correction, minMW = 0) {
  const p = model.params;
  const period = Math.max(1, Math.round(1 / (p.sweepFrequency * p.dt)));
  const step = Math.max(1, Math.round(period / SWEEP_SAMPLES));
  const now = model.edge(n, coils, f, correction);
  const coldest = Float64Array.from(now.Tt);
  if (coils.some((c) => c !== 0)) {
    for (let j = 1; j < SWEEP_SAMPLES; j++) {
      const m = n >= period ? n - j * step : n + j * step;
      const tt = model.edge(m, coils, f, correction).Tt;
      for (let k = 0; k < coldest.length; k++) coldest[k] = Math.min(coldest[k]!, tt[k]!);
    }
  }
  return { coldest, outside: outsideAttached({ shares: now.shares, Tt: coldest }, p, minMW) };
}
