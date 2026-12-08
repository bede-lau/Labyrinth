// Version 14 (D-056): the browser port of event.py reproduces the build's event report (artifacts/heatfield.json).
// The build's numbers are references only: every value checked here is recomputed in TypeScript from the parameters.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  cornerBands,
  cornerSummary,
  erfc,
  eventCase,
  eventCommand,
  eventFixtureValues,
  eventGrid,
  eventInputs,
  EventStepper,
  forbiddenIntervals,
  fractions,
  footprint,
  midpointBand,
  runEvent,
  SERIES_EVERY,
  sigmaS,
  strikePosition,
  targetGrid,
  timeAtCurrent,
  toroidalCurrent,
  windowStart,
  zonePeaks,
  type EventInputs,
} from './event';
import { checkEvent, checkHeatfield, type HeatfieldArtifact } from './types';

vi.setConfig({ testTimeout: 30_000 });

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const EV = ART.model.event;
const IN = eventInputs(ART);
const P = IN.p;
const MID = midpointBand(P);
const close = (a: number, b: number, rel = 2e-6, abs = 1e-9) => Math.abs(a - b) <= Math.max(abs, rel * Math.abs(b));
const expectClose = (a: number, b: number, rel = 2e-6, abs = 1e-9) => {
  if (!close(a, b, rel, abs)) expect(a).toBe(b);
};

// The midpoint case is computed once (three runs).
let midCache: ReturnType<typeof eventCase> | undefined;
const mid = () => (midCache ??= eventCase(IN, MID));

test('D-056 the artifact is version 14 with a structurally valid event, and checkEvent refuses a broken one', () => {
  expect(ART.model.version).toBe(14);
  expect(checkHeatfield(ART)).toBeNull();
  expect(checkEvent(EV)).toBeNull();
  expect(checkEvent(undefined)).toMatch(/missing/);
  expect(checkEvent({ ...EV, required: { ...EV.required, loopWithinRating: false as true } })).toMatch(/required/);
  expect(checkEvent({ ...EV, corners: EV.corners.slice(1) })).toMatch(/8 corners/);
  expect(checkEvent({ ...EV, zones: [EV.zones[1]!, EV.zones[0]!, EV.zones[2]!] })).toMatch(/edge, topEnd, main/);
  expect(checkEvent({ ...EV, footprint: { ...EV.footprint, platePeak: [1, 2, 3] } })).toMatch(/four platePeak/);
  expect(checkEvent({ ...EV, corners: EV.corners.map((c, i) => (i === 2 ? { ...c, failureReason: null } : c)) })).toMatch(/keep its reason/);
  expect(checkEvent({ ...EV, limitations: [] })).toMatch(/limitations/);
});

test('D-056 erfc agrees with reference values to 1e-14', () => {
  const ref: [number, number][] = [
    [0, 1], [0.5, 0.4795001221869535], [1, 0.15729920705028513], [1.9, 0.007209570764742524],
    [2, 0.004677734981047266], [3, 2.209049699858544e-5], [5, 1.5374597944280349e-12], [-1, 1.8427007929497148],
  ];
  for (const [x, v] of ref) expect(Math.abs(erfc(x) - v) / v).toBeLessThan(1e-13);
});

test('D-056 the scenario: I_tor(t), the window from 22 kA (t_0 ≈ 28.67 s) to 5τ, and the time grid', () => {
  expectClose(windowStart(P), EV.scenario.t0);
  expectClose(toroidalCurrent(P, windowStart(P)), EV.scenario.itorStart);
  expectClose(toroidalCurrent(P, EV.scenario.tEnd), EV.scenario.itorEnd);
  expect(EV.scenario.tEnd).toBe(P.eventEndTau * P.currentTau);
  expectClose(timeAtCurrent(P, 32), EV.midpoint.coilsOff.summary[2]!.t);
  const g = eventGrid(P);
  expect(g).toMatchObject({ nEnd: 1713, nPre: 286, horizon: 100 });
  // 1714 window samples; every 10th gives the build's series times.
  const ts = Array.from({ length: g.nEnd + 1 }, (_, n) => g.t0 + n * g.dt).filter((_, n) => n % SERIES_EVERY === 0);
  expect(ts.length).toBe(EV.midpoint.series.t.length);
  ts.forEach((t, i) => expectClose(t, EV.midpoint.series.t[i]!));
});

test('D-056 footprint: the plate peaks from the v12 closure, σ_s, power conserved over L_wet,k, the grid and the zones', () => {
  const q = IN.qOfF(P.fRad);
  EV.footprint.platePeak.forEach((v, k) => expectClose(q[k]!, v));
  expectClose(sigmaS(P), EV.footprint.sigma);
  // L_wet,k = P_k·p_k/(q_plate,k·λ_int): the footprint carries exactly the divertor's plate power.
  const edge = IN.model.edge(0, [0, 0, 0, 0], P.fRad, 'full');
  for (let k = 0; k < 4; k++) {
    const power = edge.shares[k]! * edge.plateFraction[k]!;
    expectClose(power, EV.footprint.platePower[k]!);
    expectClose(power / (q[k]! * P.footprintWidth), EV.footprint.wettedLength[k]!);
  }
  const grid = targetGrid(P);
  expect(grid.length).toBe(EV.targetGrid.nCells + 1);
  expectClose(grid[1]!, EV.targetGrid.ds);
  EV.zones.forEach((z) => expect(z.rating).toBe(P[z.id === 'edge' ? 'ratingEdge' : z.id === 'topEnd' ? 'ratingTopEnd' : 'ratingMain']));
  // Zone peaks are the Gaussian at the zone's nearest point; the grid agrees inside the edge tile.
  const s = -0.0067, prof = footprint(P, q[0]!, s, grid);
  const edgeNodes = [...grid].map((x, i) => [x, prof[i]!] as const).filter(([x]) => x <= P.edgeTileLength + 1e-12);
  expectClose(Math.max(...edgeNodes.map(([, v]) => v)), zonePeaks(P, q[0]!, s)[0], 1e-12);
  // The fractions sum to 1 and the gap fraction at 22 kA is the build's 0.567.
  const f = fractions(P, EV.midpoint.startS);
  expect(f.gap + f.target + f.beyond).toBeCloseTo(1, 14);
  expectClose(f.gap, EV.midpoint.coilsOff.gapFraction.atStart);
});

test('D-056 the strike line: towards the gap as I_tor falls below I_∞, away from it with negative I_cc', () => {
  expect(strikePosition(P, MID, P.currentInf)).toBeCloseTo(P.strikeAt43, 15);
  expectClose(strikePosition(P, MID, 22), EV.midpoint.startS);
  expect(strikePosition(P, MID, 22)).toBeLessThan(strikePosition(P, MID, 32));
  expect(strikePosition(P, MID, 32, -0.5)).toBeGreaterThan(strikePosition(P, MID, 32));
});

test('D-056 (a) coils off at the midpoint: the summary rows, the over-rating spans (D1, D4 only), the 43 kA end and the run end', () => {
  const off = mid().coilsOff, ref = EV.midpoint.coilsOff;
  off.summary.forEach((row, i) => {
    const r = ref.summary[i]!;
    expect(row.itor).toBe(r.itor);
    expectClose(row.s, r.s);
    expectClose(row.gapFraction, r.gapFraction);
    row.loadRatio.forEach((z, k) => (['edge', 'topEnd', 'main'] as const).forEach((id) => expectClose(z[id], r.loadRatio[k]![id])));
  });
  // MODEL.md's table at printed precision: 1.170 / 0.885 / 0.869 / 1.160 at 22 kA, 1.187 at 27 kA (D1), gap 0.567.
  expect(off.summary[0]!.loadRatio.map((z) => z.edge.toFixed(3))).toEqual(['1.170', '0.885', '0.869', '1.160']);
  expect(off.summary[1]!.loadRatio[0]!.edge.toFixed(3)).toBe('1.187');
  expect(off.summary[0]!.gapFraction.toFixed(3)).toBe('0.567');
  expect(off.anyOverRating).toBe(true);
  off.overRating.forEach((o, k) => {
    for (const id of ['edge', 'topEnd', 'main'] as const) {
      const r = ref.overRating[k]![id];
      if (r === null) expect(o[id]).toBeNull();
      else {
        expect(o[id]).not.toBeNull();
        expectClose(o[id]!.firstT, r.firstT);
        expectClose(o[id]!.lastT, r.lastT);
        expectClose(o[id]!.lastItor, r.lastItor);
        expectClose(o[id]!.duration, r.duration);
      }
    }
  });
  expect(off.overRating[0]!.edge!.lastT.toFixed(2)).toBe('198.07');
  expect(off.overRating[3]!.edge!.lastT.toFixed(2)).toBe('176.17');
  expect(off.overRating[1]!.edge).toBeNull();
  expect(off.overRating[2]!.edge).toBeNull();
  off.maxLoadRatio.forEach((z, k) => expectClose(z.edge, ref.maxLoadRatio[k]!.edge));
  expect(Math.max(...off.maxLoadRatio.map((z) => z.edge)).toFixed(3)).toBe('1.187');
  expect(off.end43.overRating).toBe(false);
  expect(off.end43.loadRatio[0]!.edge.toFixed(3)).toBe('0.988');
  off.runEnd.loadRatio.forEach((z, k) => expectClose(z.edge, ref.runEnd.loadRatio[k]!.edge));
  expectClose(off.runEnd.t, ref.runEnd.t);
  expectClose(off.gapFraction.atEnd, ref.gapFraction.atEnd);
});

test('D-056 (b) the loop at the midpoint keeps every zone ≤ the 0.9 margin at every window sample, pre-set before t_0', () => {
  const lp = mid().loop, ref = EV.midpoint.loop;
  const run = mid().runs.loop;
  for (const zones of run.ratio) for (const r of zones) for (const v of r) expect(v).toBeLessThanOrEqual(P.loopMargin + 1e-9);
  expect(lp.withinRating).toBe(true);
  expect(lp.maxLoadRatio.toFixed(3)).toBe('0.900');
  expectClose(lp.maxLoadRatio, ref.maxLoadRatio);
  lp.perDivertor.forEach((d, k) => {
    const r = ref.perDivertor[k]!;
    expectClose(d.iccMin, r.iccMin, 2e-6, 1e-9);
    expectClose(d.iccAtStart, r.iccAtStart, 2e-6, 1e-9);
    expectClose(d.iccAtEnd, r.iccAtEnd, 2e-6, 1e-9);
    expect(d.timeAtCap).toBe(r.timeAtCap);
    expect(d.releasedAt).toBe(r.releasedAt);
  });
  // D1 −0.532 kA and D4 −0.528 kA, already at t_0 (the pre-ramp); D2 and D3 never energised.
  expect(lp.perDivertor[0]!.iccAtStart.toFixed(3)).toBe('-0.532');
  expect(lp.perDivertor[3]!.iccMin.toFixed(3)).toBe('-0.528');
  expect(lp.perDivertor[1]!.iccMin).toBe(0);
  expect(lp.perDivertor[2]!.iccMin).toBe(0);
  expect(lp.timeAtCap).toBe(0);
  expect(lp.seedingUsed).toBe(false);
  expect(lp.iccMin).toBeGreaterThanOrEqual(-P.coilCurrentMax);
  // Switched on only at t_0 with I_cc = 0: over the rating for 0.5 s, peaking at 1.187 (reported, not required).
  expectClose(mid().entryWithoutPreramp.maxLoadRatio, EV.midpoint.entryWithoutPreramp.maxLoadRatio);
  expect(mid().entryWithoutPreramp.timeOverRating).toBeCloseTo(EV.midpoint.entryWithoutPreramp.timeOverRating, 9);
  expect(mid().pass).toBe(true);
});

test('D-056 every value of the build series is reproduced by the browser runs (1 s sampling)', () => {
  const se = EV.midpoint.series, { off, loop } = mid().runs;
  se.t.forEach((t, j) => {
    const i = j * SERIES_EVERY;
    expectClose(off.t[i]!, t);
    expectClose(off.itor[i]!, se.itor[j]!);
    expectClose(off.s[0]![i]!, se.sOff[j]!, 2e-6, 1e-9);
    expectClose(off.gap[0]![i]!, se.gapFractionOff[j]!);
    for (let k = 0; k < 4; k++) {
      expectClose(off.ratio[k]![0]![i]!, se.edgeRatioOff[k]![j]!);
      expectClose(loop.ratio[k]![0]![i]!, se.edgeRatioLoop[k]![j]!);
      expectClose(Math.max(loop.ratio[k]![0]![i]!, loop.ratio[k]![1]![i]!, loop.ratio[k]![2]![i]!), se.maxZoneRatioLoop[k]![j]!);
      expectClose(loop.icc[k]![i]!, se.icc[k]![j]!, 2e-6, 1e-8);
      expectClose(loop.s[k]![i]!, se.sLoop[k]![j]!, 2e-6, 1e-9);
    }
  });
});

test('D-056 the 8 band corners: every corner overloads coils off; 6 pass with the loop, the two with s_43 3 cm, k_I 0.40 fail', () => {
  const bands = cornerBands(P);
  expect(bands).toEqual(EV.corners.map((c) => c.band));
  bands.forEach((b, i) => {
    const c = cornerSummary(eventCase(IN, b));
    const r = EV.corners[i]!;
    expect(c.coilsOffOverRating).toBe(true);
    expect(c.pass).toBe(r.pass);
    expect(c.loopWithinRating).toBe(r.loopWithinRating);
    expect(c.end43OverRating).toBe(r.end43OverRating);
    expectClose(c.loopMaxLoadRatio, r.loopMaxLoadRatio);
    expectClose(c.iccMin, r.iccMin, 2e-6, 1e-9);
    expect(c.loopTimeOverRating).toBeCloseTo(r.loopTimeOverRating, 9);
    expectClose(c.startS, r.startS, 2e-6, 1e-9);
    if (r.edgeFirstOverItor === null) expect(c.edgeFirstOverItor).toBeNull();
    else expectClose(c.edgeFirstOverItor!, r.edgeFirstOverItor);
  });
  const failing = EV.corners.filter((c) => !c.pass);
  expect(failing.map((c) => [c.band.s43, c.band.kI])).toEqual([[0.03, 0.004], [0.03, 0.004]]);
  expect(failing.map((c) => c.loopTimeOverRating.toFixed(1))).toEqual(['0.9', '0.7']);
});

test('D-056 the event fixtures: the computed side agrees with the build at its printed precision', () => {
  const v = eventFixtureValues(P, IN.qOfF(P.fRad));
  for (const f of EV.fixtures) {
    const c = v[f.id];
    if (typeof f.computed === 'string') expect(c).toBe(f.computed);
    else expect(Number(c).toFixed(f.printedDecimals + 2)).toBe(Number(f.computed).toFixed(f.printedDecimals + 2));
  }
  expect(v['holbe-lore-edge-overload']).toBe('overloaded at 22–32 kA, acceptable at 43 kA');
  expect(EV.fixtures.find((f) => f.id === 'lore-shift-transform')!.matches).toBe(false);
});

test('D-056 the policy: the least negative safe candidate, the earliest-time fallback, and the cap with seeding', () => {
  const q = IN.qOfF(P.fRad)[0]!;
  // Below every m·rating: no forbidden interval, target 0.
  expect(forbiddenIntervals(P, 1.7)).toEqual([]);
  expect(eventCommand(P, 1.7, [0.01, 0.02], MID.kcc)).toEqual({ target: 0, seeding: false });
  // One forbidden interval around the edge tile: the line is put exactly at its upper end.
  const [[, h]] = forbiddenIntervals(P, q) as [[number, number]];
  const c = eventCommand(P, q, [0.0, 0.01], MID.kcc);
  expect(c.seeding).toBe(false);
  expect(c.target).toBeCloseTo(-(h - 0.0) / MID.kcc, 12);
  // A load the main area cannot hold anywhere on the element: −cap and seeding (a labelled stress value, 12 MW/m²).
  const stress = eventCommand(P, 12, [0.3], MID.kcc);
  expect(stress).toEqual({ target: -P.coilCurrentMax, seeding: true });
});

test('D-056 seeding backup (labelled test-only stress copy: plate peaks ×6): requested only while the coils at the cap cannot hold the unseeded load', () => {
  const stressed: EventInputs = { ...IN, qOfF: (f) => IN.qOfF(f).map((v) => 6 * v) };
  const run = runEvent(stressed, MID, true);
  expect(run.seeding.some(Boolean)).toBe(true);
  // f follows the target up from fRad with the lag, never above fRadMax.
  expect(Math.max(...run.f)).toBeGreaterThan(P.fRad);
  expect(Math.max(...run.f)).toBeLessThanOrEqual(P.fRadMax + 1e-12);
});

test('D-056 the stepper: the live view and the headless run are the same steps (loop switched on at t_0 without the pre-ramp)', () => {
  const st = new EventStepper(IN, MID, { loop: true });
  const run = runEvent(IN, MID, true, false);
  for (let n = 0; n < 40; n++) {
    const x = st.sample();
    expect(x.t).toBe(run.t[n]);
    expect(x.icc[0]).toBe(run.icc[0]![n]);
    expect(x.ratio[0]![0]).toBe(run.ratio[0]![0]![n]);
    st.step();
  }
  // Without the pre-ramp the edge tile of D1 is over its rating at t_0 (1.170) while the coil ramps.
  expect(run.ratio[0]![0]![0]!).toBeGreaterThan(1);
});
