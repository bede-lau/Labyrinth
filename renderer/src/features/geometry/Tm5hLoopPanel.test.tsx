// D-061, D-066: "Loop on vs off over time" (computed in the browser; Plotly mocked, as jsdom has no canvas) and "Assumptions
// and mismatches", whose numbers are the ones the view computes, on the view's running simulation.
import { act, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sweepRegimes } from '../heatfield/transfer';
import type { HeatfieldArtifact } from '../heatfield/types';
import { Assumptions } from './Assumptions';
import { fiveTargetScenario, meanPowerModel, startupSimulation } from './heatedEdge';
import { TM5H_LIMIT_C } from './middleTarget';
import { Tm5hLoopChart, modelHottestDivertor } from './Tm5hLoopPanel';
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

test('G14 the loop-off / loop-on chart is computed in the browser: both runs, the live trace and the 650 °C line, with a text summary derived from the runs', () => {
  const { loop } = running();
  render(<Tm5hLoopChart loop={loop} art={art} />);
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

test('D-066 Assumptions: every statement that the view differs from W7-X, or assumes something, is still made, with the computed numbers', () => {
  const { sim } = running();
  render(<Assumptions sim={sim} art={art} />);
  // Where the model and W7-X disagree.
  const detach = text('note-detachment');
  expect(detach).toContain('The model detaches (its plasma cools before it touches the plates) where W7-X does not');
  expect(detach).toContain('W7-X stays attached up to about 0.5. The anchor discharge 20180814.024 is attached on W7-X and detached in the model.');
  expect(detach).toContain('a total radiated fraction of about 0.27');
  const hot = modelHottestDivertor(art);
  expect(hot).toEqual({ trim: 3, full: 2 });
  expect(text('note-error-field')).toContain(`sends the most power to D${hot.trim + 1}; the measured shares put the hottest unit at 5u, drawn on D5: they differ, a stated mismatch`);
  const real = text('note-overload');
  expect(real).toMatch(/reach their limits at about 4–5 MW of ECRH, above all the middle target TM5h/);
  expect(real).toContain('despite considerable efforts with the control coils, the trim coils and ECCD');
  expect(real).toContain('only heavy impurity seeding considerably reduced them (Naujoks et al., Contrib. Plasma Phys. 2026)');
  expect(text('note-coils-limit')).toContain('Above about 4.1 MW the coils alone do not keep the weakest tile under its limit in this model either.');
  expect(text('note-configuration')).toContain('standard configuration (EIM000+2520); the equilibrium drawn here is high-mirror (KJM)');
  expect(text('note-closure')).toContain('Eion/γ ≈ 4.3 eV; it is not computed below that');
  expect(text('note-edge-only')).toContain('only through the plasma edge, never from one plate to another');
  expect(text('note-edge-only')).toContain('(η = 0, D-045)');
  // The loop.
  expect(text('note-proposal')).toContain("this project's proposal. On W7-X the correction is set once per discharge");
  expect(text('note-loop')).toContain('2π × 5 Hz × 600 A ≈ 18.8 kA/s (Śleczka et al., EPS 2018), so in about 25 ms');
  expect(document.body).toHaveTextContent('With the loop off the hottest tile settles at 741 °C, with the coils on at 576 °C.');
  expect(text('note-pattern')).toContain('D1 282 · D2 0 · D3 −282 · D4 457 · D5 −457 A');
  expect(text('note-pattern')).toContain('assumed phase convention');
  // The shares.
  const shares = text('note-shares');
  expect(shares).toContain('20240918.036 with the trim coils at their best (hottest unit 5u, 1.512 × the mean) and 20240918.051 with trim and control coils (1.162 ×)');
  expect(shares).toContain('0.267 and 0.069 against the printed 0.27 and 0.067');
  expect(text('note-shares-power')).toContain('measured at 1.8 MW of ECRH and low density and are assumed to keep their pattern at 3.6 MW');
  // The temperature.
  expect(text('note-band')).toContain('across 2.5–3.5 MW/m² the hottest tile settles at 622–859 °C with the loop off and 485–667 °C with it on, so at the ends of that reading the verdict can flip');
  const bound = text('note-lower-bound');
  expect(bound).toContain('is a lower bound, since TM5h\'s capability is "less than" 1 MW/m²');
  expect(bound).toContain('extrapolated linearly');
  expect(text('note-attached')).toContain("The model's detachment is not applied to TM5h");
  expect(text('note-time')).toContain(`${TIME_ACCEL}× faster than the plasma`);
  expect(text('note-field')).toContain('its sign is a convention (positive current strengthens the field at the coil), not sourced');
});

test('D-066 the detachment sentence follows the model: with attached divertors it no longer says every divertor is detached', () => {
  const copy = JSON.parse(JSON.stringify(saved)) as HeatfieldArtifact;
  copy.model.parameters.wettedArea.value *= 0.1; // a test-only copy: the heat lands on a tenth of the area, so the plates stay attached
  const hotter = fiveTargetScenario(copy);
  render(<Assumptions sim={startupSimulation(hotter, 'ecrh')} art={hotter} />);
  const said = text('note-detachment');
  const m = meanPowerModel(hotter, 'ecrh');
  const off = [0, 0, 0, 0, 0];
  const both = (['trim', 'full'] as const).map((c) => sweepRegimes(m, 0, off, m.params.fRad, c).regimes);
  const always = off.every((_, k) => both.every((g) => g[k] === 'detached'));
  expect(always).toBe(false);
  expect(said).not.toContain('at this heating every divertor is detached');
});
