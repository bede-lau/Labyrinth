// The Demo's top-down schematic: the ring of plasma, five sections each with a top and a bottom divertor tile coloured by
// temperature (with the number beside it), five control coils that light up with their current and send out field
// ripples, and heat streams that show each divertor's power three ways: width, a pale-yellow-to-red colour, and chevrons
// that rush along faster and denser with more heat. For a few seconds after a switch, the streams whose power changed keep a
// fading ghost of their old width and their tiles a soft warm (more heat) or cool (less heat) halo. No words on the drawing;
// a visually hidden summary says the same. Plain SVG (no WebGL); colours are tokens.
import { useId, type CSSProperties } from 'react';
import { formatNumber, plasmaMaterials } from '../../design';
import { hexToRgb, rgbToHex } from '../../design/color';
import { MODULE_CENTRES_DEG } from '../geometry/tm5hLoop';
import { CC_ON_A, TM5H_LIMIT_C, UNIT_IDS, unitName } from './demoSim';
import { tempColor } from './tempColor';

const RAD = Math.PI / 180;
const pol = (r: number, deg: number) => [r * Math.cos(deg * RAD), r * Math.sin(deg * RAD)] as const;
/** Screen angle of section k (section 1 at the top, then clockwise). */
const angleOf = (k: number) => MODULE_CENTRES_DEG[k]! - 90;
/** Top tiles sit anticlockwise of the section centre, bottom tiles clockwise. */
const sideOffset = (u: number) => (u >= 5 ? -16 : 16);

/** Stream width (drawing units) at the largest power one divertor takes (refMW): width is proportional to power. */
const STREAM_MAX = 24;

export type HeatHint = 'less' | 'more' | null;

/** Stream colour by power (0 = none, 1 = the largest one unit takes): pale yellow → gold → deep orange-red. */
const STREAM_STOPS: readonly (readonly [number, string])[] = [
  [0, plasmaMaterials.heatGlowCore],
  [0.5, plasmaMaterials.heatGlow],
  [1, plasmaMaterials.temperature[14]!],
];
export function streamColor(rel: number): string {
  const v = Math.max(0, Math.min(1, rel));
  const i = Math.max(1, STREAM_STOPS.findIndex(([at]) => at >= v));
  const [a0, c0] = STREAM_STOPS[i - 1]!;
  const [a1, c1] = STREAM_STOPS[i]!;
  const t = a1 > a0 ? (v - a0) / (a1 - a0) : 0;
  const x = hexToRgb(c0), y = hexToRgb(c1);
  return rgbToHex([0, 1, 2].map((k) => x[k]! + (y[k]! - x[k]!) * t) as unknown as Parameters<typeof rgbToHex>[0]);
}
/** The halo colours: warm for a tile now getting more heat, cool for one getting less. */
export const HALO_COLOR = { more: plasmaMaterials.targetHot, less: plasmaMaterials.temperature[3]! } as const;

/** Stream runs from the plasma edge to the tile, along the local x axis (drawing units). */
const S0 = 112, S1 = 176;
/** Chevron spacing (drawing units) at full power, and how fast they travel (units/s) at full power. */
const SPARK_STEP = 14, SPARK_SPEED = 45;

export interface SchematicProps {
  temps: readonly number[];
  /** Power to each unit now (MW). */
  powersMW: readonly number[];
  /** The largest power one unit takes in the scenario (MW; P_SOL = P_heat (1 − f_rad) times the hottest share / 10): the widest stream. */
  refMW: number;
  /** Control-coil current per section (A). */
  coilsA: readonly number[];
  /** Control-coil current amplitude in force (A). */
  icc: number;
  heating: boolean;
  /** For a few seconds after a switch: which divertors now get less or more heat. */
  hints?: readonly HeatHint[];
  /** Each unit's power just before that switch (MW): the ghost's width. */
  beforeMW?: readonly number[];
  /** Counts switches, so a new switch restarts the ghosts' and halos' fade. */
  changeSeq?: number;
}

export function Schematic({ temps, powersMW, refMW, coilsA, icc, heating, hints, beforeMW, changeSeq = 0 }: SchematicProps) {
  const corrected = icc > 0;
  const clipId = useId();
  const said = (dir: 'less' | 'more') => UNIT_IDS.flatMap((_, u) => (hints?.[u] === dir ? [unitName(u).replace(/[()]/g, '').toLowerCase()] : []));
  const less = said('less'), more = said('more');
  const summary = less.length || more.length
    ? `Heat moved: ${[less.length ? `less now reaches ${less.join(', ')}` : '', more.length ? `more now reaches ${more.join(', ')}` : ''].filter(Boolean).join('; ')}.`
    : '';
  return (
    <figure className="demo-schematic" aria-labelledby="demo-schematic-title">
      <figcaption className="demo-schematic__head">
        <span id="demo-schematic-title" className="demo-schematic__title">Schematic, top view</span>
        <span className={`demo-field-chip${corrected ? ' is-on' : ''}`} data-testid="demo-field-chip">
          <svg viewBox="0 0 16 16" aria-hidden="true" className="demo-field-chip__icon"><circle cx="8" cy="8" r="5.5" /><path d="M2 8h12" /></svg>
          {corrected
            ? <span>Magnetic field: <b>corrected</b> — control coils {formatNumber(icc, 0)} A</span>
            : <span>Magnetic field: <b>partly corrected</b> — control coils off</span>}
        </span>
      </figcaption>
      <svg viewBox="-318 -262 636 524" className="demo-schematic__svg" role="img"
        aria-label={`Schematic of the machine from above. Plasma ${heating ? 'heated' : 'not heated'}; control coils ${corrected ? 'on, reshaping the magnetic field' : 'off'}.`}>
        <defs>
          {/* The chevrons stay inside their stream: a clip in each stream's own (rotated) frame. */}
          <clipPath id={clipId}><rect x={S0} y={-STREAM_MAX} width={S1 - S0} height={2 * STREAM_MAX} /></clipPath>
        </defs>
        {/* Heat streams: plasma -> each divertor, drawn along the local x axis and rotated into place. */}
        {UNIT_IDS.map((id, u) => {
          const a = angleOf(u % 5) + sideOffset(u);
          const rel = Math.max(0, powersMW[u]! / refMW);
          const w = STREAM_MAX * rel;
          const hint = hints?.[u] ?? null;
          const wOld = hint && beforeMW ? STREAM_MAX * Math.max(0, beforeMW[u]! / refMW) : 0;
          // More heat: chevrons closer together and faster.
          const step = Math.min(4 * SPARK_STEP, SPARK_STEP / Math.max(rel, 0.25));
          const sparks: CSSProperties = { ['--spark-step' as string]: `${step}px`, animationDuration: `${step / (SPARK_SPEED * Math.max(rel, 0.05))}s` };
          const hh = Math.max(3, w * 0.3);
          return <g key={id} transform={`rotate(${a})`}>
            {/* A casing in the outline colour carries the stream's edge on the light surface. */}
            <line className="demo-stream-casing" x1={S0} y1={0} x2={S1} y2={0} style={{ strokeWidth: w > 0 ? w + 3 : 0 }} />
            <line className="demo-stream" data-testid={`demo-stream-${id}`} data-rel={rel.toFixed(3)} x1={S0} y1={0} x2={S1} y2={0}
              style={{ strokeWidth: w, opacity: rel > 0 ? 1 : 0, stroke: streamColor(rel) }} />
            {rel > 0.02 && <g clipPath={`url(#${clipId})`}>
              <g className="demo-sparks" style={sparks}>
                {Array.from({ length: Math.ceil((S1 - S0) / step) + 2 }, (_, i) => {
                  const x = S0 - step + i * step;
                  return <path key={i} className="demo-spark" d={`M${x - 3} ${-hh}L${x + 3} 0L${x - 3} ${hh}`} />;
                })}
              </g>
            </g>}
            {/* After a switch: the old width as a fading dashed outline, so the shrink or growth is plain to see; a shrunk
                stream also keeps a faint band of its old colour where the heat used to flow. */}
            {hint && wOld > 0 && <rect key={`g${changeSeq}`} className={`demo-stream-ghost demo-stream-ghost--${hint}`} data-testid={`demo-ghost-${id}`}
              x={S0} y={-wOld / 2} width={S1 - S0} height={wOld} style={hint === 'less' ? { fill: streamColor(beforeMW![u]! / refMW) } : undefined} />}
          </g>;
        })}
        {/* The plasma ring. */}
        <circle r={95} className={`demo-plasma demo-plasma--glow ${heating ? 'is-on' : ''}`} style={{ stroke: plasmaMaterials.heatGlow }} />
        <circle r={95} className={`demo-plasma ${heating ? 'is-on' : ''}`} style={{ stroke: heating ? plasmaMaterials.heatGlowCore : undefined }} />
        <text className="demo-schematic__label" y={-4} textAnchor="middle">{heating ? 'Hot plasma' : 'Plasma'}</text>
        <text className="demo-schematic__sublabel" y={16} textAnchor="middle">{heating ? 'heating on' : 'heating off'}</text>
        {/* Control coils: big rings on each section, lit by their current, with field ripples while on. */}
        {coilsA.map((amps, k) => {
          const a = angleOf(k);
          const [x, y] = pol(150, a);
          const glow = Math.min(1, Math.abs(amps) / CC_ON_A);
          const sign = amps > 0 ? 'plus' : amps < 0 ? 'minus' : 'off';
          return <g key={k} transform={`translate(${x} ${y})`} data-testid={`demo-coil-${k + 1}`} data-sign={sign}>
            {sign !== 'off' && <>
              <circle r={20} className={`demo-ripple demo-ripple--${sign}`} />
              <circle r={20} className={`demo-ripple demo-ripple--${sign} demo-ripple--late`} />
              <circle r={20} className={`demo-coil-glow demo-coil-glow--${sign}`} style={{ opacity: 0.25 + 0.35 * glow }} />
            </>}
            <circle r={20} className={`demo-coil demo-coil--${sign}`} style={{ strokeWidth: 3 + 5 * glow }} />
            <text className={`demo-coil__sign demo-coil__sign--${sign}`} textAnchor="middle" y={7}>
              {sign === 'plus' ? '+' : sign === 'minus' ? '−' : ''}</text>
          </g>;
        })}
        {/* Divertor tiles, with the temperature beside each. */}
        {UNIT_IDS.map((id, u) => {
          const a = angleOf(u % 5) + sideOffset(u);
          const [x, y] = pol(196, a);
          const T = temps[u]!;
          const hot = T >= TM5H_LIMIT_C;
          const hint = hints?.[u] ?? null;
          // The number sits just outside the tile; on the sides it reads outward from it.
          const c = Math.cos(a * RAD);
          const anchor = c > 0.45 ? 'start' : c < -0.45 ? 'end' : 'middle';
          const [lx, ly0] = pol(anchor === 'middle' ? 236 : 226, a);
          const ly = anchor === 'middle' ? ly0 + (Math.sin(a * RAD) > 0 ? 8 : -6) : ly0;
          return <g key={id}>
            {/* After a switch: a soft pulsing glow, warm for more heat, cool for less (the crisp red border means over the limit). */}
            {hint && <rect key={`h${changeSeq}`} x={-38} y={-25} width={76} height={50} rx={14} transform={`translate(${x} ${y}) rotate(${a + 90})`}
              className={`demo-tile-halo demo-tile-halo--${hint}`} data-testid={`demo-halo-${id}`} style={{ stroke: HALO_COLOR[hint] }} />}
            <rect x={-28} y={-15} width={56} height={30} rx={5} transform={`translate(${x} ${y}) rotate(${a + 90})`}
              className={`demo-tile${hot ? ' is-hot' : ''}`} data-testid={`demo-tile-${id}`} data-hot={hot} style={{ fill: tempColor(T) }} />
            <text className={`demo-tile-temp${hot ? ' is-hot' : ''}`} x={lx} y={ly - 1} textAnchor={anchor}>{formatNumber(T, 0)}°</text>
            <text className="demo-tile-name" x={lx} y={ly + 17} textAnchor={anchor}>{(u % 5) + 1} {u >= 5 ? '▲' : '▼'}</text>
          </g>;
        })}
      </svg>
      <p className="lab-visually-hidden" role="status" aria-live="polite" data-testid="demo-heat-summary">{summary}</p>
      <p className="demo-schematic__legend">
        <span className="demo-legend-heat">less heat
          <svg viewBox="0 0 64 14" className="demo-legend-ramp" aria-hidden="true">
            <defs><linearGradient id={`${clipId}-ramp`}>{STREAM_STOPS.map(([at, col]) => <stop key={at} offset={at} stopColor={col} />)}</linearGradient></defs>
            <polygon points="0,6 64,0 64,14 0,8" fill={`url(#${clipId}-ramp)`} className="demo-legend-ramp__shape" />
          </svg>
          more heat</span>
        <span><span className="demo-halo-key" style={{ ['--halo' as string]: HALO_COLOR.more } as CSSProperties} aria-hidden="true" />getting more
          <span className="demo-halo-key" style={{ ['--halo' as string]: HALO_COLOR.less } as CSSProperties} aria-hidden="true" />getting less</span>
        <span>▲ top / ▼ bottom divertor</span>
        <span><span className="demo-key demo-key--plus" aria-hidden="true" />+ / <span className="demo-key demo-key--minus" aria-hidden="true" />− coil current direction</span>
      </p>
    </figure>
  );
}
