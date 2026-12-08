import { describe, expect, it } from 'vitest';
import { tileWarmth, WARN_LEVEL } from './divertorTargets';

const COOL = 30, LIMIT = 1200;

describe('tileWarmth (absolute °C tile colour, display only)', () => {
  it('is graphite at the coolant temperature and below it', () => {
    expect(tileWarmth(COOL, COOL, LIMIT)).toEqual({ warm: 0, hot: 0 });
    expect(tileWarmth(10, COOL, LIMIT)).toEqual({ warm: 0, hot: 0 });
  });

  it('shows the v12 operating range (~160–250 °C, incl. uncorrected) as visibly warm, never in the warning colour', () => {
    for (const t of [159, 206, 247]) {
      const { warm, hot } = tileWarmth(t, COOL, LIMIT);
      expect(warm).toBeGreaterThan(0.35);
      expect(warm).toBeLessThan(0.6);
      expect(hot).toBe(0);
    }
  });

  it('grows monotonically with temperature', () => {
    let last = { warm: -1, hot: -1 };
    for (let t = COOL; t <= LIMIT + 100; t += 10) {
      const now = tileWarmth(t, COOL, LIMIT);
      expect(now.warm).toBeGreaterThanOrEqual(last.warm);
      expect(now.hot).toBeGreaterThanOrEqual(last.hot);
      last = now;
    }
  });

  it('starts the warning colour at WARN_LEVEL of the way to the limit and saturates at the limit', () => {
    const start = COOL + WARN_LEVEL * (LIMIT - COOL);
    expect(tileWarmth(start - 1, COOL, LIMIT).hot).toBe(0);
    expect(tileWarmth(start, COOL, LIMIT).warm).toBe(1);
    expect(tileWarmth(LIMIT, COOL, LIMIT).hot).toBeCloseTo(1, 12);
    expect(tileWarmth(LIMIT + 300, COOL, LIMIT)).toEqual({ warm: 1, hot: 1 });
  });
});
