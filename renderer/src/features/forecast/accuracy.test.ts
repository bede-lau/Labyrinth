// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { accuracy, againstWobble, percentErrors, resultSentence, significance, tCritical, tPValue } from './accuracy';
import { INITIAL, completeState, type ForecastArtifact, type ForecastStep } from './model';

const art: ForecastArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/forecast.json'), 'utf8'));

test('F5 Student t helpers match the table', () => {
  expect(tCritical(7)).toBeCloseTo(2.365, 3);
  expect(tPValue(2.365, 7)).toBeCloseTo(0.05, 3);
});

test('F5 percentage errors and their statistics come from the revealed window means only', () => {
  expect(accuracy(art.steps, INITIAL)).toBeNull();
  const all = completeState(art.steps.length);
  const p = percentErrors(art.steps, all).persistence[0]!;
  const s0 = art.steps[0]!;
  expect(p.abs).toBeCloseTo((100 * Math.abs(s0.persistence - s0.observed)) / s0.observed, 10);
  const acc = accuracy(art.steps, all)!;
  expect(acc.n).toBe(art.steps.length);
  const mape = (100 / acc.n) * art.steps.reduce((sum, st) => sum + Math.abs(st.persistence - st.observed) / st.observed, 0);
  expect(acc.forecasters.persistence.mape).toBeCloseTo(mape, 10);
  expect(acc.forecasters.persistence.ci![0]).toBeLessThan(mape);
  expect(significance(acc).length).toBeGreaterThan(2);
});

const step = ([observed, persistence, frozen]: [number, number, number], i: number): ForecastStep => ({
  window: [i * 50, i * 50 + 50], observed, persistence, frozen,
  absErrPersistence: Math.abs(persistence - observed), absErrFrozen: Math.abs(frozen - observed),
});
const scored = (rows: [number, number, number][]) => {
  const acc = accuracy(rows.map(step), completeState(rows.length))!;
  return { acc, text: resultSentence(acc), bullets: significance(acc).join(' ') };
};

test('D-066 the result sentence on the saved data', () => {
  expect(resultSentence(accuracy(art.steps, completeState(art.steps.length))!)).toBe(
    'Two simple guesses both miss by about 2%, no more than the signal’s own wobble. 8 tests are too few to pick a winner.',
  );
});

test('D-066 the result sentence changes when the data says otherwise', () => {
  // A steady signal: both guesses miss by more than its wobble, and "same as last" is clearly better.
  const apart = scored([[100, 105, 120], [101, 107, 122], [99, 104, 118], [100, 106, 121]]);
  expect(apart.acc.paired.p!).toBeLessThan(0.05);
  expect(apart.text).toMatch(/^Guessing “same as last” misses by about \d+%, “same as start” by about \d+%, more than the signal’s own wobble\. “Same as last” did better over these 4 tests\.$/);
  expect(scored([[100, 120, 105], [101, 122, 107], [99, 118, 104], [100, 121, 106]]).text).toContain('“Same as start” did better');
  // Only one of the two misses is above the wobble.
  const one = scored([[100, 100.2, 120], [102, 102.2, 80], [98, 98.2, 110], [100, 100.2, 70]]);
  expect(againstWobble(one.acc)).toBe('one-larger');
  expect(one.text).toContain('The larger miss is more than the signal’s own wobble.');
  // One test: nothing to compare with.
  expect(scored([[100, 102, 98]]).text).toBe('Two simple guesses both miss by about 2%. No winner can be named from 1 test.');
});

test('D-066 a miss slightly above the wobble is called larger in the sentence and in the bullets alike', () => {
  // Wobble 2.31%, misses 2.5%: the earlier 1.2x allowance called this "no larger".
  const near = scored([[98, 100.45, 95.55], [102, 104.55, 99.45], [98, 95.55, 100.45], [102, 99.45, 104.55]]);
  expect(near.acc.forecasters.persistence.mape / near.acc.variability!).toBeGreaterThan(1);
  expect(near.acc.forecasters.persistence.mape / near.acc.variability!).toBeLessThan(1.2);
  expect(near.text).toContain(', more than the signal’s own wobble');
  expect(near.bullets).toContain('less than either guess misses');
});
