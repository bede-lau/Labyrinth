// Version 14 (D-056): the live end-tile event in the W7-X Model view, the control-coils note, the build's event notes
// (statements, band corners with their failures, fixtures claimed vs computed, limitations), and the coils' lit state.
// D-057: the end tile is rated 5 MW/m² (ratingEdge, read from the artifact), so at W7-X power no zone is over its rating
// and nothing warns. The loop's response (pre-ramp, ramp, over-rating time) is exercised on STRESS, a test-only copy
// at the D-056 rating of 2 MW/m² (the gap-side tile's), never shown in the view.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ControlLoop } from '../heatfield/ControlLoop';
import { createModel } from '../heatfield/model';
import { eventInputs } from '../heatfield/event';
import { EventSim, Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import { coilGlow, edgeTileShade } from './divertorTargets';
import { buildSummary, ControlCoilsNote, EdgeTileEvent, EdgeTileStatus, EventNotes, GAP_SIDE_RATING_MW, PREDICTED_WORDS } from './EdgeTileEvent';
import { formatNumber } from '../../design';

vi.setConfig({ testTimeout: 30_000 });

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const EV = ART.model.event;
const IN = eventInputs(ART);
const P = ART.model.parameters;
/** Test-only copy at the D-056 rating (2 MW/m², the gap-side tile's), to drive the loop and the over-rating display. */
const STRESS = (() => {
  const a = JSON.parse(JSON.stringify(ART)) as HeatfieldArtifact;
  a.model.parameters.ratingEdge.value = GAP_SIDE_RATING_MW;
  return a;
})();

function simWithEvent(art: HeatfieldArtifact = ART) {
  const model = createModel(art);
  const sim = new Simulation(model, model.initialState());
  sim.attachEvent(new EventSim(eventInputs(art)));
  return sim;
}

test('D-057 live panel: time in the pulse from t_0 with I_tor; coils off every end tile is within its rating (read from the artifact), nothing warns', () => {
  const sim = simWithEvent();
  render(<EdgeTileEvent sim={sim} art={ART} />);
  const panel = screen.getByTestId('edge-tile-event');
  expect(panel).toHaveTextContent(PREDICTED_WORDS);
  expect(screen.getByTestId('event-clock')).toHaveTextContent('t = 28.7 s in the pulse');
  expect(screen.getByTestId('event-clock')).toHaveTextContent('Itor = 22.0 kA');
  // The pre-ramp, stated honestly, from the build's report.
  const pre = screen.getByTestId('event-preramp');
  const entry = EV.midpoint.entryWithoutPreramp;
  expect(pre).toHaveTextContent('limited phase the model does not cover');
  expect(pre).toHaveTextContent(`build result · not this run: switched on only at t₀, ${formatNumber(entry.timeOverRating, 1)} s over a rating`);
  expect(pre).not.toHaveTextContent(/edge tile can be over/);
  // 22 kA, coils off: each zone's load against the artifact's rating; D-057: none over it.
  const x = sim.event!.sample;
  const rating = P.ratingEdge.value;
  expect(screen.getByRole('columnheader', { name: 'End tile (MW/m²)' })).toBeInTheDocument();
  expect(screen.getByTestId('event-row-0')).toHaveTextContent(`${formatNumber(x.loads[0]![0]!, 2)} / ${formatNumber(rating, 0)}`);
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('0.57');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('0.000 / ±2.5');
  for (let k = 0; k < 4; k++) {
    expect(screen.getByTestId('event-row-' + k)).toHaveAttribute('data-over', String(Math.max(...x.ratio[k]!) > 1));
    expect(Math.max(...x.ratio[k]!)).toBeLessThanOrEqual(1);
  }
  expect(screen.queryByTestId(/^event-over-/)).toBeNull();
  expect(panel).toHaveAttribute('data-over', 'false');
  // The qualification is read from the artifact and placed against the design value, not resolved.
  expect(panel).toHaveTextContent(`qualified to ${formatNumber(P.qualificationEdge.value, 0)} MW/m²`);
  expect(panel).toHaveTextContent(P.qualificationEdge.value < rating ? 'below the design value' : /above|equal to/);
  expect(panel).not.toHaveTextContent(/edge tile/i);
});

test('D-056 live panel (STRESS copy at 2 MW/m²): coils off, D1 and D4 are over and marked; the panel warns only then', () => {
  const sim = simWithEvent(STRESS);
  render(<EdgeTileEvent sim={sim} art={STRESS} />);
  expect(screen.getByTestId('event-row-0')).toHaveAttribute('data-over', 'true');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent(`/ ${formatNumber(GAP_SIDE_RATING_MW, 0)}`);
  expect(screen.getByTestId('event-over-0')).toHaveTextContent('over its rating');
  expect(screen.getByTestId('event-row-1')).toHaveAttribute('data-over', 'false');
  expect(screen.getByTestId('event-row-3')).toHaveAttribute('data-over', 'true');
  expect(screen.getByTestId('edge-tile-event')).toHaveAttribute('data-over', 'true');
});

test('D-056 live panel (STRESS copy): the loop switched on mid-pulse ramps I_cc from 0 and brings the end tile within its rating', () => {
  const sim = simWithEvent(STRESS);
  render(<EdgeTileEvent sim={sim} art={STRESS} />);
  act(() => sim.event!.setLoop(true));
  // 0.3 s later: ramping at 1 kA/s, still over.
  act(() => sim.event!.advanceTo(0.3));
  expect(sim.event!.sample.icc[0]).toBeCloseTo(-0.3, 9);
  expect(screen.getByTestId('event-row-0')).toHaveAttribute('data-over', 'true');
  act(() => sim.event!.advanceTo(5));
  const x = sim.event!.sample;
  expect(x.icc[0]).toBeLessThan(-0.4);
  expect(x.icc[1]).toBe(0);
  expect(Math.max(...x.ratio.flat())).toBeLessThanOrEqual(ART.model.parameters.loopMargin.value + 1e-9);
  expect(screen.getByTestId('edge-tile-event')).toHaveAttribute('data-over', 'false');
  expect(screen.getByTestId('event-clock')).toHaveTextContent('t = 33.7 s in the pulse');
  // Coil lit state: clearly lit with any current (floor 0.5, rising with |I_cc| / 2.5 kA); dim at 0.
  expect(coilGlow(x.icc[0], 2.5)).toBeCloseTo(0.5 + 0.5 * Math.abs(x.icc[0]!) / 2.5, 12);
  expect(coilGlow(x.icc[1], 2.5)).toBe(0);
  // The event follows the simulation's clock and resets with it.
  act(() => sim.reset());
  expect(sim.event!.sample.t).toBeCloseTo(EV.scenario.t0, 5);
  expect(sim.event!.loop).toBe(true); // the switch is kept; the state is back at t_0 with I_cc = 0
  expect(sim.event!.sample.icc).toEqual([0, 0, 0, 0]);
});

test('D-056 the coils are clearly lit with any current (floor 0.5, rising to 1 at the cap), clamped, and dim without a current', () => {
  expect(coilGlow(0, 2.5)).toBe(0);
  expect(coilGlow(5e-4, 2.5)).toBe(0);
  expect(coilGlow(undefined, 2.5)).toBe(0);
  expect(coilGlow(-0.5, 2.5)).toBeCloseTo(0.6, 12);
  expect(coilGlow(-1.25, 2.5)).toBe(0.75);
  expect(coilGlow(-2.5, 2.5)).toBe(1);
  expect(coilGlow(-4, 2.5)).toBe(1);
  expect(coilGlow(-1, 0)).toBe(0);
  expect(coilGlow(Number.NaN, 2.5)).toBe(0);
});

test('D-056 the drawn edge tile: warm up to the loop margin, the warning colour from the margin, full at and over the rating', () => {
  expect(edgeTileShade(0, 0.9)).toEqual({ warm: 0, hot: 0 });
  expect(edgeTileShade(0.45, 0.9)).toEqual({ warm: 0.5, hot: 0 });
  expect(edgeTileShade(0.898, 0.9).hot).toBe(0);
  expect(edgeTileShade(0.95, 0.9).hot).toBeCloseTo(0.5, 9);
  expect(edgeTileShade(1.0, 0.9)).toEqual({ warm: 1, hot: 1 });
  expect(edgeTileShade(1.187, 0.9)).toEqual({ warm: 1, hot: 1 });
  expect(edgeTileShade(Number.NaN, 0.9)).toEqual({ warm: 0, hot: 0 });
});

test('D-056 status beside the switch: nothing claimed before the plasma is started', () => {
  const sim = simWithEvent();
  render(<EdgeTileStatus sim={sim} />);
  const status = screen.getByTestId('edge-tile-status');
  expect(status).toHaveAttribute('data-over', 'idle');
  expect(status).toHaveTextContent('End tiles (model, ' + PREDICTED_WORDS + '): shown once the plasma is started');
  expect(status).not.toHaveTextContent(/over|rating:|overheat/i);
  // Started: within rating (D-057), no warning; Power off (reset) returns to idle.
  act(() => { sim.event!.start(); });
  expect(status).toHaveAttribute('data-over', 'false');
  act(() => sim.reset());
  expect(sim.event!.started).toBe(false);
  expect(status).toHaveAttribute('data-over', 'idle');
});

test('D-057 status beside the switch: the end tiles within their rating at W7-X power (highest × of the artifact rating), why the old warning went, no warning icon', () => {
  const sim = simWithEvent();
  const view = render(<EdgeTileStatus sim={sim} />);
  const status = screen.getByTestId('edge-tile-status');
  act(() => { expect(sim.event!.start()).toBe(false); }); // loop off: no pre-ramp
  const x = sim.event!.sample;
  const highest = Math.max(...x.ratio.map((r) => r[0]!));
  expect(highest).toBeLessThan(1);
  expect(status).toHaveAttribute('data-over', 'false');
  expect(status).toHaveTextContent(
    `End tiles within their heat-flux rating at W7-X power (highest ${formatNumber(highest, 2)}× of ${formatNumber(P.ratingEdge.value, 0)} MW/m²).`);
  expect(screen.getByTestId('edge-tile-rating-history')).toHaveTextContent(
    `An earlier version compared this load with the ${GAP_SIDE_RATING_MW} MW/m² of the side tile facing the pumping gap, which takes radiation, not the strike line (Boscary et al.).`);
  expect(status).toHaveTextContent('(model · heat flux, not temperature');
  expect(status).toHaveTextContent(PREDICTED_WORDS);
  expect(status).toHaveTextContent('control coils off (0 kA) · loop off');
  expect(status).not.toHaveTextContent(/over their|overheat|edge tile|edge flux/i);
  expect(view.container.querySelector('svg')).toBeNull(); // no alert (nor check) icon within rating
});

test('D-056 status (STRESS copy at 2 MW/m²): coils off the end tiles of D1 and D4 are over their heat-flux rating; the loop on brings them within it', () => {
  const sim = simWithEvent(STRESS);
  const view = render(<EdgeTileStatus sim={sim} />);
  const status = screen.getByTestId('edge-tile-status');
  act(() => { expect(sim.event!.start()).toBe(false); }); // loop off: no pre-ramp
  expect(status).toHaveAttribute('data-over', 'true');
  expect(status).toHaveTextContent('End tiles over their heat-flux rating: D1, D4');
  expect(status).toHaveTextContent(`highest 1.17× of ${GAP_SIDE_RATING_MW} MW/m²`);
  expect(view.container.querySelector('svg')).not.toBeNull(); // the alert icon, only when over
  expect(screen.queryByTestId('edge-tile-rating-history')).toBeNull();
  expect(status).toHaveTextContent('heat flux, not temperature');
  expect(status).not.toHaveTextContent(/overheat/i);
  expect(status).not.toHaveTextContent('also over rating');
  expect(status).toHaveTextContent('control coils off (0 kA) · loop off');
  act(() => sim.reset());
  act(() => sim.event!.setLoop(true));
  act(() => { expect(sim.event!.start()).toBe(true); }); // loop on: pre-ramped
  expect(status).toHaveAttribute('data-over', 'false');
  expect(status).toHaveTextContent('End tiles within their heat-flux rating');
  expect(status).toHaveTextContent(/control coils −0\.53 kA \(D[14]\) · loop on/);
  // At the 2 MW/m² rating itself, the "earlier version compared … with 2 MW/m²" sentence would be wrong: not shown.
  expect(screen.queryByTestId('edge-tile-rating-history')).toBeNull();
  // Switched off again, the coils ramp back to 0 and the overload returns.
  act(() => sim.event!.setLoop(false));
  act(() => sim.event!.advanceTo(2));
  expect(status).toHaveAttribute('data-over', 'true');
  expect(status).toHaveTextContent('control coils off (0 kA) · loop off');
});

test('D-056 status: one zone rule with the 3D view (the edge tile); another zone over rating is named apart', () => {
  const sim = simWithEvent();
  const ev = sim.event!;
  ev.start();
  const real = ev.sample;
  // A state where D2's main area is over its rating and no edge tile is (a mutated copy of the sample).
  const fake = { ...real, ratio: real.ratio.map((_, k) => [0.5, 0.5, k === 1 ? 1.2 : 0.5] as [number, number, number]) };
  Object.defineProperty(ev, 'sample', { get: () => fake });
  render(<EdgeTileStatus sim={sim} />);
  const status = screen.getByTestId('edge-tile-status');
  expect(status).toHaveTextContent('End tiles within their heat-flux rating');
  expect(status).toHaveTextContent('also over rating: D2 main area');
  expect(status).toHaveAttribute('data-over', 'true');
});

test('D-056 D-057 the drawn end tiles: D1–D4 only, beyond the bank\'s first tile, hidden until the plasma is started; dim/warm within rating, red only over it', async () => {
  const THREE = await import('three');
  const { fiveTargetScenario, startupSimulation } = await import('./heatedEdge');
  const { buildTargets } = await import('./divertorTargets');
  const hotC = new THREE.Color((await import('../../design/tokens')).plasmaMaterials.targetHot);
  type C = InstanceType<typeof THREE.Color>;
  const nearC = (a: C, b: C) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 1e-6;
  {
    // The artifact as built (D-057): within rating, so no end tile takes the warning colour.
    const art = fiveTargetScenario(ART);
    const sim = startupSimulation(art);
    sim.attachEvent(new EventSim(IN));
    const t = buildTargets(THREE, art);
    sim.event!.start();
    t.update(sim);
    t.edgeTiles.slice(0, 4).forEach((m) => {
      expect(m!.visible).toBe(true);
      expect(m!.name).toMatch(/end tile/);
      expect(m!.userData.ratio).toBeLessThan(1);
      expect(nearC((m!.material as InstanceType<typeof THREE.MeshBasicMaterial>).color, hotC)).toBe(false);
    });
  }
  const art = fiveTargetScenario(STRESS);
  const sim = startupSimulation(art);
  sim.attachEvent(new EventSim(eventInputs(STRESS)));
  const t = buildTargets(THREE, art);
  expect(t.edgeTiles.slice(0, 4).every((m) => m !== null)).toBe(true);
  expect(t.edgeTiles[4]).toBeNull();
  t.update(sim);
  t.edgeTiles.slice(0, 4).forEach((m) => expect(m!.visible).toBe(false));
  sim.event!.start();
  t.update(sim);
  const colour = (k: number) => (t.edgeTiles[k]!.material as InstanceType<typeof THREE.MeshBasicMaterial>).color;
  const hot = hotC;
  const near = nearC;
  [0, 3].forEach((k) => {
    expect(t.edgeTiles[k]!.visible).toBe(true);
    expect(t.edgeTiles[k]!.userData.ratio).toBeGreaterThan(1);
    expect(near(colour(k), hot)).toBe(true);
  });
  expect(near(colour(1), hot)).toBe(false); // D2 within rating
  // One tile pitch beyond the first tile, in the bank's frame.
  const bank = t.edgeTiles[0]!.parent!;
  const tiles = bank.children.filter((c) => c.name === '' && (c as InstanceType<typeof THREE.Mesh>).material instanceof THREE.MeshBasicMaterial);
  const want = tiles[0]!.position.clone().multiplyScalar(2).sub(tiles[1]!.position);
  expect(t.edgeTiles[0]!.position.distanceTo(want)).toBeLessThan(1e-9);
});

test('D-056 the scene labels carry the end-tile reading only once the plasma is started; the box is wider whenever an event is attached', async () => {
  const { eventLabels, targetLabelBox } = await import('../heatfield/HeatScene');
  const sim = simWithEvent();
  expect(eventLabels(sim)).toBe(false);
  sim.event!.start();
  expect(eventLabels(sim)).toBe(true);
  expect(targetLabelBox(true, true).width).toBeGreaterThan(targetLabelBox(true, false).width);
  expect(targetLabelBox(false, true).width).toBeGreaterThan(targetLabelBox(false, false).width);
});

test('D-056 the simulation advances the event on its clock in whole event steps and holds it at t_end', () => {
  const sim = simWithEvent();
  const ev = sim.event!;
  ev.advanceTo(0.05);
  expect(ev.sample.n).toBe(0);
  ev.advanceTo(0.1);
  expect(ev.sample.n).toBe(1);
  ev.advanceTo(1e4);
  expect(ev.ended).toBe(true);
  expect(ev.sample.t).toBeCloseTo(ev.window.t0 + 1713 * 0.1, 9);
});

test('D-056 control coils note: ten W7-X coils, four modelled, ±2.5 kA DC, 7 cm at 600 A, negative current away from the gap', () => {
  render(<ControlCoilsNote art={ART} />);
  const note = screen.getByTestId('control-coils-note');
  // D-057: the end tile and its rating from the artifact; no claim of a low-rated tile.
  expect(note).toHaveTextContent(`the event's end tile`);
  expect(note).toHaveTextContent(`against its ${formatNumber(P.ratingEdge.value, 0)} MW/m² rating`);
  expect(note).toHaveTextContent("the divertor's share of the edge power (MW)");
  expect(note).not.toHaveTextContent(/low-rated|edge tile|edge flux/i);
  expect(note).toHaveTextContent('W7-X has ten control coils, one behind each of its ten divertor units');
  expect(note).toHaveTextContent('four divertors');
  expect(note).toHaveTextContent('±2.5 kA');
  expect(note).toHaveTextContent('At 600 A they moved the strike line on the vertical target by 7 cm (Śleczka et al. 2018)');
  expect(note).toHaveTextContent('Negative current shrinks the island and moves the strike line away from the pumping gap');
  expect(note).not.toHaveTextContent(/reactor|EU-DEMO/i);
});

test('D-056 event notes: predicted, Naujoks 2026, baffles, the failing corners with their reason, fixtures and limitations', () => {
  render(<EventNotes art={ART} />);
  const notes = screen.getByTestId('event-notes');
  expect(notes).toHaveTextContent('build result · not this run');
  expect(screen.getByTestId('statement-predicted')).toHaveTextContent(PREDICTED_WORDS);
  expect(screen.getByTestId('statement-predicted')).not.toHaveTextContent(/overload/);
  expect(notes).toHaveTextContent('The end-tile event');
  expect(screen.getByTestId('statement-naujoks')).toHaveTextContent('were not fixed by the control coils');
  expect(screen.getByTestId('statement-naujoks')).toHaveTextContent('Naujoks et al. 2026');
  expect(screen.getByTestId('statement-baffles')).toHaveTextContent('The model has no baffles');
  expect(screen.getByTestId('statement-baffles')).toHaveTextContent('high-mirror configuration');
  // The corners where the loop fails (read from the build's report), not just the midpoint.
  const failingCorners = EV.corners.filter((c) => !c.loopWithinRating);
  expect(screen.queryAllByTestId('failing-corner')).toHaveLength(failingCorners.length);
  // D-057: with no failing corner the sentence says the loop holds (never "at 0 of 8 corners it fails").
  expect(screen.getByTestId('statement-corners')).toHaveTextContent(failingCorners.length === 0
    ? `Across the sourced band the loop holds: at all ${EV.corners.length} corners every zone stays within its rating.`
    : `at ${failingCorners.length} of ${EV.corners.length} corners it fails`);
  expect(screen.getByTestId('statement-corners')).not.toHaveTextContent(/at 0 of/);
  expect(screen.getAllByTestId(/^corner-\d$/).filter((r) => r.dataset.loopWithin === 'false')).toHaveLength(EV.corners.filter((c) => !c.loopWithinRating).length);
  // Fixtures: claimed vs computed, the mismatch shown (D-057: the Hölbe/Lore overload claim is a mismatch at 5 MW/m²).
  const fx = screen.getByTestId('event-fixtures');
  const holbe = EV.fixtures.find((f) => f.id === 'holbe-lore-edge-overload')!;
  expect(holbe.matches).toBe(false);
  expect(within(fx).getAllByText(/Mismatch/i).length).toBeGreaterThanOrEqual(1);
  expect(fx).toHaveTextContent('End tile, coils off: overloaded at 22–32 kA, acceptable at 43 kA');
  expect(fx).toHaveTextContent('Claimed (Hölbe et al. 2016; Lore et al. 2019)');
  // The rebuilt descriptions and failure reasons are shown, read from the artifact.
  expect(fx).toHaveTextContent(EV.fixtures[0]!.description.slice(0, 80));
  const reasons = screen.queryAllByTestId('failure-reason');
  expect(reasons).toHaveLength(EV.corners.filter((c) => !c.pass).length);
  reasons.forEach((r) => expect(r).toHaveTextContent('with a 15 s horizon the loop passes'));
  expect(fx).toHaveTextContent('Claimed (Śleczka et al. 2018)');
  expect(fx).not.toHaveTextContent('Hölbe et al. 2019');
  // Every limitation of the build, by id, with its text.
  for (const l of EV.limitations) expect(screen.getByTestId('limitation-' + l.id)).toHaveTextContent(l.text.slice(0, 40));
  expect(notes).not.toHaveTextContent(/reactor|EU-DEMO|tungsten/i);
});

test('D-057 the corner table marks a corner where the loop fails, and its count follows the report', () => {
  const m = JSON.parse(JSON.stringify(ART)) as HeatfieldArtifact;
  m.model.event.corners[2] = { ...m.model.event.corners[2]!, loopWithinRating: false, loopTimeOverRating: 0.7, failureReason: 'a test reason' };
  render(<EventNotes art={m} />);
  const rows = screen.getAllByTestId(/^corner-\d$/);
  expect(rows.filter((r) => r.dataset.loopWithin === 'false')).toHaveLength(1);
  expect(screen.getByTestId('corner-2')).toHaveAttribute('data-loop-within', 'false');
  expect(screen.getByTestId('statement-corners')).toHaveTextContent('at 1 of 8 corners it fails');
  expect(screen.getByTestId('failure-reason')).toHaveTextContent('Why: a test reason.');
});

test('D-057 the pre-ramp note is latched on the I_cc set at t_0: at the artifact rating none, so it says no coil current; on STRESS, pre-set', () => {
  {
    const sim = simWithEvent();
    render(<EdgeTileEvent sim={sim} art={ART} />);
    act(() => sim.event!.setLoop(true));
    act(() => { sim.event!.start(); });
    expect(sim.event!.presetAtStart.every((v) => v === 0)).toBe(true);
    expect(screen.getByTestId('event-preramp-idle')).toHaveTextContent('set no coil current');
    expect(screen.queryByTestId('event-preramped')).toBeNull();
    // A current set later (mutated sample) does not turn it into "pre-set".
    const ev = sim.event!;
    const real = ev.sample;
    const fake = { ...real, icc: [-0.4, 0, 0, 0] };
    Object.defineProperty(ev, 'sample', { get: () => fake, configurable: true });
    act(() => ev.advanceTo(1));
    expect(screen.queryByTestId('event-preramped')).toBeNull();
  }
  const sim = simWithEvent(STRESS);
  render(<EdgeTileEvent sim={sim} art={STRESS} />);
  act(() => sim.event!.setLoop(true));
  act(() => { sim.event!.start(); });
  expect(sim.event!.presetAtStart[0]!.toFixed(2)).toBe('-0.53');
  expect(screen.getByTestId('event-preramped')).toHaveTextContent('The loop has pre-set the coils');
  act(() => sim.reset());
  expect(sim.event!.presetAtStart).toEqual([]);
});

test('D-056 loop on at the start (STRESS copy): I_cc pre-set by the policy before t_0 (≈ −0.53 kA at D1), every zone ≤ the margin throughout, stated', () => {
  const sim = simWithEvent(STRESS);
  const ev = sim.event!;
  render(<EdgeTileEvent sim={sim} art={STRESS} />);
  expect(screen.queryByTestId('event-preramped')).toBeNull();
  act(() => ev.setLoop(true));
  act(() => { expect(ev.preRamp()).toBe(true); });
  // Computed in the browser by the build's policy (EventStepper from the pulse start), not copied from the artifact.
  expect(ev.sample.t).toBeCloseTo(STRESS.model.event.scenario.t0, 5);
  expect(ev.sample.icc[0]!.toFixed(2)).toBe('-0.53');
  expect(ev.sample.icc[3]!.toFixed(2)).toBe('-0.53');
  expect(ev.sample.icc[1]).toBe(0);
  expect(screen.getByTestId('event-preramped')).toHaveTextContent(
    'The loop has pre-set the coils during the limited phase before 22 kA, which the model does not cover (D-056).');
  expect(screen.getByTestId('edge-tile-event')).toHaveAttribute('data-over', 'false');
  const margin = ART.model.parameters.loopMargin.value;
  let worst = 0;
  for (let s = 0.1; !ev.ended; s += 0.1) {
    ev.advanceTo(s);
    worst = Math.max(worst, ...ev.sample.ratio.flat());
  }
  expect(worst).toBeLessThanOrEqual(margin + 1e-9);
  expect(worst.toFixed(3)).toBe('0.900');
  // Once started, a second pre-ramp is refused.
  expect(ev.preRamp()).toBe(false);
});

test('D-056 loop switched on later (STRESS copy): no pre-ramp, it ramps from I_cc = 0 at the ramp rate and the over-rating time is shown', () => {
  const sim = simWithEvent(STRESS);
  const ev = sim.event!;
  render(<EdgeTileEvent sim={sim} art={STRESS} />);
  act(() => ev.advanceTo(10));
  act(() => ev.setLoop(true));
  expect(ev.preRamp()).toBe(false);
  expect(ev.preRamped).toBe(false);
  expect(ev.sample.icc).toEqual([0, 0, 0, 0]);
  expect(screen.getByTestId('event-row-0')).toHaveAttribute('data-over', 'true');
  act(() => ev.advanceTo(10.3));
  expect(ev.sample.icc[0]).toBeCloseTo(-0.3, 9);
  expect(screen.getByTestId('event-row-0')).toHaveAttribute('data-over', 'true');
  expect(screen.queryByTestId('event-preramped')).toBeNull();
});

test('D-056 the Control loop status (STRESS copy) says what the v14 loop watches and the I_cc it commands per divertor', () => {
  const sim = simWithEvent(STRESS);
  const view = render(<ControlLoop sim={sim} horizonS={0.25} playing play={() => {}} onToggle={(on) => sim.event!.setLoop(on)} />);
  expect(view.getByTestId('loop-status')).toHaveTextContent(/^Off$/);
  act(() => { fireEvent.click(view.getByRole('switch')); });
  expect(view.getByTestId('loop-status')).toHaveTextContent(
    'Watching the forecast end-tile, top-end and main-area heat flux against rating · I_cc in force D1 0.00 · D2 0.00 · D3 0.00 · D4 0.00 kA');
  act(() => sim.event!.advanceTo(5));
  expect(view.getByTestId('loop-status')).toHaveTextContent(/I_cc in force D1 −0\.\d\d · D2 0\.00 · D3 0\.00 · D4 −0\.\d\d kA$/);
  expect(view.getByTestId('loop-status')).not.toHaveTextContent(/Monitoring heat|Adjusting/);
});

test('D-056 D-057 build summary: every conclusion is derived from the artifact, so a mutated artifact changes the sentences', () => {
  const base = buildSummary(ART);
  const off = EV.midpoint.coilsOff;
  // D-057: at the 5 MW/m² rating no zone is over it coils off; the sentence says so from the report.
  expect(off.overRating.every((o) => !o.edge && !o.topEnd && !o.main)).toBe(true);
  expect(base).toContain("At the band's midpoint, every coil off, no zone is over its rating (peak ");
  expect(base).toContain('At 43 kA (steady) every zone is within rating');
  expect(base).not.toMatch(/edge tile/);
  const m = JSON.parse(JSON.stringify(ART)) as HeatfieldArtifact;
  const mid = m.model.event.midpoint;
  const t0 = m.model.event.scenario.t0;
  mid.coilsOff.overRating[0] = { edge: { firstT: t0, firstItor: 22, lastT: 198.07, lastItor: 33, duration: 169.4 }, topEnd: null, main: null };
  mid.coilsOff.overRating[3] = { edge: { firstT: t0 + 10, firstItor: 25, lastT: 176.17, lastItor: 32, duration: 137.5 }, topEnd: null, main: null };
  mid.coilsOff.end43.overRating = true;
  mid.loop.timeAtCap = 3.2;
  mid.loop.gapFraction.atStart = 0.4;
  const changed = buildSummary(m);
  expect(changed).toContain('D1 and D4 are over a rating');
  expect(changed).toMatch(/D1 end tile from t₀ to 198\.1 s; D4 end tile from 38\.7 s to 176\.2 s/);
  expect(changed).toContain('At 43 kA (steady) a zone is still over its rating');
  expect(changed).toContain('at the 2.5 kA cap for 3.2 s');
  expect(changed).not.toContain('never at the cap');
});
