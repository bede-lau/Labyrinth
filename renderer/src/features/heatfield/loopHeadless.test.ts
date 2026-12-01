// @vitest-environment node
// The control loop run headless on the five-target heated scenario of the plasma explorer: let every diverter
// overheat with the coils off, switch the loop on, and watch 60 s of model time.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fiveTargetScenario, startupSimulation } from '../geometry/heatedEdge';
import { DEFAULT_LOOP_CONFIG, LoopController } from './loopPolicy';
import type { Simulation } from './sim';

const HORIZON_S = 0.25; // PlasmaExplorer's look-ahead and decision interval
/** Margin below the tile limit every loop run must keep (°C, review of D-052 finding 7). */
const MARGIN_C = 25;
const SAMPLE_S = 0.5;

/** The view's scenario on the physical artifact: the coils (a few cm of sweep, D-046) cannot hold the tiles at this
 * power, seeding (D-047) can, which scenarioRegime.test.ts pins. */
function scenario() {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
  return startupSimulation(fiveTargetScenario(saved));
}

const peaks = (sim: Simulation) => Array.from(sim.coils, (_, k) => sim.peakTileC(k));

/**
 * Coils off until every diverter but at most one is over the tile limit (version 11, D-052: the ionisation cost takes
 * ~5 % off the plate load and D1 now peaks just below the limit at the scenario power; every diverter passed it in
 * version 10; not retuned). Returns the model time that took.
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

test('four of the five diverters overheating (version 11), then the loop on: coils and seeding engage, the tiles come under the limit and stay there', () => {
  const sim = scenario();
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
  // Version 11 (D-052, not retuned), measured (LOOP_REPORT): seeding on at 0 s, released at 5 s (the 3 s release
  // look-ahead now passes), on again at 8.75 s; switchEvents 4, flips 18, seedingChanges 3, max after settling
  // 1019 °C. Bounds: the measured values plus one. Version 10 released nothing (1, 6, 1).
  expect(run.switchEvents).toBeGreaterThanOrEqual(1);
  expect(run.switchEvents).toBeLessThanOrEqual(5);
  expect(run.seedingChanges).toBeGreaterThanOrEqual(1);
  expect(run.seedingChanges).toBeLessThanOrEqual(4);
  expect(run.probes).toBeGreaterThan(0); // it did look for a chance to release the seeding
  expect(run.finalCoils).toEqual([1, 1, 1, 1, 1]);
  expect(run.finalSeeding).toBe(sim.model.params.fRadMax);
  expect(run.finalF).toBeCloseTo(sim.model.params.fRadMax, 6);
}, 300_000);

test('loop on from the cold start of the W7-X view scenario (1.1x): seeding engages and every tile stays under the limit', () => {
  const sim = scenario();
  const run = runLoop(sim, 60);
  if (process.env.LOOP_REPORT) writeFileSync(process.env.LOOP_REPORT + '.cold', JSON.stringify({ ...run, samples: undefined }, null, 1));
  expect(run.over).toBe(0);
  expect(run.switchEvents).toBe(1);
  expect(run.seedingChanges).toBe(1); // raised once, never released while the heating persists
  expect(run.finalSeeding).toBe(sim.model.params.fRadMax);
  expect(run.finalCoils).toEqual([1, 1, 1, 1, 1]);
  // Measured (D-052): seeding on at 5.75 s, never released in 60 s at this cadence; max 1147 °C.
  expect(run.maxC).toBeLessThan(sim.model.params.tileLimit - MARGIN_C);
  // The coils alone pass the limit at this power (scenarioRegime.test.ts): seeding holds the tiles well below it.
  expect(Math.max(...run.samples.slice(20))).toBeLessThan(sim.model.params.tileLimit - DEFAULT_LOOP_CONFIG.releaseMarginC);
}, 300_000);

test.each([255, 272])('at a live decision cadence (every %i steps: 1x and 4x frames of 17 steps) the tiles never pass the limit', (every) => {
  // The live app decides on the first animation frame at or after the horizon: every 255 steps at 1x, not 250.
  // Before the guard look-ahead covered the coil response (review 2026-11-24, finding 1), this run caught the
  // overheat one decision late and one sample read ~1207 deg C.
  const sim = scenario();
  const run = runLoop(sim, 60, every);
  if (process.env.LOOP_REPORT) writeFileSync(`${process.env.LOOP_REPORT}.live${every}`, JSON.stringify({ ...run, samples: undefined }, null, 1));
  expect(run.over).toBe(0);
  expect(run.maxC).toBeLessThan(sim.model.params.tileLimit - MARGIN_C);
  // Coils and seeding go on (in one decision, or the seeding at a later one). Version 11 (D-052, not retuned), measured
  // (LOOP_REPORT): every 255 steps seeding on 5.87 s, off 36.47 s, on 40.80 s (switchEvents 4, seedingChanges 3); every
  // 272 steps on 5.71, off 26.38, on 31.01, off 46.51, on 50.86 s (switchEvents 6, seedingChanges 5): released for
  // 4.3–4.6 s, raised again ~20 s apart; max 1147 °C in both. Bounds: the measured values plus one. Version 10 released
  // nothing (switchEvents ≤ 2, flips 6, seedingChanges 1).
  expect(run.seedingChanges).toBeGreaterThanOrEqual(1);
  expect(run.seedingChanges).toBeLessThanOrEqual(every === 255 ? 4 : 6);
  expect(run.switchEvents).toBeLessThanOrEqual(every === 255 ? 5 : 7);
  expect(run.finalCoils).toEqual([1, 1, 1, 1, 1]);
}, 300_000);
