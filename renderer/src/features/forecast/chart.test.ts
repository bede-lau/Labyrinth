// @vitest-environment node
// F7 (D-026): the Plotly spec of the predicted vs actual chart, without Plotly or the DOM.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FORECAST_LINES, THEMES, forecastStyle, themes } from '../../design';
import { absErrorRange, chartSpec, errorChartSpec, fluxRange, forecastChartSpec, spokenCaption } from './chart';
import { FLUX_UNIT, FORECASTERS, INITIAL, advance, completeState, plottedWindows, type ForecastArtifact } from './model';

const ARTIFACT: ForecastArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/forecast.json'), 'utf8'));
const N = ARTIFACT.steps.length;
type Marker = { color: string; symbol: string; size: number[]; line: { width: number[] } };

test.each(THEMES)('F7 forecastChartSpec (%s): two traces named Predicted and Actual in the forecast styles, axes with units, a legend', (theme) => {
  const spec = forecastChartSpec(ARTIFACT, INITIAL, 'persistence', theme);
  expect(spec.data.map((d) => d.name)).toEqual(['Predicted', 'Actual']);
  FORECAST_LINES.forEach((line, i) => {
    const style = forecastStyle(line, theme);
    const trace = spec.data[i]!;
    expect(trace).toMatchObject({ type: 'scatter', mode: 'lines+markers', name: style.name, line: { ...style.line, dash: 'solid', shape: 'linear' }, connectgaps: false, showlegend: true });
    const marker = trace.marker as Marker;
    expect([marker.color, marker.symbol]).toEqual([style.marker.color, style.marker.symbol]);
    // V4 (D-063): straight segments between window means; nothing smoothed between them.
    expect(trace.line).not.toHaveProperty('smoothing');
  });
  expect(spec.layout.xaxis.title?.text).toBe('Time t (a/v<sub>th,i</sub>)');
  expect(spec.layout.yaxis.title?.text).toBe('Ion heat flux Q<sub>i</sub> (Q<sub>gB,i</sub>)');
  expect(spec.layout.xaxis.range).toEqual([1500, 1900]);
  expect(spec.layout.showlegend).toBe(true);
  // Themed by the design system (no colours of its own).
  expect(spec.layout.paper_bgcolor).toBe(themes[theme].plot.paper);
});

test('F7 the spec carries only drawn values: no undrawn forecast or observation in the data, axes, shapes, annotations or hover text', () => {
  let s = INITIAL;
  for (let k = 0; k <= 3 * N; k++, s = advance(s, N)) {
    for (const f of FORECASTERS) {
      const spec = forecastChartSpec(ARTIFACT, s, f, 'light');
      const drawn = new Set(spec.data.flatMap((d) => (d.y as (number | null)[]).filter((v): v is number => v !== null)));
      const json = JSON.stringify([spec.data, spec.layout]);
      for (const st of ARTIFACT.steps)
        for (const v of [st.observed, st.persistence, st.frozen]) if (!drawn.has(v)) expect(json, `state ${s.index}/${s.phase}, ${f}`).not.toContain(String(v));
      // The flux axis is set from the drawn values only; the empty-state note only while nothing is drawn.
      expect(spec.layout.yaxis.range).toEqual(fluxRange([...drawn]));
      expect(spec.layout.annotations ?? []).toHaveLength(drawn.size === 0 ? 1 : 0);
      // Hover text names the line and the window, and reads the value from the drawn point.
      expect(spec.data[0]!.hovertemplate).toBe(`Predicted (${f} forecast), t %{customdata}: %{y:.3f}<extra></extra>`);
      expect(spec.data[1]!.hovertemplate).toBe('Actual (archived observed window mean), t %{customdata}: %{y:.3f}<extra></extra>');
      // D-063: each drawn window is a flat segment across its own window (left edge, centre, right edge at its mean),
      // broken from the next by a null point, with one marker at its centre (no outline where there is no marker); a
      // line with nothing drawn is a single null point that keeps it, with its marker, in the legend.
      const { predicted, actual } = plottedWindows(ARTIFACT.steps, s, f);
      for (const [d, ws] of [[spec.data[0]!, predicted], [spec.data[1]!, actual]] as const) {
        const m = d.marker as Marker;
        const x = d.x as (number | null)[];
        const y = d.y as (number | null)[];
        if (ws.length === 0) {
          expect([x, y]).toEqual([[null], [null]]);
          continue;
        }
        const expectX: (number | null)[] = [];
        const expectY: (number | null)[] = [];
        ws.forEach((w, i) => {
          if (i > 0) { expectX.push(null); expectY.push(null); }
          expectX.push(w.window[0], (w.window[0] + w.window[1]) / 2, w.window[1]);
          expectY.push(w.value, w.value, w.value);
        });
        expect(x).toEqual(expectX);
        expect(y).toEqual(expectY);
        expect(m.size.map((v, i) => (v > 0 ? x[i] : 'none')).filter((v) => v !== 'none')).toEqual(ws.map((w) => (w.window[0] + w.window[1]) / 2));
        expect(m.line.width.map((w) => w > 0)).toEqual(m.size.map((v) => v > 0));
        expect(m).toMatchObject({ opacity: 1 });
        expect(d.line).toMatchObject({ shape: 'linear' });
      }
    }
  }
});

test('F7 fluxRange brackets the drawn values with room above for the window label, at least 0.1 wide; [0, 1] when nothing is drawn', () => {
  expect(fluxRange([])).toEqual([0, 1]);
  const one = fluxRange([2.2]);
  expect(one[0]).toBeCloseTo(2.14, 12);
  expect(one[1]).toBeCloseTo(2.275, 12);
  const wide = fluxRange([2.4, 2.0, 2.2]);
  expect(wide[0]).toBeCloseTo(1.96, 12);
  expect(wide[1]).toBeCloseTo(2.5, 12);
  // More room above the highest value than below the lowest: the "current window" label sits at the top.
  expect(wide[1] - 2.4).toBeGreaterThan(2.0 - wide[0]);
});

test('F7 the current window is shaded until the replay is complete; the label and summary name the forecaster drawn as Predicted', () => {
  const start = forecastChartSpec(ARTIFACT, INITIAL, 'frozen', 'dark');
  expect(start.layout.shapes).toHaveLength(1);
  expect(start.layout.shapes![0]).toMatchObject({ x0: 1500, x1: 1550, yref: 'paper' });
  expect(start.label).toMatch(/Predicted \(frozen forecast\) and Actual \(archived observed window mean\)/);
  expect(start.summary).toBe(
    'Nothing plotted yet. Predicted (frozen forecast) appears for a window after Predict, Actual (archived observed window mean) ' +
      'after Reveal; Run to end does both for all 8 windows from 1500–1900, in that order.',
  );
  expect(start.layout.annotations!.map((x) => x.text)).toEqual([
    'No points yet',
  ]);
  let s = INITIAL;
  for (let k = 0; k < 3 * N; k++) s = advance(s, N);
  const end = forecastChartSpec(ARTIFACT, s, 'persistence', 'light');
  expect(end.layout.shapes).toEqual([]);
  expect(end.summary).toMatch(/^Predicted \(persistence forecast\), 8 of 8 windows: 1500–1550 2\.230, .*Actual \(archived observed window mean\), 8 of 8 windows: 1500–1550 2\.216, .*1850–1900 2\.213\. Heat flux in Q gB,i\.$/);
});

test('F7 the accessible name and the visible caption speak the units as words ("Q gB,i"), never raw "_" markup', () => {
  expect(forecastChartSpec(ARTIFACT, INITIAL, 'persistence', 'light').label).toBe(
    'Chart: ion heat flux Q i in Q gB,i against time t in a/v th,i, 1500–1900, Predicted (persistence forecast) and Actual ' +
      '(archived observed window mean) for the stella bean trace, each 50-unit window\'s mean drawn as a flat segment across that window, marked at its centre',
  );
  let s = INITIAL;
  for (let k = 0; k <= 3 * N; k++, s = advance(s, N)) {
    for (const f of FORECASTERS) {
      const spec = forecastChartSpec(ARTIFACT, s, f, 'light');
      expect(spec.label, `label in state ${s.index}/${s.phase}`).not.toMatch(/[_{}]/);
      expect(spec.summary, `summary in state ${s.index}/${s.phase}`).not.toMatch(/[_{}]/);
    }
  }
  expect(forecastChartSpec(ARTIFACT, s, 'persistence', 'light').summary).toMatch(/ Heat flux in Q gB,i\.$/);
});

test('F7 (DZ3-8) the visible caption carries the flux unit as a unit to typeset, and spoken it is exactly the summary', () => {
  let s = INITIAL;
  for (let k = 0; k <= 3 * N; k++, s = advance(s, N)) {
    for (const f of FORECASTERS) {
      const spec = forecastChartSpec(ARTIFACT, s, f, 'light');
      const tag = `state ${s.index}/${s.phase}, ${f}`;
      // Spoken (each unit as words) the caption is the summary, the figure's accessible description.
      expect(spokenCaption(spec.caption), tag).toBe(spec.summary);
      // Its text runs never spell a unit out: no spoken "Q gB,i" and no raw "_" markup (FC-R5).
      const text = spec.caption.filter((p): p is string => typeof p === 'string').join('');
      expect(text, tag).not.toMatch(/Q gB|[_{}]/);
      const units = spec.caption.filter((p) => typeof p !== 'string');
      if (k === 0) {
        expect(units, tag).toEqual([]);
      } else {
        expect(units, tag).toEqual([{ unit: FLUX_UNIT }]);
        expect(spec.caption.slice(-2), tag).toEqual([{ unit: FLUX_UNIT }, '.']);
        expect(spec.caption.at(-3), tag).toMatch(/ Heat flux in $/);
      }
    }
  }
});

/* ---- the percentage-error view: |predicted − actual| / actual, both forecasters as bars ------------------- */

const pctOf = (st: (typeof ARTIFACT.steps)[number], f: 'persistence' | 'frozen') => (100 * Math.abs(st[f] - st.observed)) / st.observed;

test.each(THEMES)('percentage error draws both forecasters as bars (%s)', theme => {
  const spec = errorChartSpec(ARTIFACT, completeState(N), 'persistence', theme);
  expect(spec.data.map(d => [d.type, d.name])).toEqual([['bar', 'Persistence'], ['bar', 'Frozen']]);
  expect(spec.layout.xaxis.range).toEqual([1500, 1900]);
  expect(spec.layout.yaxis.title?.text).toBe('Percentage error (%)');
  expect(spec.layout.shapes?.filter(sh => sh.type === 'line')).toHaveLength(2); // one mean line per forecaster
  // V4 (D-063): the hover names each bar's window ("1550–1600"), never the bare midpoint in a unified header.
  expect(spec.layout.hovermode).toBe('closest');
  for (const [i, fc] of (['Persistence', 'Frozen'] as const).entries()) {
    expect(spec.data[i]!.hovertemplate).toBe(`${fc}, t %{customdata}: %{y:.2f}%<extra></extra>`);
    expect(spec.data[i]!.customdata).toEqual(ARTIFACT.steps.map((st) => `${st.window[0]}–${st.window[1]}`));
  }
});

test('the percentage-error spec draws a window only after its Reveal, with no hidden value anywhere', () => {
  let s = INITIAL;
  for (let k = 0; k <= 3 * N; k++, s = advance(s, N)) {
    const spec = errorChartSpec(ARTIFACT, s, 'persistence', 'light');
    const tag = `state ${s.index}/${s.phase}`;
    const revealed = ARTIFACT.steps.filter((_, i) => i < s.index || (i === s.index && s.phase === 'revealed'));
    const ys = (d: Record<string, unknown>) => (d.y as (number | null)[]).filter(v => v !== null);
    expect(ys(spec.data[0]!), tag).toEqual(revealed.map(st => pctOf(st, 'persistence')));
    expect(ys(spec.data[1]!), tag).toEqual(revealed.map(st => pctOf(st, 'frozen')));
    expect((spec.layout.annotations ?? []).map((a) => a.text), tag).toEqual(revealed.length ? [] : ['No points yet']);
    const json = JSON.stringify([spec.data, spec.layout]);
    for (const st of ARTIFACT.steps.filter((x) => !revealed.includes(x))) expect(json, tag).not.toContain(String(pctOf(st, 'persistence')));
    expect(spokenCaption(spec.caption), tag).toBe(spec.summary);
  }
  expect(chartSpec('error', ARTIFACT, INITIAL, 'frozen', 'dark')).toEqual(errorChartSpec(ARTIFACT, INITIAL, 'frozen', 'dark'));
  expect(chartSpec('flux', ARTIFACT, INITIAL, 'frozen', 'dark')).toEqual(forecastChartSpec(ARTIFACT, INITIAL, 'frozen', 'dark'));
});

test('F7 absErrorRange starts at 0 and leaves a quarter above the largest drawn error (at least 0.01); [0, 1] when nothing is drawn', () => {
  expect(absErrorRange([])).toEqual([0, 1]);
  const [lo, hi] = absErrorRange([0.1, 0.02]);
  expect(lo).toBe(0);
  expect(hi).toBeCloseTo(0.125, 15);
  expect(absErrorRange([0.001])[1]).toBeCloseTo(0.0125, 15);
  // The overview's axis brackets every error.
  const all = ARTIFACT.steps.flatMap((s) => [s.absErrPersistence, s.absErrFrozen]);
  expect(absErrorRange(all)[1]).toBeGreaterThan(Math.max(...all));
});
