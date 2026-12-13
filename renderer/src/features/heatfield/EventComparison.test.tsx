// Version 14 (D-056): the event comparison (Plotly mocked: jsdom cannot render it). The runs are computed in the
// browser on request; the build's event report is compared at its printed precision and a mismatch is displayed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { eventInputs } from './event';
import { comparisonRows, comparisonSpec, comparisonSummary, computeComparison } from './eventRuns';
import type { HeatfieldArtifact } from './types';
import { ComparisonTable, COMPUTED_WORDS, EventComparison } from './EventComparison';
import { formatNumber } from '../../design';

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
/**
 * D-057: at the artifact's 5 MW/m² end-tile rating nothing is over it, so the over/under wording and the loop's response
 * are exercised on a test-only copy at the D-056 rating of 2 MW/m² (the gap-side tile's), never shown in the view.
 */
const STRESS = (() => {
  const a = JSON.parse(JSON.stringify(ART)) as HeatfieldArtifact;
  a.model.parameters.ratingEdge.value = 2;
  return a;
})();
const SIN = eventInputs(STRESS);
const SP = SIN.p;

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
  // The build's numbers, read from the report (D-057: at 5 MW/m² the coils-off peak is about half the rating).
  const mid = ART.model.event.midpoint;
  expect(screen.getByTestId('comparison-off-peak')).toHaveTextContent('Coils off: highest end-tile load/rating');
  expect(screen.getByTestId('comparison-off-peak')).toHaveTextContent(formatNumber(Math.max(...mid.coilsOff.maxLoadRatio.map((z) => z.edge)), 3));
  expect(screen.getByTestId('comparison-off-d1-last')).toHaveTextContent(mid.coilsOff.overRating[0]?.edge ? formatNumber(mid.coilsOff.overRating[0].edge.lastT, 2) : 'never over');
  expect(screen.getByTestId('comparison-loop-max')).toHaveTextContent(formatNumber(mid.loop.maxLoadRatio, 3));
  expect(within(section).getByRole('button', { name: 'Compute again' })).toBeEnabled();
  // The chart: two computed runs and I_tor on the second axis, never the build's series.
  const chart = charts.at(-1)!;
  expect(chart.ariaLabel).toContain(COMPUTED_WORDS);
  expect(chart.data.map((d) => d.name)).toEqual(['every coil off', 'the loop (DC control coils)', 'I_tor (prescribed, kA)']);
  expect(chart.data[2]!.yaxis).toBe('y2');
});

test('D-056 chart spec (STRESS copy): end-tile heat flux in MW/m² against time in the pulse, the 2 and 3 MW/m² lines, coils off over and the loop under', () => {
  const runs = computeComparison(SIN);
  const P = SP;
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
  expect(spec.layout.shapes!.map((s) => s.name).join(' ')).toMatch(/2 MW\/m² end-tile rating.*3 MW\/m² qualification/);
  expect(spec.summary).toContain('never measured as an event');
});

test('D-056 comparison: a browser result that differs from the build at printed precision is displayed as a mismatch', () => {
  const runs = computeComparison(IN);
  const browser = ART.model.event.midpoint.loop.maxLoadRatio;
  const shifted = { ...ART.model.event, midpoint: { ...ART.model.event.midpoint, loop: { ...ART.model.event.midpoint.loop, maxLoadRatio: browser + 0.0012 } } };
  render(<ComparisonTable rows={comparisonRows(shifted, IN, runs)} />);
  const row = screen.getByTestId('comparison-loop-max');
  expect(row).toHaveAttribute('data-outcome', 'mismatch');
  expect(row).toHaveTextContent(`mismatch: browser ${formatNumber(browser, 3)} vs build ${formatNumber(browser + 0.0012, 3)}`);
  expect(screen.getByTestId('comparison-off-peak')).toHaveAttribute('data-outcome', 'match');
});

test('D-057 comparison at the artifact rating: both runs within the end-tile rating (read from the artifact), the rating line on the chart', () => {
  const runs = computeComparison(IN);
  const base = comparisonSummary(runs, P);
  const r = P.ratingEdge;
  expect(base).toMatch(new RegExp(`Every coil off: up to \\d\\.\\d\\d MW/m², within the ${r} MW/m² rating; with the loop: up to \\d\\.\\d\\d MW/m², within the ${r} MW/m² rating`));
  expect(base).toMatch(/^End-tile heat flux of the hottest divertor/);
  const spec = comparisonSpec(runs, P, 'dark');
  const range = spec.layout.yaxis.range as number[];
  // Both lines and every plotted point inside the y range (the qualification is below the rating now).
  for (const y of [P.ratingEdge, P.qualificationEdge]) expect(y).toBeLessThan(range[1]!);
  for (const d of spec.data.slice(0, 2) as { y: number[] }[]) expect(Math.max(...d.y)).toBeLessThan(range[1]!);
  expect(spec.layout.shapes!.map((s) => s.name).join(' ')).toContain(`${r} MW/m² end-tile rating (Boscary)`);
  expect(spec.ariaLabel).toMatch(/^End-tile heat flux/);
});

test('D-056 comparison summary (STRESS copy at 2 MW/m²): the conclusions are derived from the runs against the rating and the qualification', () => {
  const runs = computeComparison(SIN);
  const P = SP;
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
