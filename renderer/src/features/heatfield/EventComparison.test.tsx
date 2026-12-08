// Version 14 (D-056): the event comparison (Plotly mocked: jsdom cannot render it). The runs are computed in the
// browser on request; the build's event report is compared at its printed precision and a mismatch is displayed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { eventInputs } from './event';
import { comparisonRows, comparisonSpec, comparisonSummary, computeComparison } from './eventRuns';
import type { HeatfieldArtifact } from './types';
import { ComparisonTable, COMPUTED_WORDS, EventComparison } from './EventComparison';

vi.setConfig({ testTimeout: 30_000 });

const charts: { data: Record<string, unknown>[]; summary: string; ariaLabel: string; layout: Record<string, unknown> }[] = [];
vi.mock('./PlotlyChart', () => ({
  PlotlyChart: (props: { data: Record<string, unknown>[]; summary: string; ariaLabel: string; layout: Record<string, unknown> }) => {
    charts.push(props);
    return <figure aria-label={props.ariaLabel}><p>{props.summary}</p></figure>;
  },
}));

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const IN = eventInputs(ART);
const P = IN.p;

test('D-056 comparison: computed in the browser on a button press; every build number matches at printed precision', async () => {
  render(<EventComparison event={ART.model.event} inputs={IN} theme="light" />);
  const section = screen.getByTestId('event-comparison');
  expect(section).toHaveTextContent(COMPUTED_WORDS);
  expect(section).toHaveTextContent('not replayed');
  expect(section).toHaveTextContent('never measured as an event');
  expect(section).toHaveTextContent('limited phase the model does not cover');
  expect(screen.getByTestId('event-comparison-status')).toHaveTextContent('Not computed yet');
  expect(charts).toHaveLength(0);
  fireEvent.click(within(section).getByRole('button', { name: 'Compute the comparison' }));
  expect(within(section).getByRole('button', { name: 'Compute the comparison' })).toBeDisabled();
  await screen.findByTestId('comparison-loop-max', undefined, { timeout: 25_000 });
  expect(screen.getByTestId('event-comparison-status')).toHaveTextContent('every build number matched');
  const rows = screen.getAllByRole('row').filter((r) => r.dataset.outcome);
  expect(rows.length).toBeGreaterThanOrEqual(10);
  for (const r of rows) expect(r).toHaveAttribute('data-outcome', 'match');
  expect(screen.getByTestId('comparison-off-peak')).toHaveTextContent('1.187');
  expect(screen.getByTestId('comparison-off-d1-last')).toHaveTextContent('198.07');
  expect(screen.getByTestId('comparison-off-d4-last')).toHaveTextContent('176.17');
  expect(screen.getByTestId('comparison-loop-max')).toHaveTextContent('0.900');
  expect(screen.getByTestId('comparison-loop-d1')).toHaveTextContent('−0.532');
  expect(screen.getByTestId('comparison-loop-d4')).toHaveTextContent('−0.528');
  expect(within(section).getByRole('button', { name: 'Compute again' })).toBeEnabled();
  // The chart: two computed runs and I_tor on the second axis, never the build's series.
  const chart = charts.at(-1)!;
  expect(chart.ariaLabel).toContain(COMPUTED_WORDS);
  expect(chart.data.map((d) => d.name)).toEqual(['every coil off', 'the loop (DC control coils)', 'I_tor (prescribed, kA)']);
  expect(chart.data[2]!.yaxis).toBe('y2');
});

test('D-056 chart spec: edge-tile heat flux in MW/m² against time in the pulse, the 2 and 3 MW/m² lines, coils off over and the loop under', () => {
  const runs = computeComparison(IN);
  const spec = comparisonSpec(runs, P, 'dark');
  const [off, loop, itor] = spec.data as { x: number[]; y: number[] }[];
  // Time in the pulse from the window start (t_0 ≈ 28.67 s); each plotted point is its 1 s block's largest value.
  expect((spec.layout.xaxis.range as number[])[0]).toBeCloseTo(ART.model.event.scenario.t0, 5);
  expect(off!.x[0]).toBeGreaterThanOrEqual(ART.model.event.scenario.t0);
  expect(off!.x[0]).toBeLessThan(ART.model.event.scenario.t0 + 1);
  expect(Math.max(...off!.y)).toBeGreaterThan(P.ratingEdge);
  expect(Math.max(...off!.y) / P.ratingEdge).toBeCloseTo(1.186889, 5);
  expect(Math.max(...loop!.y)).toBeLessThanOrEqual(P.loopMargin * P.ratingEdge + 1e-9);
  expect(itor!.y[0]).toBeCloseTo(P.currentWindowStart, 9);
  const lines = (spec.layout.shapes ?? []).map((s) => s.y0);
  expect(lines).toEqual([P.ratingEdge, P.qualificationEdge]);
  expect(spec.layout.shapes!.map((s) => s.name).join(' ')).toMatch(/2 MW\/m² edge-tile rating.*3 MW\/m² qualification/);
  expect(spec.summary).toContain('never measured as an event');
});

test('D-056 comparison: a browser result that differs from the build at printed precision is displayed as a mismatch', () => {
  const runs = computeComparison(IN);
  const shifted = { ...ART.model.event, midpoint: { ...ART.model.event.midpoint, loop: { ...ART.model.event.midpoint.loop, maxLoadRatio: 0.9012 } } };
  render(<ComparisonTable rows={comparisonRows(shifted, IN, runs)} />);
  const row = screen.getByTestId('comparison-loop-max');
  expect(row).toHaveAttribute('data-outcome', 'mismatch');
  expect(row).toHaveTextContent('mismatch: browser 0.900 vs build 0.901');
  expect(screen.getByTestId('comparison-off-peak')).toHaveAttribute('data-outcome', 'match');
});

test('D-056 comparison summary: the conclusions are derived from the runs against the rating and the qualification', () => {
  const runs = computeComparison(IN);
  const base = comparisonSummary(runs, P);
  expect(base).toMatch(/Every coil off: up to 2\.37 MW\/m², over the 2 MW\/m² rating from t₀; with the loop: up to 1\.80 MW\/m², within the 2 MW\/m² rating/);
  expect(base).toContain('Neither run reaches the 3 MW/m² qualification.');
  // A lower qualification: the qualification sentence follows the numbers.
  expect(comparisonSummary(runs, { ...P, qualificationEdge: 2.2 })).toContain('Every coil off reaches the 2 MW/m² qualification.');
  expect(comparisonSummary(runs, { ...P, qualificationEdge: 1.5 })).toContain('Every coil off and the loop reach the 2 MW/m² qualification.');
  // Coils-off loads scaled down: first under the rating at t₀ and over it only later, then within it throughout.
  const scaled = (f: number) => ({ ...runs, off: { ...runs.off, ratio: runs.off.ratio.map((k) => k.map((z) => z.map((v) => v * f))) } });
  const later = comparisonSummary(scaled(1 / 1.18), P);
  expect(later).toMatch(/Every coil off: up to 2\.01 MW\/m², over the 2 MW\/m² rating from \d+\.\d s;/);
  expect(later).not.toContain('from t₀;');
  expect(comparisonSummary(scaled(0.8), P)).toMatch(/Every coil off: up to 1\.90 MW\/m², within the 2 MW\/m² rating;/);
});
