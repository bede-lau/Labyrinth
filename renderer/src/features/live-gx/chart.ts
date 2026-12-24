// Plotly figure for the live panel (playback of saved evidence, or live GX samples). Pure.
import {
  axisTitle,
  formatNumber,
  plotLayout,
  plotlyUnit,
  seriesStyle,
  spokenUnit,
  themes,
  type PlotLayout,
  type ThemeName,
} from '../../design';
import { countUpTo, type PlaySeries } from './model';

export const FLUX_UNIT = 'Q_{gB,i}';
export const TIME_UNIT = 'a/v_{th,i}';
/** The unified hover header: the time, rounded, with its unit. */
export const HOVER_TITLE = `t = %{x:.0f} ${plotlyUnit(TIME_UNIT)}`;
/** Width of one legend entry (swatch + name), px: the longest name ("GX triangular · GPU 1 (live)") plus a clear gap. */
export const LEGEND_ENTRY_PX = 190;

export function playFigure(
  series: readonly PlaySeries[],
  cursor: number | null,
  theme: ThemeName,
): { data: Record<string, unknown>[]; layout: PlotLayout; summary: string } {
  const tEnd = Math.max(1, ...series.map((s) => s.t[s.t.length - 1] ?? 0));
  const qMax = Math.max(1, ...series.flatMap((s) => s.Q.filter(Number.isFinite)));
  const data = series.map((s) => {
    const n = cursor === null ? s.t.length : countUpTo(s.t, cursor);
    const st = seriesStyle(s.seriesId, theme);
    return {
      type: 'scatter',
      mode: 'lines',
      x: s.t.slice(0, n),
      y: s.Q.slice(0, n),
      name: s.name,
      line: st.line,
      hovertemplate: `${s.name}: Q = %{y:.3f}<extra></extra>`,
    };
  });
  const t = themes[theme];
  const layout = plotLayout(theme, {
    height: 300,
    // V5 (D-063): the hover header reads "t = 629 a/v_th,i", not a bare "628.7884".
    xaxis: {
      title: { text: axisTitle('Time t', TIME_UNIT) },
      range: [0, Math.ceil(tEnd / 50) * 50],
      hoverformat: '.0f',
      unifiedhovertitle: { text: HOVER_TITLE },
      // D-063: no toolbar, so no drag-zoom either (it would have no visible reset).
      fixedrange: true,
    },
    // V6 (D-063): room after each legend entry, so a dashed swatch reads with its own name, not the previous one.
    legend: { entrywidth: LEGEND_ENTRY_PX, entrywidthmode: 'pixels' },
    yaxis: { title: { text: axisTitle('Ion heat flux Q_i', FLUX_UNIT) }, range: [0, Math.ceil(qMax * 1.1 * 2) / 2], fixedrange: true },
    shapes:
      cursor === null
        ? []
        : [
            {
              type: 'line',
              xref: 'x',
              yref: 'paper',
              x0: cursor,
              x1: cursor,
              y0: 0,
              y1: 1,
              line: { color: t.plot.axis, width: 1, dash: 'dot' },
              layer: 'above',
              name: 'replay cursor',
            },
          ],
  });
  const summary = series
    .map((s) => {
      const n = cursor === null ? s.t.length : countUpTo(s.t, cursor);
      const last = n > 0 ? s.Q[n - 1] : null;
      return `${s.name}: ${n} of ${s.t.length} samples shown${last != null ? `, latest Q = ${formatNumber(last, 3)} ${spokenUnit(FLUX_UNIT)}` : ''}`;
    })
    .join('; ');
  return { data, layout, summary: `${summary}.` };
}
