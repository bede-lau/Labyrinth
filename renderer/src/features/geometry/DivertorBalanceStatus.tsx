// D-057 point 4: the error-field demo brought forward (display only, no physics change). One status line beside the
// error-field correction control: once the plasma is started, the hottest and the coolest divertor of the view's model
// (share of the edge power, plate load, tile temperature), the relative standard deviation of the shares and the coil
// currents of the correction in force. The correction is a per-discharge DC setting on W7-X (Lazerson et al. 2018;
// Gao et al. 2026), switched here while the model runs for illustration; the control loop never actuates it.
import { useEffect, useState } from 'react';
import { formatNumber } from '../../design';
import type { Simulation } from '../heatfield/sim';
import type { Correction } from '../heatfield/types';
import { useCorrection } from './ErrorFieldControl';

/** GAO26 eq. 7 (as the build's relative_std): population standard deviation over the mean; NaN without power. */
export function relativeStd(values: ArrayLike<number>): number {
  const v = Array.from(values);
  if (v.length === 0) return Number.NaN;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  if (!(mean > 0)) return Number.NaN;
  return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) / mean;
}

/** The coil currents of a correction setting, in words, from the artifact's trimCurrent and controlCurrent (A). */
export function correctionCurrents(correction: Correction, trimCurrent: number, controlCurrent: number): string {
  const trim = `trim coils ${formatNumber(trimCurrent, 0)} A`;
  if (correction === 'none') return 'no correction: trim and control coils 0 A';
  if (correction === 'trim') return `${trim}, control coils 0 A`;
  return `${trim} + control coils ${formatNumber(controlCurrent, 0)} A (n = 2 pattern)`;
}

export interface DivertorReading {
  id: string;
  /** Share of the edge power (MW). */
  share: number;
  /** Plate load q_plate (MW/m²). */
  qPlate: number;
  /** Peak tile temperature (°C), the number the scene labels print. */
  tileC: number;
}

export interface Balance {
  hottest: DivertorReading;
  coolest: DivertorReading;
  rstd: number;
  /** Every divertor within the main-area rating (ratingMain) and below the tile limit (tileLimit). */
  withinRating: boolean;
}

/**
 * The hottest and coolest divertor by tile temperature (the first on a tie), the Rstd of the shares, and whether every
 * divertor is within its rating. Pure: the readings come from the simulation.
 */
export function divertorBalance(readings: readonly DivertorReading[], ratingMain: number, tileLimit: number): Balance {
  let hot = 0, cold = 0;
  readings.forEach((r, k) => {
    if (r.tileC > readings[hot]!.tileC) hot = k;
    if (r.tileC < readings[cold]!.tileC) cold = k;
  });
  return {
    hottest: readings[hot]!,
    coolest: readings[cold]!,
    rstd: relativeStd(readings.map((r) => r.share)),
    withinRating: readings.every((r) => r.qPlate <= ratingMain && r.tileC < tileLimit),
  };
}

/** Every divertor of the view's model now: share (MW), plate load (MW/m²), tile temperature (°C). */
export function readDivertors(sim: Simulation, ids?: readonly string[]): DivertorReading[] {
  const e = sim.edge();
  return Array.from(e.shares, (share, k) => ({
    id: ids?.[k] ?? 'D' + (k + 1),
    share,
    qPlate: e.qPlate[k]!,
    tileC: sim.peakTileC(k),
  }));
}

/**
 * The Rstd of the shares below which the sharing is called "near-even": between Gao et al. 2026's 0.067 (trim + control
 * coils) and 0.27 (trim coils at their best phase). A display threshold, stated, not a measured limit.
 */
export const NEAR_EVEN_RSTD = 0.1;

/** The heading of the balance line, from the computed balance (never from the correction setting). */
export function balanceHeading(b: Pick<Balance, 'rstd' | 'withinRating'>): string {
  if (!b.withinRating) return 'a divertor over its rating';
  return (b.rstd < NEAR_EVEN_RSTD ? 'Near-even' : 'Uneven') + ', within rating';
}

/** Hottest and coolest in words; one phrase when both print the same temperature (e.g. every tile still at the coolant). */
export function extremesWords(b: Pick<Balance, 'hottest' | 'coolest'>): { same: boolean; text: string } {
  const t = (r: DivertorReading) => r.tileC.toFixed(0);
  if (t(b.hottest) === t(b.coolest)) return { same: true, text: `all at ${t(b.hottest)}°C` };
  return { same: false, text: `hottest ${reading(b.hottest)} · coolest ${reading(b.coolest)}` };
}

const reading = (r: DivertorReading) =>
  `${r.id} ${formatNumber(r.share, 2)} MW · ${formatNumber(r.qPlate, 2)} MW/m² · ${r.tileC.toFixed(0)}°C`;

/**
 * D-058: the divertors whose tile is computed at or above the tile limit (the scene labels' `data-hot` rule), hottest
 * first. Over the main-area plate rating (q_plate > ratingMain) is a different thing and is not called overheating.
 */
export function overheating(readings: readonly DivertorReading[], tileLimit: number): DivertorReading[] {
  return readings.filter((r) => r.tileC >= tileLimit).sort((a, b) => b.tileC - a.tileC);
}

/** "D2 overheating: 1278 °C, over the 1200 °C tile limit" (several: "D2 and D4 overheating: D2 1278 °C, D4 1210 °C, …"). */
export function overheatingWords(over: readonly DivertorReading[], tileLimit: number): string {
  if (over.length === 0) return '';
  const limit = `over the ${formatNumber(tileLimit, 0)} °C tile limit`;
  if (over.length === 1) return `${over[0]!.id} overheating: ${over[0]!.tileC.toFixed(0)} °C, ${limit}`;
  const names = over.map((r) => r.id);
  const list = names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
  return `${list} overheating: ${over.map((r) => `${r.id} ${r.tileC.toFixed(0)} °C`).join(', ')}, ${limit}`;
}

/** The printed line, so the component re-renders only when a printed number changes. */
function printed(sim: Simulation, ids: readonly string[] | undefined) {
  const p = sim.model.params;
  const rows = readDivertors(sim, ids);
  const b = divertorBalance(rows, p.ratingMain, p.tileLimit);
  const hot = overheatingWords(overheating(rows, p.tileLimit), p.tileLimit);
  return { b, hot, key: [reading(b.hottest), reading(b.coolest), formatNumber(b.rstd, 2), b.withinRating, hot].join('|') };
}

/** `loopOwned` (D-061, W7-X ECRH scenario): the control loop switches the control coils, so the note says so. */
export function DivertorBalanceStatus({ sim, started, ids, loopOwned = false }: { sim: Simulation; started: boolean; ids?: readonly string[]; loopOwned?: boolean }) {
  const correction = useCorrection(sim);
  const { trimCurrent, controlCurrent } = sim.model.params;
  const [b, setB] = useState<Balance | null>(null);
  // D-058: which divertors are computed over the tile limit now, and whether any was earlier in this run (then the line
  // says, live, when every one is back under it).
  const [hot, setHot] = useState({ words: '', seen: false });
  useEffect(() => {
    if (!started) {
      setB(null); // a restart never shows the previous run's numbers
      setHot({ words: '', seen: false });
      return;
    }
    let key = '';
    let seen = false;
    const update = () => {
      const next = printed(sim, ids);
      if (next.key !== key) {
        key = next.key;
        seen = seen || next.hot !== '';
        setB(next.b);
        setHot({ words: next.hot, seen });
      }
    };
    update();
    const off = sim.subscribe(update);
    return () => {
      off();
      setB(null);
      setHot({ words: '', seen: false });
    };
  }, [sim, started, ids]);
  const coils = correctionCurrents(correction, trimCurrent, controlCurrent);
  const setting = loopOwned ? (
    <span className="geo-balance-status__note" data-testid="balance-setting">
      In this scenario the control loop switches the control coils on from its TM5h forecast (this project's proposal; on W7-X the
      error-field correction is a per-discharge DC setting, Lazerson et al. 2018; Gao et al. 2026).
    </span>
  ) : (
    <span className="geo-balance-status__note" data-testid="balance-setting">
      On W7-X the error-field correction is a per-discharge DC setting (Lazerson et al. 2018; Gao et al. 2026); it is switched
      here while the model runs, for illustration, not by the control loop.
    </span>
  );
  if (started && b && !Number.isFinite(b.rstd)) {
    // Just after Start no heating has reached the edge: every share is 0, so there is no hottest, coolest or Rstd yet.
    return (
      <p className="geo-balance-status lab-num" data-testid="divertor-balance-status" data-state="waiting" role="status" aria-live="polite">
        <b>Main targets</b>, divertor balance (model): no heating has reached the edge yet · correction: {coils}. {setting}
      </p>
    );
  }
  if (!started || !b) {
    return (
      <p className="geo-balance-status lab-num" data-testid="divertor-balance-status" data-state="idle" role="status" aria-live="polite">
        <b>Main targets</b>, divertor balance (model): shown once the plasma is started · correction: {coils}. {setting}
      </p>
    );
  }
  const head = balanceHeading(b);
  const ext = extremesWords(b);
  const limit = formatNumber(sim.model.params.tileLimit, 0);
  const rating = formatNumber(sim.model.params.ratingMain, 0);
  return (
    <p className="geo-balance-status lab-num" data-testid="divertor-balance-status" data-state={b.withinRating ? 'within' : 'over'}
      data-hottest={b.hottest.id} data-coolest={b.coolest.id} data-overheating={hot.words !== ''} role="status" aria-live="polite">
      <b>Main targets (rating {rating} MW/m², tile limit {limit} °C), divertor balance: {head}</b> (model) ·{' '}
      {hot.words
        ? <><span className="geo-balance-status__overheat" data-testid="balance-overheating">{hot.words}</span> ·{' '}</>
        : hot.seen && <><span data-testid="balance-under-limit">every divertor now under the {limit} °C tile limit</span> ·{' '}</>}
      {ext.same
        ? <span data-testid="balance-all">{ext.text}</span>
        : <>hottest <span data-testid="balance-hottest">{reading(b.hottest)}</span> · coolest{' '}
          <span data-testid="balance-coolest">{reading(b.coolest)}</span></>} · R<sub>std</sub> of the shares{' '}
      <span data-testid="balance-rstd">{formatNumber(b.rstd, 2)}</span> · correction: <span data-testid="balance-coils">{coils}</span>. {setting}
    </p>
  );
}
