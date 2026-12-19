// The Demo's read-outs: ten thermometers with the 650 °C limit, and a small chart of the hottest divertor over time.
import { formatNumber } from '../../design';
import { MODULE_CENTRES_DEG } from '../geometry/tm5hLoop';
import { TM5H_LIMIT_C, UNIT_IDS, type LoopEvent, type TracePoint } from './demoSim';
import { tempColor } from './tempColor';

const whole = (v: number) => formatNumber(v, 0);
/** The thermometers' and chart's scale (°C). */
const SCALE_MAX_C = 800;
const pct = (T: number) => `${(Math.max(0, Math.min(SCALE_MAX_C, T)) / SCALE_MAX_C) * 100}%`;

export function Thermometers({ temps }: { temps: readonly number[] }) {
  const hottest = temps.indexOf(Math.max(...temps));
  const bar = (u: number) => {
    const T = temps[u]!;
    const over = T >= TM5H_LIMIT_C;
    const where = u >= 5 ? 'top' : 'bottom';
    const name = `Divertor ${(u % 5) + 1} ${where}`;
    return (
      <li key={u} className={`demo-thermo${u === hottest ? ' is-hottest' : ''}${over ? ' is-over' : ''}`} data-testid={`demo-thermo-${UNIT_IDS[u]}`}
        aria-label={`${name}: ${whole(T)} °C${over ? ', over the 650 °C limit' : ''}${u === hottest ? ' (hottest)' : ''}`}>
        <span className="demo-thermo__value lab-num" aria-hidden="true"><span className="demo-thermo__where">{u >= 5 ? '▲' : '▼'}</span>{whole(T)}°{over ? '!' : ''}</span>
        <span className="demo-thermo__tube" aria-hidden="true">
          <span className="demo-thermo__fill" style={{ height: pct(T), background: tempColor(T) }} />
          <span className="demo-thermo__limit" style={{ bottom: pct(TM5H_LIMIT_C) }} />
        </span>
      </li>
    );
  };
  return (
    <section className="demo-thermos" aria-labelledby="demo-thermos-title">
      <h2 id="demo-thermos-title" className="demo-card-title">Divertor weak-spot temperatures (middle tile) <span className="demo-limit-key"><span className="demo-limit-key__line" aria-hidden="true" /> 650 °C limit</span> <span className="demo-thermos__key">▲ top ▼ bottom</span></h2>
      <ol className="demo-thermos__modules">
        {MODULE_CENTRES_DEG.map((_, k) => (
          <li key={k} className="demo-thermos__module">
            <ol className="demo-thermos__pair">{bar(5 + k)}{bar(k)}</ol>
            <span className="demo-thermos__label">Divertor {k + 1}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const W = 560, H = 160, L = 64, R = 12, T = 10, B = 36;
/** The chart's top (°C): above the scale's 800 °C, so the band over the curve holds the "loop on" label. */
const CHART_MAX_C = 900;
/** Baseline (°C) of the event label: above any temperature the scenario reaches (settled hottest ≈ 741 °C). */
const MARKER_LABEL_C = 785;
/** Width (drawing units) a "loop on" / "loop off" label needs to the right of its marker before it flips to the left. */
const MARKER_LABEL_W = 84;
/** The chart shows the last 10 min of experiment (everything, on at least a 5 min axis, until then). */
export const CHART_WINDOW_S = 600;
const MIN_SPAN_MIN = 5;

/**
 * The hottest divertor over experiment time, with the limit, a marker at every switch of the control loop (solid: on, dashed:
 * off; only the latest is labelled) and the loop-on intervals shaded.
 */
export function HottestChart({ trace, events, nowS }: { trace: readonly TracePoint[]; events: readonly LoopEvent[]; nowS: number }) {
  const startS = Math.max(0, nowS - CHART_WINDOW_S);
  const spanMin = startS > 0 ? CHART_WINDOW_S / 60 : Math.max(MIN_SPAN_MIN, Math.ceil(nowS / 60));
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
  const latest = marks[marks.length - 1];
  // Whole minutes inside the window, labelled with the experiment's own minute.
  const firstMin = Math.ceil(startS / 60 - 1e-9);
  const xTicks = Array.from({ length: Math.floor(startS / 60 + spanMin + 1e-9) - firstMin + 1 }, (_, i) => firstMin + i);
  const label = `Chart: hottest divertor temperature over experiment time, now ${last ? whole(last.hottestC) : '—'} °C; a line marks the 650 °C limit${marks.length ? `; control loop switched ${marks.map((e) => `${e.on ? 'on' : 'off'} at ${clock(e.t)}`).join(', ')}` : ''}${startS > 0 ? `; showing the last ${CHART_WINDOW_S / 60} minutes` : ''}.`;
  return (
    <figure className="demo-chart" aria-labelledby="demo-chart-title">
      <figcaption id="demo-chart-title" className="demo-card-title">Hottest divertor over time (°C)</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="demo-chart__svg" role="img" aria-label={label}>
        {[0, 200, 400, 600, 800].map((c) => <g key={c}>
          <line className="demo-chart__grid" x1={L} x2={W - R} y1={y(c)} y2={y(c)} />
          <text className="demo-chart__tick" x={L - 4} y={y(c) + 3} textAnchor="end">{c}</text>
        </g>)}
        {xTicks.map((i) => <text key={i} className="demo-chart__tick demo-chart__xtick" x={x(i * 60)} y={H - B + 17} textAnchor="middle">{i}</text>)}
        <text className="demo-chart__axis" x={(L + W - R) / 2} y={H - 3} textAnchor="middle">experiment time (min)</text>
        {onSpans.map(([a, b], i) => <rect key={i} className="demo-chart__on-span" data-testid="demo-chart-on-span" x={x(a)} y={T} width={Math.max(0, x(b) - x(a))} height={H - T - B} />)}
        <line className="demo-chart__limit" x1={L} x2={W - R} y1={y(TM5H_LIMIT_C)} y2={y(TM5H_LIMIT_C)} />
        {marks.map((e, i) => <line key={i} data-testid={e.on ? 'demo-chart-loop-on' : 'demo-chart-loop-off'}
          className={`demo-chart__marker${e.on ? '' : ' demo-chart__marker--off'}`} x1={x(e.t)} x2={x(e.t)} y1={T} y2={H - B} />)}
        {pts && <polyline className="demo-chart__line" points={pts} />}
        {/* Labels last, on a halo, so the curve never hides them: the limit at the left end just under its line; the latest
            switch ("loop on" / "loop off") at the top of its marker, above the curve, flipped left near the right edge. */}
        <text className="demo-chart__limit-label demo-chart__halo" data-testid="demo-chart-limit-label" x={L + 4} y={y(TM5H_LIMIT_C) + 16} textAnchor="start">650 °C limit</text>
        {latest !== undefined && (() => {
          const mx = x(latest.t);
          const flip = mx + 3 + MARKER_LABEL_W > W - R;
          return <text className="demo-chart__marker-label demo-chart__halo" data-testid="demo-chart-event-label" x={flip ? mx - 3 : mx + 3} y={y(MARKER_LABEL_C)}
            textAnchor={flip ? 'end' : 'start'}>{latest.on ? 'loop on' : 'loop off'}</text>;
        })()}
      </svg>
    </figure>
  );
}

/** "2:04" from seconds. */
export function clock(s: number): string {
  const whole = Math.floor(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
