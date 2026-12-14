// D-059: W7-X's weak spot in the W7-X view, the middle target TM5h. A renderer-only layer (no model, contract or artifact
// change): each modelled divertor's TM5h is loaded as one W7-X divertor unit carrying that divertor's relative share of
// the machine's convective power, scaled from the EMC3-Lite load of Naujoks et al. 2026, Fig. 5, and its steady
// temperature follows from the two sourced specifications (650 °C limit reached at the < 1 MW/m² rating).
//
// Source throughout: Naujoks et al., Contrib. Plasma Phys. 2026, e70122 (doi:10.1002/ctpp.70122).
import { paramsOf } from '../heatfield/model';
import type { Correction, HeatfieldArtifact } from '../heatfield/types';
import { meanPowerModel, type HeatingChoice } from './heatedEdge';

/** TM5h's temperature limit (°C): Naujoks et al. 2026, l.137 ("650 °C"). */
export const TM5H_LIMIT_C = 650;
/** TM5h's heat-load capability (MW/m²): "less than 1 MW/m2", Naujoks et al. 2026, l.137 (limited cooling). An upper bound. */
export const TM5H_RATING_MW_M2 = 1;
/**
 * TM5h's maximum load in the EMC3-Lite calculation (MW/m²): Naujoks et al. 2026, Fig. 5 (standard configuration,
 * β = 2 %, I_tor = 0, 10 MW heating, one of the 10 divertor units, current geometry). Printed to whole MW/m², so 3.0 is
 * read as 2.5–3.5 (TM5H_EMC3_PEAK_RANGE_MW_M2).
 */
export const TM5H_EMC3_PEAK_MW_M2 = 3.0;
/** The reading range of the printed 3.0 MW/m² (Naujoks et al. 2026, Fig. 5: whole MW/m²). */
export const TM5H_EMC3_PEAK_RANGE_MW_M2 = [2.5, 3.5] as const;
/**
 * The power of each component in the Fig. 5 divertor unit (kW), as listed in Naujoks et al. 2026, Fig. 5 (EMC3-Lite,
 * standard configuration EIM000+2520, 10 MW heating, one of the 10 units). middleTarget.test.ts sums them.
 */
export const TM5H_EMC3_COMPONENTS_KW = {
  TM2h: 174.72, TM2v: 168.64, TM3h: 165.26, TM4h: 153.31, TM1v: 108.39, TM1h: 95.89, TM3v: 64.09, TM5h: 22.54,
  TM6h: 17.21, TM7h: 13.85, BM9v: 6.65, 'BM5-8h': 5.52, 'BM1-4h': 1.57,
} as const;
/**
 * The power of the Fig. 5 divertor unit (kW): the sum of its listed modules, 997.64 kW. The unit's nominal power is
 * 10 MW / 10 = 1 MW (EMC3-Lite has no radiation); the listed sum is 0.24 % lower. The load is normalised by the listed
 * sum (the power the figure's loads belong to).
 */
export const TM5H_EMC3_UNIT_KW = 997.64;
/** TM5H_EMC3_UNIT_KW in MW at the precision D-059 uses (0.9976 MW, the listed modules' sum). */
export const TM5H_EMC3_UNIT_MW = 0.9976;
/** TM5h's own power in that unit (kW), Naujoks et al. 2026, Fig. 5: documentation only (the load uses the max. load). */
export const TM5H_EMC3_TM5H_KW = 22.54;
/** W7-X's divertor units (Naujoks et al. 2026, Fig. 5: "one of the 10 divertor units", load symmetry assumed). */
export const W7X_DIVERTOR_UNITS = 10;
/** Radiation begins to creep into the confined region above f_rad ≈ 0.6 (Naujoks et al. 2026, l.32). */
export const NAUJOKS_FRAD_CREEP = 0.6;
/** Components reach their limits at "about 4–5 MW" of ECRH (Naujoks et al. 2026). */
export const NAUJOKS_ONSET_ECRH_MW = [4, 5] as const;

/**
 * D-059: the lever table as the view prints it (whole °C; onsets 0.1 MW), claimed here and recomputed by
 * middleTarget.test.ts (G12), which fails if they differ at this precision. Measured 2026-12-14 (meanPowerModel, every
 * coil off): W7-X today (7.7 MW) none 1364.8 / 792.7, trim 1375.2 / 798.7, full 1041.9 / 608.2 °C (f_rad 0.3 / 0.6), full +
 * seeded over 2.5–3.5 MW/m² 511.9–704.6 °C; Full heating (17 MW) none 2976.9 / 1714.0, trim 3000.0 / 1727.1, full 2264.1 /
 * 1306.6, band 1093.8–1519.4 °C. Onsets (identical in both scenarios: q_5 is linear in P_heat and ignores the closure):
 * none 3.577, trim 3.549, full 4.718, mean unit 4.750 MW. Trim coils only raise the hottest TM5h slightly (the hot spot
 * moves from D2 to D4).
 */
export const TM5H_LEVERS_C = {
  today: { none: [1365, 793], trim: [1375, 799], full: [1042, 608], fullSeededBand: [512, 705] },
  full: { none: [2977, 1714], trim: [3000, 1727], full: [2264, 1307], fullSeededBand: [1094, 1519] },
} as const;
export const TM5H_ONSET_MW = { none: 3.6, trim: 3.5, full: 4.7, meanUnit: 4.8 } as const;

/**
 * R_5 = (TM5H_LIMIT_C − T_cool)/TM5H_RATING_MW_M2 (°C per MW/m²): the limit is reached at the rated load. With
 * T_cool = 30 °C, 620 °C per MW/m², i.e. 6.2e-4 m²K/W. The capability is "less than" 1 MW/m², so this is a lower bound.
 */
export function middleTargetResistance(Tcool: number): number {
  return (TM5H_LIMIT_C - Tcool) / TM5H_RATING_MW_M2;
}

/**
 * Each modelled divertor's TM5h load q_5,k (MW/m²) from the divertors' convective powers P_k (MW; EdgeSolution.shares:
 * after the radiated fraction, before the target closure, so the model's detachment does not relieve TM5h, D-059):
 * divertor k is loaded as one W7-X unit carrying its relative share of the machine's power,
 * P_unit,k = (Σ_j P_j / 10)·(P_k / mean_j P_j), and q_5,k = peak × P_unit,k / TM5H_EMC3_UNIT_MW (EMC3-Lite's fixed
 * transport coefficients: the load is linear in the unit's power). No power: every load 0.
 */
export function middleTargetLoads(shares: ArrayLike<number>, peak: number = TM5H_EMC3_PEAK_MW_M2): Float64Array {
  const n = shares.length;
  let total = 0;
  for (let k = 0; k < n; k++) total += shares[k]!;
  const out = new Float64Array(n);
  if (!(total > 0)) return out;
  const mean = total / n;
  for (let k = 0; k < n; k++) {
    const unit = (total / W7X_DIVERTOR_UNITS) * (shares[k]! / mean);
    out[k] = (peak * unit) / TM5H_EMC3_UNIT_MW;
  }
  return out;
}

/**
 * Each divertor's TM5h temperature (°C): T_5,k = T_cool + q_5,k·R_5. Steady (no thermal inertia: the value the power of
 * the moment would give if sustained) and linear. Only R_5 is a lower bound (the capability is "less than" 1 MW/m²); the
 * load's uncertainties pull both ways: the 3.0 MW/m² reading (2.5–3.5); Naujoks l.153, the EMC3-Lite parameter set "was
 * chosen because it is conservative" (the figure may be high); higher-than-predicted transport into the target-shadowed
 * regions loads the start of TM5h more (it may be low). Above the rating the linear response is an extrapolation.
 */
export function middleTargetTemps(shares: ArrayLike<number>, Tcool: number, peak: number = TM5H_EMC3_PEAK_MW_M2): Float64Array {
  const r = middleTargetResistance(Tcool);
  return middleTargetLoads(shares, peak).map((q) => Tcool + q * r);
}

/** Whether a steady TM5h temperature is at or above its 650 °C limit. */
export const tm5hOverLimit = (tempC: number) => tempC >= TM5H_LIMIT_C;

export const CORRECTIONS: readonly Correction[] = ['none', 'trim', 'full'];

export interface MiddleTargetLevers {
  /** The scenario's mean heating (MW). */
  meanMW: number;
  /** f_rad without seeding (params.fRad) and with seeding at the ceiling (params.fRadMax). */
  fRad: number;
  fRadMax: number;
  /** Hottest TM5h (°C) per correction, coils off, mean power: [no seeding, seeding at the ceiling]. */
  hottest: Record<Correction, readonly [number, number]>;
  /** The divertor index of each hottest cell. */
  hottestAt: Record<Correction, readonly [number, number]>;
  /** P_heat (MW) at which the hottest TM5h reaches the rating, per correction, at f = fRad; and for the mean unit. */
  onsetMW: Record<Correction, number> & { meanUnit: number };
  /** Hottest TM5h (°C), full correction, seeding at the ceiling, at the peak range's ends (2.5 and 3.5 MW/m²). */
  fullSeededBand: readonly [number, number];
}

const levers = new WeakMap<HeatfieldArtifact, Map<string, MiddleTargetLevers>>();

/**
 * The lever table at the scenario's mean power (meanPowerModel, every coil off): hottest TM5h for each correction with
 * f = fRad and f = fRadMax; the onset P_heat of the rated load (q_5 is linear in P_heat at fixed f: the shares scale with
 * P_heat·(1 − f) and their ratios do not depend on it); and the full + seeded cell's range over the peak's reading range.
 * Memoised per artifact and scenario.
 */
export function middleTargetLevers(art: HeatfieldArtifact, scenario: HeatingChoice = 'today'): MiddleTargetLevers {
  const key = typeof scenario === 'string' ? scenario : `${scenario.meanMW ?? 'factor'}|${scenario.modulation}`;
  let byKey = levers.get(art);
  if (!byKey) {
    byKey = new Map();
    levers.set(art, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  const p = paramsOf(art);
  const model = meanPowerModel(art, scenario);
  const off = art.diverters.items.map(() => 0);
  const shares = (f: number, c: Correction) => model.edge(0, off, f, c).shares;
  let total = 0;
  for (const s of shares(p.fRad, 'full')) total += s;
  const meanMW = total / (1 - p.fRad);
  const argmax = (v: Float64Array) => v.reduce((best, x, k) => (x > v[best]! ? k : best), 0);
  const hottest = {} as Record<Correction, readonly [number, number]>;
  const hottestAt = {} as Record<Correction, readonly [number, number]>;
  const onset = {} as Record<Correction, number>;
  for (const c of CORRECTIONS) {
    const base = middleTargetTemps(shares(p.fRad, c), p.Tcool);
    const seeded = middleTargetTemps(shares(p.fRadMax, c), p.Tcool);
    const kb = argmax(base), ks = argmax(seeded);
    hottest[c] = [base[kb]!, seeded[ks]!];
    hottestAt[c] = [kb, ks];
    const q = middleTargetLoads(shares(p.fRad, c));
    onset[c] = (meanMW * TM5H_RATING_MW_M2) / q[argmax(q)]!;
  }
  // The mean unit: q_5 = peak·Σ P/(10·unit power), Σ P = P_heat·(1 − f).
  const meanUnit = (W7X_DIVERTOR_UNITS * TM5H_EMC3_UNIT_MW * TM5H_RATING_MW_M2) / (TM5H_EMC3_PEAK_MW_M2 * (1 - p.fRad));
  const fullSeeded = shares(p.fRadMax, 'full');
  const band = TM5H_EMC3_PEAK_RANGE_MW_M2.map((peak) => Math.max(...middleTargetTemps(fullSeeded, p.Tcool, peak))) as unknown as readonly [number, number];
  const out: MiddleTargetLevers = { meanMW, fRad: p.fRad, fRadMax: p.fRadMax, hottest, hottestAt, onsetMW: { ...onset, meanUnit }, fullSeededBand: band };
  byKey.set(key, out);
  return out;
}
