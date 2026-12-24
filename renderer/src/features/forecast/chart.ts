// The forecast charts (D-026, F7): heat flux against time, guess and actual, and (in the Statistics fold) the percentage
// error of both guesses. Markers represent the means of each
// 50-unit window. Pure: state in, Plotly spec out (tested without Plotly or the DOM).
import {
  FORECAST_LABEL,
  axisTitle,
  font,
  forecastStyle,
  formatNumber,
  formatWindow,
  plotLayout,
  spokenUnit,
  themes,
  typeScale,
  windowShape,
  type ForecastLine,
  type PlotLayout,
  type ThemeName,
} from '../../design';
import { percentErrors } from './accuracy';
import {
  FLUX_UNIT,
  FORECASTERS,
  FORECASTER_LABEL,
  TIME_UNIT,
  nextAction,
  plottedWindows,
  type ForecastArtifact,
  type Forecaster,
  type PlottedWindow,
  type ReplayState,
} from './model';

export type PlotTrace = Record<string, unknown>;

/** A run of the chart's visible caption: plain text, or a unit the adapter typesets with `Unit` (DZ3-8). */
export type CaptionPart = string | { unit: string };

/** The caption as words, each unit spoken (`spokenUnit`: "Q gB,i"): what assistive technology reads. */
export function spokenCaption(parts: readonly CaptionPart[]): string {
  return parts.map((p) => (typeof p === 'string' ? p : spokenUnit(p.unit))).join('');
}

export interface ForecastChartSpec {
  data: PlotTrace[];
  layout: PlotLayout;
  /** Accessible name of the figure. */
  label: string;
  /**
   * Text equivalent of what is plotted, units spoken as words: the figure's accessible description. Lists only
   * values already predicted or revealed. Always `spokenCaption(caption)`.
   */
  summary: string;
  /** The same text as shown in the figcaption, with each unit typeset (Q with subscript gB,i), never spelled out. */
  caption: CaptionPart[];
}

const MEAN_DP = 3;


/**
 * A line with nothing drawn yet is one null point: Plotly leaves a trace without points out of the legend,
 * and a null point draws nothing but keeps the line, with its marker, named in the legend.
 */
const NOTHING_YET = { x: [null], y: [null], window: [null] };

/** Smallest flux span shown (Q_gB,i), so one value does not fill the axis with identical tick labels. */
const MIN_SPAN = 0.1;

/**
 * The flux axis range, from the drawn values only (it never hints at a hidden one): their min–max, at least
 * MIN_SPAN wide, with room above for the current-window label. [0, 1] while nothing is drawn.
 */
export function fluxRange(drawn: readonly number[]): [number, number] {
  if (drawn.length === 0) return [0, 1];
  const lo = Math.min(...drawn);
  const hi = Math.max(...drawn);
  const span = Math.max(hi - lo, MIN_SPAN);
  const mid = (lo + hi) / 2;
  return [Math.min(lo, mid - span / 2) - 0.1 * span, Math.max(hi, mid + span / 2) + 0.25 * span];
}

/**
 * Each window mean as a flat segment across its own window (F7, V4/D-063): three points per window (left edge, centre,
 * right edge) at the mean, then a break, so no line runs between two means and nothing suggests a value between
 * them. `marked` is true only at the centre point, where the marker sits.
 */
export function windowSegments(ws: readonly PlottedWindow[]) {
  const x: (number | null)[] = [];
  const y: (number | null)[] = [];
  const window: (string | null)[] = [];
  const marked: boolean[] = [];
  ws.forEach(({ window: [a, b], value }, i) => {
    if (i > 0) { x.push(null); y.push(null); window.push(null); marked.push(false); }
    const w = formatWindow([a, b]);
    for (const [px, m] of [[a, false], [(a + b) / 2, true], [b, false]] as const) {
      x.push(px); y.push(value); window.push(w); marked.push(m);
    }
  });
  return { x, y, window, marked };
}

/** One line as a Plotly trace: a flat segment per window at its mean, one marker at its centre, hover text. */
function trace(line: ForecastLine, ws: readonly PlottedWindow[], theme: ThemeName): PlotTrace {
  const style = forecastStyle(line, theme);
  const pts = ws.length > 0 ? windowSegments(ws) : { ...NOTHING_YET, marked: [true] };
  return {
    type: 'scatter',
    mode: 'lines+markers',
    name: FORECAST_LABEL[line],
    x: pts.x,
    y: pts.y,
    connectgaps: false,
    // Straight and flat, never smoothed: a window's mean holds across its window and stops at its edges.
    line: { ...style.line, dash: 'solid', shape: 'linear' },
    // One marker per window, at its centre: the line's shape and the marker both tell the lines apart.
    // Opacity is explicit: with per-point sizes Plotly would default to a bubble chart's 0.7.
    marker: {
      ...style.marker,
      opacity: 1,
      size: pts.marked.map((m) => (m ? style.marker.size : 0)),
      line: { ...style.marker.line, width: pts.marked.map((m) => (m ? style.marker.line.width : 0)) },
    },
    customdata: pts.window,
    hovertemplate: `${FORECAST_LABEL[line]}, time %{customdata}: %{y:.${MEAN_DP}f}<extra></extra>`,
    showlegend: true,
  };
}

const list = (ws: readonly PlottedWindow[], dp: number) =>
  ws.map((w) => `${formatWindow(w.window)} ${formatNumber(w.value, dp)}`).join(', ');

/** The time axis (the replay's windows, known in advance) and the current window, shared by both metrics. */
function frame(a: ForecastArtifact, s: ReplayState) {
  const n = a.steps.length;
  const t0 = a.steps[0]?.window[0] ?? a.initWindow[1];
  const t1 = a.steps[n - 1]?.window[1] ?? t0;
  const current = nextAction(s, n) === 'done' ? null : a.steps[s.index];
  return { n, t0, t1, span: formatWindow([t0, t1]), current };
}

/** Layout shared by both metrics: time axis, the current-window band, closest-point hover, an empty-state note. */
function layoutFor(
  a: ForecastArtifact,
  s: ReplayState,
  theme: ThemeName,
  yTitle: string,
  yRange: [number, number],
  tickformat: string,
  emptyNote: string | null,
): PlotLayout {
  const { t0, t1, current } = frame(a, s);
  const t = themes[theme];
  return plotLayout(theme, {
    showlegend: true,
    // Each window's value is a step (three points): the closest point, not every point at one time.
    hovermode: 'closest',
    // D-063: no toolbar, so no drag-zoom either (it would have no visible reset): both axes are fixed.
    xaxis: { title: { text: axisTitle('Simulation time', TIME_UNIT) }, range: [t0, t1], fixedrange: true },
    yaxis: {
      title: { text: yTitle },
      range: yRange,
      fixedrange: true,
      ...(emptyNote ? { showticklabels: false } : { tickformat }),
    },
    shapes: current ? [windowShape(current.window, theme, 'this stretch')] : [],
    annotations: emptyNote
      ? [
          {
            xref: 'paper',
            yref: 'paper',
            x: 0.5,
            y: 0.5,
            showarrow: false,
            text: emptyNote,
            font: { family: font.sans, size: typeScale.sm[0], color: t.color.textMuted },
          },
        ]
      : [],
  });
}

/**
 * Heat flux for replay state `s`: the "same as last" guess and the actual means. Both traces are always present (so the
 * legend names both lines), but each holds only the windows `plottedWindows` allows: nothing (one null point) before the
 * guess, the guess once made, the actual mean only once revealed. The time axis spans the replay's windows
 * (known in advance); the flux axis is set from the plotted values only (`fluxRange`), so it never hints at a hidden one.
 */
export function forecastChartSpec(a: ForecastArtifact, s: ReplayState, theme: ThemeName): ForecastChartSpec {
  const { n, span } = frame(a, s);
  const { predicted, actual } = plottedWindows(a.steps, s, 'persistence');
  const empty = predicted.length === 0 && actual.length === 0;

  const layout = layoutFor(
    a,
    s,
    theme,
    axisTitle('Heat flux', FLUX_UNIT),
    fluxRange([...predicted, ...actual].map((w) => w.value)),
    '.2f',
    empty ? 'No points yet' : null,
  );

  // The accessible name and description speak units as words (spokenUnit: "Q gB,i"); the screen-reader caption
  // typesets them (DZ3-8). Never raw "_" markup in either (FC-R5).
  const label =
    `Chart: heat flux in ${spokenUnit(FLUX_UNIT)} against simulation time in ${spokenUnit(TIME_UNIT)}, ${span}: ` +
    `${FORECAST_LABEL.predicted} and ${FORECAST_LABEL.actual}, each ${formatNumber(a.windowWidth, 0)}-unit window's mean drawn flat across that window`;

  const caption: CaptionPart[] = empty
    ? [`Nothing plotted yet. For each of the ${n} windows the guess appears first, then the actual value.`]
    : [
        `${FORECAST_LABEL.predicted}, ${predicted.length} of ${n} windows: ${list(predicted, MEAN_DP)}. ` +
          (actual.length > 0
            ? `${FORECAST_LABEL.actual}, ${actual.length} of ${n} windows: ${list(actual, MEAN_DP)}. `
            : `${FORECAST_LABEL.actual}: none revealed yet. `) +
          'Heat flux in ',
        { unit: FLUX_UNIT },
        '.',
      ];

  return {
    data: [trace('predicted', predicted, theme), trace('actual', actual, theme)],
    layout,
    label,
    summary: spokenCaption(caption),
    caption,
  };
}

/** Colour of each forecaster in the accuracy charts: persistence takes Predicted's token, frozen the teal series colour. */
export function forecasterColor(f: Forecaster, theme: ThemeName): string {
  return f === 'persistence' ? themes[theme].plot.predicted : themes[theme].series.bean;
}

/**
 * Percentage error per revealed window, 100·|predicted − actual| / actual, both forecasters as grouped bars at the
 * window midpoints, each with a dashed line at its mean (MAPE). Computed here from the archived window means.
 */
export function errorChartSpec(a: ForecastArtifact, s: ReplayState, theme: ThemeName): ForecastChartSpec {
  const { n, span, t0, t1 } = frame(a, s);
  const pct = percentErrors(a.steps, s);
  const shown = pct.persistence.length;
  const empty = shown === 0;
  const top = empty ? 1 : Math.max(...FORECASTERS.flatMap((fc) => pct[fc].map((w) => w.abs)), 0.5) * 1.25;
  const layout = layoutFor(a, s, theme, 'Percentage error (%)', [0, top], '.1f', empty ? 'No points yet' : null);
  layout.yaxis = { ...layout.yaxis, ticksuffix: '%' };
  layout.barmode = 'group';
  layout.bargap = 0.35;
  // V4 (D-063): one bar at a time, labelled with its window ("1550–1600"), never the bare midpoint "1575".
  layout.hovermode = 'closest';
  if (!empty) {
    layout.shapes = [
      ...(layout.shapes ?? []),
      ...FORECASTERS.map((fc) => {
        const m = pct[fc].reduce((sum, w) => sum + w.abs, 0) / shown;
        return { type: 'line' as const, xref: 'x', yref: 'y', x0: t0, x1: t1, y0: m, y1: m, line: { color: forecasterColor(fc, theme), width: 1.5, dash: 'dash' } };
      }),
    ];
  }
  const data = FORECASTERS.map((fc) => ({
    type: 'bar',
    name: FORECASTER_LABEL[fc],
    x: pct[fc].length ? pct[fc].map((w) => (w.window[0] + w.window[1]) / 2) : [null],
    y: pct[fc].length ? pct[fc].map((w) => w.abs) : [null],
    customdata: pct[fc].map((w) => formatWindow(w.window)),
    marker: { color: forecasterColor(fc, theme), line: { width: 0 } },
    hovertemplate: `${FORECASTER_LABEL[fc]}, time %{customdata}: %{y:.2f}%<extra></extra>`,
  }));
  const label =
    `Chart: percentage error of both guesses against simulation time in ${spokenUnit(TIME_UNIT)}, ${span}, ` +
    'one pair of bars per revealed window, dashed lines at each mean';
  const caption: CaptionPart[] = empty
    ? ['Nothing plotted yet. A window is scored once its actual value is shown.']
    : [
        `Percentage error per window, ${shown} of ${n} windows. ` +
          FORECASTERS.map((fc) => `${FORECASTER_LABEL[fc]}: ${pct[fc].map((w) => `${formatWindow(w.window)} ${w.abs.toFixed(2)}%`).join(', ')}.`).join(' '),
      ];
  return { data, layout, label, summary: spokenCaption(caption), caption };
}
