// @vitest-environment node
// D-046: what the W7-X view's heating scenario does with the physical coils, pinned. Up to version 11 the coils-off
// tiles passed the tile limit at SCENARIO_POWER (four of five in version 11). Version 12 (D-053, W7-X's measured wetted
// area; SCENARIO_POWER kept at 1.1, not retuned) puts them at about 200 °C: no tile nears the limit, every divertor is
// detached (the reduced closure), the physical sweep still lowers every peak by a few percent, and seeding at fRadMax
// (D-047) lowers them further. The view states the measured peaks (SCENARIO_PEAKS_C); this test recomputes them.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatNumber } from '../../design';
import { sweepRegimes } from '../heatfield/transfer';
import type { Correction, HeatfieldArtifact } from '../heatfield/types';
import { DEFAULT_LOOP_CONFIG } from '../heatfield/loopPolicy';
import { FULL_HEATING_MW, FULL_HEATING_PEAKS_C, FULL_HEATING_REGIMES, fiveTargetScenario, HEATING_CAPABILITY_MW, HEATING_SCENARIOS, OVERLOAD_PHEAT_MW, SCENARIO_PEAKS_C, SCENARIO_POWER, scenarioHeating, startupSimulation, type HeatingChoice } from './heatedEdge';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));

/**
 * Peak tile temperature of each divertor between 4 s and 12 s, every coil off or every coil on from the start (and
 * seeding at fRadMax), with the given error-field correction; and each divertor's regime at 12 s.
 */
function peaks(on: boolean, seeded = false, correction: Correction = 'full', art: HeatfieldArtifact = saved) {
  const sim = startupSimulation(fiveTargetScenario(art));
  sim.setCorrection(correction);
  const n = sim.model.nDiverters;
  if (on) for (let k = 0; k < n; k++) sim.setCoil(k, true);
  if (seeded) sim.setSeeding(sim.model.params.fRadMax);
  const out = new Array<number>(n).fill(0);
  const dt = sim.model.params.dt;
  for (let s = 0; s < 12; s++) {
    sim.advance(Math.round(1 / dt));
    if (s >= 4) for (let k = 0; k < n; k++) out[k] = Math.max(out[k]!, sim.peakTileC(k));
  }
  const { regimes } = sweepRegimes(sim.model, sim.state.n, sim.coils, sim.f, sim.correction, 0.005);
  return { out, limit: sim.model.params.tileLimit, f: sim.f, regimes };
}

const whole = (v: number) => Number(formatNumber(v, 0));

test('version 12 (D-053): at the scenario power (1.1x, not retuned) no coils-off tile nears the limit, every divertor is detached, and the view states the measured peaks', { timeout: 300_000 }, () => {
  expect(SCENARIO_POWER).toBe(1.1);
  const off = peaks(false);
  const none = peaks(false, false, 'none');
  // Measured at version 14 (7 MW): 179–190 °C full, 284 °C hottest uncorrected (SCENARIO_PEAKS_C). Version 12 (D-053): full correction 190.5 / 202.1 / 195.7 / 200.6 / 192.4 °C (the coolest prints as 190: 190.49…); none
  // 224.5 / 302.9 / 212.8 / 256.8 / 54.3 °C.
  // The view's sentence prints these at whole degrees: claimed (SCENARIO_PEAKS_C) vs computed here.
  expect([whole(Math.min(...off.out)), whole(Math.max(...off.out))]).toEqual([...SCENARIO_PEAKS_C.full]);
  expect(whole(Math.max(...none.out))).toBe(SCENARIO_PEAKS_C.noneHottest);
  // Far below the limit, and below the loop's release temperature: nothing for the loop to do.
  off.out.forEach((v) => expect(v).toBeLessThan(off.limit - DEFAULT_LOOP_CONFIG.releaseMarginC));
  none.out.forEach((v) => expect(v).toBeLessThan(none.limit / 3));
  // Every divertor on the detached closure, with and without the correction (D-053: no attached state at this power).
  expect(off.regimes).toEqual(['detached', 'detached', 'detached', 'detached', 'detached']);
  expect(none.regimes).toEqual(['detached', 'detached', 'detached', 'detached', 'detached']);
});

test('the physical sweep lowers every peak by a few percent (D-046), and every coil on with seeding at fRadMax lowers them further (D-047)', { timeout: 300_000 }, () => {
  const off = peaks(false);
  const on = peaks(true);
  const seeded = peaks(true, true);
  on.out.forEach((v, k) => expect(v).toBeLessThan(off.out[k]!));
  // A few percent: the sweep spreads the heat over a few more centimetres of a footprint several centimetres wide.
  // Measured (D-053): 1.9–2.2 %.
  on.out.forEach((v, k) => expect((off.out[k]! - v) / off.out[k]!).toBeLessThan(0.1));
  on.out.forEach((v, k) => expect((off.out[k]! - v) / off.out[k]!).toBeGreaterThan(0.01));
  // Seeding at the ceiling halves the peaks (measured 94.6–99.1 °C against 190.5–202.1).
  seeded.out.forEach((v, k) => expect(v).toBeLessThan(0.6 * off.out[k]!));
  expect(seeded.f).toBeCloseTo(0.6, 6); // f has reached the ceiling (the artifact's fRadMax)
  expect(seeded.regimes.every((g) => g === 'detached')).toBe(true);
});

test("what the view says about overload (D-053): at a mean heating of the envelope's uncorrected power the view's hottest uncorrected target passes the limit, and with full correction every target stays below", { timeout: 300_000 }, () => {
  // A copy whose scenario heats with a mean of OVERLOAD_PHEAT_MW.none (15.8 MW at version 14): an illustrative overload, not the view.
  const hot: HeatfieldArtifact = JSON.parse(JSON.stringify(saved));
  hot.model.parameters.Pheat.value *= OVERLOAD_PHEAT_MW.none / scenarioHeating(fiveTargetScenario(saved)).mean;
  expect(scenarioHeating(fiveTargetScenario(hot)).mean).toBeCloseTo(OVERLOAD_PHEAT_MW.none, 9);
  const none = peaks(false, false, 'none', hot);
  const full = peaks(false, false, 'full', hot);
  // Measured, 4–12 s, every coil off: none 791.0 / 1243.6 / 725.8 / 974.9 / 100.4 °C; full 600.3–666.2 °C.
  expect(Math.max(...none.out)).toBeGreaterThan(none.limit);
  full.out.forEach((v) => expect(v).toBeLessThan(full.limit));
});

/**
 * D-058: the Full heating scenario run headless as the view runs it (five targets, every coil off, loop off, 14 s):
 * the first time any tile reaches the limit, each divertor's maximum over 8–14 s (steady by then), and the regimes at 14 s.
 */
function fullHeatingRun(scenario: HeatingChoice, correction: Correction) {
  const sim = startupSimulation(fiveTargetScenario(saved), scenario);
  sim.setCorrection(correction);
  const n = sim.model.nDiverters, dt = sim.model.params.dt, limit = sim.model.params.tileLimit;
  let cross: number | null = null, first = -1;
  const steady = new Array<number>(n).fill(0);
  for (let s = 0; s < Math.round(14 / dt); s++) {
    sim.advance(1);
    for (let k = 0; k < n; k++) {
      const v = sim.peakTileC(k);
      if (cross === null && v >= limit) { cross = sim.time; first = k; }
      if (sim.time >= 8) steady[k] = Math.max(steady[k]!, v);
    }
  }
  const at14 = Array.from(steady, (_, k) => sim.peakTileC(k));
  const { regimes } = sweepRegimes(sim.model, sim.state.n, sim.coils, sim.f, sim.correction, 0.005);
  return { cross, first, steady, at14, limit, regimes, sim };
}

test('G11 Full heating (D-058): 17 MW steady, no modulation, P_heat as written; the default stays W7-X today (1.1x, +-12 %)', () => {
  const art = fiveTargetScenario(saved);
  const full = scenarioHeating(art, 'full');
  expect(FULL_HEATING_MW).toBe(17);
  expect(full.mean).toBe(17);
  expect([full.lo, full.hi]).toEqual([17, 17]);
  expect(full.modulation).toBe(0);
  expect(startupSimulation(art, 'full').model.params.Pheat).toBe(saved.model.parameters.Pheat.value);
  // No scenario argument: exactly today's scenario.
  expect(scenarioHeating(art)).toEqual(scenarioHeating(art, 'today'));
  expect(scenarioHeating(art).factor).toBe(SCENARIO_POWER);
  expect(scenarioHeating(art).modulation).toBe(0.12);
  expect(HEATING_SCENARIOS.today.label).toBe('W7-X today');
  expect(HEATING_SCENARIOS.full.label).toBe('Full heating (17 MW)');
});

test('G11 Full heating (D-058): the model result the view states, recomputed at printed precision (uncorrected D2 crosses, trim moves it to D4, full correction holds all under; 16 MW uncorrected stays under)', { timeout: 300_000 }, () => {
  const tenth = (v: number) => Number(formatNumber(v, 1));
  const name = (k: number) => 'D' + (k + 1);
  const hottest = (v: number[]) => v.indexOf(Math.max(...v));
  const none = fullHeatingRun('full', 'none');
  const trim = fullHeatingRun('full', 'trim');
  const full = fullHeatingRun('full', 'full');
  const capability = fullHeatingRun({ ...HEATING_SCENARIOS.full, meanMW: HEATING_CAPABILITY_MW }, 'none');
  expect(scenarioHeating(fiveTargetScenario(saved), { ...HEATING_SCENARIOS.full, meanMW: HEATING_CAPABILITY_MW }).mean).toBe(16);
  // Steady by 8 s: the maximum over 8–14 s prints as the value at 14 s.
  for (const r of [none, trim, full, capability]) expect(r.steady.map(whole)).toEqual(r.at14.map(whole));
  // Uncorrected: D2 crosses the limit first, then settles over it.
  expect(name(none.first)).toBe(FULL_HEATING_PEAKS_C.none.divertor);
  expect(name(hottest(none.steady))).toBe(FULL_HEATING_PEAKS_C.none.divertor);
  expect(tenth(none.cross!)).toBe(FULL_HEATING_PEAKS_C.none.crossS);
  expect(whole(Math.max(...none.steady))).toBe(FULL_HEATING_PEAKS_C.none.steadyC);
  expect(Math.max(...none.steady)).toBeGreaterThanOrEqual(none.limit);
  // Trim only: the hot spot moves to D4, which still crosses.
  expect(name(trim.first)).toBe(FULL_HEATING_PEAKS_C.trim.divertor);
  expect(name(hottest(trim.steady))).toBe(FULL_HEATING_PEAKS_C.trim.divertor);
  expect(tenth(trim.cross!)).toBe(FULL_HEATING_PEAKS_C.trim.crossS);
  expect(whole(Math.max(...trim.steady))).toBe(FULL_HEATING_PEAKS_C.trim.steadyC);
  expect(trim.steady[1]!).toBeLessThan(trim.limit); // D2 no longer over
  // Full correction: every divertor under, at about half the limit.
  expect(full.cross).toBeNull();
  expect([whole(Math.min(...full.steady)), whole(Math.max(...full.steady))]).toEqual([...FULL_HEATING_PEAKS_C.full]);
  full.steady.forEach((v) => expect(v).toBeLessThan(0.6 * full.limit));
  // At the capability (16 MW steady), uncorrected: under the limit.
  expect(capability.cross).toBeNull();
  expect(whole(Math.max(...capability.steady))).toBe(FULL_HEATING_PEAKS_C.capabilityNoneHottest);
  // The regimes the view states under Full heating.
  expect(none.regimes).toEqual([...FULL_HEATING_REGIMES.none]);
  expect(full.regimes).toEqual([...FULL_HEATING_REGIMES.full]);
});
