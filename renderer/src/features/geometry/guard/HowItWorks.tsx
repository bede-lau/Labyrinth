// The control panel's "How it works" tab: a plain-language explainer, then the honest small print. Every number here is computed
// from the same functions the simulation runs (guardNumbers, tm5hLoop.ts), never typed in.
import { useMemo } from 'react';
import { formatNumber } from '../../../design';
import { CC_ON_A, ECRH_HEATING_MW, GAO_ECRH_MW, TIME_ACCEL, TM5H_LIMIT_C, TM5H_TAU_S, guardNumbers } from './guardSim';

const whole = (v: number) => formatNumber(v, 0);

/** mainLimitC: the main targets' surface limit (°C), the artifact's tileLimit; null when not given. */
export function HowItWorks({ Tcool, fRad, mainLimitC = null }: { Tcool: number; fRad: number; mainLimitC?: number | null }) {
  const n = useMemo(() => guardNumbers(Tcool, fRad), [Tcool, fRad]);
  const [lo, hi] = n.peakRange;
  const inWindow = n.onsetMW.trim <= ECRH_HEATING_MW && ECRH_HEATING_MW < n.onsetMW.cc;
  return (
    <div className="guard-how">
      <div className="guard-how__story">
      <section>
        <h2>What you're looking at</h2>
        <p>
          The ring in the middle is the <b>plasma</b>: gas heated to millions of degrees and held in place by magnetic fields, so it
          touches the machine only where we let it: mainly on the divertors. Some heat always escapes the plasma. That heat is led onto special
          tiles called <b>divertors</b>, the machine's &ldquo;exhaust&rdquo;. There are ten of them: a top and a bottom one in each of the
          five sections of the machine; the 3D model draws the top one of each pair, the thermometers show all ten. The loops behind them are <b>control coils</b>: extra magnets that can reshape the magnetic field a little.
        </p>
        <p data-testid="guard-how-weak-spot">
          Each divertor has a weak spot: a middle tile with less cooling, allowed up to {TM5H_LIMIT_C} °C. The thermometers show that tile.
        </p>
      </section>
      <section>
        <h2>Why a divertor overheats</h2>
        <p>
          No machine is built perfectly. The magnetic field is very slightly uneven, so the escaping heat does not land evenly: one divertor
          gets more than its share. With the heating on, its middle tile keeps warming until it passes its limit of {TM5H_LIMIT_C} °C.
        </p>
      </section>
      <section>
        <h2>What the control loop does</h2>
        <p data-testid="guard-how-loop">
          The control loop uses a model to predict the temperature every tile will settle at, well before it gets there. If any of them
          would pass {TM5H_LIMIT_C} °C, it switches on the control coils. They reshape the magnetic field so the heat is spread more evenly,
          and the hot tile cools down below its limit. When there is nothing to protect (for example when the heating is switched off) it
          switches the coils off again. In practice this correction could simply be left on all the time; switching it here shows cause
          and effect.
        </p>
      </section>
      <section data-testid="guard-how-signs">
        <h2>Signs on the screen</h2>
        <ul>
          <li>The dashed line on the chart is the model's forecast of the hottest divertor; a dot appears only where it is forecast to cross {TM5H_LIMIT_C} °C.</li>
          <li>The draining bar and clock in the banner are the model's prediction of the experiment time left until that crossing (amber), or until every tile is back under (blue).</li>
          <li>A solid ring round a divertor's label or thermometer: it now gets more heat. A dashed ring: less.</li>
          <li>A pulsing ring marks the divertor the banner names, on the model and the thermometers; a glowing switch is the one that fixes it.</li>
          <li>A coil lights up while it carries current; its two colours show the current's direction.</li>
        </ul>
      </section>
      </div>
      <section className="guard-how__small-print">
        <h2>The honest small print</h2>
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
            &ldquo;Partly corrected&rdquo; on the magnetic-field label: W7-X's trim coils stay on throughout and already correct the field in part; the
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
            field would send the most heat to a different divertor; that mismatch is stated in the model detail below the controls.
          </li>
          <li>The model detail below the controls, and the other tabs, hold the full detail, sources and checks.</li>
        </ul>
      </section>
    </div>
  );
}
