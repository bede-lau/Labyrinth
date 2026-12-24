// D-061 (task 01 G14): the TM5h section of the W7-X ECRH 3.6 MW scenario, on the view's running simulation. The status
// line names the hottest unit, its °C now, the forecast and the control-coil current, and says "overheating" only while
// a unit is at or over 650 °C now; the loop-off / loop-on chart is computed in the browser (Plotly mocked: jsdom has no
// canvas); the honesty notes are printed from the computed numbers.
import { act, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { HeatingChoiceControl } from './HeatingChoiceControl';
import { ErrorFieldControl } from './ErrorFieldControl';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';
import { TM5H_LIMIT_C } from './middleTarget';
import { Tm5hLoopPanel, modelHottestDivertor } from './Tm5hLoopPanel';
import { LIVE_WORDS, OFF_WORDS, ON_WORDS, tm5hChartSpec } from './tm5hChart';
import { TIME_ACCEL, tm5hRun } from './tm5hLoop';
import { attachTm5hLoop, tm5hPlateReadings } from './tm5hLoopSim';

vi.setConfig({ testTimeout: 120_000 });

const charts = vi.hoisted(() => ({ last: null as null | { data: Record<string, unknown>[]; layout: Record<string, unknown>; ariaLabel: string; describedBy?: string } }));
vi.mock('./PlotlyChart', () => ({
  PlotlyChart: (p: { data: Record<string, unknown>[]; layout: Record<string, unknown>; ariaLabel: string; describedBy?: string }) => {
    charts.last = p;
    return <div role="img" aria-label={p.ariaLabel} aria-describedby={p.describedBy} data-testid="tm5h-chart" />;
  },
}));

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const ids = ['D1', 'D2', 'D3', 'D4', 'D5'];
const text = (id: string) => screen.getByTestId(id).textContent!.replace(/\s+/g, ' ');

function running() {
  const sim = startupSimulation(art, 'ecrh');
  const loop = attachTm5hLoop(sim, art);
  const dt = sim.model.params.dt;
  const to = (td: number) => act(() => {
    const target = td / TIME_ACCEL;
    while (sim.time < target - 1e-9) sim.advance(Math.min(60, Math.round((target - sim.time) / dt) || 1));
  });
  return { sim, loop, to };
}

test('G14 the heating choice offers W7-X today, W7-X ECRH 3.6 MW and Full heating (17 MW)', () => {
  render(<HeatingChoiceControl value="ecrh" running={false} onChange={() => {}} />);
  const radios = screen.getAllByRole('radio');
  expect(radios.map((r) => r.textContent)).toEqual(['W7-X today', 'W7-X ECRH 3.6 MW', 'Full heating (17 MW)']);
  expect(screen.getByRole('radio', { name: 'W7-X ECRH 3.6 MW' })).toHaveAttribute('aria-checked', 'true');
});

test('G14 in the ECRH scenario the error-field correction is locked to the loop: Trim only in force, every option disabled, the note says why', () => {
  const { sim } = running();
  render(<ErrorFieldControl sim={sim} locked="In this scenario the control coils are the control loop's lever." />);
  expect(screen.getByRole('radio', { name: 'Trim only' })).toHaveAttribute('aria-checked', 'true');
  screen.getAllByRole('radio').forEach((r) => expect(r).toBeDisabled());
  expect(screen.getByTestId('correction-locked-note')).toHaveTextContent("the control coils are the control loop's lever");
});

test('G14 the TM5h section: idle before Start; loop off the hottest unit 5u (D5) warms, "overheating" only once it is over 650 °C now; the loop switched on acts at once and every unit ends under the limit', () => {
  const { sim, loop, to } = running();
  const view = render(<Tm5hLoopPanel loop={loop} art={art} started={false} ids={ids} />);
  expect(screen.getByTestId('tm5h-loop-status')).toHaveAttribute('data-state', 'idle');
  expect(screen.queryByTestId('tm5h-units')).toBeNull();
  view.rerender(<Tm5hLoopPanel loop={loop} art={art} started ids={ids} />);
  // 60 s: warming, under the limit (the forecast is over it, but nothing is overheating yet).
  to(60);
  expect(screen.getByTestId('tm5h-loop-status')).toHaveAttribute('data-overheating', 'false');
  expect(screen.queryByTestId('tm5h-overheating')).toBeNull();
  expect(text('tm5h-loop-state')).toBe('every TM5h under its 650 °C limit · control loop off');
  expect(text('tm5h-loop-readings')).toMatch(/^hottest 5u \(module 5, drawn on D5\) \d{3} °C now; forecast settled 741 °C \(5u\) with the current in force · control coils 0 A, trim coils 109 A · discharge time 60 s/);
  // 128 s: over the limit now.
  to(128);
  expect(loop.ctl.hottest().tempC).toBeGreaterThanOrEqual(TM5H_LIMIT_C);
  expect(screen.getByTestId('tm5h-loop-status')).toHaveAttribute('data-overheating', 'true');
  expect(screen.getByTestId('tm5h-overheating')).toHaveTextContent('5u TM5h overheating, over its 650 °C limit');
  // The live region carries words only, never a °C reading (D-060).
  expect(text('tm5h-loop-state')).not.toMatch(/\d+ °C now/);
  expect(screen.getByTestId('tm5h-unit-5u')).toHaveAttribute('data-over', 'true');
  expect(screen.getByTestId('tm5h-unit-1l')).toHaveAttribute('data-over', 'false');
  // The loop on: the coils switch at once, the forecast drops under the limit; still overheating until it has cooled.
  act(() => loop.setLoop(true));
  to(129);
  expect(text('tm5h-loop-readings')).toContain('control coils 480 A, trim coils 109 A');
  expect(text('tm5h-loop-readings')).toContain('forecast settled 576 °C');
  expect(text('tm5h-loop-state')).toMatch(/control loop on: control coils switched on at 12[89] s/);
  to(200);
  expect(screen.queryByTestId('tm5h-overheating')).toBeNull();
  expect(screen.getByTestId('tm5h-loop-status')).toHaveAttribute('data-state', 'within');
  expect(screen.queryByTestId('tm5h-not-enough')).toBeNull();
  expect(sim.correction).toBe('full');
  view.unmount();
});

test('G14 the loop-off / loop-on chart is computed in the browser: both runs, the live trace and the 650 °C line, with a text summary derived from the runs', () => {
  const { loop } = running();
  render(<Tm5hLoopPanel loop={loop} art={art} started ids={ids} />);
  const c = charts.last!;
  expect(c.data.map((d) => d.name)).toEqual([OFF_WORDS, ON_WORDS, LIVE_WORDS]);
  const y = (i: number) => c.data[i]!.y as number[];
  expect(Math.max(...y(0))).toBeGreaterThan(TM5H_LIMIT_C);
  expect(Math.max(...y(1))).toBeLessThan(TM5H_LIMIT_C);
  const shapes = (c.layout as { shapes: { y0: number; name: string }[] }).shapes;
  expect(shapes.map((s) => [s.y0, s.name])).toEqual([[650, 'TM5h limit']]);
  expect(screen.getByTestId('tm5h-chart')).toHaveAttribute('aria-describedby', screen.getByTestId('tm5h-chart-summary').id);
  expect(text('tm5h-chart-summary')).toBe('Hottest TM5h unit against discharge time, computed in your browser from the measured unit shares (model layer). With the loop off (trim coils only) it crosses the 650 °C limit at 124 s and is at 736 °C at 300 s, settling at 741 °C. With the loop on from the start it stays under the 650 °C limit (at most 572 °C), 572 °C at 300 s, settling at 576 °C; the control coils go to 480 A.');
});

test('G14 the section states the sources and what is assumed: shares measured at 1.8 MW, the proposal, the reading band flipping the verdict, above ≈ 4.1 MW not enough, standard vs high-mirror, the clock', () => {
  const { loop } = running();
  render(<Tm5hLoopPanel loop={loop} art={art} started={false} ids={ids} />);
  const source = text('tm5h-loop-source');
  expect(source).toContain('Gao et al., Nucl. Fusion 66 (2026) 076015, Fig. 7');
  expect(source).toContain('20240918.036 with the trim coils at their best (hottest unit 5u, 1.512 × the mean) and 20240918.051 with trim and control coils (1.162 ×)');
  expect(source).toContain('Rstd of 0.267 and 0.069 against the printed 0.27 and 0.067');
  expect(source).toContain('measured at 1.8 MW of ECRH and are assumed to keep their pattern at 3.6 MW');
  expect(source).toContain("Both discharges have the same trim-coil setting (−109 A at −18°, Gao Table 1); only the control coils differ, and the difference between them also includes shot-to-shot variation (Gao's global Rstd error bar ≈ 0.03).");
  expect(text('tm5h-loop-pattern')).toBe("The drawn coils carry Ik = 480 A · cos(2φk − 54°) at the module centres, D1 282 · D2 0 · D3 −282 · D4 457 · D5 −457 A (n = 2 pattern, 480 A amplitude; per-coil sign by an assumed phase convention (Gao 2026 gives the field phase, 54°, not this drawing's mapping)).");
  expect(source).toContain('Onset of 650 °C: 3.14 MW with trim coils only, 4.09 MW with the control coils');
  const how = text('tm5h-loop-how');
  expect(how).toContain('2π × 5 Hz × 600 A ≈ 18.8 kA/s (Śleczka et al., EPS 2018), so in about 25 ms');
  expect(how).toContain('With the loop off the hottest unit settles at 741 °C; with the coils on at 576 °C.');
  expect(how).toContain('Switching the loop off returns the control coils to 0 A');
  const honesty = text('tm5h-loop-honesty');
  expect(honesty).toContain("switching the correction on mid-discharge from a forecast is this project's proposal; on W7-X the correction is set once per discharge");
  expect(honesty).toContain('across 2.5–3.5 MW/m² the hottest unit settles at 622–859 °C with the loop off and 485–667 °C with it on, so at the ends of that reading the verdict can flip');
  expect(honesty).toContain('Above about 4.1 MW the coils alone do not keep TM5h under its limit');
  expect(honesty).toContain("standard configuration; this view's equilibrium is high-mirror (KJM)");
  expect(honesty).toContain('its clock runs 20× faster than the plasma and the main tiles');
  expect(honesty).toContain('The heat streams on the 3D model follow the measured shares, as TM5h does.');
  // The model's own error field (main tiles, power panel) against the measured shares (TM5h): computed, stated.
  const hot = modelHottestDivertor(art);
  expect(hot).toEqual({ trim: 3, full: 2 }); // D4 with trim only (as D-059 found), D3 with full correction (near-even)
  expect(text('tm5h-loop-mismatch')).toBe("The main tiles and the power panel use the model's own error field, which with trim coils only sends the most power to D4; the measured shares put the hottest unit at 5u, drawn on D5: they differ, a stated mismatch (the model's error field is not fitted to these discharges).");
  // D-059's TM5h caveats, kept in this scenario.
  const caveats = text('tm5h-loop-caveats');
  expect(caveats).toContain('the conversion to °C is a lower bound, since TM5h\'s capability is "less than" 1 MW/m²');
  expect(caveats).toContain('EMC3-Lite\'s parameter set was chosen because it is conservative (the load may be high)');
  expect(caveats).toContain('loads the start of TM5h more (it may be low)');
  expect(caveats).toContain('Above the rating the line is extrapolated linearly');
  expect(caveats).toContain("The model's target closure is not applied to TM5h");
});

test('G14 the 3D scene labels in the ECRH scenario read each module\'s upper-unit TM5h, in the warning style only at or over 650 °C', () => {
  const { loop, to } = running();
  to(60);
  const early = tm5hPlateReadings(loop, ids);
  expect(early.map((r) => r.text)).toEqual(loop.divertorTemps().map((T, k) => `D${k + 1} ▲ ${T.toFixed(0)}°C`));
  expect(early.every((r) => !r.hot)).toBe(true);
  to(128);
  const late = tm5hPlateReadings(loop, ids);
  expect(late[4]!.hot).toBe(true);
  expect(late.slice(0, 4).every((r) => !r.hot)).toBe(true);
  expect(tm5hPlateReadings(loop, ids, false)[4]!.text).toBe('D5 ▲');
});

test('G14 the chart\'s time axis follows the live trace past 300 s', () => {
  const runs = { off: tm5hRun(art, 'ecrh', null), on: tm5hRun(art, 'ecrh', 0) };
  const range = (live: { t: number; hottestC: number; forecastC: number; icc: number }[]) =>
    (tm5hChartSpec(runs.off, runs.on, live, 'light').layout.xaxis as { range: number[] }).range;
  expect(range([])).toEqual([0, 300]);
  expect(range([{ t: 120, hottestC: 600, forecastC: 741, icc: 0 }])).toEqual([0, 300]);
  expect(range([{ t: 420, hottestC: 700, forecastC: 741, icc: 0 }])).toEqual([0, 420]);
});
