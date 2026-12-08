// @vitest-environment node
// The control loop run headless on the five-target heated scenario of the plasma explorer, 60 s of model time.
// Version 12 (D-053, W7-X's measured wetted area): at the view's scenario (1.1x, not retuned) no tile nears the limit,
// so the loop must stay idle: no coil, no seeding. Its escalation (coils, then seeding) and its hold below the limit
// are exercised on an explicitly illustrative STRESS copy at STRESS_FACTOR times version 12's P_heat (22.5 MW), where the tiles
// pass the limit even with every coil on.
//
// No release-and-re-escalation test (review M5, measured 2026-12-08 at the default loop config): under constant
// heating no stress factor makes the loop seed and then release. Seeding engages only above ≈ 2.6x (2.6x: coils
// hold, max 1181 °C, never seeds); from 2.65x to 3x it seeds once and never releases in 60 s (2.65x seeding on at
// 6 s, 2.68x 6 s, 2.7x 5.75 s, 2.75x 5.75 s, 2.9x 1.25 s; seeded tiles 359–411 °C from 10 s on). Cause: with W7-X's
// wetted area the tile surface heats fast. With every coil on, seeded 20 s and then released, the hottest tile
// reads 455, 600, 734, 831, 932, 994, 1061 °C every 0.25 s at 2.65x. It passes the 1000 °C release temperature
// within 1.75 s, inside the 3 s release look-ahead, so the release probe always fails wherever seeding was needed.
// Version 11's release (at 5 s) and re-raise are not reachable in version 12 without retuning the loop.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fiveTargetScenario, startupSimulation } from '../geometry/heatedEdge';
import { DEFAULT_LOOP_CONFIG, LoopController } from './loopPolicy';
import type { Simulation } from './sim';

const HORIZON_S = 0.25; // PlasmaExplorer's look-ahead and decision interval
/** Margin below the tile limit every loop run must keep (°C, review of D-052 finding 7). */
const MARGIN_C = 25;
const SAMPLE_S = 0.5;

/** The view's scenario on the physical artifact: every tile ≈ 200 °C, far below the limit (scenarioRegime.test.ts). */
function scenario() {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
  return startupSimulation(fiveTargetScenario(saved));
}

/**
 * STRESS copy (illustrative, not a W7-X operating point): P_heat × 3, so the scenario heats with 24.75 MW on average,
 * beyond W7-X's ~16 MW capability (the build's power envelope puts the 4-divertor limit at ≈ 16.2 MW uncorrected,
 * ≈ 18.3 MW corrected; the view's five targets share the power five ways). Measured (D-053), 4–12 s, coils off:
 * 1555–1714 °C; every coil on: 1412–1540 °C, still over the limit, so the loop must seed (D-047).
 */
const STRESS_FACTOR = 3;
const STRESS_HOT_SWITCH = 2, STRESS_HOT_SEED = 2, STRESS_LIVE_SEED_255 = 2, STRESS_LIVE_SEED_272 = 2, STRESS_LIVE_SWITCH_255 = 2, STRESS_LIVE_SWITCH_272 = 2;
function stressScenario() {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
  // Held at its absolute power, STRESS_FACTOR × version 12's 7.5 MW = 22.5 MW, since version 14 lowered the nominal
  // P_heat to 7 MW (D-056): a labelled test-only copy.
  saved.model.parameters.Pheat.value = STRESS_FACTOR * 7.5;
  return startupSimulation(fiveTargetScenario(saved));
}

const peaks = (sim: Simulation) => Array.from(sim.coils, (_, k) => sim.peakTileC(k));

/**
 * Coils off until every diverter but at most one is over the tile limit (on the stress copy: at the view's scenario the
 * tiles never get there in version 12, D-053). Returns the model time that took.
 */
function overheat(sim: Simulation): number {
  const { dt, tileLimit } = sim.model.params;
  while (peaks(sim).filter((t) => t > tileLimit).length < sim.model.nDiverters - 1) {
    if (sim.time > 120) throw new Error('the scenario never overheats four of the five diverters');
    sim.advance(Math.round(SAMPLE_S / dt));
  }
  return sim.time;
}

export interface LoopRun {
  flips: number;
  switchEvents: number;
  samples: number[];
  over: number;
  maxC: number;
  probes: number;
  finalCoils: number[];
  /** Seeding target and radiated fraction at the end. */
  finalSeeding: number;
  finalF: number;
  /** Changes of the seeding target (raise or release). */
  seedingChanges: number;
  /** Model time (s, from the loop's start) of each seeding change, and its new target. */
  seedingTimes: [number, number][];
}

/**
 * Run the loop `seconds` of model time. Samples are the hottest tile every SAMPLE_S, the first one SAMPLE_S after the start.
 * `decideEvery` is the decision interval in solver steps: by default exactly the horizon (250). The live app decides on
 * the first animation frame at or after the horizon, so at 1x (17 steps a frame at dt = 1 ms) every 255 steps.
 */
export function runLoop(sim: Simulation, seconds: number, decideEvery = Math.round(HORIZON_S / sim.model.params.dt)): LoopRun {
  const { dt, tileLimit } = sim.model.params;
  const controller = new LoopController(sim, HORIZON_S);
  const sampleEvery = Math.round(SAMPLE_S / dt);
  const total = Math.round(seconds / dt);
  const start = sim.state.n;
  let flips = 0, switchEvents = 0, probes = 0, seedingChanges = 0;
  const seedingTimes: [number, number][] = [];
  const samples: number[] = [];
  for (let s = 0; s < total; s++) {
    if (s % decideEvery === 0) {
      const outcome = controller.decide();
      const seedingBefore = sim.seeding;
      const changed = controller.apply(outcome);
      if (sim.seeding !== seedingBefore) {
        seedingChanges++;
        seedingTimes.push([s * dt, sim.seeding]);
      }
      flips += changed;
      switchEvents += changed ? 1 : 0;
      probes += outcome.probed ? 1 : 0;
    }
    sim.advance(1);
    if ((sim.state.n - start) % sampleEvery === 0) samples.push(Math.max(...peaks(sim)));
  }
  const over = samples.filter((t) => t > tileLimit).length;
  return { flips, switchEvents, samples, over, maxC: Math.max(...samples), probes, finalCoils: [...sim.commandedCoils],
    finalSeeding: sim.seeding, finalF: sim.f, seedingChanges, seedingTimes };
}

test('stress copy (3x P_heat): four of the five diverters overheating, then the loop on: coils and seeding engage, the tiles come under the limit and stay there', () => {
  const sim = stressScenario();
  const at = overheat(sim);
  expect(at).toBeGreaterThan(0);
  const { tileLimit } = sim.model.params;
  expect(peaks(sim).filter((t) => t > tileLimit).length).toBeGreaterThanOrEqual(sim.model.nDiverters - 1);
  const run = runLoop(sim, 60);
  // LOOP_REPORT=<file> saves the numbers (the test runner hides console output).
  if (process.env.LOOP_REPORT) {
    writeFileSync(process.env.LOOP_REPORT, JSON.stringify({ overheatedAtS: at, ...run, samples: undefined, first: run.samples.slice(0, 6), maxAfterSettleC: Math.max(...run.samples.slice(2)) }, null, 1));
  }
  expect(run.samples).toHaveLength(120);
  // The tiles start above the limit, and the coils take sim.responseSeconds (0.35 s) to ramp in: the sample
  // 0.5 s after switching on is the only one that can still read over the limit. From 1 s on, none does.
  expect(run.samples.slice(2).every((t) => t <= tileLimit)).toBe(true);
  expect(run.over).toBeLessThanOrEqual(1);
  expect(Math.max(...run.samples.slice(2))).toBeLessThan(tileLimit - MARGIN_C);
  // Five coils and the seeding switch on in one decision (the guard forecast with every coil on is still hot).
  // Measured (LOOP_REPORT, D-053 stress copy): four of five over the limit at 2 s; coils and seeding on at the first
  // decision, never released in 60 s (switchEvents 1, flips 6, seedingChanges 1, probes 11); first sample 985 °C, max
  // after settling 582 °C. Bounds: the measured values plus one.
  expect(run.switchEvents).toBeGreaterThanOrEqual(1);
  expect(run.switchEvents).toBeLessThanOrEqual(STRESS_HOT_SWITCH);
  expect(run.seedingChanges).toBeGreaterThanOrEqual(1);
  expect(run.seedingChanges).toBeLessThanOrEqual(STRESS_HOT_SEED);
  expect(run.probes).toBeGreaterThan(0); // it did look for a chance to release the seeding
  expect(run.finalCoils).toEqual([1, 1, 1, 1, 1]);
  expect(run.finalSeeding).toBe(sim.model.params.fRadMax);
  expect(run.finalF).toBeCloseTo(sim.model.params.fRadMax, 6);
}, 300_000);

test('stress copy (3x P_heat), loop on from the cold start: seeding engages and every tile stays under the limit', () => {
  const sim = stressScenario();
  const run = runLoop(sim, 60);
  if (process.env.LOOP_REPORT) writeFileSync(process.env.LOOP_REPORT + '.cold', JSON.stringify({ ...run, samples: undefined }, null, 1));
  expect(run.over).toBe(0);
  expect(run.switchEvents).toBeGreaterThanOrEqual(1);
  expect(run.seedingChanges).toBeGreaterThanOrEqual(1);
  expect(run.finalSeeding).toBe(sim.model.params.fRadMax);
  expect(run.finalCoils).toEqual([1, 1, 1, 1, 1]);
  // Measured (LOOP_REPORT, D-053 stress copy): coils on, then seeding at 1.25 s, never released in 60 s (switchEvents 2,
  // seedingChanges 1); max 866 °C.
  expect(run.switchEvents).toBeLessThanOrEqual(3);
  expect(run.seedingChanges).toBe(1);
  expect(run.maxC).toBeLessThan(sim.model.params.tileLimit - MARGIN_C);
  // Held: from 10 s on every tile stays below the release temperature (restored from HEAD, review M5).
  expect(Math.max(...run.samples.slice(20))).toBeLessThan(sim.model.params.tileLimit - DEFAULT_LOOP_CONFIG.releaseMarginC);
}, 300_000);

test('version 12 (D-053): loop on from the cold start of the W7-X view scenario (1.1x): idle for 60 s, no coil and no seeding, the hottest tile ≈ 190 °C (version 14)', () => {
  const sim = scenario();
  const run = runLoop(sim, 60);
  if (process.env.LOOP_REPORT) writeFileSync(process.env.LOOP_REPORT + '.nominal', JSON.stringify({ ...run, samples: undefined }, null, 1));
  // Measured (LOOP_REPORT): switchEvents 0, seedingChanges 0, probes 0, max 202.1 °C (the coils-off peak, D5 of five
  // at 4–12 s in scenarioRegime.test.ts): the loop is a safety net that stays idle at this power.
  expect(run.switchEvents).toBe(0);
  expect(run.flips).toBe(0);
  expect(run.seedingChanges).toBe(0);
  expect(run.probes).toBe(0);
  expect(run.finalCoils).toEqual([0, 0, 0, 0, 0]);
  expect(run.finalSeeding).toBe(sim.model.params.fRad);
  expect(run.finalF).toBeCloseTo(sim.model.params.fRad, 12);
  expect(run.over).toBe(0);
  expect(run.maxC).toBeLessThan(sim.model.params.tileLimit - DEFAULT_LOOP_CONFIG.releaseMarginC);
  // Version 14 (7 MW, D-056), measured: max 190.1 °C (version 12 at 7.5 MW: 202.1 °C).
  expect(run.maxC).toBeGreaterThan(188);
  expect(run.maxC).toBeLessThan(193);
}, 300_000);

test.each([255, 272])('at a live decision cadence (every %i steps: 1x and 4x frames of 17 steps) the view scenario stays idle and the stress copy never passes the limit', (every) => {
  // The live app decides on the first animation frame at or after the horizon: every 255 steps at 1x, not 250.
  // Before the guard look-ahead covered the coil response (review 2026-11-24, finding 1), this run caught the
  // overheat one decision late and one sample read ~1207 deg C.
  const nominal = runLoop(scenario(), 60, every);
  // Version 12 (D-053), measured: idle at both cadences (switchEvents 0, seedingChanges 0, max 202.1 °C).
  expect(nominal.switchEvents).toBe(0);
  expect(nominal.seedingChanges).toBe(0);
  expect(nominal.finalCoils).toEqual([0, 0, 0, 0, 0]);
  expect(nominal.maxC).toBeLessThan(205);
  const sim = stressScenario();
  const run = runLoop(sim, 60, every);
  if (process.env.LOOP_REPORT) writeFileSync(`${process.env.LOOP_REPORT}.live${every}`, JSON.stringify({ ...run, samples: undefined }, null, 1));
  expect(run.over).toBe(0);
  expect(run.maxC).toBeLessThan(sim.model.params.tileLimit - MARGIN_C);
  // Coils and seeding go on (in one decision, or the seeding at a later one). Measured (LOOP_REPORT, D-053 stress
  // copy): every 255 steps coils and seeding on at 1.02 s, every 272 steps at 1.09 s, never released in 60 s
  // (switchEvents 1, seedingChanges 1, flips 6 at both); max 826 °C at both. Bounds: the measured values plus one.
  expect(run.seedingChanges).toBeGreaterThanOrEqual(1);
  expect(run.seedingChanges).toBeLessThanOrEqual(every === 255 ? STRESS_LIVE_SEED_255 : STRESS_LIVE_SEED_272);
  expect(run.switchEvents).toBeLessThanOrEqual(every === 255 ? STRESS_LIVE_SWITCH_255 : STRESS_LIVE_SWITCH_272);
  expect(run.finalCoils).toEqual([1, 1, 1, 1, 1]);
}, 600_000);
