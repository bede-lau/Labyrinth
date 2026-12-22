// D-059: W7-X's weak spot in the W7-X view, the middle target TM5h (Naujoks et al., Contrib. Plasma Phys. 2026, e70122).
// A renderer-only layer: each divertor's TM5h is loaded from its share of the model's convective power (middleTarget.ts).
// Live: each divertor's steady TM5h temperature at the power of the moment (the value it would reach if that power were
// sustained; no time constant is invented), said to be over the 650 °C limit only as "would overheat if sustained".
// Below it: the lever table at the scenario's mean power (computed, memoised per artifact and scenario), where the load
// comes from, the onset against Naujoks' "about 4–5 MW", what each lever does and what this layer cannot show.
import { useEffect, useMemo, useState } from 'react';
import { formatNumber } from '../../design';
import type { Simulation } from '../heatfield/sim';
import type { Correction, HeatfieldArtifact } from '../heatfield/types';
import type { HeatingScenarioId } from './heatedEdge';
import {
  CORRECTIONS, NAUJOKS_FRAD_CREEP, NAUJOKS_ONSET_ECRH_MW, TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_PEAK_RANGE_MW_M2, TM5H_EMC3_UNIT_MW, TM5H_LIMIT_C,
  TM5H_RATING_MW_M2, W7X_DIVERTOR_UNITS, middleTargetLevers, middleTargetResistance, middleTargetTemps, tm5hOverLimit,
  type MiddleTargetLevers,
} from './middleTarget';

export interface Tm5hReading {
  id: string;
  tempC: number;
}

const whole = (v: number) => formatNumber(v, 0);
const LIMIT = `${whole(TM5H_LIMIT_C)} °C`;
const range = (r: readonly [number, number], d: number) => `${formatNumber(r[0], d)}–${formatNumber(r[1], d)}`;

/**
 * The live region's words: state and divertor ids only, never a °C value (D-060). "D2 TM5h would overheat if this power
 * were sustained, over its 650 °C limit" (several: "D2 and D4 TM5h would overheat if this power were sustained, over their
 * 650 °C limit"). Hottest first; empty when every steady value is under the limit.
 */
export function tm5hOverLimitWords(readings: readonly Tm5hReading[]): string {
  const over = readings.filter((r) => tm5hOverLimit(r.tempC)).sort((a, b) => b.tempC - a.tempC);
  if (over.length === 0) return '';
  const lead = 'would overheat if this power were sustained';
  if (over.length === 1) return `${over[0]!.id} TM5h ${lead}, over its ${LIMIT} limit`;
  const names = over.map((r) => r.id);
  const list = names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
  return `${list} TM5h ${lead}, over their ${LIMIT} limit`;
}

/** The non-live readings: "D1 612 °C · D2 1365 °C · …" (every divertor, in order; the head says they are steady values). */
export function tm5hReadingWords(readings: readonly Tm5hReading[]): string {
  return readings.map((r) => `${r.id} ${whole(r.tempC)} °C`).join(' · ');
}

/** Each divertor's steady TM5h (°C) at the power of the moment: the convective powers of sim.edge() (coils, f and correction in force). */
export function readTm5h(sim: Simulation, ids?: readonly string[]): Tm5hReading[] {
  const shares = sim.edge().shares;
  let total = 0;
  for (const s of shares) total += s;
  if (!(total > 0)) return [];
  return Array.from(middleTargetTemps(shares, sim.model.params.Tcool), (tempC, k) => ({ id: ids?.[k] ?? 'D' + (k + 1), tempC }));
}

const CORRECTION_LABEL: Record<Correction, string> = { none: 'None', trim: 'Trim only', full: 'Full (trim + control)' };

function LiveLine({ sim, started, ids }: { sim: Simulation; started: boolean; ids?: readonly string[] }) {
  const [rows, setRows] = useState<Tm5hReading[] | null>(null);
  useEffect(() => {
    if (!started) {
      setRows(null);
      return;
    }
    // Re-render only when a printed number changes (the balance line's rule).
    let key: string | null = null;
    const update = () => {
      const next = readTm5h(sim, ids);
      const k = next.map((r) => r.id + whole(r.tempC)).join('|');
      if (k !== key) {
        key = k;
        setRows(next);
      }
    };
    update();
    const off = sim.subscribe(update);
    return () => {
      off();
      setRows(null);
    };
  }, [sim, started, ids]);
  const head = <><b>Middle tile TM5h</b>: W7-X's weak spot, a separate, less-cooled tile than the main targets (model layer, steady values at the current power)</>;
  if (!started || !rows) {
    return <p className="geo-balance-status lab-num" data-testid="tm5h-status" data-state="idle">
      {head}: <span data-testid="tm5h-state" role="status" aria-live="polite">shown once the plasma is started.</span></p>;
  }
  if (rows.length === 0) {
    return <p className="geo-balance-status lab-num" data-testid="tm5h-status" data-state="waiting">
      {head}: <span data-testid="tm5h-state" role="status" aria-live="polite">no heating has reached the edge yet.</span></p>;
  }
  const words = tm5hOverLimitWords(rows);
  // Over the limit is over the rated load: the linear response is extrapolated there.
  const extrapolated = rows.some((r) => r.tempC > TM5H_LIMIT_C);
  return <p className="geo-balance-status lab-num" data-testid="tm5h-status" data-state={words ? 'over' : 'within'} data-over-limit-steady={words !== ''}>
    {head} ·{' '}
    <span data-testid="tm5h-state" role="status" aria-live="polite">{words
      ? <span className="geo-balance-status__overheat" data-testid="tm5h-over-limit">{words}</span>
      : <span data-testid="tm5h-under">steady values under the {LIMIT} limit</span>}</span>:{' '}
    {/* D-060: the °C values change every tick, so they sit outside the live region (only state words and ids are announced). */}
    <span data-testid="tm5h-readings">{tm5hReadingWords(rows)}</span>
    {extrapolated && <span data-testid="tm5h-extrapolated"> (extrapolated above the rating)</span>}
  </p>;
}

/** The levers in words, from the computed table (branches on the computed values, never on the scenario). */
export function leverWords(l: MiddleTargetLevers, ids: readonly string[]): string {
  const h = l.hottest;
  const state = (t: number) => (tm5hOverLimit(t) ? 'over the limit' : 'under the limit');
  const id = (c: Correction) => ids[l.hottestAt[c][0]] ?? 'D' + (l.hottestAt[c][0] + 1);
  const trim = h.trim[0] > h.none[0]
    ? `Trim coils only move the hot spot from ${id('none')} to ${id('trim')} and raise it slightly, to ${whole(h.trim[0])} °C.`
    : `Trim coils only give ${whole(h.trim[0])} °C.`;
  const correction = h.full[0] < h.none[0]
    ? `Full correction evens out the divertors and lowers the hottest TM5h from ${whole(h.none[0])} to ${whole(h.full[0])} °C, ${state(h.full[0])}.`
    : `Full correction gives ${whole(h.full[0])} °C, ${state(h.full[0])}.`;
  const seeding = `Seeding at the ceiling (radiated fraction ${l.fRadMax}) alone gives ${whole(h.none[1])} °C, ${state(h.none[1])}.`;
  const [lo, hi] = l.fullSeededBand;
  const band = `${range(TM5H_EMC3_PEAK_RANGE_MW_M2, 1)} MW/m² gives ${whole(lo)}–${whole(hi)} °C`;
  const both = `Full correction with seeding at the ceiling gives ${whole(h.full[1])} °C`;
  let combo: string;
  if (tm5hOverLimit(hi) && !tm5hOverLimit(lo)) {
    combo = `${both}, ${tm5hOverLimit(h.full[1]) ? 'over' : 'under'} ${LIMIT} only within the input uncertainty (${band}): it reaches the limit's neighbourhood, not a margin.`;
  } else if (!tm5hOverLimit(hi)) {
    combo = `${both}, under the limit across the input uncertainty (${band}).`;
  } else {
    combo = `${both}, still over the limit across the input uncertainty (${band}).`;
  }
  return [correction, trim, seeding, combo].join(' ');
}

/** A power as the rest of the view prints a steady scenario: whole MW when it is whole (17 MW), else 0.1 MW (7.7 MW). */
const powerWords = (mw: number) => (formatNumber(mw, 1).endsWith('.0') ? formatNumber(mw, 0) : formatNumber(mw, 1));

export function MiddleTargetStatus({ sim, started, ids, art, scenario = 'today' }: { sim: Simulation; started: boolean; ids: readonly string[]; art: HeatfieldArtifact; scenario?: HeatingScenarioId }) {
  const l = useMemo(() => middleTargetLevers(art, scenario), [art, scenario]);
  const p = sim.model.params;
  const r5 = middleTargetResistance(p.Tcool);
  const mean = powerWords(l.meanMW);
  const f0 = <>f<sub>rad</sub> {l.fRad}</>;
  const f1 = <>f<sub>rad</sub> {l.fRadMax}</>;
  const anyAboveRating = CORRECTIONS.some((c) => l.hottest[c].some((t) => t > TM5H_LIMIT_C));
  return <section className="geo-tm5h" data-testid="middle-target" aria-label="TM5h, W7-X's middle target (model layer)">
    <LiveLine sim={sim} started={started} ids={ids} />
    <div className="hf-table-wrap" role="region" aria-label="Hottest TM5h for each lever" tabIndex={0}>
    <table className="geo-limits__table geo-tm5h__table lab-num" data-testid="tm5h-levers">
      <caption className="hf-loop__caption">Hottest TM5h (°C, steady) at this scenario's {mean} MW mean, every coil off (model layer)</caption>
      <thead><tr><th scope="col">Error-field correction</th><th scope="col">No seeding ({f0})</th><th scope="col">Seeding at the ceiling ({f1})</th></tr></thead>
      <tbody>{CORRECTIONS.map((c) => <tr key={c}><th scope="row">{CORRECTION_LABEL[c]}</th>
        {l.hottest[c].map((t, i) => <td key={i} data-testid={`tm5h-${c}-${i === 0 ? 'base' : 'seeded'}`} data-over={tm5hOverLimit(t)}>
          {whole(t)}{tm5hOverLimit(t) && <span className="geo-tm5h__over"> over {LIMIT}</span>}</td>)}</tr>)}
      </tbody>
    </table>
    </div>
    <p className="geo-tm5h__note" data-testid="tm5h-source">
      TM5h is W7-X's middle target, a baffle-like plate with limited cooling: its capability is less than {formatNumber(TM5H_RATING_MW_M2, 0)} MW/m², its
      limit {LIMIT}, and it is loaded to the limit in almost all plasma discharges (Naujoks et al., Contrib. Plasma Phys. 2026). Here it is a layer on
      the model: each divertor's TM5h is loaded as one of W7-X's {W7X_DIVERTOR_UNITS} divertor units carrying that divertor's share of the model's
      convective power (after radiation). The load scales the EMC3-Lite result of Naujoks' Fig. 5 ({formatNumber(TM5H_EMC3_PEAK_MW_M2, 1)} MW/m² on TM5h, printed
      to whole MW/m², for a unit whose listed modules sum to {formatNumber(TM5H_EMC3_UNIT_MW, 4)} MW) linearly with the unit's power. Fig. 5 is the
      standard configuration (EIM000+2520); this view's equilibrium is the high-mirror configuration (KJM), where Naujoks also finds TM5h loaded
      by the strike line's extension; the share is not recomputed for it. The temperature is steady: the {p.Tcool} °C coolant plus {whole(r5)} °C
      per MW/m² (the limit at the rated load). That conversion is a lower bound, since the capability is "less than"{' '}
      {formatNumber(TM5H_RATING_MW_M2, 0)} MW/m². The other uncertainties pull both ways: the {formatNumber(TM5H_EMC3_PEAK_MW_M2, 1)} MW/m² is read
      as {range(TM5H_EMC3_PEAK_RANGE_MW_M2, 1)} MW/m²; the EMC3-Lite parameter set was chosen because it is conservative (the figure may be high),
      while transport into the target-shadowed regions was higher than predicted and loads the start of TM5h more (it may be low).
      {anyAboveRating && ' Above the rating the line is extrapolated: a temperature far above the limit says how far over the load is, not what the part would reach.'}
    </p>
    <p className="geo-tm5h__note" data-testid="tm5h-onset">
      In this layer the hottest TM5h reaches the rated load at a P<sub>heat</sub> of {formatNumber(l.onsetMW.none, 1)} MW uncorrected,{' '}
      {formatNumber(l.onsetMW.trim, 1)} MW with trim coils only and {formatNumber(l.onsetMW.full, 1)} MW with full correction (the mean unit at{' '}
      {formatNumber(l.onsetMW.meanUnit, 1)} MW), without seeding ({f0}). Naujoks reports components at their limits at about {NAUJOKS_ONSET_ECRH_MW[0]}–{NAUJOKS_ONSET_ECRH_MW[1]} MW of ECRH. The
      model's P<sub>heat</sub> is the power crossing the last closed surface, not the ECRH power: a comparison, not a fit.
    </p>
    <p className="geo-tm5h__note" data-testid="tm5h-levers-text">
      At {mean} MW: {leverWords(l, ids)} Naujoks notes that above f<sub>rad</sub> ≈ {NAUJOKS_FRAD_CREEP} radiation starts to creep into the
      confined region; {l.fRadMax} is the model's seeding ceiling (the model's f, not W7-X's bolometric radiated fraction).
    </p>
    <p className="geo-tm5h__note" data-testid="tm5h-limits">
      What this layer cannot show: the AC sweep cannot move power off TM5h in this model, because TM5h depends only on each divertor's total
      convective power and the sweep moves the footprint without changing it (the artifact's share shift η is {p.shareShift}). The control loop acts
      on the {formatNumber(p.tileLimit, 0)} °C tiles and does not watch TM5h. The model's target closure (detached at W7-X today's power) is not
      used: W7-X's TM5h overloads are attached-plasma results, so here TM5h follows the convective power, a stated mismatch. On W7-X TM5h stayed
      affected despite considerable efforts with the control coils, trim coils and ECCD; only heavy impurity seeding considerably reduced the
      convective loads (Naujoks et al. 2026).
    </p>
  </section>;
}
