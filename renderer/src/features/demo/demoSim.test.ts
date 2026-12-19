// @vitest-environment node
// The Demo view's simulation: the loop-off overheating, the loop-on protection, switching on after overheating, heating
// off and loop off, all from the same tm5hLoop.ts physics (numbers derived here, not eyeballed).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ecrhNumbers } from '../geometry/Tm5hLoopPanel';
import { CC_PATTERN, SHARES_TRIM, TM5H_TAU_S, tm5hSteady } from '../geometry/tm5hLoop';
import { CC_ON_A, DemoSim, ECRH_HEATING_MW, TIME_ACCEL, TM5H_LIMIT_C, TRACE_MAX, demoNumbers, unitName } from './demoSim';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const Tcool = saved.model.parameters.Tcool.value;
const fRad = saved.model.parameters.fRad.value;
const maxOf = (v: readonly number[]) => Math.max(...v);

/** Run in small steps until `pred` holds; returns the experiment time (s) or null. */
function runUntil(sim: DemoSim, pred: (s: DemoSim) => boolean, limitS: number, stepS = 0.05): number | null {
  const end = sim.t + limitS;
  while (sim.t < end) {
    sim.advance(stepS);
    if (pred(sim)) return sim.t;
  }
  return null;
}

test('A7 the scenario: W7-X ECRH 3.6 MW, P_SOL = 3.6 (1 − f_rad) with heating on, 0 with it off; time sped up ×20', () => {
  const sim = new DemoSim(Tcool, fRad);
  expect(ECRH_HEATING_MW).toBe(3.6);
  expect(TIME_ACCEL).toBe(20);
  expect(sim.pSol).toBeCloseTo(3.6 * (1 - fRad), 12);
  sim.setHeating(false);
  expect(sim.pSol).toBe(0);
  // 1 s of wall time is 20 s of experiment time.
  sim.setHeating(true);
  sim.advanceWall(1);
  expect(sim.t).toBeCloseTo(20, 9);
});

test('A7 loop off, heating on: the hottest divertor crosses 650 °C at ≈ 124 s (≈ 6 s wall) and settles ≈ 741 °C', () => {
  const sim = new DemoSim(Tcool, fRad);
  expect(sim.status()).toBe('warning'); // heading for overheating, none over yet
  const Tss = maxOf(Array.from(tm5hSteady(sim.pSol, SHARES_TRIM, Tcool)));
  const analytic = -TM5H_TAU_S * Math.log((Tss - TM5H_LIMIT_C) / (Tss - Tcool));
  expect(analytic).toBeCloseTo(123.58, 1);
  const cross = runUntil(sim, (s) => s.hottest().tempC >= TM5H_LIMIT_C, 400, 0.01)!;
  expect(cross).not.toBeNull();
  expect(Math.abs(cross - analytic)).toBeLessThan(0.02);
  expect(cross / TIME_ACCEL).toBeGreaterThan(6);
  expect(cross / TIME_ACCEL).toBeLessThan(6.3);
  expect(sim.status()).toBe('overheating');
  expect(unitName(sim.hottest().unit)).toBe('Divertor 5 (top)');
  sim.advance(20 * TM5H_TAU_S);
  expect(Math.round(sim.hottest().tempC)).toBe(741);
  expect(sim.icc).toBe(0);
  expect(sim.coilCurrentsA().every((a) => a === 0)).toBe(true);
});

test('A7 loop on from the start: the coils switch to 480 A at once, nothing reaches 650 °C, it settles ≈ 576 °C', () => {
  const sim = new DemoSim(Tcool, fRad, { loop: true });
  sim.advance(0.1);
  expect(sim.icc).toBe(CC_ON_A);
  expect(sim.coilCurrentsA()).toEqual(CC_PATTERN.map((c) => c * CC_ON_A));
  let peak = 0;
  for (let i = 0; i < 1200; i++) {
    sim.advance(1);
    peak = Math.max(peak, sim.hottest().tempC);
    expect(sim.status()).toBe('protected');
  }
  expect(peak).toBeLessThan(TM5H_LIMIT_C);
  expect(Math.round(sim.hottest().tempC)).toBe(576);
  expect(sim.loopOnTimes).toEqual([0]);
});

test('A7 switching the loop on after overheating: coils to 480 A and every divertor back under 650 °C ≈ 48 s later', () => {
  const sim = new DemoSim(Tcool, fRad);
  sim.advance(600); // settled, loop off: overheating
  expect(sim.status()).toBe('overheating');
  const hot = sim.hottest();
  sim.setLoop(true);
  expect(sim.loopOnTimes).toEqual([600]);
  const back = runUntil(sim, (s) => maxOf(s.temps) < TM5H_LIMIT_C, 600, 0.01)! - 600;
  expect(sim.icc).toBe(CC_ON_A);
  // The hottest unit relaxes from its loop-off value toward its loop-on value: t = τ ln((T0 − Ton)/(650 − Ton)).
  const on = Array.from(tm5hSteady(sim.pSol, Array.from(sim.shares()), Tcool))[hot.unit]!;
  const analytic = TM5H_TAU_S * Math.log((hot.tempC - on) / (TM5H_LIMIT_C - on));
  expect(Math.abs(back - analytic)).toBeLessThan(0.05);
  expect(back).toBeGreaterThan(45);
  expect(back).toBeLessThan(52); // ≈ 48 s of experiment time, under a single τ (≈ 2.4 s wall)
  expect(sim.status()).toBe('protected');
});

test('A7 heating off: every divertor cools toward the coolant temperature and the loop commands 0 A', () => {
  const sim = new DemoSim(Tcool, fRad, { loop: true });
  sim.advance(300);
  expect(sim.icc).toBe(CC_ON_A);
  sim.setHeating(false);
  expect(sim.ctl.command).toBe(0);
  sim.advance(1);
  expect(sim.icc).toBe(0);
  expect(sim.status()).toBe('cooling');
  sim.advance(10 * TM5H_TAU_S);
  for (const T of sim.temps) expect(T - Tcool).toBeLessThan(0.1);
  expect(sim.unitPowersMW().every((p) => p === 0)).toBe(true);
});

test('A7 loop off: the control coils return to 0 A at once (no ramp, no time step)', () => {
  const sim = new DemoSim(Tcool, fRad, { loop: true });
  sim.advance(30);
  expect(sim.icc).toBe(CC_ON_A);
  sim.setLoop(false);
  expect(sim.icc).toBe(0);
  expect(sim.ctl.command).toBe(0);
  expect(sim.coilCurrentsA().every((a) => a === 0)).toBe(true);
});

test('A7 switching the loop on moves heat: the hottest divertor gets less, the power sum stays P_SOL', () => {
  const sim = new DemoSim(Tcool, fRad);
  const before = sim.unitPowersMW();
  sim.setLoop(true);
  sim.advance(1);
  const after = sim.unitPowersMW();
  const u = before.indexOf(maxOf(before));
  expect(after[u]!).toBeLessThan(before[u]! * 0.85);
  expect(after.reduce((a, b) => a + b, 0)).toBeCloseTo(sim.pSol, 9);
  expect(before.reduce((a, b) => a + b, 0)).toBeCloseTo(sim.pSol, 9);
});

test('A7 restart: back to cold at t = 0 with the switches as chosen; the trace is time-stepped, not frame-stepped', () => {
  const sim = new DemoSim(Tcool, fRad);
  for (let i = 0; i < 100; i++) sim.advance(0.37);
  expect(sim.trace.map((p) => p.t).slice(0, 4)).toEqual([0, 1, 2, 3]);
  sim.restart(false, true);
  expect(sim.t).toBe(0);
  expect(sim.heating).toBe(false);
  expect(sim.loop).toBe(true);
  expect(sim.temps.every((T) => T === Tcool)).toBe(true);
  expect(sim.trace).toEqual([{ t: 0, hottestC: Tcool }]);
});

test('A7 the How-it-works numbers are computed and agree with the W7-X Model view (ecrhNumbers)', () => {
  const n = demoNumbers(Tcool, fRad);
  const e = ecrhNumbers(Tcool, fRad);
  expect(n.settled).toEqual(e.settled);
  expect(n.band).toEqual(e.band);
  expect(Math.round(n.settled.off)).toBe(741);
  expect(Math.round(n.settled.on)).toBe(576);
  expect(n.band.off.map(Math.round)).toEqual([622, 859]);
  expect(n.band.on.map(Math.round)).toEqual([485, 667]);
});

test('A7 the switches act at once, with no time step (so they work while paused)', () => {
  const sim = new DemoSim(Tcool, fRad);
  sim.setLoop(true);
  expect(sim.t).toBe(0);
  expect(sim.icc).toBe(CC_ON_A);
  expect(sim.status()).toBe('protected');
  sim.setHeating(false);
  expect(sim.icc).toBe(0);
  expect(sim.status()).toBe('cooling');
  sim.setHeating(true);
  expect(sim.icc).toBe(CC_ON_A);
});

test('A7 the widest stream is the largest power one divertor takes, P_SOL = 3.6 (1 − f_rad) times the hottest share / 10', () => {
  const sim = new DemoSim(Tcool, fRad);
  expect(sim.maxUnitPowerMW).toBeCloseTo((3.6 * (1 - fRad) * Math.max(...SHARES_TRIM)) / 10, 12);
  expect(Math.max(...sim.unitPowersMW())).toBeCloseTo(sim.maxUnitPowerMW, 12);
});

test('A7 the trace keeps at most TRACE_MAX points, the newest ones', () => {
  const sim = new DemoSim(Tcool, fRad);
  sim.advance(TRACE_MAX + 400);
  expect(sim.trace).toHaveLength(TRACE_MAX);
  expect(sim.trace[sim.trace.length - 1]!.t).toBe(TRACE_MAX + 400);
  expect(sim.trace[0]!.t).toBe(401);
});
