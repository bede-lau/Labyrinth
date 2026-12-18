// D-061: the loop-off / loop-on time chart of the hottest TM5h unit, computed in the browser with the same closed-form
// functions as the live layer (tm5hLoop.ts), with the 650 °C limit and the live trace of this run.
import { axisTitle, formatNumber, plotLayout, themes, typeScale, type PlotLayout, type PlotShape, type ThemeName } from '../../design';
import { TM5H_LIMIT_C } from './middleTarget';
import { RUN_END_S, type Tm5hRun, type Tm5hSample } from './tm5hLoop';

export const OFF_WORDS = 'loop off (trim coils only)';
export const ON_WORDS = 'loop on (control coils switched on by the forecast)';
export const LIVE_WORDS = 'this run (live)';

/** Every 4th recorded point of a run (80 ms apart in the 2 s start-up, 1 s apart after it) is enough for the chart. */
const thin = (r: Tm5hRun) => ({ x: r.t.filter((_, i) => i % 4 === 0), y: r.hottestC.filter((_, i) => i % 4 === 0) });

/** The chart's text equivalent, derived from the two runs (nothing is written as a literal conclusion). */
export function tm5hChartSummary(off: Tm5hRun, on: Tm5hRun): string {
  const words = (r: Tm5hRun) => {
    const max = Math.max(...r.hottestC);
    return r.crossS === null
      ? `stays under the ${TM5H_LIMIT_C} °C limit (at most ${formatNumber(max, 0)} °C), ${formatNumber(r.final.hottestC, 0)} °C at ${formatNumber(r.final.t, 0)} s, settling at ${formatNumber(r.final.forecastC, 0)} °C`
      : `crosses the ${TM5H_LIMIT_C} °C limit at ${formatNumber(r.crossS, 0)} s and is at ${formatNumber(r.final.hottestC, 0)} °C at ${formatNumber(r.final.t, 0)} s, settling at ${formatNumber(r.final.forecastC, 0)} °C`;
  };
  return `Hottest TM5h unit against discharge time, computed in your browser from the measured unit shares (model layer). ` +
    `With the loop off (trim coils only) it ${words(off)}. With the loop on from the start it ${words(on)}; the control coils go to ` +
    `${formatNumber(Math.max(...on.icc), 0)} A.`;
}

/** The Plotly spec: both computed runs, the live trace and the limit line. */
export function tm5hChartSpec(off: Tm5hRun, on: Tm5hRun, live: readonly Tm5hSample[], theme: ThemeName):
  { data: Record<string, unknown>[]; layout: PlotLayout; ariaLabel: string } {
  const t = themes[theme];
  const a = thin(off), b = thin(on);
  const data: Record<string, unknown>[] = [
    { type: 'scatter', mode: 'lines', name: OFF_WORDS, x: a.x, y: a.y, line: { color: t.series.triangular, width: 2 },
      hovertemplate: `%{y:.0f} °C at %{x:.0f} s<extra>${OFF_WORDS}</extra>` },
    { type: 'scatter', mode: 'lines', name: ON_WORDS, x: b.x, y: b.y, line: { color: t.series.bean, width: 2 },
      hovertemplate: `%{y:.0f} °C at %{x:.0f} s<extra>loop on</extra>` },
    { type: 'scatter', mode: 'lines', name: LIVE_WORDS, x: live.map((s) => s.t), y: live.map((s) => s.hottestC),
      line: { color: t.color.text, width: 3, dash: 'dot' }, hovertemplate: `%{y:.0f} °C at %{x:.0f} s<extra>${LIVE_WORDS}</extra>` },
  ];
  const limit: PlotShape = {
    type: 'line', xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: TM5H_LIMIT_C, y1: TM5H_LIMIT_C,
    line: { color: t.status.failed.fg, width: 1.5, dash: 'solid' }, layer: 'above', name: 'TM5h limit',
    label: { text: `${TM5H_LIMIT_C} °C TM5h limit (Naujoks 2026)`, textposition: 'start', font: { color: t.color.textMuted, size: typeScale.xs[0] }, padding: 2 },
  };
  const top = Math.max(...off.hottestC, ...on.hottestC, ...live.map((s) => s.hottestC), TM5H_LIMIT_C);
  const layout = plotLayout(theme, {
    height: 300,
    margin: { l: 64, r: 24, t: 24, b: 48 },
    hovermode: 'closest',
    // The live trace may run past the computed 300 s: the axis follows it.
    xaxis: { title: { text: axisTitle('Discharge time (TM5h clock)', 's') }, range: [0, Math.max(RUN_END_S, live.at(-1)?.t ?? 0)] },
    yaxis: { title: { text: axisTitle('Hottest TM5h unit', '°C') }, range: [0, 1.1 * top], tickformat: '.0f' },
    shapes: [limit],
  });
  return { data, layout, ariaLabel: 'Hottest TM5h unit against discharge time: loop off, loop on, and this run, with the 650 °C limit (computed in your browser)' };
}
