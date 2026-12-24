// D-061: the TM5h section of the W7-X ECRH 3.6 MW scenario. Live: every unit's TM5h warming on the TM5h clock, the hottest
// unit, the loop's forecast (the settled value with the control-coil current in force) and the control-coil current;
// "overheating" only while a unit's temperature now is at or over 650 °C. Below it: the loop-off / loop-on chart computed
// in the browser, the input band and what is assumed.
import { useEffect, useId, useMemo, useState } from 'react';
import { formatNumber, useResolvedTheme } from '../../design';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ECRH_HEATING_MW, meanPowerModel } from './heatedEdge';
import { TM5H_EMC3_PEAK_RANGE_MW_M2, TM5H_LIMIT_C, TM5H_RATING_MW_M2, tm5hOverLimit } from './middleTarget';
import { PlotlyChart } from './PlotlyChart';
import { tm5hChartSpec, tm5hChartSummary } from './tm5hChart';
import {
  CC_ON_A, CC_PATTERN, CC_PATTERN_WORDS, CC_PHASE_DEG, CC_RAMP_A_PER_S, GAO_ECRH_MW, GAO_RSTD_ERROR, GAO_RSTD_PRINTED, MODULE_CENTRES_DEG, SHARES_TRIM, SHARES_TRIM_CC, TIME_ACCEL,
  TM5H_TAU_S, TRIM_A, UNIT_IDS, gaoRstd, tm5hOnsetMW, tm5hRun, tm5hSteady, upperUnit, type Tm5hSample,
} from './tm5hLoop';
import type { Tm5hLoopSim } from './tm5hLoopSim';

const whole = (v: number) => formatNumber(v, 0);
const LIMIT = `${TM5H_LIMIT_C} °C`;

/**
 * D-061's numbers as the view states them (whole °C, onsets to 0.01 MW, crossing to whole s): claimed here and recomputed
 * by tm5hLoop.test.ts (G14), which fails if they differ at this precision. Computed 2026-12-18: settled 740.59 / 575.73 °C
 * at 3.6 MW, f 0.3; the 2.5–3.5 MW/m² reading 622.16–859.03 (trim) and 484.78–666.69 °C (trim + cc; D-061 printed 513 for
 * the lower end, a slip: the formula gives 485); onsets 3.141 / 4.090 MW; a step from 30 °C crosses 650 °C at 123.58 s.
 */
export const TM5H_ECRH_C = {
  settled: { off: 741, on: 576 },
  band: { off: [622, 859], on: [485, 667] },
  onsetMW: { trim: 3.14, cc: 4.09 },
  crossS: 124,
} as const;

/**
 * The divertor the model's own error field sends the most power to at the scenario's mean power, every AC coil off, f =
 * fRad, with trim coils only and with full correction (the main tiles and the power panel use it; the TM5h layer uses the
 * measured shares instead).
 */
export function modelHottestDivertor(art: HeatfieldArtifact): { trim: number; full: number } {
  const m = meanPowerModel(art, 'ecrh');
  const off = art.diverters.items.map(() => 0);
  const f = m.params.fRad;
  const at = (c: 'trim' | 'full') => {
    const s = m.edge(0, off, f, c).shares;
    let k = 0;
    for (let i = 1; i < s.length; i++) if (s[i]! > s[k]!) k = i;
    return k;
  };
  return { trim: at('trim'), full: at('full') };
}

/** The scenario's numbers, computed from the measured shares (memoised: pure functions of constants and parameters). */
export function ecrhNumbers(Tcool: number, fRad: number, meanMW: number = ECRH_HEATING_MW) {
  const pSol = meanMW * (1 - fRad);
  const hot = (shares: ArrayLike<number>, peak?: number) => Math.max(...tm5hSteady(pSol, shares, Tcool, peak));
  const band = (shares: ArrayLike<number>) => TM5H_EMC3_PEAK_RANGE_MW_M2.map((pk) => hot(shares, pk)) as [number, number];
  return {
    settled: { off: hot(SHARES_TRIM), on: hot(SHARES_TRIM_CC) },
    band: { off: band(SHARES_TRIM), on: band(SHARES_TRIM_CC) },
    onsetMW: { trim: tm5hOnsetMW(SHARES_TRIM, fRad, Tcool), cc: tm5hOnsetMW(SHARES_TRIM_CC, fRad, Tcool) },
    rstd: { trim: gaoRstd('20240918.036'), cc: gaoRstd('20240918.051') },
  };
}

interface LiveState {
  t: number;
  simT: number;
  temps: number[];
  forecast: number[];
  icc: number;
  command: number;
  loop: boolean;
  switchedOnAt: number | null;
}

function read(loop: Tm5hLoopSim): LiveState {
  const c = loop.ctl;
  return {
    t: c.t, simT: loop.sim.time, temps: Array.from(c.T), forecast: Array.from(c.forecast()), icc: c.icc, command: c.command,
    loop: c.loop, switchedOnAt: c.switchedOnAt,
  };
}

/** The printed state, so React re-renders only when a printed number changes. */
const key = (s: LiveState) => [whole(s.t), ...s.temps.map(whole), ...s.forecast.map(whole), whole(s.icc), whole(s.command), s.loop, s.switchedOnAt === null ? '' : whole(s.switchedOnAt)].join('|');

function useLive(loop: Tm5hLoopSim, started: boolean): { now: LiveState; trace: Tm5hSample[] } {
  const [now, setNow] = useState(() => read(loop));
  const [trace, setTrace] = useState<Tm5hSample[]>(() => loop.trace.slice());
  useEffect(() => {
    let k = '';
    let points = -1;
    let lastTrace = -Infinity;
    const update = () => {
      const next = read(loop);
      const nk = key(next);
      if (nk !== k) {
        k = nk;
        setNow(next);
      }
      // The chart's live trace: at most once a second of wall time (Plotly redraws the whole chart).
      const wall = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (loop.trace.length !== points && wall - lastTrace >= 1000) {
        points = loop.trace.length;
        lastTrace = wall;
        setTrace(loop.trace.slice());
      }
    };
    update();
    return loop.subscribe(update);
  }, [loop, started]);
  return { now, trace };
}

/** The hottest unit's words: "5u (module 5, drawn on D5)" or "3l (module 3, lower)". */
export function unitWords(u: number): string {
  const id = UNIT_IDS[u]!;
  const m = (u % 5) + 1;
  return u >= 5 ? `${id} (module ${m}, drawn on D${m})` : `${id} (module ${m}, lower; D${m} draws the upper unit)`;
}

const argmax = (v: readonly number[]) => v.reduce((b, x, i) => (x > v[b]! ? i : b), 0);

function StatusLine({ now, started, ids }: { now: LiveState; started: boolean; ids: readonly string[] }) {
  const head = <><b>Middle tile TM5h</b>: W7-X's weak spot, a separate, less-cooled tile than the main targets (model layer, measured unit shares)</>;
  if (!started) {
    return <p className="geo-balance-status lab-num" data-testid="tm5h-loop-status" data-state="idle">
      {head}: <span role="status" aria-live="polite" data-testid="tm5h-loop-state">shown once the plasma is started.</span></p>;
  }
  const u = argmax(now.temps);
  const v = argmax(now.forecast);
  const T = now.temps[u]!;
  const F = now.forecast[v]!;
  const over = tm5hOverLimit(T);
  const coilsOn = now.icc > 0;
  const tooMuch = now.loop && now.icc >= CC_ON_A && tm5hOverLimit(F);
  const state = over ? `${UNIT_IDS[u]} TM5h overheating, over its ${LIMIT} limit` : `every TM5h under its ${LIMIT} limit`;
  const loopWords = !now.loop
    ? 'control loop off'
    : coilsOn
      ? `control loop on: control coils switched on${now.switchedOnAt === null ? '' : ` at ${whole(now.switchedOnAt)} s`}`
      : 'control loop on: watching the forecast';
  return <p className="geo-balance-status lab-num" data-testid="tm5h-loop-status" data-state={over ? 'over' : 'within'} data-overheating={over}>
    {head} ·{' '}
    <span role="status" aria-live="polite" data-testid="tm5h-loop-state">
      {over ? <span className="geo-balance-status__overheat" data-testid="tm5h-overheating">{state}</span> : <span data-testid="tm5h-loop-under">{state}</span>}
      {' · '}{loopWords}{tooMuch && <span data-testid="tm5h-not-enough"> · the coils are at {CC_ON_A} A and the forecast is still over the limit: not enough at this power</span>}
    </span>{' · '}
    <span data-testid="tm5h-loop-readings">
      hottest {unitWords(u)} <b>{whole(T)} °C</b> now; forecast settled {whole(F)} °C ({UNIT_IDS[v]}) with the current in force ·
      control coils <b>{whole(now.icc)} A</b>, trim coils {TRIM_A} A · discharge time {whole(now.t)} s{' '}
      <span className="geo-balance-status__note">(TM5h clock; plasma and main tiles at {formatNumber(now.simT, 1)} s model time)</span>
    </span>
    {ids.length > 0 && <span className="lab-visually-hidden"> Divertors {ids.join(', ')} draw modules 1–5.</span>}
  </p>;
}

function UnitTable({ now }: { now: LiveState }) {
  const cell = (u: number) => <td key={u} data-testid={`tm5h-unit-${UNIT_IDS[u]}`} data-over={tm5hOverLimit(now.temps[u]!)}>
    {whole(now.temps[u]!)}{tm5hOverLimit(now.temps[u]!) && <span className="geo-tm5h__over"> over {LIMIT}</span>}</td>;
  // W7: a narrow column scrolls the table inside its own region, never the page.
  return <div className="hf-table-wrap" role="region" aria-label="TM5h now in each divertor unit" tabIndex={0}><table className="geo-limits__table geo-tm5h__table lab-num" data-testid="tm5h-units">
    <caption className="hf-loop__caption">TM5h now (°C) in each of W7-X's ten divertor units; D1–D5 draw the upper units</caption>
    <thead><tr><th scope="col">Unit</th>{MODULE_CENTRES_DEG.map((_, k) => <th scope="col" key={k}>Module {k + 1} (D{k + 1})</th>)}</tr></thead>
    <tbody>
      <tr><th scope="row">Upper (drawn)</th>{MODULE_CENTRES_DEG.map((_, k) => cell(upperUnit(k)))}</tr>
      <tr><th scope="row">Lower</th>{MODULE_CENTRES_DEG.map((_, k) => cell(k))}</tr>
    </tbody>
  </table></div>;
}

export function Tm5hLoopPanel({ loop, art, started, ids }: { loop: Tm5hLoopSim; art: HeatfieldArtifact; started: boolean; ids: readonly string[] }) {
  const theme = useResolvedTheme();
  const summaryId = useId();
  const { now, trace } = useLive(loop, started);
  const p = loop.sim.model.params;
  const n = useMemo(() => ecrhNumbers(p.Tcool, p.fRad), [p.Tcool, p.fRad]);
  const runs = useMemo(() => ({ off: tm5hRun(art, 'ecrh', null), on: tm5hRun(art, 'ecrh', 0) }), [art]);
  const spec = useMemo(() => tm5hChartSpec(runs.off, runs.on, started ? trace : [], theme), [runs, trace, started, theme]);
  const summary = useMemo(() => tm5hChartSummary(runs.off, runs.on), [runs]);
  const rampMs = (1000 * CC_ON_A) / CC_RAMP_A_PER_S;
  const flips = (b: readonly [number, number]) => tm5hOverLimit(b[1]) && !tm5hOverLimit(b[0]);
  const modelHot = useMemo(() => modelHottestDivertor(art), [art]);
  const measuredUnit = argmax(Array.from(SHARES_TRIM));
  const measuredHot = ids[measuredUnit % 5] ?? `D${(measuredUnit % 5) + 1}`;
  const modelHotId = ids[modelHot.trim] ?? `D${modelHot.trim + 1}`;
  return <section className="geo-tm5h" data-testid="tm5h-loop" aria-label="TM5h protected by the control loop (model layer)">
    <StatusLine now={now} started={started} ids={ids} />
    {started && <UnitTable now={now} />}
    <PlotlyChart data={spec.data} layout={spec.layout} ariaLabel={spec.ariaLabel} describedBy={summaryId} />
    <p className="geo-tm5h__note" id={summaryId} data-testid="tm5h-chart-summary">{summary}</p>
    <p className="geo-tm5h__note" data-testid="tm5h-loop-how">
      <b>The loop</b>: it forecasts where every unit's TM5h will settle with the control-coil current in force (the settled value of
      dT/dt = (T<sub>settled</sub> − T)/τ, τ = {TM5H_TAU_S} s). When the hottest forecast is at or over {LIMIT} it switches the control
      coils from 0 to {CC_ON_A} A (W7-X's n = 2 correction pattern), ramped at the coils' demonstrated slope, 2π × 5 Hz × 600 A ≈{' '}
      {formatNumber(CC_RAMP_A_PER_S / 1000, 1)} kA/s (Śleczka et al., EPS 2018), so in about {whole(rampMs)} ms. It switches them back only once the
      settled value without them is under the limit. Switching the loop off returns the control coils to 0 A; the trim coils stay at their
      per-discharge {TRIM_A} A. The main tiles follow with the model's own correction: "trim only" below {whole(CC_ON_A / 2)} A, "full" from it.
      With the loop off the hottest unit settles at {whole(n.settled.off)} °C; with the coils on at {whole(n.settled.on)} °C. The settled
      value, and so over or under, does not depend on τ; only the timing does.
    </p>
    <p className="geo-tm5h__note" data-testid="tm5h-loop-source">
      <b>Where the heat goes</b>: each of W7-X's ten units takes its measured share of the power, from the legend fits of Gao et al., Nucl.
      Fusion 66 (2026) 076015, Fig. 7, at the module centres: discharge 20240918.036 with the trim coils at their best (hottest unit 5u,{' '}
      {formatNumber(Math.max(...SHARES_TRIM), 3)} × the mean) and 20240918.051 with trim and control coils ({formatNumber(Math.max(...SHARES_TRIM_CC), 3)} ×).
      Read this way they give an Rstd of {formatNumber(n.rstd.trim, 3)} and {formatNumber(n.rstd.cc, 3)} against the printed{' '}
      {GAO_RSTD_PRINTED['20240918.036']} and {GAO_RSTD_PRINTED['20240918.051']}. Both discharges have the same trim-coil setting (−{TRIM_A} A at −18°, Gao Table 1); only the control coils differ,
      and the difference between them also includes shot-to-shot variation (Gao's global Rstd error bar ≈ {GAO_RSTD_ERROR}). They were measured at {GAO_ECRH_MW} MW of ECRH and are assumed to
      keep their pattern at {ECRH_HEATING_MW} MW; between 0 and {CC_ON_A} A they are interpolated linearly in the current (an assumption). The
      load per unit is the TM5h layer's (Naujoks et al. 2026, Fig. 5, 3.0 MW/m² per ~1 MW unit; {LIMIT} reached at 1 MW/m²); TM5h's warm-up
      τ = {TM5H_TAU_S} s reads Naujoks' "thermal equilibrium within about 3 min" as three time constants. Onset of {LIMIT}: {formatNumber(n.onsetMW.trim, 2)} MW
      with trim coils only, {formatNumber(n.onsetMW.cc, 2)} MW with the control coils; {ECRH_HEATING_MW} MW lies between.
    </p>
    <p className="geo-tm5h__note" data-testid="tm5h-loop-honesty">
      <b>What is assumed</b>: switching the correction on mid-discharge from a forecast is this project's proposal; on W7-X the correction is
      set once per discharge after phase scans (Gao et al. 2026). The 3.0 MW/m² load is printed to whole MW/m²: across{' '}
      {formatNumber(TM5H_EMC3_PEAK_RANGE_MW_M2[0], 1)}–{formatNumber(TM5H_EMC3_PEAK_RANGE_MW_M2[1], 1)} MW/m² the hottest unit settles at{' '}
      {whole(n.band.off[0])}–{whole(n.band.off[1])} °C with the loop off and {whole(n.band.on[0])}–{whole(n.band.on[1])} °C with it on
      {flips(n.band.off) || flips(n.band.on) ? ', so at the ends of that reading the verdict can flip' : ''}. Above about{' '}
      {formatNumber(n.onsetMW.cc, 1)} MW the coils alone do not keep TM5h under its limit (the W7-X today and Full heating choices show it, and
      Naujoks et al. 2026 report TM5h at its limit despite the coils; only heavy seeding relieved it). Gao's and Naujoks' numbers are for the
      standard configuration; this view's equilibrium is high-mirror (KJM).{' '}
      <span data-testid="tm5h-loop-pattern">The drawn coils carry I<sub>k</sub> = {CC_ON_A} A · cos(2φ<sub>k</sub> − {CC_PHASE_DEG}°) at the module
      centres, {CC_PATTERN.map((c, k) => `D${k + 1} ${whole(CC_ON_A * c)}`).join(' · ')} A ({CC_PATTERN_WORDS}).</span>{' '}
      <span data-testid="tm5h-loop-mismatch">The main tiles and the power panel use the model's own error field, which with trim coils only
      sends the most power to {modelHotId}; {modelHotId === measuredHot
        ? `the measured shares agree (hottest unit ${UNIT_IDS[measuredUnit]}, drawn on ${measuredHot}).`
        : `the measured shares put the hottest unit at ${UNIT_IDS[measuredUnit]}, drawn on ${measuredHot}: they differ, a stated mismatch (the model's error field is not fitted to these discharges).`}</span>{' '}
      <b>Time</b>: TM5h warms over minutes, so its clock runs {TIME_ACCEL}× faster than
      the plasma and the main tiles, which settle within seconds and run in model time; the plasma's start-up (about 2 s) is left out of
      TM5h's power. The heat streams on the 3D model follow the measured shares, as TM5h does.
    </p>
    <p className="geo-tm5h__note" data-testid="tm5h-loop-caveats">
      <b>TM5h layer's limits</b> (as in the other heating choices): the conversion to °C is a lower bound, since TM5h's capability is "less than"{' '}
      {formatNumber(TM5H_RATING_MW_M2, 0)} MW/m². The load's uncertainties pull both ways: EMC3-Lite's parameter set was chosen because it is
      conservative (the load may be high), while transport into the target-shadowed regions was higher than predicted and loads the start of
      TM5h more (it may be low).{tm5hOverLimit(n.settled.off) && ' Above the rating the line is extrapolated linearly: a temperature over the limit says how far over the load is, not exactly what the part would reach.'}{' '}
      The model's target closure is not applied to TM5h: it follows the convective power, since W7-X's TM5h overloads are attached-plasma
      results (a stated mismatch with the model's detachment).
    </p>
  </section>;
}
