// @vitest-environment node
// The control panel's simulation: the loop-off overheating, the loop-on protection, switching on after overheating, heating
// off and loop off, all from the same tm5hLoop.ts physics (numbers derived here, not eyeballed).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../../heatfield/types';
import { ecrhNumbers } from '../Tm5hLoopPanel';
import { CC_PATTERN, SHARES_TRIM, TM5H_TAU_S, tm5hSteady } from '../tm5hLoop';
import { CC_ON_A, GuardSim, ECRH_HEATING_MW, TIME_ACCEL, TM5H_LIMIT_C, TRACE_MAX, TRACE_STEP_S, guardNumbers, unitName } from './guardSim';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../../artifacts/heatfield.json'), 'utf8'));
const Tcool = saved.model.parameters.Tcool.value;
const fRad = saved.model.parameters.fRad.value;
const maxOf = (v: readonly number[]) => Math.max(...v);

/** Run in small steps until `pred` holds; returns the experiment time (s) or null. */
function runUntil(sim: GuardSim, pred: (s: GuardSim) => boolean, limitS: number, stepS = 0.05): number | null {
  const end = sim.t + limitS;
  while (sim.t < end) {
    sim.advance(stepS);
    if (pred(sim)) return sim.t;
  }
  return null;
}

test('A7 the scenario: W7-X ECRH 3.6 MW, P_SOL = 3.6 (1 − f_rad) with heating on, 0 with it off; time sped up ×20', () => {
  const sim = new GuardSim(Tcool, fRad);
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
  const sim = new GuardSim(Tcool, fRad);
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
  const sim = new GuardSim(Tcool, fRad, { loop: true });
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
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(600); // settled, loop off: overheating
  expect(sim.status()).toBe('overheating');
  const hot = sim.hottest();
  sim.setLoop(true);
  expect(sim.loopOnTimes).toEqual([600]);
  expect(sim.status()).toBe('recovering'); // still over, but the fix is working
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
  const sim = new GuardSim(Tcool, fRad, { loop: true });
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
  const sim = new GuardSim(Tcool, fRad, { loop: true });
  sim.advance(30);
  expect(sim.icc).toBe(CC_ON_A);
  sim.setLoop(false);
  expect(sim.icc).toBe(0);
  expect(sim.ctl.command).toBe(0);
  expect(sim.coilCurrentsA().every((a) => a === 0)).toBe(true);
});

test('A7 switching the loop on moves heat: the hottest divertor gets less, the power sum stays P_SOL', () => {
  const sim = new GuardSim(Tcool, fRad);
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
  const sim = new GuardSim(Tcool, fRad);
  for (let i = 0; i < 100; i++) sim.advance(0.37);
  expect(sim.trace.map((p) => p.t).slice(0, 4)).toEqual([0, 1, 2, 3]);
  sim.restart(false, true);
  expect(sim.t).toBe(0);
  expect(sim.heating).toBe(false);
  expect(sim.loop).toBe(true);
  expect(sim.temps.every((T) => T === Tcool)).toBe(true);
  expect(sim.trace).toEqual([{ t: 0, hottestC: Tcool, forecastC: Tcool, icc: 0 }]);
});

test('A7 the How-it-works numbers are computed and agree with the W7-X Model view (ecrhNumbers)', () => {
  const n = guardNumbers(Tcool, fRad);
  const e = ecrhNumbers(Tcool, fRad);
  expect(n.settled).toEqual(e.settled);
  expect(n.band).toEqual(e.band);
  expect(Math.round(n.settled.off)).toBe(741);
  expect(Math.round(n.settled.on)).toBe(576);
  expect(n.band.off.map(Math.round)).toEqual([622, 859]);
  expect(n.band.on.map(Math.round)).toEqual([485, 667]);
});

test('A7 the switches act at once, with no time step (so they work while paused)', () => {
  const sim = new GuardSim(Tcool, fRad);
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
  const sim = new GuardSim(Tcool, fRad);
  expect(sim.maxUnitPowerMW).toBeCloseTo((3.6 * (1 - fRad) * Math.max(...SHARES_TRIM)) / 10, 12);
  expect(Math.max(...sim.unitPowersMW())).toBeCloseTo(sim.maxUnitPowerMW, 12);
});

test('A7 the trace keeps at most TRACE_MAX points, the newest ones', () => {
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(TRACE_MAX + 400);
  expect(sim.trace).toHaveLength(TRACE_MAX);
  expect(sim.trace[sim.trace.length - 1]!.t).toBe(TRACE_MAX + 400);
  expect(sim.trace[0]!.t).toBe(401);
});

/** The first trace time at which `pred` holds on the hottest divertor. */
const firstTrace = (sim: GuardSim, from: number, pred: (c: number) => boolean) => sim.trace.find((p) => p.t > from && pred(p.hottestC))!.t;

test('A7 recovering when a unit is over and the forecast settles under; loop off and heating on over the limit is overheating', () => {
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(300);
  expect(sim.status()).toBe('overheating');
  expect(sim.bannerUnit()).toBe(sim.hottest().unit);
  sim.setLoop(true);
  expect(maxOf(sim.forecast())).toBeLessThan(TM5H_LIMIT_C);
  expect(sim.status()).toBe('recovering');
  expect(unitName(sim.bannerUnit()!)).toBe('Divertor 5 (top)');
  sim.setLoop(false);
  expect(sim.status()).toBe('overheating');
  sim.setLoop(true);
  sim.advance(120);
  expect(sim.status()).toBe('protected');
  expect(sim.bannerUnit()).toBeNull();
});

test('A7 heating off while over the limit is recovering, not overheating', () => {
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(300);
  expect(sim.status()).toBe('overheating');
  sim.setHeating(false);
  expect(sim.status()).toBe('recovering');
  expect(sim.secondsToLimit()).not.toBeNull();
});

test('A7 secondsToLimit (warning): τ ln((T0 − Tss)/(650 − Tss)) matches the stepped crossing within one trace step', () => {
  const sim = new GuardSim(Tcool, fRad);
  const predicted = sim.secondsToLimit()!;
  const Tss = maxOf(sim.forecast());
  expect(predicted).toBeCloseTo(TM5H_TAU_S * Math.log((Tcool - Tss) / (TM5H_LIMIT_C - Tss)), 9);
  sim.advance(400);
  const stepped = firstTrace(sim, 0, (c) => c >= TM5H_LIMIT_C);
  expect(stepped - predicted).toBeGreaterThanOrEqual(0);
  expect(stepped - predicted).toBeLessThan(TRACE_STEP_S);
  // Part-way, it counts down by the time elapsed.
  const mid = new GuardSim(Tcool, fRad);
  mid.advance(50);
  expect(mid.secondsToLimit()!).toBeCloseTo(predicted - 50, 6);
});

test('A7 secondsToLimit (recovering): time until every unit is back under, within one trace step; null when it never crosses', () => {
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(600);
  expect(sim.secondsToLimit()).toBeNull(); // over and staying over with the loop off
  sim.setLoop(true);
  const predicted = sim.secondsToLimit()!;
  expect(predicted).toBeGreaterThan(40);
  sim.advance(200);
  const stepped = firstTrace(sim, 600, (c) => c < TM5H_LIMIT_C) - 600;
  expect(stepped - predicted).toBeGreaterThanOrEqual(0);
  expect(stepped - predicted).toBeLessThan(TRACE_STEP_S);
  expect(sim.secondsToLimit()).toBeNull(); // protected: settled under, nothing crossing
  sim.setHeating(false);
  expect(sim.secondsToLimit()).toBeNull();
});

test('A7 secondsToLimit after a heating toggle names the first unit to cross, not only the forecast hottest', () => {
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(90);
  sim.setHeating(false);
  sim.advance(30);
  sim.setHeating(true);
  const t = sim.secondsToLimit()!;
  const T = sim.temps, ss = sim.forecast();
  const each = T.map((T0, u) => (ss[u]! > TM5H_LIMIT_C ? TM5H_TAU_S * Math.log((T0 - ss[u]!) / (TM5H_LIMIT_C - ss[u]!)) : Infinity));
  expect(t).toBeCloseTo(Math.min(...each), 9);
});

test('A7 predictHottest(dt) is the hottest divertor the sim reaches dt later (same exponential)', () => {
  for (const loop of [false, true]) {
    const sim = new GuardSim(Tcool, fRad, { loop });
    sim.advance(70);
    const p = [10, 60, 150].map((dt) => sim.predictHottest(dt));
    const run = new GuardSim(Tcool, fRad, { loop });
    run.advance(70);
    const got = [10, 50, 90].map((dt) => { run.advance(dt); return run.hottest().tempC; });
    p.forEach((v, i) => expect(v).toBeCloseTo(got[i]!, 6));
  }
});

test('A7 in warning the banner names the unit that crosses 650 °C first: the one the countdown and the chart dot time', () => {
  const check = (sim: GuardSim) => {
    expect(sim.status()).toBe('warning');
    const T = sim.temps, ss = sim.forecast();
    const times = T.map((T0, u) => (ss[u]! > TM5H_LIMIT_C ? TM5H_TAU_S * Math.log((T0 - ss[u]!) / (TM5H_LIMIT_C - ss[u]!)) : Infinity));
    const first = times.indexOf(Math.min(...times));
    expect(sim.bannerUnit()).toBe(first);
    expect(sim.limitCrossing()!.unit).toBe(first);
    expect(sim.secondsToLimit()!).toBeCloseTo(times[first]!, 9);
    // Stepping confirms that unit is the first over.
    const run = new GuardSim(Tcool, fRad);
    Object.assign(run, { ctl: Object.assign(Object.create(Object.getPrototypeOf(sim.ctl)), sim.ctl, { T: Float64Array.from(sim.ctl.T) }), heating: sim.heating });
    while (run.hottest().tempC < TM5H_LIMIT_C) run.advance(0.05);
    expect(run.hottest().unit).toBe(first);
  };
  check(new GuardSim(Tcool, fRad));
  // After the loop held the field corrected for a while and then went off, the units start from different temperatures.
  const sim = new GuardSim(Tcool, fRad, { loop: true });
  sim.advance(400);
  sim.setLoop(false);
  check(sim);
});

test('A7 secondsToLimit mirrors status(): over the limit and some unit still forecast over gives null', () => {
  const sim = new GuardSim(Tcool, fRad);
  sim.advance(600);
  expect(sim.status()).toBe('overheating');
  expect(sim.secondsToLimit()).toBeNull();
  expect(sim.limitCrossing()).toBeNull();
});
