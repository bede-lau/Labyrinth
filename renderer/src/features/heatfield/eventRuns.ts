// Version 14 (D-056): the comparison of the predicted toroidal-current event, computed in the browser with the TS port
// of event.py (not replayed): every coil off, and the reference loop (on from the pulse start, so it pre-sets I_cc in
// the limited phase before t_0, which the model does not cover). End-tile heat flux of the hottest divertor against
// time in the pulse, with the end-tile rating (ratingEdge) and the qualification (qualificationEdge) as lines, and I_tor
// on a second axis. D-057: the y range covers both lines and the peak, so the rating line is always on the chart. The
// build's event report (artifacts/heatfield.json) is compared at its printed precision beside the chart; a difference
// is displayed, never hidden. The build's series is the reference of the tests only: it is never plotted.
import { axisTitle, formatNumber, plotLayout, themes, typeScale, type PlotLayout, type PlotShape, type ThemeName } from '../../design';
import { loopReport, midpointBand, offReport, runEvent, type EventInputs, type EventRun } from './event';
import type { EventReport } from './types';

export interface ComparisonRuns {
  off: EventRun;
  loop: EventRun;
}

/** Both runs at the midpoint band (about 2 × 2000 event steps). */
export function computeComparison(inputs: Pick<EventInputs, 'p' | 'qOfF'>): ComparisonRuns {
  const band = midpointBand(inputs.p);
  return { off: runEvent(inputs, band, false), loop: runEvent(inputs, band, true) };
}

/** The hottest divertor's end-tile load/rating at each window sample (zone id "edge"). */
export function hottestEdgeRatio(run: EventRun): Float64Array {
  const N = run.t.length;
  const out = new Float64Array(N).fill(-Infinity);
  for (const zones of run.ratio) for (let i = 0; i < N; i++) out[i] = Math.max(out[i]!, zones[0]![i]!);
  return out;
}

/** Decimated curve: each block of `stride` samples as its largest value (no peak is lost to the decimation). */
export function plotted(run: EventRun, y: Float64Array, stride = 10): { x: number[]; y: number[] } {
  const x: number[] = [], v: number[] = [];
  for (let b = 0; b < y.length; b += stride) {
    let best = b;
    for (let i = b + 1; i < Math.min(y.length, b + stride); i++) if (y[i]! > y[best]!) best = i;
    x.push(run.t[best]!);
    v.push(y[best]!);
  }
  return { x, y: v };
}

export interface ComparisonRow {
  id: string;
  quantity: string;
  build: string;
  browser: string;
}

const yesNo = (v: boolean) => (v ? 'yes' : 'no');

/**
 * Build vs browser at the build's printed precision (the numbers MODEL.md prints): load/rating 3 decimals, times 2
 * decimals (s), I_cc 3 decimals (kA), gap fraction 3 decimals, time over the rating 1 decimal (s).
 */
export function comparisonRows(ev: EventReport, inputs: Pick<EventInputs, 'p' | 'qOfF'>, runs: ComparisonRuns): ComparisonRow[] {
  const p = inputs.p;
  const off = offReport(p, midpointBand(p), runs.off, inputs.qOfF(p.fRad));
  const lp = loopReport(p, runs.loop);
  const b = ev.midpoint;
  const peak = (zs: { edge: number }[]) => Math.max(...zs.map((z) => z.edge));
  const last = (k: number, src: typeof b.coilsOff.overRating) => {
    const span = src[k]?.edge;
    return span ? formatNumber(span.lastT, 2) : 'never over';
  };
  return [
    { id: 'off-peak', quantity: 'Coils off: highest end-tile load/rating', build: formatNumber(peak(b.coilsOff.maxLoadRatio), 3), browser: formatNumber(peak(off.maxLoadRatio), 3) },
    { id: 'off-d1-last', quantity: 'Coils off: D1 end tile last over its rating at (s in the pulse)', build: last(0, b.coilsOff.overRating), browser: last(0, off.overRating) },
    { id: 'off-d4-last', quantity: 'Coils off: D4 end tile last over its rating at (s in the pulse)', build: last(3, b.coilsOff.overRating), browser: last(3, off.overRating) },
    { id: 'off-gap', quantity: 'Coils off: gap fraction at t₀ (22 kA)', build: formatNumber(b.coilsOff.gapFraction.atStart, 3), browser: formatNumber(off.gapFraction.atStart, 3) },
    { id: 'off-end43', quantity: 'Coils off: D1 end-tile load/rating at 43 kA (steady)', build: formatNumber(b.coilsOff.end43.loadRatio[0]!.edge, 3), browser: formatNumber(off.end43.loadRatio[0]!.edge, 3) },
    { id: 'loop-max', quantity: 'Loop: highest load/rating of any zone', build: formatNumber(b.loop.maxLoadRatio, 3), browser: formatNumber(lp.maxLoadRatio, 3) },
    { id: 'loop-over', quantity: 'Loop: time over a rating (s)', build: formatNumber(b.loop.timeOverRating, 1), browser: formatNumber(lp.timeOverRating, 1) },
    { id: 'loop-d1', quantity: 'Loop: D1 I_cc at t₀, set before the window (kA)', build: formatNumber(b.loop.perDivertor[0]!.iccAtStart, 3), browser: formatNumber(lp.perDivertor[0]!.iccAtStart, 3) },
    { id: 'loop-d4', quantity: 'Loop: D4 most negative I_cc (kA)', build: formatNumber(b.loop.perDivertor[3]!.iccMin, 3), browser: formatNumber(lp.perDivertor[3]!.iccMin, 3) },
    { id: 'loop-cap', quantity: 'Loop: time at the 2.5 kA cap (s)', build: formatNumber(b.loop.timeAtCap, 1), browser: formatNumber(lp.timeAtCap, 1) },
    { id: 'loop-seeding', quantity: 'Loop: seeding used', build: yesNo(b.loop.seedingUsed), browser: yesNo(lp.seedingUsed) },
  ];
}

export const OFF_WORDS = 'every coil off';
export const LOOP_WORDS = 'the loop (DC control coils)';

/** The chart's Plotly spec: hottest end-tile heat flux vs time in the pulse, both runs, the rating lines, I_tor on y2. */
export function comparisonSpec(runs: ComparisonRuns, p: EventInputs['p'], theme: ThemeName, narrow?: boolean):
  { data: Record<string, unknown>[]; layout: PlotLayout; ariaLabel: string; summary: string } {
  const t = themes[theme];
  const rating = p.ratingEdge, qual = p.qualificationEdge;
  const toFlux = (r: Float64Array) => r.map((v) => v * rating);
  const a = plotted(runs.off, toFlux(hottestEdgeRatio(runs.off)));
  const b = plotted(runs.loop, toFlux(hottestEdgeRatio(runs.loop)));
  const itor = { x: Array.from(runs.off.t).filter((_, i) => i % 10 === 0), y: Array.from(runs.off.itor).filter((_, i) => i % 10 === 0) };
  const data: Record<string, unknown>[] = [
    { type: 'scatter', mode: 'lines', name: OFF_WORDS, x: a.x, y: a.y, line: { color: t.series.triangular, width: 2 },
      hovertemplate: `%{y:.2f} MW/m² at %{x:.1f} s<extra>${OFF_WORDS}</extra>` },
    { type: 'scatter', mode: 'lines', name: LOOP_WORDS, x: b.x, y: b.y, line: { color: t.series.bean, width: 2 },
      hovertemplate: `%{y:.2f} MW/m² at %{x:.1f} s<extra>${LOOP_WORDS}</extra>` },
    { type: 'scatter', mode: 'lines', name: 'I_tor (prescribed, kA)', x: itor.x, y: itor.y, yaxis: 'y2',
      line: { color: t.color.textMuted, width: 1.5, dash: 'dot' }, hovertemplate: '%{y:.1f} kA at %{x:.1f} s<extra>I_tor</extra>' },
  ];
  const hline = (y: number, color: string, dash: string, text: string): PlotShape => ({
    type: 'line', xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: y, y1: y, line: { color, width: 1.5, dash }, layer: 'above', name: text,
    label: { text, textposition: 'end', font: { color: t.color.textMuted, size: typeScale.xs[0] }, padding: 2 },
  });
  const layout = plotLayout(theme, {
    height: 320,
    margin: { l: 64, r: 64, t: 36, b: 48 },
    hovermode: 'closest',
    xaxis: { title: { text: axisTitle('Time in the pulse', 's') }, range: [runs.off.t[0]!, runs.off.t[runs.off.t.length - 1]!] },
    yaxis: { title: { text: axisTitle('End-tile heat flux, hottest divertor', 'MW/m²') }, range: [0, 1.15 * Math.max(rating, qual, ...a.y, ...b.y)], tickformat: '.1f' },
    yaxis2: { title: { text: axisTitle('Net toroidal current I_tor', 'kA') }, overlaying: 'y', side: 'right', range: [0, 1.1 * p.currentInf], showgrid: false },
    shapes: [
      hline(rating, t.status.failed.fg, 'solid', `${formatNumber(rating, 0)} MW/m² end-tile rating (Boscary)`),
      hline(qual, t.callout.warn.fg, 'dash', `${formatNumber(qual, 0)} MW/m² qualification (Hölbe; not used for pass/fail)`),
    ],
  }, narrow === undefined ? {} : { narrow });
  const summary = comparisonSummary(runs, p);
  return { data, layout, ariaLabel: 'End-tile heat flux vs time in the pulse: every coil off and the loop, with I_tor (computed in your browser from the model)', summary };
}

/**
 * The chart's text equivalent. Every conclusion is derived from the two browser runs (at full resolution) against the
 * rating and the qualification: whether and from when each run is over the rating, and which run reaches the
 * qualification. Nothing is written as a literal conclusion.
 */
export function comparisonSummary(runs: ComparisonRuns, p: EventInputs['p']): string {
  const rating = p.ratingEdge, qual = p.qualificationEdge;
  const words = (run: EventRun) => {
    const q = hottestEdgeRatio(run).map((v) => v * rating);
    const max = Math.max(...q);
    const first = q.findIndex((v) => v > rating);
    const when = first < 0 ? '' : first === 0 ? ' from t₀' : ` from ${formatNumber(run.t[first]!, 1)} s`;
    return { max, text: `up to ${formatNumber(max, 2)} MW/m², ${first < 0 ? 'within' : 'over'} the ${formatNumber(rating, 0)} MW/m² rating${when}` };
  };
  const off = words(runs.off), loop = words(runs.loop);
  const reach = [off.max >= qual ? 'every coil off' : null, loop.max >= qual ? 'the loop' : null].filter(Boolean);
  const qualWords = reach.length === 0
    ? `Neither run reaches the ${formatNumber(qual, 0)} MW/m² qualification.`
    : `${reach.join(' and ')} reach${reach.length === 1 ? 'es' : ''} the ${formatNumber(qual, 0)} MW/m² qualification.`;
  return `End-tile heat flux of the hottest divertor against time in the pulse, computed in your browser from the model (a predicted ` +
    `W7-X scenario, never measured as an event). Every coil off: ${off.text}; with the loop: ${loop.text} ` +
    `(margin ${formatNumber(p.loopMargin, 1)} × the rating). ${qualWords.charAt(0).toUpperCase() + qualWords.slice(1)} ` +
    `The dotted line is the prescribed I_tor, from ${formatNumber(p.currentWindowStart, 0)} kA at t₀ toward ${formatNumber(p.currentInf, 0)} kA.`;
}
