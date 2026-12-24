// The closed Statistics fold: percentage error of both guesses per window, their MAPE (mean absolute percentage error) with its
// 95% confidence interval as an error bar, a few stat tiles and what the numbers mean.
import { useMemo, useState } from 'react';
import { plotLayout, themes, useResolvedTheme, type ThemeName } from '../../design';
import { accuracy, percentErrors, significance, type Accuracy } from './accuracy';
import { errorChartSpec, forecasterColor, type ForecastChartSpec } from './chart';
import { FORECASTERS, FORECASTER_LABEL, type ForecastArtifact, type ReplayState } from './model';
import { PlotlyChart } from './PlotlyChart';
import { Term } from '../../design/help/Glossary';

export function accuracyChartSpec(a: ForecastArtifact, s: ReplayState, acc: Accuracy, theme: ThemeName): ForecastChartSpec {
  const t = themes[theme];
  const pct = percentErrors(a.steps, s);
  const data = FORECASTERS.flatMap((f, i) => {
    const st = acc.forecasters[f];
    const color = forecasterColor(f, theme);
    return [
      {
        type: 'bar',
        name: FORECASTER_LABEL[f],
        x: [FORECASTER_LABEL[f]],
        y: [st.mape],
        width: 0.5,
        marker: { color, opacity: 0.35, line: { color, width: 1.5 } },
        error_y: st.ci
          ? { type: 'data', symmetric: false, array: [st.ci[1] - st.mape], arrayminus: [st.mape - st.ci[0]], color: t.color.text, thickness: 1.5, width: 10 }
          : { visible: false },
        hovertemplate: st.ci
          ? `${FORECASTER_LABEL[f]}: %{y:.2f}% (95% CI ${st.ci[0].toFixed(2)}–${st.ci[1].toFixed(2)}%)<extra></extra>`
          : `${FORECASTER_LABEL[f]}: %{y:.2f}%<extra></extra>`,
        showlegend: false,
      },
      {
        type: 'scatter',
        mode: 'markers',
        name: `${FORECASTER_LABEL[f]} windows`,
        // Spread the window dots a little sideways so they do not sit on top of each other.
        x: pct[f].map(() => FORECASTER_LABEL[f]),
        y: pct[f].map((w) => w.abs),
        xaxis: 'x',
        marker: { color, size: 8, line: { color: t.plot.paper, width: 1 } },
        customdata: pct[f].map((w) => `${w.window[0]}–${w.window[1]}`),
        hovertemplate: `window %{customdata}: %{y:.2f}%<extra></extra>`,
        offsetgroup: String(i),
        showlegend: false,
      },
    ];
  });
  const layout = plotLayout(theme, {
    showlegend: false,
    hovermode: 'closest',
    margin: { t: 12, b: 36 },
    // D-063: no toolbar, so no drag-zoom either (it would have no visible reset).
    xaxis: { showgrid: false, title: { text: '' }, fixedrange: true },
    yaxis: { title: { text: 'Mean percentage error (%)' }, ticksuffix: '%', rangemode: 'tozero', fixedrange: true },
  });
  const caption = [
    FORECASTERS.map((f) => {
      const st = acc.forecasters[f];
      return `${FORECASTER_LABEL[f]} mean percentage error ${st.mape.toFixed(2)}%` + (st.ci ? `, 95% confidence interval ${st.ci[0].toFixed(2)} to ${st.ci[1].toFixed(2)}%` : '') + '.';
    }).join(' '),
  ];
  return {
    data,
    layout,
    label: `Chart: mean percentage error of each guess with 95% confidence intervals, over ${acc.n} scored windows`,
    summary: caption.join(''),
    caption,
  };
}

/** The statistics' words, on hover; the glossary says the same for keyboard and touch. */
export const TIPS = {
  mape: 'Mean absolute percentage error: how far off a guess is on average. Lower is better.',
  ci: '95% confidence interval: the range the true average error very likely lies in. Few tests make it wide.',
  variability: 'How far the signal’s stretches typically lie from their own average (standard deviation).',
  ttest: 'If the two guesses were equally good, how often a gap this large would appear by chance. Below 0.05 is the usual threshold.',
} as const;

function Tile({ label, value, note, tip }: { label: string; value: string; note: string; tip: string }) {
  return (
    <div className="fc-tile">
      <span className="fc-tile__label"><Term tip={tip}>{label}</Term></span>
      <span className="fc-tile__value">{value}</span>
      <span className="fc-tile__note">{note}</span>
    </div>
  );
}

/** One closed fold with everything statistical. Its charts mount on opening: Plotly cannot size a chart inside a closed fold. */
export function Statistics({ artifact, state }: { artifact: ForecastArtifact; state: ReplayState }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="fc-fold" data-testid="statistics" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Statistics</summary>
      {open && <StatisticsBody artifact={artifact} state={state} />}
    </details>
  );
}

function StatisticsBody({ artifact, state }: { artifact: ForecastArtifact; state: ReplayState }) {
  const theme = useResolvedTheme();
  const acc = useMemo(() => accuracy(artifact.steps, state), [artifact, state]);
  const errors = useMemo(() => errorChartSpec(artifact, state, theme), [artifact, state, theme]);
  const averages = useMemo(() => (acc ? accuracyChartSpec(artifact, state, acc, theme) : null), [artifact, state, acc, theme]);
  if (!acc || !averages) return <p className="fc-muted">Scores appear once the first real value is shown.</p>;
  const { persistence: P, frozen: F } = acc.forecasters;
  const ci = (c: [number, number] | null) => (c ? `95% CI ${c[0].toFixed(2)}–${c[1].toFixed(2)}%` : 'needs 2 or more tests');
  return (
    <div className="fc-fold__body">
      <p className="fc-muted">Computed here from the saved averages, {acc.n} of {artifact.steps.length} tests.</p>
      <div className="fc-tiles">
        <Tile label={`${FORECASTER_LABEL.persistence}: MAPE`} tip={TIPS.mape} value={P.mape.toFixed(2) + '%'} note={ci(P.ci)} />
        <Tile label={`${FORECASTER_LABEL.frozen}: MAPE`} tip={TIPS.mape} value={F.mape.toFixed(2) + '%'} note={ci(F.ci)} />
        <Tile label="Signal wobble" tip={TIPS.variability} value={acc.variability === null ? '–' : acc.variability.toFixed(2) + '%'} note="spread of the stretches" />
        <Tile label="Difference" tip={TIPS.ttest} value={acc.paired.p === null ? '–' : 'p = ' + acc.paired.p.toFixed(2)} note="paired t-test" />
      </div>
      <div className="fc-charts">
        <div>
          <h3>Miss in each stretch</h3>
          <PlotlyChart data={errors.data} layout={errors.layout} label={errors.label} caption={errors.caption} />
        </div>
        <div>
          <h3>Average miss</h3>
          <PlotlyChart data={averages.data} layout={averages.layout} label={averages.label} caption={averages.caption} />
        </div>
      </div>
      <ul className="fc-meaning">
        {significance(acc).map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>
  );
}
