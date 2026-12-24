// @vitest-environment node
// D-065: the control panel's physics is the former Demo's, unchanged, now riding on the 3D plasma simulation; what the 3D
// scene draws (streams, labels, coils) comes from the same state; and the heating switch drains and refills the plasma.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { GuardSim } from './guard/guardSim';
import { coreEnergyOf, fiveTargetScenario, startupSimulation } from './heatedEdge';
import { CC_ON_A, SHARES_TRIM, SHARES_TRIM_CC, TIME_ACCEL } from './tm5hLoop';
import { attachTm5hLoop, tm5hPlateReadings } from './tm5hLoopSim';

vi.setConfig({ testTimeout: 60_000 });

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const P = saved.model.parameters;
const IDS = ['D1', 'D2', 'D3', 'D4', 'D5'];

function running() {
  const sim = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(sim, art);
  /** Run to `t` seconds of experiment time, at most 60 model steps a frame, as the view does. */
  const to = (t: number) => {
    const dt = sim.model.params.dt;
    while (sim.time < t / TIME_ACCEL - 1e-9) sim.advance(Math.min(60, Math.max(1, Math.round((t / TIME_ACCEL - sim.time) / dt))));
  };
  return { sim, loop, to };
}

test('D-065 the physics is unchanged: riding on the 3D model, all ten temperatures, the status, the coil current and the countdown equal the stand-alone simulation through every switch', () => {
  const { loop, to } = running();
  const alone = new GuardSim(P.Tcool.value, P.fRad.value);
  const same = (at: string) => {
    expect(loop.guard.t, at).toBeCloseTo(alone.t, 6);
    alone.temps.forEach((T, u) => expect(loop.guard.temps[u]!, `${at}, unit ${u}`).toBeCloseTo(T, 6));
    expect(loop.guard.status(), at).toBe(alone.status());
    expect(loop.guard.icc, at).toBe(alone.icc);
    const a = alone.secondsToLimit(), b = loop.guard.secondsToLimit();
    if (a === null) expect(b, at).toBeNull(); else expect(b!, at).toBeCloseTo(a, 6);
  };
  const both = (t: number, at: string) => { to(t); alone.advance(t - alone.t); same(at); };
  const status: string[] = [];
  const note = () => status.push(alone.status());
  same('cold'); note();
  expect(alone.secondsToLimit()!).toBeCloseTo(123.58, 2);
  both(123, 'just before the limit'); note();
  both(125, 'just past it'); note();
  both(160, 'over the limit');
  loop.setLoop(true); alone.setLoop(true); same('loop on'); note();
  both(300, 'protected'); note();
  loop.setHeating(false); alone.setHeating(false); same('heating off'); note();
  both(360, 'cooling');
  loop.setHeating(true); alone.setHeating(true); same('heating on again');
  loop.setLoop(false); alone.setLoop(false); same('loop off again'); note();
  both(420, 'warming again');
  expect(status).toEqual(['warning', 'warning', 'overheating', 'recovering', 'protected', 'cooling', 'warning']);
  loop.restart(); alone.restart(true, false); same('restart');
  both(130, 'the story again');
  expect(alone.status()).toBe('overheating');
});

test('D-065 the 3D scene shows the same state: streams follow the measured shares (D5 the most), labels read the top units, cues and target match the banner', () => {
  const { loop, to } = running();
  const top = Math.max(...SHARES_TRIM);
  loop.drawnPowers().forEach((p, k) => expect(p).toBeCloseTo(SHARES_TRIM[5 + k]! / top, 12));
  expect(loop.drawnPowers()[4]).toBeCloseTo(1, 12);
  to(160);
  loop.guard.markCues();
  loop.setLoop(true);
  loop.drawnPowers().forEach((p, k) => expect(p).toBeCloseTo(SHARES_TRIM_CC[5 + k]! / top, 12));
  const labels = tm5hPlateReadings(loop, IDS);
  labels.forEach((l, k) => expect(l.text).toBe(`D${k + 1} ▲ ${loop.guard.temps[5 + k]!.toFixed(0)}°C`));
  expect(labels[4]).toMatchObject({ hot: true, cue: 'less', target: 'recovering' });
  expect(labels.slice(0, 4).every((l) => l.target === null)).toBe(true);
  loop.setHeating(false);
  expect(loop.drawnPowers()).toEqual([0, 0, 0, 0, 0]);
  expect(loop.coilCurrentsKA().every((kA) => kA === 0)).toBe(true);
});

test('D-065 the heating switch drains the plasma from its steady state without a jump, and refills it; another simulation is untouched', () => {
  const { sim, loop, to } = running();
  const other = running();
  const core = coreEnergyOf(sim, art, 'ecrh');
  expect(core).not.toBe(coreEnergyOf(other.sim, art, 'ecrh'));
  to(60); // 3 s of plasma time: filled
  const t0 = sim.absoluteTime, W0 = core.energyAt(t0);
  expect(W0 / core.steadyEnergy).toBeCloseTo(1, 3);
  expect(core.lossPower(t0)).toBeCloseTo(3.6, 2);
  loop.setHeating(false);
  // The heaters are off at once, but the stored energy still leaks out: the loss starts where it was and only falls.
  expect(core.heating(t0)).toBe(0);
  expect(core.lossPower(t0)).toBeCloseTo(3.6, 1);
  let last = core.energyAt(t0);
  for (let t = t0 + 0.05; t < t0 + 2; t += 0.05) {
    const W = core.energyAt(t);
    expect(W).toBeLessThan(last);
    expect(W).toBeGreaterThanOrEqual(0);
    // Energy balance: what is lost is what leaked out.
    expect((last - W) / 0.05 / P.MW.value).toBeCloseTo((core.lossPower(t - 0.05) + core.lossPower(t)) / 2, 0);
    last = W;
  }
  // By hand: with τ_E ∝ P^−0.61 and P = W/τ_E, dW/dt = −P gives W/W0 = (1 + b·t/τ)^(−1/b), b = 0.61/0.39 (18 % after 2 s).
  const b = 0.61 / 0.39;
  const T = 1.95;
  expect(core.energyAt(t0 + T) / W0).toBeCloseTo((1 + (b * T) / core.tau) ** (-1 / b), 2);
  to(64); // 0.2 s off: partly drained
  const t1 = sim.absoluteTime, leak = core.lossPower(t1);
  expect(leak).toBeGreaterThan(0.5);
  loop.setHeating(true);
  // Back on: the loss goes on from where it was (no jump, no dip far below it) while the heaters ramp up.
  expect(core.lossPower(t1)).toBeCloseTo(leak, 6);
  for (let t = t1; t < t1 + 0.4; t += 0.02) expect(core.lossPower(t)).toBeGreaterThan(0.5 * leak);
  // Off and on again at one instant (paused): exactly as if nothing had happened.
  to(180);
  const t2 = sim.absoluteTime, later = [0, 0.1, 0.3].map((d) => core.lossPower(t2 + d));
  loop.setHeating(false);
  loop.setHeating(true);
  [0, 0.1, 0.3].forEach((d, i) => expect(core.lossPower(t2 + d)).toBeCloseTo(later[i]!, 9));
  expect(core.energyAt(sim.absoluteTime) / core.steadyEnergy).toBeCloseTo(1, 2);
  expect(coreEnergyOf(other.sim, art, 'ecrh').heating(5)).toBeCloseTo(3.6, 9);
  expect(CC_ON_A).toBe(480);
});
