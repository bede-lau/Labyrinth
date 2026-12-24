// "Assumptions and mismatches" (D-066): what the W7-X Model view assumes, where it disagrees with W7-X, and the sources. Every
// number is computed here from the functions the view runs, or is a named constant with its source; none is typed in.
import { useMemo } from 'react';
import { formatNumber } from '../../design';
import { totalRadiatedFraction } from '../heatfield/model';
import type { Simulation } from '../heatfield/sim';
import { sweepRegimes } from '../heatfield/transfer';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ECRH_HEATING_MW, meanPowerModel, scenarioHeating } from './heatedEdge';
import {
  NAUJOKS_ONSET_ECRH_MW, TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_PEAK_RANGE_MW_M2, TM5H_EMC3_UNIT_MW, TM5H_LIMIT_C, TM5H_RATING_MW_M2, W7X_DIVERTOR_UNITS, tm5hOverLimit,
} from './middleTarget';
import { ecrhNumbers, modelHottestDivertor } from './Tm5hLoopPanel';
import {
  CC_ON_A, CC_PATTERN, CC_PATTERN_WORDS, CC_PHASE_DEG, CC_RAMP_A_PER_S, GAO_ECRH_MW, GAO_RSTD_ERROR, GAO_RSTD_PRINTED, SHARES_TRIM, SHARES_TRIM_CC, TIME_ACCEL,
  TM5H_TAU_S, TRIM_A, UNIT_IDS,
} from './tm5hLoop';

const whole = (v: number) => formatNumber(v, 0);
const range = (r: readonly [number, number], d = 0) => `${formatNumber(r[0], d)}–${formatNumber(r[1], d)}`;
const LIMIT = `${TM5H_LIMIT_C} °C`;

/** Which divertors the model has detached at the scenario's steady power, with either coil setting: "every divertor", … */
function detachedWords(art: HeatfieldArtifact, f: number): string {
  const m = meanPowerModel(art, 'ecrh');
  const off = art.diverters.items.map(() => 0);
  const detached = (['trim', 'full'] as const).map((c) => sweepRegimes(m, 0, off, f, c).regimes.map((g) => g === 'detached'));
  const always = art.diverters.items.filter((_, k) => detached.every((d) => d[k]));
  return always.length === art.diverters.items.length ? 'every divertor' : always.length ? always.map((d) => d.id).join(', ') : 'no divertor';
}

export function Assumptions({ sim, art }: { sim: Simulation; art: HeatfieldArtifact }) {
  const p = sim.model.params;
  const n = useMemo(() => ecrhNumbers(p.Tcool, p.fRad), [p.Tcool, p.fRad]);
  const heating = scenarioHeating(art, 'ecrh');
  const hot = useMemo(() => modelHottestDivertor(art), [art]);
  const detached = useMemo(() => ({ intrinsic: detachedWords(art, p.fRad), none: detachedWords(art, 0) }), [art, p.fRad]);
  const anchor = art.model.detachmentFixtures.find((f) => f.id === 'anchor-attached' && f.status === 'computed' && f.matches === false);
  const unit = SHARES_TRIM.indexOf(Math.max(...SHARES_TRIM));
  const measuredId = `D${(unit % 5) + 1}`;
  const modelId = `D${hot.trim + 1}`;
  const flips = (b: readonly [number, number]) => tm5hOverLimit(b[1]) && !tm5hOverLimit(b[0]);
  return <div className="geo-notes">
    <h3>Where the model and W7-X disagree</h3>
    <ul>
      <li data-testid="note-detachment">
        <b>Detachment.</b> The model detaches (its plasma cools before it touches the plates) where W7-X does not: at this heating{' '}
        {detached.intrinsic} is detached in the model, and {detached.none} with no extra radiation at all (f = 0, a total radiated fraction of
        about {formatNumber(totalRadiatedFraction(0, p), 2)}, counting the ionisation loss at the targets, which a bolometer counts). W7-X stays
        attached up to about 0.5.{anchor && ` The anchor discharge 20180814.024 is ${String(anchor.claimed)} on W7-X and ${String(anchor.computed)} in the model.`}{' '}
        The likely cause is the cross-field transport and the long connection length in the islands (Feng et al. 2021), which a
        one-dimensional closure leaves out; no factor is added, because tuning one to the anchor would fit a fixture (D-053).
      </li>
      <li data-testid="note-closure">
        Detached, the model holds the plate's plasma at E<sub>ion</sub>/γ ≈ {formatNumber(1000 * sim.model.foldTemperature(), 1)} eV; it is not computed
        below that (a reduced closure, whose upstream density falls instead).
      </li>
      <li>
        Detached, W7-X's edge cools while its density stays roughly constant (Schmitz et al. 2021); the model lets the density fall instead.
        W7-X's deep detachment at f<sub>rad</sub> ≈ 0.8–0.9, its momentum loss, volume recombination and the stored-energy cost of seeding are not
        modelled.
      </li>
      <li data-testid="note-error-field">
        <b>Which divertor is hottest.</b> The 3D model's own error field, with trim coils only, sends the most power to {modelId};{' '}
        {modelId === measuredId
          ? `the measured shares agree (hottest unit ${UNIT_IDS[unit]}, drawn on ${measuredId}).`
          : `the measured shares put the hottest unit at ${UNIT_IDS[unit]}, drawn on ${measuredId}: they differ, a stated mismatch (the model's error field is not fitted to these discharges).`}{' '}
        The temperatures, labels and heat streams follow the measured shares; the main tiles' colours follow the model.
      </li>
      <li data-testid="note-overload">
        <b>The coils on the real machine.</b> On W7-X components reach their limits at about {range(NAUJOKS_ONSET_ECRH_MW)} MW of ECRH, above all the
        middle target TM5h (limit {LIMIT}, under {whole(TM5H_RATING_MW_M2)} MW/m²; loaded to the limit in almost all discharges) and, at times, hot
        spots above 1200 °C on the first element of TM7h. They stayed near or above their limits despite considerable efforts with the control
        coils, the trim coils and ECCD; only heavy impurity seeding considerably reduced them (Naujoks et al., Contrib. Plasma Phys. 2026).
      </li>
      <li data-testid="note-coils-limit">
        Above about {formatNumber(n.onsetMW.cc, 1)} MW the coils alone do not keep the weakest tile under its limit in this model either.
      </li>
      <li data-testid="note-configuration">
        <b>Magnetic configuration.</b> Gao's and Naujoks' numbers are for the standard configuration (EIM000+2520); the equilibrium drawn here is
        high-mirror (KJM), where Naujoks also finds TM5h loaded. The shares are not recomputed for it.
      </li>
      <li>
        The model's main targets (limit {whole(p.tileLimit)} °C) have none of W7-X's weak spots; TM5h is added as a separate layer. The 3D model draws{' '}
        {art.diverters.items.length} schematic divertors, standing for the upper units; W7-X has {W7X_DIVERTOR_UNITS}.
      </li>
    </ul>

    <h3>The control loop</h3>
    <ul>
      <li data-testid="note-proposal">
        <b>Switching the coils during a discharge from a prediction is this project's proposal.</b> On W7-X the correction is set once per
        discharge, after phase scans (Lazerson et al. 2018; Gao et al. 2026).
      </li>
      <li data-testid="note-loop">
        The loop predicts where every tile will settle with the coil current in force (the settled value of
        dT/dt = (T<sub>settled</sub> − T)/τ, τ = {TM5H_TAU_S} s). When the hottest prediction is at or over {LIMIT} it switches the control coils from 0
        to {CC_ON_A} A (W7-X's n = 2 correction pattern), at the coils' demonstrated slope, 2π × 5 Hz × 600 A ≈{' '}
        {formatNumber(CC_RAMP_A_PER_S / 1000, 1)} kA/s (Śleczka et al., EPS 2018), so in about {whole((1000 * CC_ON_A) / CC_RAMP_A_PER_S)} ms. It switches
        them back only once the settled value without them is under the limit. The trim coils stay at their per-discharge {TRIM_A} A.
      </li>
      <li>
        With the loop off the hottest tile settles at {whole(n.settled.off)} °C, with the coils on at {whole(n.settled.on)} °C. This does not
        depend on τ; only the timing does.
      </li>
      <li data-testid="note-pattern">
        The drawn coils carry I<sub>k</sub> = {CC_ON_A} A · cos(2φ<sub>k</sub> − {CC_PHASE_DEG}°):{' '}
        {CC_PATTERN.map((c, k) => `D${k + 1} ${whole(CC_ON_A * c)}`).join(' · ')} A ({CC_PATTERN_WORDS}).
      </li>
    </ul>

    <h3>How the heat is shared</h3>
    <ul>
      <li data-testid="note-shares">
        Each of W7-X's ten units takes its measured share of the power, from the legend fits of Gao et al., Nucl. Fusion 66 (2026) 076015, Fig. 7,
        at the module centres: discharge 20240918.036 with the trim coils at their best (hottest unit {UNIT_IDS[unit]},{' '}
        {formatNumber(Math.max(...SHARES_TRIM), 3)} × the mean) and 20240918.051 with trim and control coils ({formatNumber(Math.max(...SHARES_TRIM_CC), 3)} ×).
        Read this way they give an Rstd (standard deviation over mean) of {formatNumber(n.rstd.trim, 3)} and {formatNumber(n.rstd.cc, 3)} against the
        printed {GAO_RSTD_PRINTED['20240918.036']} and {GAO_RSTD_PRINTED['20240918.051']}.
      </li>
      <li data-testid="note-shares-power">
        They were measured at {GAO_ECRH_MW} MW of ECRH and low density and are assumed to keep their pattern at {ECRH_HEATING_MW} MW; a higher cross-field
        transport would reduce the asymmetry. Between 0 and {CC_ON_A} A they are interpolated linearly (an assumption).
      </li>
      <li>
        Both discharges have the same trim-coil setting (−{TRIM_A} A at −18°, Gao Table 1); the difference between them also includes shot-to-shot
        variation (Gao's global Rstd error bar ≈ {GAO_RSTD_ERROR}).
      </li>
      <li>
        The 3D model's own sharing comes from W7-X's small error field (n = 1 and n = 2, about {formatNumber(p.errorFieldB1 * 1e4, 1)}·10⁻⁴ and{' '}
        {formatNumber(p.errorFieldB2 * 1e4, 1)}·10⁻⁴ of the field). It is a reduced law (a cosine in the toroidal angle, sized from one EMC3-Lite example
        of Gao et al. 2026: κ₁ {formatNumber(p.shareKappa1, 2)}, κ₂ {formatNumber(p.shareKappa2, 2)} per 10⁻⁴), taken as linear up to about 10⁻⁴, not a
        field-line calculation; its n = 2 phase is illustrative, the 15° unit offset an inference, and the upper/lower drift asymmetry is not
        modelled.
      </li>
      <li data-testid="note-edge-only">
        In the model the error field and its correction move heat between divertors only through the plasma edge, never from one plate to
        another; a coil moving its own strike line moves none to another divertor (η = {formatNumber(p.shareShift, 0)}, D-045). The main tiles switch
        from the trim-only to the fully corrected pattern at {whole(CC_ON_A / 2)} A.
      </li>
    </ul>

    <h3>The weakest tile's temperature</h3>
    <ul>
      <li data-testid="note-band">
        The load scales the EMC3-Lite result of Naujoks et al. 2026, Fig. 5 ({formatNumber(TM5H_EMC3_PEAK_MW_M2, 1)} MW/m² for a unit whose modules sum
        to {formatNumber(TM5H_EMC3_UNIT_MW, 4)} MW), printed to whole MW/m²: across {range(TM5H_EMC3_PEAK_RANGE_MW_M2, 1)} MW/m² the hottest tile settles at{' '}
        {range(n.band.off)} °C with the loop off and {range(n.band.on)} °C with it on
        {flips(n.band.off) || flips(n.band.on) ? ', so at the ends of that reading the verdict can flip' : ''}.
      </li>
      <li data-testid="note-lower-bound">
        The conversion to °C ({LIMIT} at {whole(TM5H_RATING_MW_M2)} MW/m²) is a lower bound, since TM5h's capability is "less than"{' '}
        {whole(TM5H_RATING_MW_M2)} MW/m². The load may be high (EMC3-Lite's parameter set was chosen because it is conservative) or low (transport into
        the target-shadowed regions was higher than predicted and loads the start of TM5h more).
        {tm5hOverLimit(n.settled.off) && ' Above the rating the line is extrapolated linearly: a temperature over the limit says how far over the load is, not exactly what the part would reach.'}
      </li>
      <li>
        τ = {TM5H_TAU_S} s reads Naujoks' "thermal equilibrium within about 3 min" as three time constants. {LIMIT} is reached at{' '}
        {formatNumber(n.onsetMW.trim, 2)} MW with trim coils only and at {formatNumber(n.onsetMW.cc, 2)} MW with the control coils; this scenario,{' '}
        {ECRH_HEATING_MW} MW, lies between.
      </li>
      <li data-testid="note-attached">
        The model's detachment is not applied to TM5h: it follows the convective power, since W7-X's TM5h overloads are attached-plasma results (a stated
        mismatch with the model's detachment).
      </li>
    </ul>

    <h3>Heating, time and the drawn field</h3>
    <ul>
      <li>
        The heating is steady, {formatNumber(heating.mean, 1)} MW ({formatNumber(heating.factor, 2)}× the model's P<sub>heat</sub> of {p.Pheat} MW), with every
        other parameter as written. P<sub>heat</sub> is the power crossing the last closed surface, not the ECRH power: comparing it with a W7-X
        heating level is a comparison, not a fit. The edge receives what leaks from the core: dW/dt = P − W/τ<sub>E</sub>, τ<sub>E</sub> ={' '}
        {formatNumber(heating.tauE, 2)} s (ISS04).
      </li>
      <li data-testid="note-time">
        The tiles warm over minutes, so their clock runs {TIME_ACCEL}× faster than the plasma and the main tiles, which settle within seconds; the
        plasma's start-up (about 2 s) is left out of the tiles' power.
      </li>
      <li data-testid="note-field">
        The field change drawn is an estimate from the coil current (ε, stated at 600 A and scaled linearly, D-046); its sign is a convention
        (positive current strengthens the field at the coil), not sourced. A coil changes the colour of the field lines, not their path.
      </li>
      <li>
        The model's old alternating coil sweep (±1.5 cm, D-046) is not used here: it is not the measurement (14 cm peak to peak at 600 A,
        Śleczka et al. 2018) and not the protection.
      </li>
    </ul>
  </div>;
}
