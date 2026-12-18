// @vitest-environment node
// D-061 (task 01 G14): the control loop protects TM5h with a magnetic field change. The measured unit shares recomputed
// from Gao et al. 2026's Fig. 7 legend fits and checked against the printed Rstd; the interpolation, the settled
// temperature and the exact warm-up; the numbers the view states (claimed vs computed); and the loop, headless and on the
// view's running simulation.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatNumber } from '../../design';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ECRH_HEATING_MW, HEATING_SCENARIOS, fiveTargetScenario, scenarioHeating, startupSimulation } from './heatedEdge';
import { TM5H_LIMIT_C } from './middleTarget';
import { TM5H_ECRH_C, ecrhNumbers } from './Tm5hLoopPanel';
import { dcCoilCurrentsKA } from './fieldChange';
import {
  CC_ON_A, CC_PATTERN, CC_PATTERN_WORDS, CC_PHASE_DEG, CC_RAMP_A_PER_S, CLOCK_REAL_S, GAO_FITS, GAO_RSTD_ERROR, GAO_RSTD_PRINTED, MODULE_CENTRES_DEG, RUN_END_S, SHARES_TRIM,
  SHARES_TRIM_CC, TIME_ACCEL, TM5H_TAU_S, TRIM_A, Tm5hController, UNIT_IDS, attachTm5hLoop, dischargeTime, gaoRstd, gaoUnitPower,
  gaoUnitShares, mainCorrectionFor, sharesAt, tm5hLoopOf, tm5hOnsetMW, tm5hRelax, tm5hRun, tm5hSteady, type GaoDischarge,
} from './tm5hLoop';

vi.setConfig({ testTimeout: 120_000 });

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const P = saved.model.parameters;
const Tcool = P.Tcool.value, fRad = P.fRad.value;
const fixed = (v: ArrayLike<number>, d: number) => Array.from(v, (x) => formatNumber(x, d));
const maxOf = (v: ArrayLike<number>) => Math.max(...Array.from(v));

test('G14 the legend fits as printed (Gao et al. 2026 Fig. 7) and eq. 6 at the module centres 0, 72, 144, −144, −72°', () => {
  expect(GAO_FITS['20240918.036']).toEqual({ lower: [123, 1, 45, 45, 132], upper: [148, 9, -150, 57, -159] });
  expect(GAO_FITS['20240918.051']).toEqual({ lower: [122, 5, -42, 10, -156], upper: [148, 8, -179, 13, -175] });
  expect(GAO_FITS['20240918.032']).toEqual({ lower: [123, 92, -168, 97, 91], upper: [173, 131, 69, 122, 168] });
  expect(MODULE_CENTRES_DEG).toEqual([0, 72, 144, -144, -72]);
  expect(UNIT_IDS).toEqual(['1l', '2l', '3l', '4l', '5l', '1u', '2u', '3u', '4u', '5u']);
  // By hand: a0 + A1 cos(φ − φ1) + A2 cos(2φ − φ2) at φ = 0 for .036 lower: 123 + cos 45° + 45 cos 132°.
  const r = Math.PI / 180;
  expect(gaoUnitPower(GAO_FITS['20240918.036'].lower, 0)).toBeCloseTo(123 + Math.cos(45 * r) + 45 * Math.cos(132 * r), 12);
});

test('G14 the unit shares over the ten-unit mean (lower 1l–5l, upper 1u–5u) recompute D-061 at 4 decimals; hottest 5u 1.5124 → 1.1615', () => {
  expect(fixed(gaoUnitShares('20240918.036'), 4)).toEqual(['0.6907', '1.2392', '0.6032', '1.0665', '0.9391', '0.6420', '1.2720', '1.1413', '0.8936', '1.5124']);
  expect(fixed(gaoUnitShares('20240918.051'), 4)).toEqual(['0.8636', '0.9257', '0.8746', '0.8464', '1.0082', '0.9411', '1.1497', '1.1220', '1.1072', '1.1615']);
  for (const s of [SHARES_TRIM, SHARES_TRIM_CC]) {
    expect(s.reduce((a, b) => a + b, 0) / 10).toBeCloseTo(1, 12);
    expect(UNIT_IDS[s.indexOf(maxOf(s))]).toBe('5u');
  }
});

test('G14 eq. 7 Rstd (mean of the upper and lower population std/mean) reproduces the printed 0.27, 0.067 and 0.75 within Gao\'s 0.03', () => {
  const computed: Record<GaoDischarge, string> = { '20240918.036': '0.267', '20240918.051': '0.069', '20240918.032': '0.750' };
  for (const d of Object.keys(GAO_FITS) as GaoDischarge[]) {
    expect(formatNumber(gaoRstd(d), 3)).toBe(computed[d]);
    expect(Math.abs(gaoRstd(d) - GAO_RSTD_PRINTED[d])).toBeLessThanOrEqual(GAO_RSTD_ERROR);
  }
  expect(GAO_RSTD_PRINTED).toEqual({ '20240918.036': 0.27, '20240918.051': 0.067, '20240918.032': 0.75 });
});

test('G14 interpolation: shares(I) = (1 − x)·s_.036 + x·s_.051, x = I/480 A clamped to [0, 1]', () => {
  expect(CC_ON_A).toBe(480);
  expect(CC_ON_A).toBe(P.controlCurrent.value);
  expect(TRIM_A).toBe(P.trimCurrent.value);
  expect(Array.from(sharesAt(0))).toEqual(Array.from(SHARES_TRIM));
  expect(Array.from(sharesAt(-50))).toEqual(Array.from(SHARES_TRIM));
  sharesAt(480).forEach((s, u) => expect(s).toBeCloseTo(SHARES_TRIM_CC[u]!, 14));
  sharesAt(900).forEach((s, u) => expect(s).toBeCloseTo(SHARES_TRIM_CC[u]!, 14));
  sharesAt(120).forEach((s, u) => expect(s).toBeCloseTo(0.75 * SHARES_TRIM[u]! + 0.25 * SHARES_TRIM_CC[u]!, 14));
  expect(mainCorrectionFor(0)).toBe('trim');
  expect(mainCorrectionFor(239)).toBe('trim');
  expect(mainCorrectionFor(240)).toBe('full');
  expect(mainCorrectionFor(480)).toBe('full');
});

test('G14 settled TM5h by hand: q_u = 3.0·(P(1 − f)/10)·s_u/0.9976, T = 30 + 620·q_u; the lag is exact (step-size independent)', () => {
  const T = tm5hSteady(3.6 * 0.7, [1, 1.5], 30);
  expect(T[0]).toBeCloseTo(30 + 620 * (3 * 0.252 * 1) / 0.9976, 10);
  expect(T[1]).toBeCloseTo(30 + 620 * (3 * 0.252 * 1.5) / 0.9976, 10);
  expect(TM5H_TAU_S).toBe(60);
  // One step of 300 s, 30 steps of 10 s, 3000 of 0.1 s: the same.
  const one = tm5hRelax(30, 740, 300);
  let ten = 30, tenth = 30;
  for (let i = 0; i < 30; i++) ten = tm5hRelax(ten, 740, 10);
  for (let i = 0; i < 3000; i++) tenth = tm5hRelax(tenth, 740, 0.1);
  expect(Math.abs(one - ten)).toBeLessThan(1e-9);
  expect(Math.abs(one - tenth)).toBeLessThan(1e-9);
  expect(one).toBeCloseTo(740 - 710 * Math.exp(-5), 10);
  // 3τ is 95 %: Naujoks' "within about 3 min".
  expect(formatNumber(1 - Math.exp(-180 / TM5H_TAU_S), 2)).toBe('0.95');
});

test('G14 the sourced slope: 2π × 5 Hz × 600 A ≈ 18.8 kA/s (Śleczka 2018), so 0 → 480 A in about 25 ms; the TM5h clock ×20 after 2 s', () => {
  expect(formatNumber(CC_RAMP_A_PER_S / 1000, 2)).toBe('18.85');
  expect(formatNumber((1000 * CC_ON_A) / CC_RAMP_A_PER_S, 1)).toBe('25.5');
  expect([CLOCK_REAL_S, TIME_ACCEL]).toEqual([2, 20]);
  expect(dischargeTime(1)).toBe(1);
  expect(dischargeTime(2)).toBe(2);
  expect(dischargeTime(3)).toBe(22);
  expect(dischargeTime(2 + (RUN_END_S - 2) / 20)).toBeCloseTo(RUN_END_S, 9);
});

test('G14 the stated numbers recomputed (claimed vs computed at printed precision): 741 / 576 °C at 3.6 MW, bands 622–859 and 485–667 °C, onsets 3.14 / 4.09 MW, crossing ≈ 124 s', () => {
  expect(ECRH_HEATING_MW).toBe(3.6);
  expect(HEATING_SCENARIOS.ecrh).toEqual({ id: 'ecrh', label: 'W7-X ECRH 3.6 MW', meanMW: 3.6, modulation: 0 });
  expect(scenarioHeating(art, 'ecrh').mean).toBe(3.6);
  expect(fRad).toBe(0.3);
  const n = ecrhNumbers(Tcool, fRad);
  expect(formatNumber(n.settled.off, 2)).toBe('740.59');
  expect(formatNumber(n.settled.on, 2)).toBe('575.73');
  expect([formatNumber(n.settled.off, 0), formatNumber(n.settled.on, 0)]).toEqual([String(TM5H_ECRH_C.settled.off), String(TM5H_ECRH_C.settled.on)]);
  expect(fixed(n.band.off, 0)).toEqual(TM5H_ECRH_C.band.off.map(String));
  // D-061 printed 513 °C for the loop-on band's lower end; the formula gives 484.78 (the view prints the computed value).
  expect(fixed(n.band.on, 2)).toEqual(['484.78', '666.69']);
  expect(fixed(n.band.on, 0)).toEqual(TM5H_ECRH_C.band.on.map(String));
  expect(formatNumber(n.onsetMW.trim, 2)).toBe(String(TM5H_ECRH_C.onsetMW.trim));
  expect(formatNumber(n.onsetMW.cc, 2)).toBe(String(TM5H_ECRH_C.onsetMW.cc));
  expect(tm5hOnsetMW(SHARES_TRIM, fRad, Tcool)).toBeLessThan(ECRH_HEATING_MW);
  expect(tm5hOnsetMW(SHARES_TRIM_CC, fRad, Tcool)).toBeGreaterThan(ECRH_HEATING_MW);
  // A step from 30 °C to the settled 740.59 °C crosses 650 °C at τ·ln((T_ss − 30)/(T_ss − 650)) = 123.58 s.
  const cross = TM5H_TAU_S * Math.log((n.settled.off - Tcool) / (n.settled.off - TM5H_LIMIT_C));
  expect(formatNumber(cross, 2)).toBe('123.58');
  expect(formatNumber(cross, 0)).toBe(String(TM5H_ECRH_C.crossS));
});

test('G14 headless, loop off: the hottest TM5h (5u) crosses 650 °C at ≈ 124 s and is heading for 741 °C; overheating only from the crossing', () => {
  const off = tm5hRun(art, 'ecrh', null);
  // The chart's run: the core's start-up (τ_E 0.23 s) on model time, then the ×20 clock; 0.25 s grid.
  expect(off.crossS).not.toBeNull();
  expect(Math.abs(off.crossS! - TM5H_ECRH_C.crossS)).toBeLessThanOrEqual(1);
  expect(off.hottestC.every((T, i) => (off.t[i]! < off.crossS! ? T < TM5H_LIMIT_C : T >= TM5H_LIMIT_C))).toBe(true);
  expect(formatNumber(off.final.forecastC, 0)).toBe('741');
  expect(formatNumber(off.final.hottestC, 0)).toBe('736'); // at 300 s, 99.3 % of the way
  expect(off.icc.every((i) => i === 0)).toBe(true);
  // Step-size independent (exact for a constant power): a 2 s grid (8× coarser) gives the same end state at 300 s.
  expect(Math.abs(tm5hRun(art, 'ecrh', null, RUN_END_S, 2).final.hottestC - off.final.hottestC)).toBeLessThan(1e-3); // the core's last 0.1 % of filling, held per step
});

test('G14 headless, loop on from the start: the forecast switches the coils to 480 A as the heating comes in, every unit stays under 650 °C and settles at 576 °C; the coils stay on (no chatter)', () => {
  const on = tm5hRun(art, 'ecrh', 0);
  expect(on.crossS).toBeNull();
  expect(maxOf(on.hottestC)).toBeLessThan(TM5H_LIMIT_C);
  expect(formatNumber(on.final.forecastC, 0)).toBe('576');
  const first = on.icc.findIndex((i) => i > 0);
  expect(on.t[first]!).toBeLessThan(CLOCK_REAL_S); // during the start-up, before TM5h has warmed
  expect(on.icc.slice(first + 1).every((i) => i === CC_ON_A)).toBe(true);
});

test('G14 headless, loop switched on mid-discharge (150 s, already over): the coils switch at once, TM5h bends down and settles under 650 °C', () => {
  const mid = tm5hRun(art, 'ecrh', 150);
  const i150 = mid.t.findIndex((t) => t >= 150);
  expect(mid.hottestC[i150]!).toBeGreaterThan(TM5H_LIMIT_C);
  expect(mid.icc[i150 + 1]).toBe(CC_ON_A);
  expect(mid.hottestC[i150 + 4]!).toBeLessThan(mid.hottestC[i150]!);
  expect(mid.final.hottestC).toBeLessThan(TM5H_LIMIT_C);
  expect(mid.final.forecastC).toBeLessThan(TM5H_LIMIT_C);
});

test('G14 the controller: forecast with the current in force; off → 0 A; on releases only when the settled value without the coils is under the limit', () => {
  const c = new Tm5hController(Tcool);
  const pSol = ECRH_HEATING_MW * (1 - fRad);
  c.loop = true;
  c.advanceTo(1, pSol);
  expect(c.command).toBe(CC_ON_A);
  expect(c.icc).toBe(CC_ON_A); // 25 ms ramp inside a 1 s step
  expect(maxOf(c.forecast())).toBeLessThan(TM5H_LIMIT_C);
  c.advanceTo(2, pSol);
  expect(c.icc).toBe(CC_ON_A); // the forecast at 480 A is under the limit, but without the coils it is not: held
  c.advanceTo(2.01, pSol);
  c.loop = false;
  c.advanceTo(2.02, pSol);
  expect(c.command).toBe(0);
  expect(c.icc).toBeCloseTo(CC_ON_A - CC_RAMP_A_PER_S * 0.01, 6); // ramping down at the slope
  c.advanceTo(2.1, pSol);
  expect(c.icc).toBe(0);
  // At a power where the coils are not needed, the loop releases them.
  c.loop = true;
  c.advanceTo(3, pSol);
  expect(c.icc).toBe(CC_ON_A);
  c.advanceTo(4, 3.0 * (1 - fRad));
  c.advanceTo(5, 3.0 * (1 - fRad));
  expect(c.command).toBe(0);
});

test('G14 on the view\'s running simulation: P_SOL is the model\'s convective power; loop off it starts on trim only; the loop switched on at ~124 s acts at once (480 A, correction full, coils lit), TM5h bends and settles under 650 °C; switched off, I_cc returns to 0 A (trim)', () => {
  const sim = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(sim, art, 'ecrh');
  expect(tm5hLoopOf(sim)).toBe(loop);
  expect(sim.correction).toBe('trim');
  const dt = sim.model.params.dt;
  const toDischarge = (td: number) => {
    const target = td <= CLOCK_REAL_S ? td : CLOCK_REAL_S + (td - CLOCK_REAL_S) / TIME_ACCEL;
    while (sim.time < target - 1e-9) sim.advance(Math.min(60, Math.round((target - sim.time) / dt) || 1));
  };
  toDischarge(3);
  // P_SOL = core loss power × (1 − f) equals the sum of the model's divertor shares.
  expect(loop.pSolNow()).toBeCloseTo(sim.edge().shares.reduce((a, b) => a + b, 0), 9);
  toDischarge(128);
  const before = loop.ctl.hottest();
  expect(before.tempC).toBeGreaterThanOrEqual(TM5H_LIMIT_C);
  expect(UNIT_IDS[before.unit]).toBe('5u');
  expect(formatNumber(before.forecastC, 0)).toBe('741');
  expect(loop.ctl.icc).toBe(0);
  expect(sim.correction).toBe('trim');
  const tempsOff = loop.divertorTemps();
  // Main tiles far below their limit at 3.6 MW.
  expect(Math.max(...[0, 1, 2, 3, 4].map((k) => sim.peakTileC(k)))).toBeLessThan(sim.model.params.tileLimit / 2);
  loop.setLoop(true);
  toDischarge(129);
  expect(loop.ctl.icc).toBe(CC_ON_A);
  expect(sim.correction).toBe('full');
  // The drawn currents are the TM5h loop's n = 2 pattern (the end-tile event's current is not added in this scenario).
  dcCoilCurrentsKA(sim).forEach((v, k) => expect(v).toBeCloseTo(0.48 * CC_PATTERN[k]!, 12));
  expect(loop.ctl.switchedOnAt).toBeGreaterThanOrEqual(128);
  // The heat moves between divertors: D5's TM5h falls, the coolest rise.
  toDischarge(200);
  const tempsOn = loop.divertorTemps();
  expect(tempsOn[4]!).toBeLessThan(tempsOff[4]!);
  expect(loop.ctl.forecast().every((T) => T < TM5H_LIMIT_C)).toBe(true);
  expect(formatNumber(maxOf(loop.ctl.forecast()), 0)).toBe('576');
  toDischarge(RUN_END_S);
  expect(loop.ctl.hottest().tempC).toBeLessThan(TM5H_LIMIT_C);
  expect(loop.trace.some((s) => s.hottestC >= TM5H_LIMIT_C)).toBe(true);
  expect(loop.trace.at(-1)!.hottestC).toBeLessThan(TM5H_LIMIT_C);
  // Off again: the control coils ramp back to 0 A, the main tiles to trim only.
  loop.setLoop(false);
  toDischarge(RUN_END_S + 1);
  expect(loop.ctl.icc).toBe(0);
  expect(sim.correction).toBe('trim');
});

test('G14 the drawn control-coil currents are an n = 2 pattern, I_k = 480 A·cos(2φ_k − 54°): +0.59, 0.00, −0.59, +0.95, −0.95 of 480 A (282, 0, −282, 457, −457 A), summing to 0 (no n = 0 part)', () => {
  expect(CC_PHASE_DEG).toBe(54);
  expect(fixed(CC_PATTERN, 2)).toEqual(['0.59', '0.00', '−0.59', '0.95', '−0.95']);
  expect(fixed(CC_PATTERN.map((c) => CC_ON_A * c), 0)).toEqual(['282', '0', '−282', '457', '−457']);
  expect(Math.abs(CC_PATTERN.reduce((a, b) => a + b, 0))).toBeLessThan(1e-12);
  expect(CC_PATTERN_WORDS).toBe("n = 2 pattern, 480 A amplitude; per-coil sign by an assumed phase convention (Gao 2026 gives the field phase, 54°, not this drawing's mapping)");
  const sim = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(sim, art, 'ecrh');
  loop.ctl.icc = CC_ON_A;
  expect(loop.coilCurrentsKA().map((v) => formatNumber(v, 3))).toEqual(['0.282', '0.000', '−0.282', '0.457', '−0.457']);
});

test('G14 the end-tile event\'s I_cc and the TM5h loop\'s are not added: the ECRH scenario draws the loop\'s pattern only, other scenarios the event\'s', () => {
  const fakeEvent = (sim: ReturnType<typeof startupSimulation>) => {
    (sim as unknown as { event: unknown }).event = { sample: { icc: [0.3, -0.2, 0.1, 0.4] } };
  };
  const today = startupSimulation(art, 'today');
  fakeEvent(today);
  expect(dcCoilCurrentsKA(today)).toEqual([0.3, -0.2, 0.1, 0.4, 0]);
  const ecrh = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(ecrh, art, 'ecrh');
  fakeEvent(ecrh);
  loop.ctl.icc = CC_ON_A;
  dcCoilCurrentsKA(ecrh).forEach((v, k) => expect(v).toBeCloseTo(0.48 * CC_PATTERN[k]!, 12));
  loop.ctl.icc = 0;
  expect(dcCoilCurrentsKA(ecrh).every((v) => v === 0)).toBe(true);
});

test('G14 a reset of the simulation returns the TM5h layer to cold and 0 A with the main tiles on trim, also when the clock was already at 0', () => {
  const sim = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(sim, art, 'ecrh');
  loop.setLoop(true);
  sim.advance(1500); // 1.5 s: the heating is in, the loop has switched the coils on
  expect(loop.ctl.icc).toBe(CC_ON_A);
  expect(sim.correction).toBe('full');
  sim.reset();
  expect(sim.time).toBe(0);
  expect(loop.ctl.icc).toBe(0);
  expect(loop.ctl.t).toBe(0);
  expect(Array.from(loop.ctl.T).every((T) => T === Tcool)).toBe(true);
  expect(sim.correction).toBe('trim');
  expect(loop.loop).toBe(true); // the switch is not part of the state
  // A second reset at t = 0 (Simulation.reset sets the correction back to its default): still trim.
  sim.reset();
  expect(sim.correction).toBe('trim');
  expect(loop.ctl.icc).toBe(0);
});

test('G14 switching the loop off while the simulation is paused returns the control coils to 0 A and the main tiles to trim at once', () => {
  const sim = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(sim, art, 'ecrh');
  loop.setLoop(true);
  sim.advance(1500);
  expect(loop.ctl.icc).toBe(CC_ON_A);
  const n = sim.state.n;
  loop.setLoop(false); // no advance after it
  expect(sim.state.n).toBe(n);
  expect(loop.ctl.icc).toBe(0);
  expect(loop.coilCurrentsKA().every((v) => v === 0)).toBe(true);
  expect(sim.correction).toBe('trim');
});
