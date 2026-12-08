// Version 14 (D-056): the live edge-tile event in the W7-X Model view, the control-coils note, the build's event notes
// (statements, band corners with their failures, fixtures claimed vs computed, limitations), and the coils' lit state.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ControlLoop } from '../heatfield/ControlLoop';
import { createModel } from '../heatfield/model';
import { eventInputs } from '../heatfield/event';
import { EventSim, Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import { coilGlow } from './divertorTargets';
import { buildSummary, ControlCoilsNote, EdgeTileEvent, EventNotes, PREDICTED_WORDS } from './EdgeTileEvent';

vi.setConfig({ testTimeout: 30_000 });

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const EV = ART.model.event;
const IN = eventInputs(ART);

function simWithEvent() {
  const model = createModel(ART);
  const sim = new Simulation(model, model.initialState());
  sim.attachEvent(new EventSim(IN));
  return sim;
}

test('D-056 live panel: time in the pulse from t_0 with I_tor; coils off the edge tiles of D1 and D4 are over their 2 MW/m² rating', () => {
  const sim = simWithEvent();
  render(<EdgeTileEvent sim={sim} art={ART} />);
  const panel = screen.getByTestId('edge-tile-event');
  expect(panel).toHaveTextContent(PREDICTED_WORDS);
  expect(screen.getByTestId('event-clock')).toHaveTextContent('t = 28.7 s in the pulse');
  expect(screen.getByTestId('event-clock')).toHaveTextContent('Itor = 22.0 kA');
  // The pre-ramp, stated honestly.
  const pre = screen.getByTestId('event-preramp');
  expect(pre).toHaveTextContent('limited phase the model does not cover');
  expect(pre).toHaveTextContent('build result · not this run: switched on only at t₀, 0.5 s over');
  // 22 kA, coils off: D1 2.34 / 2, over; D2 1.77 / 2, within; gap 0.57; I_cc 0 / ±2.5.
  expect(screen.getByTestId('event-row-0')).toHaveAttribute('data-over', 'true');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('2.34 / 2');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('1.170');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('0.57');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('0.000 / ±2.5');
  expect(screen.getByTestId('event-row-1')).toHaveAttribute('data-over', 'false');
  expect(screen.getByTestId('event-row-3')).toHaveAttribute('data-over', 'true');
  expect(panel).toHaveTextContent('qualified to 3 MW/m²');
});

test('D-056 live panel: the loop switched on mid-pulse ramps I_cc from 0 and brings the edge tile within its rating', () => {
  const sim = simWithEvent();
  render(<EdgeTileEvent sim={sim} art={ART} />);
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
  // Coil lit state: in proportion to |I_cc| / 2.5 kA; dim at 0.
  expect(coilGlow(x.icc[0], 2.5)).toBeCloseTo(Math.abs(x.icc[0]!) / 2.5, 12);
  expect(coilGlow(x.icc[1], 2.5)).toBe(0);
  // The event follows the simulation's clock and resets with it.
  act(() => sim.reset());
  expect(sim.event!.sample.t).toBeCloseTo(EV.scenario.t0, 5);
  expect(sim.event!.loop).toBe(true); // the switch is kept; the state is back at t_0 with I_cc = 0
  expect(sim.event!.sample.icc).toEqual([0, 0, 0, 0]);
});

test('D-056 the coils glow in proportion to |I_cc| over the cap, clamped, and stay dim without a current', () => {
  expect(coilGlow(0, 2.5)).toBe(0);
  expect(coilGlow(undefined, 2.5)).toBe(0);
  expect(coilGlow(-1.25, 2.5)).toBe(0.5);
  expect(coilGlow(-2.5, 2.5)).toBe(1);
  expect(coilGlow(-4, 2.5)).toBe(1);
  expect(coilGlow(-1, 0)).toBe(0);
  expect(coilGlow(Number.NaN, 2.5)).toBe(0);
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
  expect(screen.getByTestId('statement-naujoks')).toHaveTextContent('were not fixed by the control coils');
  expect(screen.getByTestId('statement-naujoks')).toHaveTextContent('Naujoks et al. 2026');
  expect(screen.getByTestId('statement-baffles')).toHaveTextContent('The model has no baffles');
  expect(screen.getByTestId('statement-baffles')).toHaveTextContent('high-mirror configuration');
  // The corners where the loop fails, not just the midpoint.
  const failing = screen.getAllByTestId('failing-corner');
  expect(failing).toHaveLength(2);
  expect(failing[0]).toHaveTextContent('s43 3 cm, kI 0.40 cm/kA, kcc 11.7 cm/kA: 0.9 s over the rating');
  expect(failing[1]).toHaveTextContent('kcc 17.0 cm/kA: 0.7 s over the rating');
  expect(screen.getByTestId('statement-corners')).toHaveTextContent('at 2 of 8 corners it fails');
  expect(screen.getByTestId('statement-corners')).toHaveTextContent('starts in the pumping gap');
  expect(screen.getAllByTestId(/^corner-\d$/).filter((r) => r.dataset.pass === 'false')).toHaveLength(2);
  // Fixtures: claimed vs computed, the mismatch shown.
  const fx = screen.getByTestId('event-fixtures');
  expect(within(fx).getAllByText(/Mismatch/i).length).toBeGreaterThanOrEqual(1);
  expect(fx).toHaveTextContent('3.6');
  expect(fx).toHaveTextContent('Claimed (Hölbe et al. 2016; Lore et al. 2019)');
  // The rebuilt descriptions and failure reasons are shown, read from the artifact.
  expect(fx).toHaveTextContent('this is NOT a clean match');
  expect(fx).toHaveTextContent(EV.fixtures[0]!.description.slice(0, 80));
  const reasons = screen.getAllByTestId('failure-reason');
  expect(reasons).toHaveLength(EV.corners.filter((c) => !c.pass).length);
  reasons.forEach((r) => expect(r).toHaveTextContent('with a 15 s horizon the loop passes'));
  expect(fx).toHaveTextContent('Claimed (Śleczka et al. 2018)');
  expect(fx).not.toHaveTextContent('Hölbe et al. 2019');
  // Every limitation of the build, by id, with its text.
  for (const l of EV.limitations) expect(screen.getByTestId('limitation-' + l.id)).toHaveTextContent(l.text.slice(0, 40));
  expect(notes).not.toHaveTextContent(/reactor|EU-DEMO|tungsten/i);
});

test('D-056 loop on at the start: I_cc pre-set by the policy before t_0 (≈ −0.53 kA at D1), every zone ≤ the margin throughout, stated', () => {
  const sim = simWithEvent();
  const ev = sim.event!;
  render(<EdgeTileEvent sim={sim} art={ART} />);
  expect(screen.queryByTestId('event-preramped')).toBeNull();
  act(() => ev.setLoop(true));
  act(() => { expect(ev.preRamp()).toBe(true); });
  // Computed in the browser by the build's policy (EventStepper from the pulse start), not copied from the artifact.
  expect(ev.sample.t).toBeCloseTo(EV.scenario.t0, 5);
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

test('D-056 loop switched on later: no pre-ramp, it ramps from I_cc = 0 at the ramp rate and the over-rating time is shown', () => {
  const sim = simWithEvent();
  const ev = sim.event!;
  render(<EdgeTileEvent sim={sim} art={ART} />);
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

test('D-056 the Control loop status says what the v14 loop watches and the I_cc it commands per divertor', () => {
  const sim = simWithEvent();
  const view = render(<ControlLoop sim={sim} horizonS={0.25} playing play={() => {}} onToggle={(on) => sim.event!.setLoop(on)} />);
  expect(view.getByTestId('loop-status')).toHaveTextContent(/^Off$/);
  act(() => { fireEvent.click(view.getByRole('switch')); });
  expect(view.getByTestId('loop-status')).toHaveTextContent(
    'Watching the forecast edge-tile, top-end and main-area heat flux against rating · I_cc in force D1 0.00 · D2 0.00 · D3 0.00 · D4 0.00 kA');
  act(() => sim.event!.advanceTo(5));
  expect(view.getByTestId('loop-status')).toHaveTextContent(/I_cc in force D1 −0\.\d\d · D2 0\.00 · D3 0\.00 · D4 −0\.\d\d kA$/);
  expect(view.getByTestId('loop-status')).not.toHaveTextContent(/Monitoring heat|Adjusting/);
});

test('D-056 build summary: every conclusion is derived from the artifact, so a mutated artifact changes the sentences', () => {
  const base = buildSummary(ART);
  expect(base).toContain('D1 and D4 are over a rating');
  expect(base).toMatch(/D1 edge tile from t₀ to 198\.1 s; D4 edge tile from t₀ to 176\.2 s/);
  expect(base).toContain('At 43 kA (steady) every zone is within rating');
  expect(base).toContain('never at the cap');
  expect(base).toContain('With the loop every zone of the target element stays within its rating, at most 0.900 of it (the pumping gap is not modelled as a load; at t₀ D2 and D3 still send 0.57 of their power into it).');
  const m = JSON.parse(JSON.stringify(ART)) as HeatfieldArtifact;
  const mid = m.model.event.midpoint;
  mid.coilsOff.overRating[3] = { edge: null, topEnd: null, main: null };
  mid.coilsOff.overRating[0]!.edge!.firstT = m.model.event.scenario.t0 + 10;
  mid.coilsOff.end43.overRating = true;
  mid.loop.timeAtCap = 3.2;
  mid.loop.gapFraction.atStart = 0.4;
  const changed = buildSummary(m);
  expect(changed).toContain('D1 is over a rating');
  expect(changed).not.toContain('D4 edge tile');
  expect(changed).toContain('D1 edge tile from 38.7 s');
  expect(changed).not.toContain('from t₀');
  expect(changed).toContain('At 43 kA (steady) a zone is still over its rating');
  expect(changed).toContain('at the 2.5 kA cap for 3.2 s');
  expect(changed).not.toContain('never at the cap');
  expect(changed).toContain('still send 0.40 of their power into it');
});
