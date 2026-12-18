// Version 14 (D-056): W7-X's PREDICTED toroidal-current shift of the strike line toward the end tiles and the DC control
// coils that move it back, in the W7-X Model view. D-057: the end tile (zone id "edge") is rated 5 MW/m² (Boscary et al.
// §3: the top surface of the last tile), not the 2 MW/m² of the side facing the pumping gap, so at W7-X power no zone is
// over its rating; the warning is shown only when a zone is computed over it. The live panel reads the browser's event (Simulation.event: the TS port of event.py, on the
// event's own clock, time in the pulse from the window start); the notes show the build's event report as a build result
// (not this run), its fixtures claimed vs computed, its band corners (including the two where the loop fails) and its
// limitations. Pass/fail is heat flux against rating per zone, not a temperature.
import { useEffect, useId, useState } from 'react';
import { FixtureCheck, Icon, StatusPill, formatNumber } from '../../design';
import { ZONES, type EventSample } from '../heatfield/event';
import type { EventSim, Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import { detachmentClaimLabel, detachmentFixtureRows } from './PowerFlow';
import { COIL_OFF_KA } from './divertorTargets';

/** Short names and claim labels of the event fixtures (the artifact's descriptions are long and stay in the note). */
const EVENT_FIXTURE_WORDS: Record<string, { label: string; claimed: string }> = {
  'holbe-lore-edge-overload': { label: 'End tile, coils off: overloaded at 22–32 kA, acceptable at 43 kA', claimed: 'Claimed (Hölbe et al. 2016; Lore et al. 2019)' },
  'lore-shift-5kA': { label: 'Strike-line shift for 5 kA of toroidal current (cm; a consistency check)', claimed: 'Claimed (Lore et al. 2019)' },
  'lore-shift-transform': { label: 'Strike-line shift for 13.5 kA (cm; a consistency check)', claimed: 'Claimed (Lore et al. 2019)' },
  'sleczka-peak-to-peak': { label: 'Strike-line movement for ±600 A, peak to peak (cm; a consistency check)', claimed: 'Claimed (Śleczka et al. 2018)' },
};

/** Words every surface of the event carries. */
export const PREDICTED_WORDS = 'a predicted W7-X scenario, never measured as an event';

/** The printed numbers of a sample: re-render only when one of them changes. */
const printedKey = (x: EventSample, loop: boolean) =>
  [loop, x.t.toFixed(1), x.itor.toFixed(1), ...x.icc.map((v) => v.toFixed(3)), ...x.loads.flat().map((v) => v.toFixed(2)), ...x.gap.map((v) => v.toFixed(2))].join('|');

function useEventSample(ev: EventSim) {
  const [now, setNow] = useState(() => ({ x: ev.sample, loop: ev.loop, ended: ev.ended, preRamped: ev.preRamped, started: ev.started }));
  useEffect(() => {
    let key = '';
    const update = () => {
      const k = printedKey(ev.sample, ev.loop) + ev.ended + ev.preRamped + ev.started;
      if (k !== key) {
        key = k;
        setNow({ x: ev.sample, loop: ev.loop, ended: ev.ended, preRamped: ev.preRamped, started: ev.started });
      }
    };
    update();
    return ev.subscribe(update);
  }, [ev]);
  return now;
}

/**
 * D-057: the rating an earlier version (D-056) wrongly compared the end-tile load with: the side of the end tile facing
 * the pumping gap, designed for 2 MW/m² and loaded mainly by radiation and neutrals, not by the strike line (Boscary et
 * al., "Power load limits of the W7-X target elements", §3). Historical, for the sentence that says why the warning went;
 * not a model parameter and never used for pass/fail.
 */
export const GAP_SIDE_RATING_MW = 2;

/**
 * One line beside the Control loop switch: whether the event's end tiles are over their rating now, the highest
 * load/rating and the control-coil current in force, so switching the loop shows its effect where the switch is.
 * Computed in this browser from the model (the same sample as the table below), not live data. The warning (icon,
 * data-over) appears only when a zone is computed over its rating (load/rating > 1).
 */
/**
 * `runHeatingMW`: set when the view's heating differs from the event's (D-058, Full heating): the line then says plainly
 * that the event is computed at the artifact's P_heat on its four divertors, not at the run's heating.
 */
export function EdgeTileStatus({ sim, runHeatingMW, otherCoils = false }: { sim: Simulation; runHeatingMW?: number; otherCoils?: boolean }) {
  if (!sim.event) return null;
  return <EdgeTileStatusLine ev={sim.event} runHeatingMW={runHeatingMW} otherCoils={otherCoils} />;
}

function EventHeatingNote({ ev, runHeatingMW }: { ev: EventSim; runHeatingMW?: number }) {
  if (runHeatingMW === undefined) return null;
  return <><b data-testid="edge-tile-heating-note">Computed at the artifact's {formatNumber(ev.p.Pheat, 0)} MW on four divertors, not at
    this run's {formatNumber(runHeatingMW, 1).endsWith('.0') ? formatNumber(runHeatingMW, 0) : formatNumber(runHeatingMW, 1)} MW:</b>{' '}</>;
}

/** Divertor names (D1…) whose zone `z` is over its rating (load/rating > 1). */
const overIn = (ratio: [number, number, number][], z: number) =>
  ratio.map((r, k) => (r[z]! > 1 ? 'D' + (k + 1) : null)).filter((v): v is string => v !== null);

/**
 * `otherCoils` (D-061, W7-X ECRH scenario): another loop drives the control coils, so the event's current is named as the
 * end-tile event's DC current, never read as "control coils off".
 */
function EdgeTileStatusLine({ ev, runHeatingMW, otherCoils = false }: { ev: EventSim; runHeatingMW?: number; otherCoils?: boolean }) {
  const { x, loop, started } = useEventSample(ev);
  if (!started) {
    return (
      <p className="geo-event-status lab-num" data-testid="edge-tile-status" data-over="idle" role="status" aria-live="polite">
        <EventHeatingNote ev={ev} runHeatingMW={runHeatingMW} />End tiles (model, {PREDICTED_WORDS}): shown once the plasma is started · loop {loop ? 'on' : 'off'}
      </p>
    );
  }
  // One rule with the 3D labels and the drawn end tile: the end tile (zone 0). Other zones over rating are named apart.
  const end = x.ratio.map((r) => r[0]!);
  const over = overIn(x.ratio, 0);
  const others = ZONES.slice(1).flatMap((z, i) => overIn(x.ratio, i + 1).map((d) => d + ' ' + z.label));
  const strongest = x.icc.reduce((best, v, k) => (Math.abs(v) > Math.abs(x.icc[best]!) ? k : best), 0);
  const icc = x.icc[strongest]!;
  const rating = ev.p[ZONES[0].rating];
  const highest = <>highest {formatNumber(Math.max(...end), 2)}× of {formatNumber(rating, 0)} MW/m²</>;
  return (
    <p className="geo-event-status lab-num" data-testid="edge-tile-status" data-over={over.length + others.length > 0} role="status" aria-live="polite">
      {over.length + others.length > 0 && <><Icon name="alert" size={14} />{' '}</>}
      <EventHeatingNote ev={ev} runHeatingMW={runHeatingMW} />
      {over.length > 0
        ? <><b>End tiles over their heat-flux rating: {over.join(', ')}</b> · {highest}</>
        : <><b>End tiles within their heat-flux rating at W7-X power</b> ({highest}).{' '}
          {rating !== GAP_SIDE_RATING_MW && <span data-testid="edge-tile-rating-history">An earlier version compared this load with the {formatNumber(GAP_SIDE_RATING_MW, 0)} MW/m² of
          the side tile facing the pumping gap, which takes radiation, not the strike line (Boscary et al.).</span>}</>}
      {others.length > 0 && <> · also over rating: {others.join(', ')}</>} · {otherCoils ? "end-tile event's correction current" : 'control coils'}{' '}
      {Math.abs(icc) < 1e-3 ? (otherCoils ? '0 kA (idle in the event)' : 'off (0 kA)') : <>{formatNumber(icc, 2)} kA (D{strongest + 1})</>} · {otherCoils ? 'end-tile loop' : 'loop'} {loop ? 'on' : 'off'}
      {' '}<span>(model · heat flux, not temperature · t = {formatNumber(x.t, 1)} s, I<sub>tor</sub> = {formatNumber(x.itor, 1)} kA · {PREDICTED_WORDS})</span>
    </p>
  );
}

/** The live event: time in the pulse, I_tor, and per divertor each zone's heat flux against its rating, the gap fraction and I_cc. */
export function EdgeTileEvent({ sim, art }: { sim: Simulation; art: HeatfieldArtifact }) {
  if (!sim.event) return null;
  return <EdgeTileEventPanel ev={sim.event} art={art} />;
}

function EdgeTileEventPanel({ ev, art }: { ev: EventSim; art: HeatfieldArtifact }) {
  const { x, loop, ended, preRamped } = useEventSample(ev);
  const p = ev.p;
  const ratings = ZONES.map((z) => p[z.rating]);
  const over = x.ratio.some((r) => r.some((v) => v > 1));
  const entry = art.model.event.midpoint.entryWithoutPreramp;
  const captionId = useId();
  return (
    <figure className="geo-limits" aria-labelledby="geo-event-title" data-testid="edge-tile-event" data-over={over}>
      <figcaption id="geo-event-title">
        End tiles under a rising toroidal current <span>model · MW/m², kA · {PREDICTED_WORDS}</span>
      </figcaption>
      <p className="geo-limits__note" data-testid="event-clock">
        <span className="lab-num">t = {formatNumber(x.t, 1)} s in the pulse</span> ·{' '}
        {/* Computed in this browser from the model on the event's own clock: not the build's run, not live data. */}
        <span className="lab-num">I<sub>tor</sub> = {formatNumber(x.itor, 1)} kA</span> (prescribed: I<sub>∞</sub>(1 − e<sup>−t/τ</sup>),
        I<sub>∞</sub> = {formatNumber(p.currentInf, 0)} kA, τ = {formatNumber(p.currentTau, 0)} s; Geiger et al. 2010) · loop{' '}
        {loop ? 'on' : 'off'}
        {ended && <> · the modelled window ended at {formatNumber(ev.window.tEnd, 0)} s (5τ); the state is held</>}
      </p>
      <p className="geo-limits__note" data-testid="event-preramp">
        The view starts at the window start, t₀ = {formatNumber(ev.window.t0, 1)} s, where I<sub>tor</sub> reaches{' '}
        {formatNumber(p.currentWindowStart, 0)} kA: below it the configuration is limited, not diverted, and is not modelled. The build's
        loop runs from the pulse start and pre-sets I<sub>cc</sub> before t₀, in that limited phase the model does not cover. Here, with the
        Control loop switched on before you start the plasma, the same policy is run in your browser from the pulse start; switched on
        later, the loop acts from then, from I<sub>cc</sub> = 0, ramp-limited, so the end-tile load follows the coil's ramp (build result ·
        not this run: switched on only at t₀, {formatNumber(entry.timeOverRating, 1)} s over a rating, peak {formatNumber(entry.maxLoadRatio, 3)} of
        it).
        The event's P<sub>heat</sub> = {formatNumber(p.Pheat, 0)} MW and four
        divertors are the scenario's (Geiger et al. 2010), not the heating of the 3D view.
      </p>
      {/* Latched on the I_cc the pre-ramp set at t_0, not on the current I_cc (the loop may act later). */}
      {preRamped && (ev.presetAtStart.some((v) => Math.abs(v) >= COIL_OFF_KA) ? (
        <p className="geo-limits__note" data-testid="event-preramped">
          The loop has pre-set the coils during the limited phase before 22 kA, which the model does not cover
          (D-056).
        </p>
      ) : (
        <p className="geo-limits__note" data-testid="event-preramp-idle">
          The loop ran from the pulse start through the limited phase before 22 kA (not modelled) and set no coil current:
          no zone's forecast neared its rating.
        </p>
      ))}
      <p className="geo-limits__note" id={captionId}>
        Peak heat flux of each zone against its rating (Boscary et al.): end tile {formatNumber(ratings[0]!, 0)} MW/m² (the top
        surface of the last tile, where the strike line lands; the element ends were qualified to {formatNumber(p.qualificationEdge, 0)} MW/m²,
        Hölbe et al., {p.qualificationEdge < ratings[0]! ? 'below' : p.qualificationEdge > ratings[0]! ? 'above' : 'equal to'} the design
        value: shown beside it, not resolved, not used for pass/fail),
        top-end tile {formatNumber(ratings[1]!, 0)} MW/m², main area {formatNumber(ratings[2]!, 0)} MW/m²; the fraction of the
        divertor's power entering the pumping gap; the DC control-coil current against its ±{formatNumber(p.coilCurrentMax, 1)} kA cap.
      </p>
      <div className="hf-table-wrap" role="region" aria-label="End-tile heat flux against rating, per divertor" aria-describedby={captionId} tabIndex={0}>
        <table className="geo-limits__table lab-num">
          <thead>
            <tr>
              <th scope="col">Divertor</th>
              <th scope="col">End tile (MW/m²)</th>
              <th scope="col">Top end (MW/m²)</th>
              <th scope="col">Main area (MW/m²)</th>
              <th scope="col">Highest load/rating</th>
              <th scope="col">Gap fraction</th>
              <th scope="col">I<sub>cc</sub> (kA)</th>
            </tr>
          </thead>
          <tbody>
            {x.loads.map((l, k) => {
              const worst = Math.max(...x.ratio[k]!);
              const rowOver = worst > 1;
              return (
                <tr key={k} data-testid={'event-row-' + k} data-over={rowOver}>
                  <th scope="row">D{k + 1}</th>
                  {l.map((v, z) => (
                    <td key={z}>
                      {formatNumber(v, 2)} / {formatNumber(ratings[z]!, 0)}
                      {z === 0 && <> <small>(qual. {formatNumber(p.qualificationEdge, 0)})</small></>}
                    </td>
                  ))}
                  <td>
                    {formatNumber(worst, 3)}
                    {rowOver && <span className="geo-outside" data-testid={'event-over-' + k}> <Icon name="alert" size={12} /> over its rating</span>}
                  </td>
                  <td>{formatNumber(x.gap[k]!, 2)}</td>
                  <td>{formatNumber(x.icc[k]!, 3)} / ±{formatNumber(p.coilCurrentMax, 1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/**
 * The drawn control coils and what they stand for. W7-X has ten control coils, one behind each divertor unit; the model
 * has four divertors, each with one schematic coil, dim at 0 and lit from half brightness with any current (coilGlow).
 */
export function ControlCoilsNote({ art }: { art: HeatfieldArtifact }) {
  const p = art.model.parameters;
  const kcc = p.coilShift.value;
  return (
    <p className="geo-limits__note" data-testid="control-coils-note">
      Control coils (drawn schematically: a saddle loop about 1 m wide behind each target, an estimate from the coil size; dim at 0,
      lit at half brightness with any current and brighter with |I<sub>cc</sub>| up to full at the {formatNumber(p.coilCurrentMax.value, 1)} kA
      cap, display only). Once the plasma is started, the extra tile drawn at one end of D1–D4 is the event's end tile (schematic:
      which end faces the pumping gap is not modelled), coloured by its heat flux against its {formatNumber(p.ratingEdge.value, 0)} MW/m²
      rating, not by temperature (dim to warm within it; the warning colour only near or over it); the D1–D4 labels give the same
      end-tile flux against rating ("end …×") after the whole-target temperature (°C, the other model's) and the divertor's share of the
      edge power (MW). The event runs on the artifact's four divertors; its I<sub>cc</sub> is drawn at the view's D1–D4.
      W7-X has ten control coils, one behind each of
      its ten divertor units; the event models four divertors, one coil each (a fifth drawn target has none). Each carries a DC current up to
      ±{formatNumber(p.coilCurrentMax.value, 1)} kA (Śleczka et al., EPS 2018). At 600 A they moved the strike line on the vertical target by{' '}
      {formatNumber(100 * kcc * 0.6, 0)} cm (Śleczka et al. 2018), so the model takes {formatNumber(100 * kcc, 1)} cm/kA, linear and
      extrapolated to the cap (an estimate). Negative current shrinks the island and moves the strike line away from the pumping gap and the
      end tile, on the vertical target (Śleczka 2018); assumed for the horizontal target, see limitations.
    </p>
  );
}

const names = (ks: number[]) => (ks.length ? ks.map((k) => 'D' + (k + 1)).join(ks.length === 2 ? ' and ' : ', ') : 'no divertor');

/**
 * The build's midpoint result in words, every conclusion derived from the artifact (which divertors and zones are over,
 * from when, the 43 kA end state, the loop's result, the cap and seeding, the gap), never written as literal text.
 */
export function buildSummary(art: HeatfieldArtifact): string {
  const ev = art.model.event;
  const p = art.model.parameters;
  const mid = ev.midpoint, off = mid.coilsOff, lp = mid.loop;
  const t0 = ev.scenario.t0;
  const at = (t: number) => (Math.abs(t - t0) < ev.scenario.step / 2 ? 't₀' : `${formatNumber(t, 1)} s`);
  const zoneWords: Record<string, string> = { edge: 'end tile', topEnd: 'top-end tile', main: 'main area' };
  const spans = off.overRating.flatMap((o, k) => (Object.entries(o) as [string, (typeof o)['edge']][])
    .flatMap(([z, sp]) => (sp ? [{ k, z, sp }] : [])));
  const overDivs = [...new Set(spans.map((x) => x.k))];
  const peak = Math.max(...off.maxLoadRatio.map((z) => Math.max(z.edge, z.topEnd, z.main)));
  const offWords = spans.length
    ? `At the band's midpoint, every coil off, ${names(overDivs)} ${overDivs.length === 1 ? 'is' : 'are'} over a rating (peak ${formatNumber(peak, 3)} of it): `
      + spans.map(({ k, z, sp }) => `D${k + 1} ${zoneWords[z]} from ${at(sp!.firstT)} to ${formatNumber(sp!.lastT, 1)} s`).join('; ') + '.'
    : `At the band's midpoint, every coil off, no zone is over its rating (peak ${formatNumber(peak, 3)}).`;
  const end = Math.max(...off.end43.loadRatio.map((z) => Math.max(z.edge, z.topEnd, z.main)));
  const endWords = off.end43.overRating
    ? ` At 43 kA (steady) a zone is still over its rating (${formatNumber(end, 3)}).`
    : ` At 43 kA (steady) every zone is within rating, at ${formatNumber(end, 3)} of it${end > p.loopMargin.value ? ' (marginal)' : ''}.`;
  const gapOff = ` At t₀ ${formatNumber(off.gapFraction.atStart, 2)} of each divertor's power enters the pumping gap.`;
  const acting = lp.perDivertor.flatMap((d, k) => (d.iccMin < 0 ? [k] : []));
  const idle = lp.perDivertor.flatMap((d, k) => (d.iccMin < 0 ? [] : [k]));
  const loopWords = lp.withinRating
    ? ` With the loop every zone of the target element stays within its rating, at most ${formatNumber(lp.maxLoadRatio, 3)} of it (the pumping gap is not `
      + `modelled as a load${idle.length ? `; at t₀ ${names(idle)} still send ${formatNumber(lp.gapFraction.atStart, 2)} of their power into it` : ''}).`
    : ` With the loop some zone goes over its rating for ${formatNumber(lp.timeOverRating, 1)} s (max ${formatNumber(lp.maxLoadRatio, 3)}).`;
  const icc = acting.length
    ? ` I_cc ${acting.map((k) => `${formatNumber(lp.perDivertor[k]!.iccMin, 3)} kA at D${k + 1}`).join(' and ')}`
      + `${acting.some((k) => lp.perDivertor[k]!.iccAtStart < 0) ? ', set before t₀' : ''}; `
    : ' No coil current is needed; ';
  const cap = lp.timeAtCap > 0 ? `at the ${formatNumber(p.coilCurrentMax.value, 1)} kA cap for ${formatNumber(lp.timeAtCap, 1)} s` : 'never at the cap';
  const seed = lp.seedingUsed ? `seeding used for ${formatNumber(lp.timeSeeded, 1)} s` : 'seeding not used';
  const entry = ` Switched on only at t₀: ${formatNumber(mid.entryWithoutPreramp.timeOverRating, 1)} s over (peak ${formatNumber(mid.entryWithoutPreramp.maxLoadRatio, 3)}).`;
  return offWords + endWords + gapOff + loopWords + icc + cap + '; ' + seed + '.' + entry;
}

/** The statements D-056 requires the view to make, the band corners, the fixtures and the limitations. */
export function EventNotes({ art }: { art: HeatfieldArtifact }) {
  const ev = art.model.event;
  const failing = ev.corners.filter((c) => !c.loopWithinRating);
  const rows = detachmentFixtureRows(ev.fixtures);
  return (
    <section className="geo-limits geo-limits--build" aria-labelledby="geo-event-notes-title" data-testid="event-notes">
      <h3 id="geo-event-notes-title">
        The end-tile event <span>build result · not this run</span> <StatusPill status="model">Model · predicted</StatusPill>
      </h3>
      <ul className="geo-limits__sources" data-testid="event-statements">
        <li data-testid="statement-predicted">This is {PREDICTED_WORDS}: the toroidal current is prescribed (Geiger et al. 2010), and the
          strike line's shift, the zone loads against their ratings and the coils' answer are computed by this model, not observed.</li>
        <li data-testid="statement-naujoks">W7-X's measured overloads (OP2, 4–5 MW: the middle divertor, the first finger of TM7h, the baffles)
          were not fixed by the control coils, the trim coils or ECCD; only heavy impurity seeding reduced them (Naujoks et al. 2026).</li>
        <li data-testid="statement-baffles">Moving the strike line with negative I<sub>cc</sub> raises the load on the baffles (simulated 0.6 →
          1.5 MW/m² for +1 → −1 kA, both above the 0.5 MW/m² rating; high-mirror configuration, Gao et al. 2023; the model is the standard
          configuration). The model has no baffles, so it cannot show this.</li>
        <li data-testid="statement-corners">{failing.length === 0
          ? <>Across the sourced band the loop holds: at all {ev.corners.length} corners every zone stays within its rating.</>
          : <>The loop does not hold everywhere in the sourced band: at {failing.length} of {ev.corners.length} corners it fails.</>}{' '}
          {failing.map((c, i) => (
            <span key={i} data-testid="failing-corner">
              s<sub>43</sub> {formatNumber(100 * c.band.s43, 0)} cm, k<sub>I</sub> {formatNumber(100 * c.band.kI, 2)} cm/kA, k<sub>cc</sub>{' '}
              {formatNumber(100 * c.band.kcc, 1)} cm/kA: {formatNumber(c.loopTimeOverRating, 1)} s over the rating (peak{' '}
              {formatNumber(c.loopMaxLoadRatio, 3)}).{' '}
              {c.failureReason && <span data-testid="failure-reason">Why: {c.failureReason}.{' '}</span>}
            </span>
          ))}
        </li>
      </ul>
      <p className="geo-limits__note" data-testid="event-build-summary">{buildSummary(art)}</p>
      <div className="hf-table-wrap" role="region" aria-label="Band corners (build result)" tabIndex={0}>
        <table className="geo-limits__table lab-num" data-testid="event-corners">
          <caption className="hf-loop__caption">The 8 corners of the sourced band (reported, not required)</caption>
          <thead>
            <tr>
              <th scope="col">s<sub>43</sub> (cm)</th>
              <th scope="col">k<sub>I</sub> (cm/kA)</th>
              <th scope="col">k<sub>cc</sub> (cm/kA)</th>
              <th scope="col">Coils off over?</th>
              <th scope="col">Loop max load/rating</th>
              <th scope="col">I<sub>cc</sub> min (kA)</th>
              <th scope="col">Loop holds?</th>
            </tr>
          </thead>
          <tbody>
            {ev.corners.map((c, i) => (
              <tr key={i} data-testid={'corner-' + i} data-loop-within={c.loopWithinRating}>
                <td>{formatNumber(100 * c.band.s43, 0)}</td>
                <td>{formatNumber(100 * c.band.kI, 2)}</td>
                <td>{formatNumber(100 * c.band.kcc, 1)}</td>
                <td>{c.coilsOffOverRating ? 'yes' : 'no'}</td>
                <td>{formatNumber(c.loopMaxLoadRatio, 3)}</td>
                <td>{formatNumber(c.iccMin, 3)}</td>
                <td>{c.loopWithinRating ? 'yes' : <span className="geo-outside"><Icon name="alert" size={12} /> no: {formatNumber(c.loopTimeOverRating, 1)} s over</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Event fixtures <span>build result · claimed vs model</span></h3>
      <div className="geo-flow__fixture-list" role="group" aria-label="Event fixtures (build result)" data-testid="event-fixtures">
        {ev.fixtures.map((f, i) => {
          const row = rows[i];
          const words = EVENT_FIXTURE_WORDS[f.id];
          return row ? (
            <FixtureCheck key={f.id} fixture={{ ...row, label: words?.label ?? row.label }} unit={f.comparison === 'state' ? undefined : 'cm'}
              claimedLabel={words?.claimed ?? detachmentClaimLabel(f)} />
          ) : null;
        })}
      </div>
      <h3>Limitations <span>from the build</span></h3>
      <ul className="geo-limits__sources" data-testid="event-limitations">
        {ev.limitations.map((l) => <li key={l.id} data-testid={'limitation-' + l.id}>{l.text}</li>)}
      </ul>
    </section>
  );
}
