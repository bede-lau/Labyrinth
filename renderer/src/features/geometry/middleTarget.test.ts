// @vitest-environment node
// D-059 (task 01 G12): TM5h, W7-X's middle target, as a layer on the model's convective power. The formulas by hand, the
// sourced constants, and the lever table the view prints recomputed from the artifact (claimed vs computed).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatNumber } from '../../design';
import type { HeatfieldArtifact } from '../heatfield/types';
import { fiveTargetScenario, meanPowerModel, type HeatingScenario } from './heatedEdge';
import {
  CORRECTIONS, TM5H_EMC3_COMPONENTS_KW, TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_PEAK_RANGE_MW_M2, TM5H_EMC3_UNIT_KW, TM5H_EMC3_UNIT_MW, TM5H_LEVERS_C,
  TM5H_LIMIT_C, TM5H_ONSET_MW, TM5H_RATING_MW_M2, W7X_DIVERTOR_UNITS, middleTargetLevers, middleTargetLoads,
  middleTargetResistance, middleTargetTemps,
} from './middleTarget';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const whole = (v: number) => Number(formatNumber(v, 0));
const tenth = (v: number) => Number(formatNumber(v, 1));
const maxOf = (v: ArrayLike<number>) => Math.max(...Array.from(v));

test('G12 the sourced constants (Naujoks et al. 2026, Fig. 5 / l.137): 650 °C, < 1 MW/m², 3.0 MW/m² read as 2.5–3.5, a 997.64 kW unit, 10 units', () => {
  expect(TM5H_LIMIT_C).toBe(650);
  expect(TM5H_RATING_MW_M2).toBe(1);
  expect(TM5H_EMC3_PEAK_MW_M2).toBe(3.0);
  expect(TM5H_EMC3_PEAK_RANGE_MW_M2).toEqual([2.5, 3.5]);
  expect(W7X_DIVERTOR_UNITS).toBe(10);
  // The 13 listed Fig. 5 modules sum to 997.64 kW (0.24 % under the unit's nominal 10 MW / 10 = 1 MW); TM5h is 22.54 kW.
  const parts = Object.values(TM5H_EMC3_COMPONENTS_KW);
  expect(parts).toHaveLength(13);
  expect(TM5H_EMC3_COMPONENTS_KW.TM5h).toBe(22.54);
  expect(Number(parts.reduce((a, b) => a + b, 0).toFixed(2))).toBe(997.64);
  expect(TM5H_EMC3_UNIT_KW).toBe(997.64);
  expect(formatNumber(100 * (1 - TM5H_EMC3_UNIT_KW / 1000), 2)).toBe('0.24');
  expect(formatNumber(TM5H_EMC3_UNIT_KW / 1000, 4)).toBe(String(TM5H_EMC3_UNIT_MW));
});

test('G12 R_5 = (650 − T_cool)/1 MW/m² = 620 °C per MW/m², i.e. 6.2e-4 m²K/W with the model\'s T_cool = 30 °C', () => {
  const Tcool = saved.model.parameters.Tcool.value;
  expect(Tcool).toBe(30);
  expect(middleTargetResistance(Tcool)).toBe(620);
  // °C per MW/m² → m²K/W: divide by 1e6.
  expect(middleTargetResistance(Tcool) / 1e6).toBeCloseTo(6.2e-4, 12);
});

test('G12 the load by hand: P_unit,k = (Σ P / 10)·(P_k / mean P), q_5,k = 3.0 × P_unit,k / 0.9976 MW; T_5 = T_cool + q_5·R_5', () => {
  // Five divertors, Σ P = 5 MW, mean 1 MW: P_unit = 0.5·P_k, q = 3·0.5·P_k/0.9976.
  const shares = [1, 2, 1, 0.5, 0.5];
  const q = middleTargetLoads(shares);
  shares.forEach((P, k) => expect(q[k]).toBeCloseTo((3 * 0.5 * P) / 0.9976, 12));
  expect(q[1]).toBeCloseTo(3.007217, 6);
  // Even sharing of 9.976 MW over 10 divertors: each unit carries 0.9976 MW, exactly Fig. 5's 3.0 MW/m².
  middleTargetLoads(new Array(10).fill(0.9976)).forEach((q) => expect(q).toBeCloseTo(3, 12));
  // The peak is a parameter (the reading range).
  expect(middleTargetLoads(shares, 2.5)[1]).toBeCloseTo((2.5 * 0.5 * 2) / 0.9976, 12);
  const T = middleTargetTemps(shares, 30);
  expect(T[1]).toBeCloseTo(30 + q[1]! * 620, 9);
  // At the rated load exactly the limit: 1 MW/m² ↔ 650 °C.
  const rated = [0.9976 / 3, 0.9976 / 3];
  expect(middleTargetLoads(rated.map((x) => x * 5))[0]).toBeCloseTo(1, 12);
  expect(middleTargetTemps(rated.map((x) => x * 5), 30)[0]).toBeCloseTo(650, 9);
  // No power: no load (a cold start), the coolant temperature.
  expect(Array.from(middleTargetLoads([0, 0, 0]))).toEqual([0, 0, 0]);
  expect(Array.from(middleTargetTemps([0, 0], 30))).toEqual([30, 30]);
});

test('G12 the lever table recomputed from the artifact equals the pinned constants at the printed precision (W7-X today and Full heating)', { timeout: 120_000 }, () => {
  for (const s of ['today', 'full'] as const) {
    const l = middleTargetLevers(art, s);
    for (const c of CORRECTIONS) expect(l.hottest[c].map(whole)).toEqual([...TM5H_LEVERS_C[s][c]]);
    expect(l.fullSeededBand.map(whole)).toEqual([...TM5H_LEVERS_C[s].fullSeededBand]);
    expect(l.fRad).toBe(0.3);
    expect(l.fRadMax).toBe(0.6);
  }
  expect(middleTargetLevers(art, 'today').meanMW).toBeCloseTo(7.7, 9);
  expect(middleTargetLevers(art, 'full').meanMW).toBeCloseTo(17, 9);
  // Trim coils only move the hot spot (D2 → D4) and raise it slightly.
  const today = middleTargetLevers(art, 'today');
  expect(today.hottestAt.none[0]).toBe(1);
  expect(today.hottestAt.trim[0]).toBe(3);
  expect(today.hottest.trim[0]).toBeGreaterThan(today.hottest.none[0]);
});

test('G12 onset of the rated load (q_5 = 1 MW/m²): pinned values, the same in both scenarios, confirmed by a second solve at that power', { timeout: 120_000 }, () => {
  const today = middleTargetLevers(art, 'today');
  const full = middleTargetLevers(art, 'full');
  expect({ none: tenth(today.onsetMW.none), trim: tenth(today.onsetMW.trim), full: tenth(today.onsetMW.full), meanUnit: tenth(today.onsetMW.meanUnit) }).toEqual({ ...TM5H_ONSET_MW });
  expect(today.onsetMW.meanUnit).toBeCloseTo(4.7505, 4);
  // Linear in P_heat: the 17 MW solve (mostly attached) gives the same onsets as the 7.7 MW one (all detached).
  for (const k of ['none', 'trim', 'full', 'meanUnit'] as const) expect(full.onsetMW[k]).toBeCloseTo(today.onsetMW[k], 9);
  // A second solve at the onset power: the hottest q_5 is the rating.
  const p = saved.model.parameters;
  for (const c of CORRECTIONS) {
    const at: HeatingScenario = { id: 'today', label: 'onset', meanMW: today.onsetMW[c], modulation: 0 };
    const shares = meanPowerModel(art, at).edge(0, [0, 0, 0, 0, 0], p.fRad.value, c).shares;
    expect(maxOf(middleTargetLoads(shares))).toBeCloseTo(TM5H_RATING_MW_M2, 9);
  }
});

test('G12 full correction with seeding at the ceiling: under 650 °C at 3.0 MW/m² only within the input uncertainty (2.5–3.5 MW/m² straddles the limit)', { timeout: 120_000 }, () => {
  const l = middleTargetLevers(art, 'today');
  expect(l.hottest.full[1]).toBeLessThan(TM5H_LIMIT_C);
  expect(l.fullSeededBand[0]).toBeLessThan(TM5H_LIMIT_C);
  expect(l.fullSeededBand[1]).toBeGreaterThan(TM5H_LIMIT_C);
  // Every other cell is over the limit.
  expect([l.hottest.none[0], l.hottest.none[1], l.hottest.trim[0], l.hottest.trim[1], l.hottest.full[0]].every((t) => t > TM5H_LIMIT_C)).toBe(true);
  // Under Full heating the whole band is over the limit.
  expect(middleTargetLevers(art, 'full').fullSeededBand[0]).toBeGreaterThan(TM5H_LIMIT_C);
});

test('G12 the AC sweep leaves the TM5h loads exactly unchanged: the coils move no power between divertors (η = shareShift = 0)', () => {
  expect(saved.model.parameters.shareShift.value).toBe(0);
  const model = meanPowerModel(art, 'today');
  const p = saved.model.parameters;
  const on = [1, 1, 1, 1, 1];
  const off = [0, 0, 0, 0, 0];
  // A step with a nonzero sweep phase (cos(2π f t) ≠ ±1, ≠ 0).
  const n = 37;
  expect(Math.abs(Math.cos(2 * Math.PI * p.sweepFrequency.value * n * p.dt.value))).toBeGreaterThan(0.05);
  for (const c of CORRECTIONS) {
    const a = model.edge(n, on, p.fRad.value, c);
    const b = model.edge(n, off, p.fRad.value, c);
    expect(Array.from(a.shares)).toEqual(Array.from(b.shares));
    expect(Array.from(middleTargetTemps(a.shares, p.Tcool.value))).toEqual(Array.from(middleTargetTemps(b.shares, p.Tcool.value)));
  }
});

test('G12 TM5h ignores the model\'s detachment: the same q_5 formula on the convective power whether a divertor is detached or attached', { timeout: 120_000 }, () => {
  const p = saved.model.parameters;
  const off = [0, 0, 0, 0, 0];
  const today = meanPowerModel(art, 'today').edge(0, off, p.fRad.value, 'full');
  const full = meanPowerModel(art, 'full').edge(0, off, p.fRad.value, 'full');
  // At W7-X today every divertor is detached; under Full heating, with full correction, attached.
  expect(today.detached.every(Boolean)).toBe(true);
  expect(full.detached.some(Boolean)).toBe(false);
  // Same formula on the shares (not on qT or qPlate): q_5 scales exactly with the convective power, 17/7.7.
  const qa = middleTargetLoads(today.shares), qb = middleTargetLoads(full.shares);
  qa.forEach((q, k) => expect(qb[k]! / q).toBeCloseTo(17 / 7.7, 9));
  // The closure's own plate load does not scale like that (detached vs attached): TM5h is not using it.
  const plateRatio = maxOf(full.qPlate) / maxOf(today.qPlate);
  expect(Math.abs(plateRatio - 17 / 7.7)).toBeGreaterThan(0.1);
});
