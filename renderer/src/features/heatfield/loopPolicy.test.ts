// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fiveTargetScenario, startupSimulation } from '../geometry/heatedEdge';
import { DEFAULT_LOOP_CONFIG, decideLoop, decideSteps, guardSteps, LoopController, type LoopOutcome } from './loopPolicy';
import { createModel, modelFor, spunUpState } from './model';
import { Simulation } from './sim';
import type { HeatfieldArtifact } from './types';

const saved = (): HeatfieldArtifact => JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const HORIZON_S = 0.25;
/** COIL-ONLY MECHANISM: the coils' own release and hysteresis need tiles that a sweep alone can cool well below the
 * release temperature, with no seeding. The physical sweep (a few cm, D-046) cannot, so the two tests marked
 * "coil-only" run on a copy with a strong, illustrative sweep (0.30 rad, ε 3 %), as the transfer tests run with a share
 * shift. Version 12 (D-053): at the artifact's power the tiles never get hot (~200 °C), so this copy also carries the
 * stress copy's 3x P_heat (below). */
const strongSweep = (): HeatfieldArtifact => {
  const art = saved();
  art.model.parameters.Pheat.value *= 3;
  art.model.parameters.sweepAmplitude.value = 0.3;
  art.model.parameters.epsilon.value = 0.03;
  return art;
};
/** STRESS copy (version 12, D-053): at the view's scenario the tiles stay near 200 °C and the loop is idle, so every
 * test of the escalation (coils, then seeding) runs on an explicitly illustrative copy at 3x P_heat (24.75 MW in the
 * view's scenario, beyond W7-X's ~16 MW; not an operating point), where the physical coils cannot hold the tiles
 * (measured 4–12 s: coils off 1555–1714 °C, every coil on 1412–1540 °C). */
const stressed = (): HeatfieldArtifact => {
  const art = saved();
  art.model.parameters.Pheat.value *= 3;
  return art;
};
const seconds = (sim: Simulation, s: number) => sim.advance(Math.round(s / sim.model.params.dt));

test('version 12 (D-053): at the view scenario no diverter is predicted hot, so a decision switches nothing (4–12 s)', () => {
  const sim = startupSimulation(fiveTargetScenario(saved()));
  const controller = new LoopController(sim, HORIZON_S);
  seconds(sim, 4);
  for (let t = 4; t <= 12; t += 2) {
    const outcome = controller.decide();
    // Measured: the guard forecast's hottest tile stays below 205 °C (the coils-off peak, 202.1 °C).
    expect(Math.max(...outcome.peakTileC)).toBeLessThan(205);
    expect(outcome.coils).toEqual([0, 0, 0, 0, 0]);
    expect(outcome.seeding).toBe(sim.model.params.fRad);
    expect(controller.apply(outcome)).toBe(0);
    seconds(sim, 2);
  }
}, 60_000);

test('stress copy: one diverter predicted hot switches every coil on; nothing is switched while none is', () => {
  const sim = startupSimulation(fiveTargetScenario(stressed()));
  const limit = sim.model.params.tileLimit;
  const controller = new LoopController(sim, HORIZON_S);
  for (;;) {
    const outcome = controller.decide();
    if (outcome.peakTileC.some((t) => t > limit)) {
      // Mixed: some diverters are predicted hot, others are not, and every coil goes on.
      expect(outcome.peakTileC.some((t) => t <= limit)).toBe(true);
      expect(outcome.coils).toEqual([1, 1, 1, 1, 1]);
      return;
    }
    expect(outcome.coils).toEqual([0, 0, 0, 0, 0]); // nothing predicted hot, nothing switched on
    seconds(sim, 0.05); // fine steps, so the first crossing is caught while only the hottest diverters are over
    expect(sim.time).toBeLessThan(20);
  }
}, 60_000);

test('the forecast uses the coils as they are: a cool diverter with its coil on is not switched off before the minimum on-time', () => {
  // A model whose edge heating has gone away: the tiles idle far below the release temperature even with coils off.
  const art = saved();
  const cool = new Float64Array(art.grid.nTheta * art.grid.nPhi).fill(0.3); // 30 % of the nominal heating power
  const model = createModel(art, () => cool);
  const sim = new Simulation(model, model.initialState(), 0);
  seconds(sim, 4);
  expect(Math.max(...[0, 1, 2, 3].map((k) => sim.peakTileC(k)))).toBeLessThan(sim.model.params.tileLimit - DEFAULT_LOOP_CONFIG.releaseMarginC);
  sim.setCoils([1, 1, 1, 1]);
  const controller = new LoopController(sim, HORIZON_S);
  const first = controller.decide();
  expect(first.coils).toEqual([1, 1, 1, 1]);
  expect(first.probed).toBe(false);
  seconds(sim, DEFAULT_LOOP_CONFIG.minOnS - 0.1);
  expect(controller.decide().coils).toEqual([1, 1, 1, 1]);
  seconds(sim, 0.2);
  const later = controller.decide();
  expect(later.probed).toBe(true);
  expect(later.coils).toEqual([0, 0, 0, 0]); // on long enough, and the look-ahead with them off stays below the release temperature
  expect(controller.apply(later)).toBe(4);
  expect(sim.commandedCoils).toEqual([0, 0, 0, 0]);
}, 60_000);

test('coil-only (strong-sweep copy): coils stay on, after the minimum on-time, while the heating that made them necessary persists', () => {
  const model = modelFor(strongSweep()); // unheated, at 3x P_heat: the strong sweep holds the tiles, coils off ~1720 deg C
  const sim = new Simulation(model, spunUpState(model), 0);
  sim.setCoils([1, 1, 1, 1]);
  const controller = new LoopController(sim, HORIZON_S);
  seconds(sim, DEFAULT_LOOP_CONFIG.minOnS + 1);
  const outcome = controller.decide();
  expect(outcome.probed).toBe(true); // it looked, and the look-ahead with the coils off said no
  expect(outcome.coils).toEqual([1, 1, 1, 1]);
  expect(outcome.seeding).toBe(model.params.fRad); // the coils alone hold: no seeding
}, 60_000);

test('coil-only (strong-sweep copy) hysteresis: a coil that is on does not go off while the look-ahead without it passes the release temperature', () => {
  const sim = startupSimulation(fiveTargetScenario(strongSweep()));
  const { tileLimit, dt } = sim.model.params;
  // Coils off until D1 is at about 1180 deg C: below the limit, above the release temperature (1000).
  while (sim.peakTileC(0) < tileLimit - 30 && sim.time < 30) sim.advance(10); // bounded: a model that never heats fails below, not hangs
  expect(sim.peakTileC(0)).toBeGreaterThanOrEqual(tileLimit - 30);
  sim.setCoils([1, 1, 1, 1, 1]);
  seconds(sim, 6); // on for longer than the minimum on-time
  const controller = new LoopController(sim, HORIZON_S);
  controller.memory.onSince.fill(sim.state.n - Math.round(DEFAULT_LOOP_CONFIG.minOnS / dt) - 1);
  const request = controller.request();
  const outcome = decideLoop(sim.model, request);
  // With the coils on the diverters are cool now, but the heating has not gone away: the probe refuses the release.
  expect(outcome.coils).toEqual([1, 1, 1, 1, 1]);
  expect(outcome.probed).toBe(true);
  expect(outcome.nextProbe).toBeGreaterThan(sim.state.n);
  // A refused probe is not repeated until nextProbe.
  controller.memory.nextProbe = outcome.nextProbe;
  expect(controller.decide().probed).toBe(false);
}, 60_000);

test('a decision run in pieces equals the same decision run at once (stress copy, a hot decision)', () => {
  const sim = startupSimulation(fiveTargetScenario(stressed()));
  seconds(sim, 6.5);
  const controller = new LoopController(sim, HORIZON_S);
  const request = controller.request();
  const whole = decideLoop(sim.model, request);
  const run = decideSteps(sim.model, request);
  let pieces = 0;
  for (let r = run.next(); ; r = run.next()) {
    if (r.done) {
      expect(r.value).toEqual(whole);
      break;
    }
    pieces++;
  }
  expect(pieces).toBeGreaterThan(1);
}, 60_000);

/** Run a decision with a given work chunk to its end; the yields (progress, provisional outcomes) are skipped. */
function finish(model: Parameters<typeof decideSteps>[0], request: Parameters<typeof decideSteps>[1], chunk: number) {
  const run = decideSteps(model, request, chunk);
  for (let r = run.next(); ; r = run.next()) if (r.done) return r.value;
}

test('a decision does not depend on how its work is chunked: a hot decision and a release probe, at chunks 7, 10 and 50', () => {
  // Hot: the five-target scenario on the stress copy, every coil off.
  const hot = startupSimulation(fiveTargetScenario(stressed()));
  seconds(hot, 6.5);
  const hotRequest = new LoopController(hot, HORIZON_S).request();
  const hotWhole = decideLoop(hot.model, hotRequest);
  expect(hotWhole.coils).toEqual([1, 1, 1, 1, 1]);
  // Probe: coils on past the minimum on-time with the tiles cool, so the release look-ahead runs.
  const art = saved();
  const coolDrive = new Float64Array(art.grid.nTheta * art.grid.nPhi).fill(0.3); // 30 % of the nominal heating power
  const model = createModel(art, () => coolDrive);
  const cool = new Simulation(model, model.initialState(), 0);
  seconds(cool, 4);
  cool.setCoils([1, 1, 1, 1]);
  const controller = new LoopController(cool, HORIZON_S);
  seconds(cool, DEFAULT_LOOP_CONFIG.minOnS + 0.1);
  const probeRequest = controller.request();
  const probeWhole = decideLoop(cool.model, probeRequest);
  expect(probeWhole.probed).toBe(true);
  for (const chunk of [7, 10, 50]) {
    expect(finish(hot.model, hotRequest, chunk)).toEqual(hotWhole);
    expect(finish(cool.model, probeRequest, chunk)).toEqual(probeWhole);
  }
}, 120_000);

test('stress copy: the escalation is yielded at the first hot sample of each guard forecast, before it ends, and once per control: coils, then seeding', () => {
  const sim = startupSimulation(fiveTargetScenario(stressed()));
  seconds(sim, 6.5);
  const { fRad, fRadMax } = sim.model.params;
  const request = new LoopController(sim, HORIZON_S).request();
  const run = decideSteps(sim.model, request, 10);
  const provisional: { at: number; coils: number[]; seeding: number }[] = [];
  let progress = 0;
  let final: LoopOutcome | undefined;
  for (let r = run.next(); ; r = run.next()) {
    if (r.done) { final = r.value; break; }
    if (typeof r.value === 'number') progress = r.value;
    else provisional.push({ at: progress, coils: r.value.coils, seeding: r.value.seeding });
  }
  const guard = guardSteps(sim.model, request);
  // 2a inside the first guard forecast (the controls in force: coils off), 2b inside the second (every coil on).
  expect(provisional).toHaveLength(2);
  expect(provisional[0]).toEqual({ at: expect.any(Number), coils: [1, 1, 1, 1, 1], seeding: fRad });
  expect(provisional[0]!.at).toBeLessThan(guard);
  expect(provisional[1]).toEqual({ at: expect.any(Number), coils: [1, 1, 1, 1, 1], seeding: fRadMax });
  expect(provisional[1]!.at).toBeGreaterThan(guard);
  expect(provisional[1]!.at).toBeLessThan(2 * guard);
  expect(final!.coils).toEqual([1, 1, 1, 1, 1]);
  expect(final!.seeding).toBe(fRadMax);
}, 60_000);

test('stress copy: the physical coils (D-046) cannot hold the tiles, so the decision raises the seeding target to fRadMax (D-047)', () => {
  const sim = startupSimulation(fiveTargetScenario(stressed()));
  const { tileLimit, dt, fRad, fRadMax, tauRad } = sim.model.params;
  while (sim.peakTileC(0) < tileLimit - 30 && sim.time < 30) sim.advance(10); // bounded: a model that never heats fails below, not hangs
  expect(sim.peakTileC(0)).toBeGreaterThanOrEqual(tileLimit - 30);
  sim.setCoils([1, 1, 1, 1, 1]);
  seconds(sim, 6);
  const controller = new LoopController(sim, HORIZON_S);
  controller.memory.onSince.fill(sim.state.n - Math.round(DEFAULT_LOOP_CONFIG.minOnS / dt) - 1);
  const outcome = decideLoop(sim.model, controller.request()); // the default config, unmodified
  // Every coil on already, and the guard forecast with them is over the limit: 2b, with no release look-ahead.
  expect(Math.max(...outcome.peakTileC)).toBeGreaterThan(tileLimit);
  expect(outcome.coils).toEqual([1, 1, 1, 1, 1]);
  expect(outcome.seeding).toBe(fRadMax);
  expect(outcome.probed).toBe(false);
  // Applied, f follows with the model's lag alone (the loop adds none) and the tiles come under the limit.
  expect(sim.seeding).toBe(fRad);
  expect(controller.apply(outcome)).toBe(1); // one control changed: the seeding
  expect(sim.seeding).toBe(fRadMax);
  seconds(sim, tauRad);
  expect((sim.f - fRad) / (fRadMax - fRad)).toBeCloseTo(1 - Math.exp(-1), 2);
  seconds(sim, 2);
  for (let k = 0; k < 5; k++) expect(sim.peakTileC(k)).toBeLessThan(tileLimit);
}, 60_000);

/** The five-target scenario on the stress copy with every coil on and seeding at fRadMax, both held past the minimum on-time. */
function seededAtStress() {
  const sim = startupSimulation(fiveTargetScenario(stressed()));
  const { tileLimit, dt, fRadMax } = sim.model.params;
  while (sim.peakTileC(0) < tileLimit - 30 && sim.time < 30) sim.advance(10); // bounded: a model that never heats fails below, not hangs
  expect(sim.peakTileC(0)).toBeGreaterThanOrEqual(tileLimit - 30);
  sim.setCoils([1, 1, 1, 1, 1]);
  sim.setSeeding(fRadMax);
  seconds(sim, 6);
  const controller = new LoopController(sim, HORIZON_S);
  const past = sim.state.n - Math.round(DEFAULT_LOOP_CONFIG.minOnS / dt) - 1;
  controller.memory.onSince.fill(past);
  controller.memory.seededSince = past;
  return { sim, controller };
}

test('seeding hysteresis (stress copy): seeding holds the tiles below the release temperature, but the look-ahead without it passes it, so it stays on', () => {
  const { sim, controller } = seededAtStress();
  const { tileLimit, fRadMax } = sim.model.params;
  const releaseC = tileLimit - DEFAULT_LOOP_CONFIG.releaseMarginC;
  for (let k = 0; k < 5; k++) expect(sim.peakTileC(k)).toBeLessThan(releaseC - 200);
  const outcome = controller.decide();
  expect(outcome.probed).toBe(true); // the seeding release was looked at...
  expect(outcome.seeding).toBe(fRadMax); // ...and refused: without it the tiles pass the release temperature
  expect(outcome.coils).toEqual([1, 1, 1, 1, 1]); // and no coil is released while seeding is on
  expect(outcome.nextProbe).toBeGreaterThan(sim.state.n);
  expect(controller.apply(outcome)).toBe(0);
  expect(controller.decide().probed).toBe(false); // a refused probe is not repeated until nextProbe
}, 60_000);

test('release order (physical artifact): with the heating gone, seeding is released first and the coils only in a later decision', () => {
  const art = saved();
  const coolDrive = new Float64Array(art.grid.nTheta * art.grid.nPhi).fill(0.3); // 30 % of the nominal heating power
  const model = createModel(art, () => coolDrive);
  const { fRad, fRadMax } = model.params;
  const sim = new Simulation(model, model.initialState(), 0);
  sim.setCoils([1, 1, 1, 1]);
  sim.setSeeding(fRadMax);
  seconds(sim, 4);
  const controller = new LoopController(sim, HORIZON_S);
  seconds(sim, DEFAULT_LOOP_CONFIG.minOnS + 0.1);
  const first = controller.decide();
  expect(first.probed).toBe(true);
  expect(first.seeding).toBe(fRad); // seeding first...
  expect(first.coils).toEqual([1, 1, 1, 1]); // ...and the coils stay on in that decision
  expect(controller.apply(first)).toBe(1);
  expect(sim.seeded).toBe(false);
  expect(sim.f).toBeGreaterThan(fRad); // f decays with its lag
  seconds(sim, HORIZON_S);
  const second = controller.decide();
  expect(second.probed).toBe(true);
  expect(second.coils).toEqual([0, 0, 0, 0]); // then the coils
  expect(second.seeding).toBe(fRad);
  expect(controller.apply(second)).toBe(4);
}, 60_000);

test('D-051 the loop forecasts with the error-field correction in force and never changes it', () => {
  const art = saved();
  const model = modelFor(art);
  const run = (correction: 'full' | 'none') => {
    const sim = new Simulation(model, spunUpState(model), 0);
    sim.setCorrection(correction);
    const controller = new LoopController(sim, HORIZON_S);
    const req = controller.request();
    expect(req.correction).toBe(correction);
    expect(req.target.correction).toBe(correction);
    const outcome = decideLoop(model, req);
    // The guard forecast runs the model with that correction: its peak over the horizon includes the end state of a plain
    // run with the same correction, so it can be no lower than that state's peak (a forecast under another correction
    // would put a hot divertor's peak below it).
    const ahead = model.advance(sim.state, sim.coils, guardSteps(model, req), undefined, sim.seeding, correction);
    for (let k = 0; k < model.nDiverters; k++) {
      const end = Math.max(...Array.from(ahead.tiles.subarray(k * model.nTheta, (k + 1) * model.nTheta)));
      expect(outcome.peakTileC[k]).toBeGreaterThanOrEqual(end - 1e-9);
    }
    controller.apply(outcome);
    expect(sim.correction).toBe(correction); // a loop decision never touches the correction
    return { outcome, ahead };
  };
  const full = run('full');
  const none = run('none');
  // D4 loses power with no correction (e ≈ 0.44): its forecast peak is lower than with full correction.
  expect(none.outcome.peakTileC[3]).toBeLessThan(full.outcome.peakTileC[3]!);
  expect(Math.max(...Array.from(none.ahead.tiles.subarray(3 * model.nTheta, 4 * model.nTheta)))).toBeLessThan(
    Math.max(...Array.from(full.ahead.tiles.subarray(3 * model.nTheta, 4 * model.nTheta))),
  );
}, 60_000);
