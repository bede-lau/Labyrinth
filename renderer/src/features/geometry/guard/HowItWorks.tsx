// The control panel's "How it works" tab: a story anyone can follow with three small drawings, the one caveat that matters, and
// the honest small print in one fold. Every number here is computed from the same functions the simulation runs (guardNumbers,
// tm5hLoop.ts), never typed in.
import { useMemo } from 'react';
import { formatNumber, plasmaMaterials } from '../../../design';
import { CC_PATTERN } from '../tm5hLoop';
import { CC_ON_A, ECRH_HEATING_MW, GAO_ECRH_MW, TIME_ACCEL, TM5H_LIMIT_C, TM5H_TAU_S, guardNumbers } from './guardSim';
import { tempColor } from './tempColor';

const whole = (v: number) => formatNumber(v, 0);

/** The direction of the current in each module's drawn coil when the coils are on: "D1 + · D2 off · …". */
export const coilSigns = CC_PATTERN.map((c, k) => `D${k + 1} ${Math.abs(c) < 1e-6 ? 'off' : c > 0 ? '+' : '−'}`).join(' · ');

/** The heat reaching the four drawn plates (stroke widths) and their temperatures (°C): a sketch of the idea, not data. */
const UNEVEN = { heat: [4, 4, 4, 14], tempC: [330, 330, 330, TM5H_LIMIT_C] };
const EVEN = { heat: [6, 6, 6, 6], tempC: [480, 480, 480, 480] };
const PLATE_X = [22, 62, 102, 142] as const;

function StepPicture({ field, coils, plates }: { field: 'uneven' | 'even'; coils: boolean; plates: typeof UNEVEN }) {
  const T = plasmaMaterials.temperature;
  return (
    <svg viewBox="0 -2 164 106" aria-hidden="true" focusable="false">
      <ellipse cx={82} cy={20} rx={76} ry={13} fill={T[T.length - 3]} />
      {plates.heat.map((w, k) => <line key={k} x1={PLATE_X[k]} x2={PLATE_X[k]} y1={28} y2={76} stroke={plasmaMaterials.heatGlow} strokeWidth={w} />)}
      <path className="guard-how__field" d={field === 'even' ? 'M4 44H160M4 52H160' : 'M4 44C44 36 84 46 120 44S146 62 160 58M4 52C44 46 84 54 120 52S146 72 160 68'} />
      {[42, 82, 122].map((x) => <circle key={x} className="guard-how__coil" cx={x} cy={48} r={8} stroke={coils ? plasmaMaterials.fieldChange.at(-1) : plasmaMaterials.vessel} />)}
      <text className="guard-how__name" x={82} y={5}>plasma</text>
      {plates.tempC.map((c, k) => <rect key={k} className="guard-how__plate" x={PLATE_X[k]! - 16} y={78} width={32} height={12} rx={2} fill={tempColor(c)} />)}
      <text className="guard-how__name" x={82} y={101}>divertor plates</text>
    </svg>
  );
}

/** mainLimitC: the main targets' surface limit (°C), the artifact's tileLimit; null when not given. */
export function HowItWorks({ Tcool, fRad, mainLimitC = null }: { Tcool: number; fRad: number; mainLimitC?: number | null }) {
  const n = useMemo(() => guardNumbers(Tcool, fRad), [Tcool, fRad]);
  const [lo, hi] = n.peakRange;
  const inWindow = n.onsetMW.trim <= ECRH_HEATING_MW && ECRH_HEATING_MW < n.onsetMW.cc;
  return (
    <div className="guard-how">
      <section data-testid="guard-how-story">
        <h2>How it works</h2>
        <p>
          Plasma is super-hot gas, held in place by magnets. Some heat always leaks out and lands on ten plates called <b>divertors</b>.
          The magnetic field is slightly uneven, so one plate gets too much heat and passes {TM5H_LIMIT_C} °C.
        </p>
        <p>
          The <b>control loop</b> predicts this early and switches on extra magnets, the control coils. They even out the field, so the heat spreads and
          the hot plate cools.
        </p>
      </section>
      <ol className="guard-how__steps" aria-label="The story in three steps">
        <li><StepPicture field="uneven" coils={false} plates={UNEVEN} />Uneven field (lines): one plate gets too much heat</li>
        <li><StepPicture field="even" coils plates={UNEVEN} />The control coils (rings) switch on</li>
        <li><StepPicture field="even" coils plates={EVEN} />The heat spreads and the plate cools</li>
      </ol>
      <p data-testid="guard-how-caveat"><b>This is a model.</b> Real W7-X operation has not shown this yet (Naujoks et al. 2026).</p>
      <details className="guard-how__sources" data-testid="guard-how-sources">
        <summary>Sources and limits</summary>
        <h3>What the model shows</h3>
        <ul>
          <li>
            There are ten divertors: a top and a bottom one in each of the five sections of the machine; the 3D model draws the top one of
            each pair, the thermometers show all ten.
          </li>
          <li data-testid="guard-how-weak-spot">
            Each divertor has a weak spot: a middle tile with less cooling, allowed up to {TM5H_LIMIT_C} °C. The thermometers show that tile.
          </li>
          <li data-testid="guard-how-loop">
            The control loop uses a model to predict the temperature every tile will settle at, well before it gets there. If any of them
            would pass {TM5H_LIMIT_C} °C, it switches on the control coils. When there is nothing to protect (for example when the heating is
            switched off) it switches the coils off again. In practice this correction could simply be left on all the time; switching it
            here shows cause and effect.
          </li>
        </ul>
        <h3>Signs on the screen</h3>
        <ul data-testid="guard-how-signs">
          <li>The dashed line on the chart is the model's prediction of the hottest divertor; a dot appears only where it is predicted to cross {TM5H_LIMIT_C} °C.</li>
          <li>The draining bar in the banner is the time the model predicts until that crossing (amber), or until every tile is back under (blue).</li>
          <li>After the coils switch, ↑ and a solid ring mark a divertor that now gets more heat; ↓ and a dashed ring, less.</li>
          <li>A pulsing ring marks the divertor the banner names, on the model and the thermometers; a glowing switch is the one that fixes it.</li>
          <li>A coil lights up while it carries current; its two colours show the current's direction. With the coils on: {coilSigns}.</li>
        </ul>
        <h3>The honest small print</h3>
        <ul>
          <li>
            This is a <b>model</b> built from measurements made on the Wendelstein 7-X stellarator, running in your browser. It is not a
            live machine. Scenario: {ECRH_HEATING_MW} MW of ECRH (heating by microwaves), of which a fraction {formatNumber(fRad, 1)} is radiated
            away before it reaches the divertors; cooling water at {whole(Tcool)} °C. The tile shown is the divertor's middle tile (W7-X's
            &ldquo;TM5h&rdquo;); the divertor's main targets{mainLimitC !== null ? ` are rated for ${whole(mainLimitC)} °C and` : ''} keep their own colours on the model.
          </li>
          <li>
            With the control loop off the hottest middle tile settles at <b className="lab-num">{whole(n.settled.off)} °C</b>; with it on at{' '}
            <b className="lab-num">{whole(n.settled.on)} °C</b> (computed now, from the same equations the model runs).
          </li>
          <li data-testid="guard-how-window">
            Real W7-X operation has not shown this yet: Naujoks et al. 2026 report this tile &ldquo;loaded to the limit in almost all plasma
            discharges&rdquo;, despite use of the trim and control coils (trim coils: extra magnets that already even out the field in part; on throughout here). In this model, below{' '}
            <span className="lab-num">{formatNumber(n.onsetMW.trim, 1)}</span> MW the tile stays under {TM5H_LIMIT_C} °C without the control
            coils; between <span className="lab-num">{formatNumber(n.onsetMW.trim, 1)}</span> and{' '}
            <span className="lab-num">{formatNumber(n.onsetMW.cc, 1)}</span> MW the coils are needed and enough (this scenario runs at{' '}
            {ECRH_HEATING_MW} MW{inWindow ? '' : ', outside that range'}); above <span className="lab-num">{formatNumber(n.onsetMW.cc, 1)}</span> MW
            they cannot keep it under.
          </li>
          <li data-testid="guard-how-sharing">
            How the heat is shared between the ten divertors is measured: Gao et al., Nucl. Fusion 66 (2026) 076015, W7-X discharges
            20240918.036 (trim coils only) and 20240918.051 (trim coils plus control coils at {CC_ON_A} A), each a single discharge. Gao
            measured the total power per divertor unit at {GAO_ECRH_MW} MW of heating; we assume the same pattern at {ECRH_HEATING_MW} MW and
            that the middle tile takes the same share as its unit. Between 0 and {CC_ON_A} A the sharing is interpolated in a straight line
            (an assumption).
          </li>
          <li>
            The {TM5H_LIMIT_C} °C limit and the tiles' warm-up (time constant {TM5H_TAU_S} s: how fast a tile warms; &ldquo;thermal equilibrium within about 3
            minutes&rdquo;) are from Naujoks et al., Contrib. Plasma Phys. (2026). A single time constant is a simplification: a real tile
            surface warms faster at first.
          </li>
          <li data-testid="guard-how-uncertainty">
            Uncertainty: the heat load on the tile comes from a published computer calculation (EMC3-Lite, a computer model of where the heat lands; Naujoks et al. 2026), read as{' '}
            {formatNumber(n.peak, 1)} MW/m² (megawatts of heat per square metre of tile) and uncertain between {formatNumber(lo, 1)} and {formatNumber(hi, 1)} MW/m². Across that range the hottest
            middle tile settles at <span className="lab-num">{whole(n.band.off[0])}–{whole(n.band.off[1])} °C</span> with the loop off and{' '}
            <span className="lab-num">{whole(n.band.on[0])}–{whole(n.band.on[1])} °C</span> with it on.
            {n.band.off[0] < TM5H_LIMIT_C && ' At the low end nothing would overheat even without the loop;'}
            {n.band.on[1] >= TM5H_LIMIT_C && ` at the high end the hottest middle tile would still reach ${whole(n.band.on[1])} °C with the loop on.`}{' '}
            The tile's capability is &ldquo;less than {formatNumber(n.ratingMWm2, 0)} MW/m²&rdquo;; the model takes exactly{' '}
            {formatNumber(n.ratingMWm2, 0)} MW/m² as the load that brings it to {TM5H_LIMIT_C} °C. The hottest middle tile carries{' '}
            <span className="lab-num">{formatNumber(n.loadMWm2.off, 2)}</span> MW/m² with the loop off (above that rating) and{' '}
            <span className="lab-num">{formatNumber(n.loadMWm2.on, 2)}</span> MW/m² with it on: if the tile's real capability is below{' '}
            {formatNumber(n.loadMWm2.on, 2)} MW/m², the hottest middle tile passes {TM5H_LIMIT_C} °C even with the loop on.
          </li>
          <li>The plus and minus signs of the five coil currents follow an assumed convention (the paper gives the field's phase, not this drawing).</li>
          <li>
            &ldquo;Uneven&rdquo; on the magnetic-field label: W7-X's trim coils stay on throughout and already correct the field in part; the
            control coils add the rest.
          </li>
          <li>
            The tiles' time is sped up ×{TIME_ACCEL}: one second on screen is {TIME_ACCEL} seconds of experiment. The hot plasma in the 3D
            model changes within about a second, so it runs in real time; its start-up (about 2 s) is left out of the tile temperatures: it is short
            next to their {TM5H_TAU_S} s warm-up. When the heating is switched off the tiles get no more heat at once, while the 3D plasma
            still drains over the next seconds. Temperatures are never smoothed. The real coils switch in about 25 ms.
          </li>
          <li>
            The glowing streams on the 3D model show each divertor's measured share of the heat. The 3D model's own estimate of the uneven
            field would send the most heat to a different divertor; that mismatch is stated under &ldquo;Details for experts&rdquo; on the Model tab.
          </li>
          <li>&ldquo;Details for experts&rdquo; on the Model tab, and the other pages, hold the full detail, sources and checks.</li>
        </ul>
      </details>
    </div>
  );
}
