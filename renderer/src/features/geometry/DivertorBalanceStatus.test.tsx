// D-057 point 4: the error-field demo brought forward (display only). The divertor balance status beside the error-field
// correction: idle before Start, then the hottest and coolest divertor (share MW, plate load MW/m², tile °C as the scene
// labels print it), the Rstd of the shares and the coil currents of the correction in force, read from the parameters.
import { act, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatNumber } from '../../design';
import { targetReading } from '../heatfield/HeatScene';
import type { HeatfieldArtifact } from '../heatfield/types';
import { DivertorBalanceStatus, NEAR_EVEN_RSTD, balanceHeading, correctionCurrents, divertorBalance, extremesWords, overheating, overheatingWords, readDivertors, relativeStd, type DivertorReading } from './DivertorBalanceStatus';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';

vi.setConfig({ testTimeout: 30_000 });

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const P = saved.model.parameters;
const IDS = art.diverters.items.map((d) => d.id);

test('D-057 Rstd is the population standard deviation over the mean (GAO26 eq. 7, as the build), undefined without power', () => {
  expect(relativeStd([1, 1, 1, 1])).toBe(0);
  expect(relativeStd([1, 3])).toBeCloseTo(0.5, 12);
  expect(relativeStd([2, 4, 6])).toBeCloseTo(Math.sqrt(8 / 3) / 4, 12);
  expect(relativeStd([0, 0, 0])).toBeNaN();
  expect(relativeStd([])).toBeNaN();
});

test('D-057 hottest and coolest are picked by tile temperature (the labels\' number), not by share; the first on a tie; rating from the parameters', () => {
  const r = (id: string, share: number, qPlate: number, tileC: number): DivertorReading => ({ id, share, qPlate, tileC });
  // D2 has the largest share but D3 the hottest tile: the pick follows the temperature.
  const rows = [r('D1', 1.0, 1.8, 150), r('D2', 1.4, 2.0, 160), r('D3', 1.2, 2.9, 230), r('D4', 0.9, 1.2, 90), r('D5', 0.5, 0.3, 90)];
  const b = divertorBalance(rows, P.ratingMain.value, P.tileLimit.value);
  expect(b.hottest.id).toBe('D3');
  expect(b.coolest.id).toBe('D4'); // tie with D5 at 90 °C: the first
  expect(b.rstd).toBeCloseTo(relativeStd(rows.map((x) => x.share)), 12);
  expect(b.withinRating).toBe(true);
  // Over the main-area rating or at the tile limit: not "within rating".
  expect(divertorBalance([r('D1', 1, P.ratingMain.value + 0.01, 100)], P.ratingMain.value, P.tileLimit.value).withinRating).toBe(false);
  expect(divertorBalance([r('D1', 1, 1, P.tileLimit.value)], P.ratingMain.value, P.tileLimit.value).withinRating).toBe(false);
});

test('D-057 the coil currents of each correction setting come from trimCurrent and controlCurrent: none 0 A, trim, trim + control', () => {
  const trim = P.trimCurrent.value, control = P.controlCurrent.value;
  expect(correctionCurrents('none', trim, control)).toBe('no correction: trim and control coils 0 A');
  expect(correctionCurrents('trim', trim, control)).toBe(`trim coils ${formatNumber(trim, 0)} A, control coils 0 A`);
  expect(correctionCurrents('full', trim, control)).toBe(`trim coils ${formatNumber(trim, 0)} A + control coils ${formatNumber(control, 0)} A (n = 2 pattern)`);
  // Not hard-coded: other currents print other numbers.
  expect(correctionCurrents('full', 120, 500)).toBe('trim coils 120 A + control coils 500 A (n = 2 pattern)');
});

test('D-057 balance status: an idle line before Start; no numbers, no warning', () => {
  const sim = startupSimulation(art);
  render(<DivertorBalanceStatus sim={sim} started={false} ids={IDS} />);
  const status = screen.getByTestId('divertor-balance-status');
  expect(status).toHaveAttribute('data-state', 'idle');
  expect(status).toHaveTextContent('Main targets, divertor balance (model): shown once the plasma is started');
  expect(status).toHaveTextContent(`correction: trim coils ${formatNumber(P.trimCurrent.value, 0)} A + control coils ${formatNumber(P.controlCurrent.value, 0)} A`);
  expect(status).not.toHaveTextContent(/hottest|coolest|MW\/m²|overheat/i);
  expect(status).toHaveTextContent('per-discharge DC setting');
});

test('D-057 balance status just after Start, before heating reaches the edge: waiting, no hottest/coolest, no Rstd', () => {
  const sim = startupSimulation(art);
  expect(Array.from(sim.edge().shares).reduce((a, b) => a + b, 0)).toBe(0); // cold start: no heating yet
  render(<DivertorBalanceStatus sim={sim} started ids={IDS} />);
  const status = screen.getByTestId('divertor-balance-status');
  expect(status).toHaveAttribute('data-state', 'waiting');
  expect(status).toHaveTextContent('Main targets, divertor balance (model): no heating has reached the edge yet');
  expect(status).not.toHaveTextContent(/hottest|coolest|Rstd|uneven|overheat/i);
  // Once the heating reaches the edge, the reading appears.
  act(() => sim.advance(Math.round(2 / sim.model.params.dt)));
  expect(status).toHaveAttribute('data-state', 'within');
  expect(status).toHaveTextContent(/hottest D\d .* coolest D\d /);
});

test('D-057 balance status once started: hottest and coolest model divertor (MW, MW/m², °C as the labels), Rstd and the coil currents of the setting in force', () => {
  const sim = startupSimulation(art);
  act(() => sim.setCorrection('none'));
  act(() => sim.advance(Math.round(10 / sim.model.params.dt)));
  render(<DivertorBalanceStatus sim={sim} started ids={IDS} />);
  const status = screen.getByTestId('divertor-balance-status');
  // Expected from the simulation itself, never from literals.
  const rows = readDivertors(sim, IDS);
  expect(rows).toHaveLength(sim.edge().shares.length);
  const temps = rows.map((r) => r.tileC);
  const hot = rows[temps.indexOf(Math.max(...temps))]!, cold = rows[temps.indexOf(Math.min(...temps))]!;
  expect(hot.id).not.toBe(cold.id);
  expect(status).toHaveAttribute('data-state', 'within');
  expect(status).toHaveAttribute('data-hottest', hot.id);
  expect(status).toHaveAttribute('data-coolest', cold.id);
  const words = (r: DivertorReading) => `${r.id} ${formatNumber(r.share, 2)} MW · ${formatNumber(r.qPlate, 2)} MW/m² · ${r.tileC.toFixed(0)}°C`;
  expect(screen.getByTestId('balance-hottest')).toHaveTextContent(words(hot));
  expect(screen.getByTestId('balance-coolest')).toHaveTextContent(words(cold));
  // The same °C the scene label of that divertor prints.
  const label = targetReading(hot.id, { temperatureC: hot.tileC, shareMW: hot.share });
  expect(label).toContain(`${hot.tileC.toFixed(0)}°C · ${hot.share.toFixed(2)} MW`);
  expect(screen.getByTestId('balance-rstd')).toHaveTextContent(formatNumber(relativeStd(rows.map((r) => r.share)), 2));
  expect(relativeStd(rows.map((r) => r.share))).toBeGreaterThan(0.1); // uncorrected: visibly uneven
  expect(status).toHaveTextContent('Uneven, within rating');
  // W3: the card names its part and that part's limit, so it never reads as a contradiction of the TM5h card.
  expect(status).toHaveTextContent(`Main targets (rating ${formatNumber(sim.model.params.ratingMain, 0)} MW/m², tile limit ${formatNumber(sim.model.params.tileLimit, 0)} °C), divertor balance: Uneven, within rating`);
  expect(status).toHaveTextContent('(model)');
  expect(screen.getByTestId('balance-coils')).toHaveTextContent('no correction: trim and control coils 0 A');
  expect(status).toHaveTextContent('On W7-X the error-field correction is a per-discharge DC setting');
  expect(status).toHaveTextContent('switched here while the model runs, for illustration, not by the control loop');
  expect(status).not.toHaveTextContent(/overheat/i);
  // Switching the setting updates the currents in force.
  act(() => sim.setCorrection('trim'));
  expect(screen.getByTestId('balance-coils')).toHaveTextContent(`trim coils ${formatNumber(P.trimCurrent.value, 0)} A, control coils 0 A`);
  act(() => sim.setCorrection('full'));
  act(() => sim.advance(1));
  expect(screen.getByTestId('balance-coils')).toHaveTextContent(
    `trim coils ${formatNumber(P.trimCurrent.value, 0)} A + control coils ${formatNumber(P.controlCurrent.value, 0)} A`);
  expect(status).toHaveTextContent('Near-even, within rating');
});

test('D-057 the scene label adds each divertor\'s share of the edge power (MW) beside its temperature, from the edge solution', () => {
  const sim = startupSimulation(art);
  act(() => sim.setCorrection('none'));
  act(() => sim.advance(Math.round(10 / sim.model.params.dt)));
  const shares = sim.edge().shares;
  IDS.forEach((id, k) => {
    const text = targetReading(id, { temperatureC: sim.peakTileC(k), shareMW: shares[k] });
    expect(text).toBe(`${id} ${sim.peakTileC(k).toFixed(0)}°C · ${shares[k]!.toFixed(2)} MW`);
  });
  // Every share is a finite, non-negative value of the model's edge solution.
  expect(Array.from(shares).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
});

test('D-057 the heading follows the computed Rstd of the shares (not the correction setting); over rating it says so without "Uneven"', () => {
  expect(balanceHeading({ rstd: 0.011, withinRating: true })).toBe('Near-even, within rating');
  expect(balanceHeading({ rstd: NEAR_EVEN_RSTD - 1e-9, withinRating: true })).toBe('Near-even, within rating');
  expect(balanceHeading({ rstd: NEAR_EVEN_RSTD, withinRating: true })).toBe('Uneven, within rating');
  expect(balanceHeading({ rstd: 0.54, withinRating: true })).toBe('Uneven, within rating');
  expect(balanceHeading({ rstd: 0.54, withinRating: false })).toBe('a divertor over its rating');
  expect(balanceHeading({ rstd: 0.01, withinRating: false })).not.toMatch(/uneven|near-even|overheat/i);
});

test('D-057 every tile at the same printed temperature: "all at X°C", never the same divertor named hottest and coolest', () => {
  const r = (id: string, tileC: number): DivertorReading => ({ id, share: 1, qPlate: 1, tileC });
  expect(extremesWords({ hottest: r('D1', 30.2), coolest: r('D1', 30.2) })).toEqual({ same: true, text: 'all at 30°C' });
  expect(extremesWords({ hottest: r('D2', 30.4), coolest: r('D1', 29.6) })).toEqual({ same: true, text: 'all at 30°C' });
  const two = extremesWords({ hottest: r('D2', 223), coolest: r('D5', 47) });
  expect(two.same).toBe(false);
  expect(two.text).toMatch(/^hottest D2 .* · coolest D5 /);
});

test('D-057 a restart never shows the previous run\'s numbers: Power off clears the balance, the next Start begins from waiting', () => {
  const sim = startupSimulation(art);
  act(() => sim.setCorrection('none'));
  act(() => sim.advance(Math.round(10 / sim.model.params.dt)));
  const view = render(<DivertorBalanceStatus sim={sim} started ids={IDS} />);
  const status = () => screen.getByTestId('divertor-balance-status');
  expect(status()).toHaveAttribute('data-state', 'within');
  // Power off: idle; the simulation goes back to its cold start.
  view.rerender(<DivertorBalanceStatus sim={sim} started={false} ids={IDS} />);
  expect(status()).toHaveAttribute('data-state', 'idle');
  act(() => sim.reset());
  // Restarted: the fresh run's state (no heating at the edge yet), not the old hottest/coolest, not even for one
  // committed render before the effect runs (every text the DOM held on the way is recorded).
  const seen: string[] = [];
  const mo = new MutationObserver(() => {});
  mo.observe(view.container, { subtree: true, childList: true, characterData: true, characterDataOldValue: true });
  view.rerender(<DivertorBalanceStatus sim={sim} started ids={IDS} />);
  for (const r of mo.takeRecords()) {
    if (r.oldValue) seen.push(r.oldValue);
    r.addedNodes.forEach((n) => seen.push(n.textContent ?? ''));
    r.removedNodes.forEach((n) => seen.push(n.textContent ?? ''));
  }
  mo.disconnect();
  expect(seen.join(' ')).not.toMatch(/hottest|coolest|within rating/);
  expect(status()).toHaveAttribute('data-state', 'waiting');
  expect(status()).not.toHaveTextContent(/hottest|coolest/);
});

test('G11 overheating is said only for a tile computed at or above the tile limit, naming the divertor and its temperature', () => {
  const r = (id: string, tileC: number, qPlate = 1): DivertorReading => ({ id, share: 1, qPlate, tileC });
  const limit = P.tileLimit.value;
  expect(overheating([r('D1', 800), r('D2', limit - 0.01), r('D3', 1100, P.ratingMain.value + 1)], limit)).toEqual([]);
  expect(overheatingWords([], limit)).toBe('');
  const one = overheating([r('D1', 798.5), r('D2', 1277.7), r('D3', 729.3)], limit);
  expect(overheatingWords(one, limit)).toBe(`D2 overheating: 1278 °C, over the ${limit} °C tile limit`);
  expect(overheating([r('D1', limit)], limit)).toHaveLength(1); // at the limit counts (the labels' data-hot rule)
  const two = overheating([r('D4', 1210), r('D2', 1277.7)], limit);
  expect(overheatingWords(two, limit)).toBe(`D2 and D4 overheating: D2 1278 °C, D4 1210 °C, over the ${limit} °C tile limit`);
});

test('G11 balance line under Full heating: uncorrected it names the divertor over the tile limit with its live temperature; full correction brings every divertor under and it says so live', () => {
  const sim = startupSimulation(art, 'full');
  const limit = sim.model.params.tileLimit;
  act(() => sim.setCorrection('none'));
  render(<DivertorBalanceStatus sim={sim} started ids={IDS} />);
  const status = screen.getByTestId('divertor-balance-status');
  // Before any tile reaches the limit: no overheating words.
  act(() => sim.advance(Math.round(2 / sim.model.params.dt)));
  expect(status).not.toHaveTextContent(/overheat/i);
  expect(status).toHaveAttribute('data-overheating', 'false');
  act(() => sim.advance(Math.round(8 / sim.model.params.dt)));
  const rows = readDivertors(sim, IDS);
  const over = rows.filter((x) => x.tileC >= limit);
  expect(over.map((x) => x.id)).toEqual(['D2']); // computed, not assumed
  expect(status).toHaveAttribute('data-overheating', 'true');
  expect(status).toHaveAttribute('data-state', 'over');
  expect(screen.getByTestId('balance-overheating')).toHaveTextContent(
    `D2 overheating: ${over[0]!.tileC.toFixed(0)} °C, over the ${limit} °C tile limit`);
  // Full correction: the tiles cool below the limit, and the line says so, live.
  act(() => sim.setCorrection('full'));
  act(() => sim.advance(Math.round(6 / sim.model.params.dt)));
  expect(readDivertors(sim, IDS).every((x) => x.tileC < limit)).toBe(true);
  expect(status).not.toHaveTextContent(/overheat/i);
  expect(screen.getByTestId('balance-under-limit')).toHaveTextContent(`every divertor now under the ${limit} °C tile limit`);
  expect(status).toHaveTextContent('Near-even, within rating');
});
