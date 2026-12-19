// The Demo's top-down schematic: the ring of plasma, five sections each with a top and a bottom divertor tile coloured by
// temperature (with the number beside it), five control coils that light up with their current and send out field
// ripples, and heat streams whose width is proportional to each divertor's power. Plain SVG (no WebGL); colours are tokens.
import { formatNumber, plasmaMaterials } from '../../design';
import { MODULE_CENTRES_DEG } from '../geometry/tm5hLoop';
import { CC_ON_A, TM5H_LIMIT_C, UNIT_IDS } from './demoSim';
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
/** The hint words: neutral and true (a hot tile losing heat is not yet "good"). */
export const HINT_WORDS = { less: '▼ less heat arriving', more: '▲ more heat arriving' } as const;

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
}

export function Schematic({ temps, powersMW, refMW, coilsA, icc, heating, hints }: SchematicProps) {
  const corrected = icc > 0;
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
      <svg viewBox="-380 -285 760 570" className="demo-schematic__svg" role="img"
        aria-label={`Schematic of the machine from above. Plasma ${heating ? 'heated' : 'not heated'}; control coils ${corrected ? 'on, reshaping the magnetic field' : 'off'}.`}>
        {/* Heat streams: plasma -> each divertor, width ∝ that divertor's power. */}
        {UNIT_IDS.map((id, u) => {
          const a = angleOf(u % 5) + sideOffset(u);
          const [x1, y1] = pol(112, a);
          const [x2, y2] = pol(176, a);
          const rel = Math.max(0, powersMW[u]! / refMW);
          const w = STREAM_MAX * rel;
          // For the hints' few seconds a stream whose power changed is outlined and pulses, so the change is easy to see.
          const changed = (hints?.[u] ?? null) !== null;
          return <g key={id}>
            {/* A casing in the outline colour carries the stream's edge on the light surface (the glow alone is under 3:1). */}
            <line className={`demo-stream-casing${changed ? ' is-changed' : ''}`} data-testid={`demo-stream-casing-${id}`} x1={x1} y1={y1} x2={x2} y2={y2} style={{ strokeWidth: w > 0 ? w + 3 : 0 }} />
            <line className="demo-stream" data-testid={`demo-stream-${id}`} x1={x1} y1={y1} x2={x2} y2={y2}
              style={{ strokeWidth: w, opacity: rel > 0 ? 1 : 0, stroke: plasmaMaterials.heatGlow }} />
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
            <rect x={-28} y={-15} width={56} height={30} rx={5} transform={`translate(${x} ${y}) rotate(${a + 90})`}
              className={`demo-tile${hot ? ' is-hot' : ''}`} data-testid={`demo-tile-${id}`} data-hot={hot} style={{ fill: tempColor(T) }} />
            <text className={`demo-tile-temp${hot ? ' is-hot' : ''}`} x={lx} y={ly - 1} textAnchor={anchor}>{formatNumber(T, 0)}°</text>
            <text className="demo-tile-name" x={lx} y={ly + 15} textAnchor={anchor}>{(u % 5) + 1} {u >= 5 ? '▲' : '▼'}</text>
            {/* For a few seconds after the loop is switched, an extra line says where the heat is moving (neutral words). Above
                the number for the top-centre tiles (no room below them), below the name everywhere else. */}
            {/* The top and bottom pairs sit side by side: each hint reads outward, away from its neighbour, so they never meet. */}
            {hint && <text className="demo-hint" x={lx} y={anchor === 'middle' && Math.sin(a * RAD) < 0 ? ly - 26 : ly + 33}
              textAnchor={anchor === 'middle' ? (c < 0 ? 'end' : 'start') : anchor}
              data-testid={`demo-hint-${id}`}>{HINT_WORDS[hint]}</text>}
          </g>;
        })}
      </svg>
      <p className="demo-schematic__legend">
        <span><span className="demo-key demo-key--stream" style={{ background: plasmaMaterials.heatGlow }} aria-hidden="true" /> heat flow (wider = more heat)</span>
        <span>▲ top / ▼ bottom divertor</span>
        <span><span className="demo-key demo-key--plus" aria-hidden="true" />+ / <span className="demo-key demo-key--minus" aria-hidden="true" />− coil current direction</span>
      </p>
    </figure>
  );
}
