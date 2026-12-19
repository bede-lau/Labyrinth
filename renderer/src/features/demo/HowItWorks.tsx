// The Demo's "How it works" tab: a plain-language explainer, then the honest small print. Every number here is computed
// from the same functions the demo runs (demoNumbers, tm5hLoop.ts), never typed in.
import { useMemo } from 'react';
import { formatNumber } from '../../design';
import { CC_ON_A, ECRH_HEATING_MW, TIME_ACCEL, TM5H_LIMIT_C, TM5H_TAU_S, demoNumbers } from './demoSim';

const whole = (v: number) => formatNumber(v, 0);

export function HowItWorks({ Tcool, fRad }: { Tcool: number; fRad: number }) {
  const n = useMemo(() => demoNumbers(Tcool, fRad), [Tcool, fRad]);
  const [lo, hi] = n.peakRange;
  return (
    <div className="demo-how">
      <section>
        <h2>What you're looking at</h2>
        <p>
          The ring in the middle is the <b>plasma</b>: gas heated to millions of degrees and held in place by magnetic fields, so it never
          touches the walls. Some heat always escapes it. That heat is led onto special tiles called <b>divertors</b>, the machine's
          &ldquo;exhaust&rdquo;. There are ten of them: a top and a bottom one in each of the five sections of the machine. The thermometers show how hot each
          one is. The small loops are <b>control coils</b>: extra magnets that can reshape the magnetic field a little.
        </p>
      </section>
      <section>
        <h2>Why a divertor overheats</h2>
        <p>
          No machine is built perfectly. The magnetic field is very slightly uneven, so the escaping heat does not land evenly: one divertor
          gets more than its share. With the heating on, that tile keeps warming until it passes its safe limit of {TM5H_LIMIT_C} °C.
        </p>
      </section>
      <section>
        <h2>What the control loop does</h2>
        <p>
          The control loop works out the temperature every tile will settle at, long before the tiles get there. If any of them would pass{' '}
          {TM5H_LIMIT_C} °C, it switches on the control coils. They reshape the magnetic field so the heat is spread more evenly, and the
          hot tile cools down below its limit. When the danger is gone (for example when the heating is switched off) it switches the
          coils off again.
        </p>
      </section>
      <section className="demo-how__small-print">
        <h2>The honest small print</h2>
        <ul>
          <li>
            This is a <b>model</b> built from measurements made on the Wendelstein 7-X stellarator, running in your browser. It is not a
            live machine. Scenario: {ECRH_HEATING_MW} MW of microwave (ECRH) heating, of which a fraction {formatNumber(fRad, 1)} is radiated
            away before it reaches the divertors; cooling water at {whole(Tcool)} °C.
          </li>
          <li>
            With the control loop off the hottest divertor settles at <b className="lab-num">{whole(n.settled.off)} °C</b>; with it on at{' '}
            <b className="lab-num">{whole(n.settled.on)} °C</b> (computed now, from the same equations the demo runs).
          </li>
          <li>
            How the heat is shared between the ten divertors is measured: Gao et al., Nucl. Fusion 66 (2026) 076015, W7-X discharges
            20240918.036 (trim coils only) and 20240918.051 (trim coils plus control coils at {CC_ON_A} A). Between 0 and {CC_ON_A} A the
            sharing is interpolated in a straight line (an assumption).
          </li>
          <li>
            The {TM5H_LIMIT_C} °C limit and the tiles' warm-up (time constant {TM5H_TAU_S} s, &ldquo;thermal equilibrium within about 3
            minutes&rdquo;) are from Naujoks et al., Contrib. Plasma Phys. (2026).
          </li>
          <li>
            Uncertainty: the heat load on the tile comes from a published computer calculation (EMC3-Lite, Naujoks et al. 2026), read as{' '}
            {formatNumber(n.peak, 1)} MW/m² and uncertain between {formatNumber(lo, 1)} and {formatNumber(hi, 1)} MW/m². Across that range the hottest
            divertor settles at <span className="lab-num">{whole(n.band.off[0])}–{whole(n.band.off[1])} °C</span> with the loop off and{' '}
            <span className="lab-num">{whole(n.band.on[0])}–{whole(n.band.on[1])} °C</span> with it on.
            {n.band.off[0] < TM5H_LIMIT_C && ' At the low end nothing would overheat even without the loop;'}
            {n.band.on[1] >= TM5H_LIMIT_C && ` at the high end the hottest divertor would still reach ${whole(n.band.on[1])} °C with the loop on.`}
          </li>
          <li>The plus and minus signs of the five coil currents follow an assumed convention (the paper gives the field's phase, not this drawing).</li>
          <li>
            Time is sped up ×{TIME_ACCEL}: one second on screen is {TIME_ACCEL} seconds of experiment. The real coils switch in about 25 ms;
            the drawing fades the coils and heat streams over about half a second so the change can be seen. Temperatures are never smoothed.
            The plasma's own start-up (about 2 s) is left out: it is short next to the tiles' {TM5H_TAU_S} s warm-up.
          </li>
          <li>The other tabs (W7-X Model and the rest) hold the full detail, sources and checks.</li>
        </ul>
      </section>
    </div>
  );
}
