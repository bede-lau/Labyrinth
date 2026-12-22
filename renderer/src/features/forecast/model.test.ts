// @vitest-environment node
// F7 (D-026): the pure parts of the predicted vs actual chart.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  INITIAL,
  advance,
  completeState,
  nextAction,
  plottedWindows,
  type ForecastArtifact,
  type ReplayState,
} from './model';

const ARTIFACT: ForecastArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/forecast.json'), 'utf8'));

test('F7 plottedWindows: Predicted only after Predict, Actual only after Reveal, for the selected forecaster', () => {
  const steps = ARTIFACT.steps;
  const n = steps.length;
  const s0 = steps[0]!;
  let s = INITIAL;
  expect(plottedWindows(steps, s, 'persistence')).toEqual({ predicted: [], actual: [] });
  s = advance(s, n); // window 1 predicted
  expect(plottedWindows(steps, s, 'persistence')).toEqual({ predicted: [{ window: [1500, 1550], value: s0.persistence }], actual: [] });
  expect(plottedWindows(steps, s, 'frozen')).toEqual({ predicted: [{ window: [1500, 1550], value: s0.frozen }], actual: [] });
  s = advance(s, n); // window 1 revealed
  expect(plottedWindows(steps, s, 'persistence').actual).toEqual([{ window: [1500, 1550], value: s0.observed }]);

  // Over the whole replay both lines are prefixes of the windows, and Actual never runs ahead of Predicted.
  let t = INITIAL;
  for (let k = 0; k <= 3 * n; k++, t = advance(t, n)) {
    for (const f of ['persistence', 'frozen'] as const) {
      const { predicted, actual } = plottedWindows(steps, t, f);
      expect(predicted).toEqual(steps.slice(0, predicted.length).map((st) => ({ window: st.window, value: st[f] })));
      expect(actual).toEqual(steps.slice(0, actual.length).map((st) => ({ window: st.window, value: st.observed })));
      expect(actual.length).toBeLessThanOrEqual(predicted.length);
      expect(predicted.length).toBe(t.index + (t.index < n && t.phase !== 'ready' ? 1 : 0));
      expect(actual.length).toBe(t.index + (t.index < n && t.phase === 'revealed' ? 1 : 0));
    }
  }
  expect(t.index).toBe(n);
});

test('F7 (DZ-9) the step button takes three presses per window, then is done', () => {
  const steps = ARTIFACT.steps;
  const n = steps.length;
  // Every state the replay can be in, in step order (3 per window, then complete).
  const all: ReplayState[] = [INITIAL];
  while (nextAction(all.at(-1)!, n) !== 'done') all.push(advance(all.at(-1)!, n));
  expect(all).toHaveLength(3 * n + 1);
});

test('F7 completeState is where the step button ends (the overview shows it)', () => {
  const steps = ARTIFACT.steps;
  const n = steps.length;
  let s = INITIAL;
  for (let k = 0; k < 3 * n; k++) s = advance(s, n);
  expect(completeState(n)).toEqual(s);
  expect(nextAction(completeState(n), n)).toBe('done');
  expect(completeState(0)).toEqual({ index: 0, phase: 'ready' });
  // The overview: every window of both lines.
  expect(plottedWindows(steps, completeState(n), 'persistence').actual).toHaveLength(n);
});
