// The control panel's read-outs: ten thermometers with the limit, and a small chart of the hottest divertor over time with
// the model's prediction of it (dashed) and where that crosses the limit.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { formatNumber } from '../../../design';
import { MODULE_CENTRES_DEG } from '../tm5hLoop';
import { CUE_ARROW } from './cues';
import { HALO_BORDER, HALO_COLOR } from './SceneFrame';
import { TM5H_LIMIT_C, UNIT_IDS, type HeatChangeCue, type LoopEvent, type TracePoint } from './guardSim';
import { tempColor } from './tempColor';

const whole = (v: number) => formatNumber(v, 0);
/** The thermometers' and chart's scale (°C). */
const SCALE_MAX_C = 800;
/** The limit, as its one label writes it. */
const LIMIT = `${TM5H_LIMIT_C} °C limit`;
const pct = (T: number) => `${(Math.max(0, Math.min(SCALE_MAX_C, T)) / SCALE_MAX_C) * 100}%`;

/**
 * The single hottest unit at the shown (whole-degree) precision, or null when several share the top reading (e.g. all cold at
 * 0:00): nothing is singled out when there is nothing to point at.
 */
export function hottestUnit(temps: readonly number[]): number | null {
  const shown = temps.map((T) => Math.round(T));
  const top = Math.max(...shown);
  return shown.filter((T) => T === top).length === 1 ? shown.indexOf(top) : null;
}

/**
 * target: the unit the banner names, ringed in the banner's colour like its label on the 3D model (none when null).
 * cues: for a few seconds after a switch, the tube of each unit that now gets more (solid) or less (dashed) heat is ringed:
 * all ten, since the 3D model draws the five top divertors only; with an arrow beside it, so it needs no legend.
 */
export function Thermometers({ temps, cues, target = null }: { temps: readonly number[]; cues?: readonly HeatChangeCue[]; target?: { unit: number; tone: string } | null }) {
  const hottest = hottestUnit(temps);
  const bar = (u: number) => {
    const T = temps[u]!;
    const over = T >= TM5H_LIMIT_C;
    const where = u >= 5 ? 'top' : 'bottom';
    const name = `Divertor ${(u % 5) + 1} ${where}`;
    // The hover title names the divertor.
    const cue = cues?.[u];
    const hover = `${name}: ${whole(T)} °C`;
    return (
      <li key={u} className={`guard-thermo${u === hottest ? ' is-hottest' : ''}${over ? ' is-over' : ''}${target?.unit === u ? ` is-target guard-thermo--${target.tone}` : ''}`} data-testid={`guard-thermo-${UNIT_IDS[u]}`}
        aria-label={`${name}: ${whole(T)} °C${over ? `, over the ${LIMIT}` : ''}${u === hottest ? ' (hottest)' : ''}`}>
        {/* The titles sit on the hidden visuals, so the hover text is not read a second time as a description. */}
        <span className="guard-thermo__value lab-num" aria-hidden="true" title={hover}>{whole(T)}°{over ? '!' : ''}</span>
        <span className="guard-thermo__scale" aria-hidden="true" title={hover}>
          <span className="guard-thermo__tube" data-cue={cue ?? undefined}
            style={cue ? { outline: `3px ${HALO_BORDER[cue]} ${HALO_COLOR[cue]}` } : undefined}>
            <span className="guard-thermo__fill" style={{ height: pct(T), background: tempColor(T) }} />
          </span>
          {/* Drawn across the whole column, so the ten join into one line. */}
          <span className="guard-thermo__limit" style={{ bottom: pct(TM5H_LIMIT_C) }} />
          {cue && <span className="guard-thermo__cue">{CUE_ARROW[cue]}</span>}
        </span>
        {/* The plasma (circle) with the plate over or under it; the word joins it where there is room. */}
        <span className="guard-thermo__where" aria-hidden="true">
          <svg viewBox="0 0 12 14"><circle cx="6" cy={where === 'top' ? 9 : 5} r="3.6" /><path d={where === 'top' ? 'M1.5 2h9' : 'M1.5 12h9'} /></svg><span>{where}</span>
        </span>
      </li>
    );
  };
  return (
    <section className="guard-thermos" aria-labelledby="guard-thermos-title">
      <div className="guard-thermos__head">
        <h2 id="guard-thermos-title" className="guard-card-title">Divertor temperatures <small>weakest part of each</small></h2>
        <span className="guard-limit-key"><span className="guard-limit-key__line" aria-hidden="true" /> {LIMIT}</span>
      </div>
      <ol className="guard-thermos__modules">
        {MODULE_CENTRES_DEG.map((_, k) => (
          <li key={k} className="guard-thermos__module">
            <ol className="guard-thermos__pair">{bar(5 + k)}{bar(k)}</ol>
            <span className="guard-thermos__label" aria-hidden="true">{k + 1}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The plot's size in CSS px: the drawing is laid out at the box's own size, so its text is true px at every width (no
 * letterboxing, no scaled-down labels). Without a layout (tests, first paint) it is CHART_DEFAULT_SIZE.
 */
export const CHART_DEFAULT_SIZE = { w: 560, h: 220 } as const;
function usePlotSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState<{ w: number; h: number }>(CHART_DEFAULT_SIZE);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry?.contentRect;
      if (!r || r.width < 120 || r.height < 80) return;
      const next = { w: Math.round(r.width), h: Math.round(r.height) };
      setSize((s) => (s.w === next.w && s.h === next.h ? s : next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
/** Margins (px) round the plot area: tick labels on the left, minute ticks and the axis title below. */
const L = 64, R = 12, T = 10, B = 40;
/** The temperature ticks (°C). 600 keeps its grid line but no number: the red "650" limit tick sits there. */
const Y_TICKS = [0, 200, 400, 600, 800] as const;
/** The smallest gap (px) between two minute labels before every other one is dropped. */
const MIN_XTICK_GAP = 28;
/** The chart's top (°C): above the scale's 800 °C, so the band over the curve holds the "loop on" label. */
const CHART_MAX_C = 900;
/** Baseline (°C) of the event label: above any temperature the scenario reaches (settled hottest ≈ 741 °C). */
const MARKER_LABEL_C = 785;
/** Width (drawing units) a "loop on" / "loop off" label needs to the right of its marker before it flips to the left. */
const MARKER_LABEL_W = 64;
/** The chart shows a 10 min window of experiment (everything, on at least a 5 min axis, until then). */
export const CHART_WINDOW_S = 600;
const MIN_SPAN_MIN = 5;
/** With a forecast, the window reaches this far past now (s of experiment) so the forecast has room to be drawn. */
export const FORECAST_AHEAD_S = 120;
/** Points along the drawn forecast. */
const FORECAST_POINTS = 60;

/**
 * The model's forecast of the hottest divertor from now: °C `dt` seconds ahead, when it crosses 650 °C (s ahead; null: never)
 * and which way (the dot takes the banner's colour: 'warning' going over, 'recovering' coming back under).
 */
export interface HottestForecast {
  predict(dtS: number): number;
  crossS: number | null;
  tone: 'warning' | 'recovering';
}

/**
 * The hottest divertor over experiment time, with the limit, a marker at every switch of the control loop (solid: on, dashed:
 * off; only the latest is labelled) and the loop-on intervals shaded.
 */
export function HottestChart({ trace, events, nowS, forecast }: { trace: readonly TracePoint[]; events: readonly LoopEvent[]; nowS: number; forecast?: HottestForecast }) {
  const plotRef = useRef<HTMLDivElement>(null);
  const { w: W, h: H } = usePlotSize(plotRef);
  const reachS = nowS + (forecast ? FORECAST_AHEAD_S : 0);
  const startS = Math.max(0, reachS - CHART_WINDOW_S);
  const spanMin = startS > 0 ? CHART_WINDOW_S / 60 : Math.max(MIN_SPAN_MIN, Math.ceil(reachS / 60 - 1e-9));
  const endS = startS + spanMin * 60;
  const x = (s: number) => L + (((s - startS) / 60) / spanMin) * (W - L - R);
  const shown = trace.filter((p) => p.t >= startS);
  const marks = events.filter((e) => e.t >= startS);
  // Loop-on intervals: from each switch-on to the next switch-off (or now), clipped to the window.
  const onSpans = events.flatMap((e, i) => {
    if (!e.on) return [];
    const end = events.slice(i + 1).find((n) => !n.on)?.t ?? nowS;
    return end > startS ? [[Math.max(e.t, startS), end] as const] : [];
  });
  const y = (c: number) => T + (1 - Math.max(0, Math.min(CHART_MAX_C, c)) / CHART_MAX_C) * (H - T - B);
  const step = Math.max(1, Math.ceil(shown.length / 400));
  const pts = shown.filter((_, i) => i % step === 0 || i === shown.length - 1).map((p) => `${x(p.t).toFixed(1)},${y(p.hottestC).toFixed(1)}`).join(' ');
  const last = trace[trace.length - 1];
  // The forecast, from now to the window's right edge, and the point where it crosses the limit if that is in view.
  const aheadS = Math.max(0, endS - nowS);
  const fpts = forecast && aheadS > 0
    ? Array.from({ length: FORECAST_POINTS + 1 }, (_, i) => (aheadS * i) / FORECAST_POINTS)
      .map((dt) => `${x(nowS + dt).toFixed(1)},${y(forecast.predict(dt)).toFixed(1)}`).join(' ')
    : '';
  const cross = forecast && forecast.crossS !== null && forecast.crossS <= aheadS ? nowS + forecast.crossS : null;
  const latest = marks[marks.length - 1];
  // Whole minutes inside the window, labelled with the experiment's own minute.
  const firstMin = Math.ceil(startS / 60 - 1e-9);
  const everyMin = (W - L - R) / spanMin < MIN_XTICK_GAP ? 2 : 1;
  const xTicks = Array.from({ length: Math.floor(startS / 60 + spanMin + 1e-9) - firstMin + 1 }, (_, i) => firstMin + i)
    .filter((m) => m % everyMin === 0);
  const label = `Chart: hottest divertor temperature over time, now ${last ? `${whole(last.hottestC)} °C` : 'unknown'}; a line marks the ${LIMIT}${marks.length ? `; control loop switched ${marks.map((e) => `${e.on ? 'on' : 'off'} at ${clock(e.t)}`).join(', ')}` : ''}${forecast ? `; a dashed line is what the model predicts${forecast.crossS !== null ? `, crossing the limit at ${clock(nowS + forecast.crossS)}` : ''}` : ''}${startS > 0 ? `; showing ${forecast ? `${(CHART_WINDOW_S - FORECAST_AHEAD_S) / 60} minutes back and ${FORECAST_AHEAD_S / 60} ahead` : `the last ${CHART_WINDOW_S / 60} minutes`}` : ''}.`;
  return (
    <figure className="guard-chart" aria-labelledby="guard-chart-title">
      <figcaption className="guard-chart__head">
        <span id="guard-chart-title" className="guard-card-title">Hottest divertor <small>°C</small></span>
        {/* The keys sit in the header, where the curve can never strike through them. */}
        <span className="guard-chart__keys">
          <span className="guard-chart__key guard-chart__key--limit" data-testid="guard-chart-limit-key">
            <svg viewBox="0 0 24 8" className="guard-chart__key-line" aria-hidden="true"><line className="guard-chart__limit" x1={1} x2={23} y1={4} y2={4} /></svg>limit</span>
          {forecast && <span className="guard-chart__key" data-testid="guard-chart-forecast-key">
            <svg viewBox="0 0 24 8" className="guard-chart__key-line" aria-hidden="true"><line className="guard-chart__forecast" x1={1} x2={23} y1={4} y2={4} /></svg>predicted</span>}
        </span>
      </figcaption>
      <div ref={plotRef} className="guard-chart__plot">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="guard-chart__svg" role="img" aria-label={label}>
        {Y_TICKS.map((c) => <g key={c}>
          <line className="guard-chart__grid" x1={L} x2={W - R} y1={y(c)} y2={y(c)} />
          {c !== 600 && <text className="guard-chart__tick" x={L - 6} y={y(c) + 4} textAnchor="end">{c}</text>}
        </g>)}
        {/* The limit's own tick, in red, in the axis gutter left of the plot: the curve cannot reach it there. */}
        <text className="guard-chart__limit-label" data-testid="guard-chart-limit-label" x={L - 6} y={y(TM5H_LIMIT_C) + 4} textAnchor="end">{TM5H_LIMIT_C}</text>
        {xTicks.map((i) => <text key={i} className="guard-chart__tick guard-chart__xtick" x={x(i * 60)} y={H - B + 17} textAnchor="middle">{i}</text>)}
        <text className="guard-chart__axis" x={(L + W - R) / 2} y={H - 4} textAnchor="middle">minutes</text>
        {onSpans.map(([a, b], i) => <rect key={i} className="guard-chart__on-span" data-testid="guard-chart-on-span" x={x(a)} y={T} width={Math.max(0, x(b) - x(a))} height={H - T - B} />)}
        <line className="guard-chart__limit" x1={L} x2={W - R} y1={y(TM5H_LIMIT_C)} y2={y(TM5H_LIMIT_C)} />
        {marks.map((e, i) => <line key={i} data-testid={e.on ? 'guard-chart-loop-on' : 'guard-chart-loop-off'}
          className={`guard-chart__marker${e.on ? '' : ' guard-chart__marker--off'}`} x1={x(e.t)} x2={x(e.t)} y1={T} y2={H - B} />)}
        {pts && <polyline className="guard-chart__line" points={pts} />}
        {fpts && <polyline className="guard-chart__forecast" data-testid="guard-chart-forecast" points={fpts} />}
        {cross !== null && <circle className={`guard-chart__cross guard-chart__cross--${forecast!.tone}`} data-testid="guard-chart-cross" cx={x(cross)} cy={y(TM5H_LIMIT_C)} r={6} />}
        {/* Last, on a halo, so the curve never hides it: the latest switch ("loop on" / "loop off") at the top of its marker,
            above the curve, flipped left near the right edge. */}
        {latest !== undefined && (() => {
          const mx = x(latest.t);
          const flip = mx + 3 + MARKER_LABEL_W > W - R;
          return <text className="guard-chart__marker-label guard-chart__halo" data-testid="guard-chart-event-label" x={flip ? mx - 3 : mx + 3} y={y(MARKER_LABEL_C)}
            textAnchor={flip ? 'end' : 'start'}>{latest.on ? 'loop on' : 'loop off'}</text>;
        })()}
      </svg>
      </div>
    </figure>
  );
}

/** "2:04" from seconds. */
export function clock(s: number): string {
  const whole = Math.floor(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
