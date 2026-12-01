// @vitest-environment node
// D-046: what the W7-X view's heating scenario does with the physical coils, pinned. At SCENARIO_POWER every divertor
// passed the tile limit with the coils off up to version 10; version 11 (D-052, not retuned) takes ~5 % off the plate load
// (the plate fraction) and the hottest tiles fall by ~100 °C, so four of the five pass it and D1 peaks just below it; the physical sweep (a few cm) lowers every peak but cannot hold the
// hottest under the limit, which the view states. D-047: every coil on with the seeding target at fRadMax (the attached,
// radiating edge, MODEL.md version 9) keeps every tile below the limit.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));

/** Peak tile temperature of each divertor between 4 s and 12 s, every coil off or every coil on from the start (and seeding at fRadMax). */
function peaks(on: boolean, seeded = false) {
  const sim = startupSimulation(fiveTargetScenario(saved));
  const n = sim.model.nDiverters;
  if (on) for (let k = 0; k < n; k++) sim.setCoil(k, true);
  if (seeded) sim.setSeeding(sim.model.params.fRadMax);
  const out = new Array<number>(n).fill(0);
  const dt = sim.model.params.dt;
  for (let s = 0; s < 12; s++) {
    sim.advance(Math.round(1 / dt));
    if (s >= 4) for (let k = 0; k < n; k++) out[k] = Math.max(out[k]!, sim.peakTileC(k));
  }
  return { out, limit: sim.model.params.tileLimit, f: sim.f };
}

test('at the scenario power the coils-off tiles reach the limit (four of five pass it, version 11), and the physical sweep lowers every peak but cannot hold them', { timeout: 300_000 }, () => {
  const off = peaks(false);
  const on = peaks(true);
  // Version 11 (D-052): every divertor passed the limit in version 10; now D2–D5 do and D1 peaks just below it.
  expect(off.out.filter((v) => v > off.limit)).toHaveLength(off.out.length - 1);
  expect(off.out[0]!).toBeLessThan(off.limit);
  expect(off.out[0]!).toBeGreaterThan(0.98 * off.limit);
  on.out.forEach((v, k) => expect(v).toBeLessThan(off.out[k]!));
  // A few percent: the sweep spreads the heat over a few more centimetres of a footprint several centimetres wide.
  on.out.forEach((v, k) => expect((off.out[k]! - v) / off.out[k]!).toBeLessThan(0.1));
  expect(on.out.some((v) => v > on.limit)).toBe(true);
});

test('at the scenario power every coil on with seeding at fRadMax keeps every tile below the limit (D-047)', { timeout: 300_000 }, () => {
  const off = peaks(false);
  const seeded = peaks(true, true);
  seeded.out.forEach((v) => expect(v).toBeLessThan(seeded.limit));
  seeded.out.forEach((v, k) => expect(v).toBeLessThan(off.out[k]!));
  expect(seeded.f).toBeCloseTo(0.6, 6); // f has reached the ceiling (the artifact's fRadMax)
});
