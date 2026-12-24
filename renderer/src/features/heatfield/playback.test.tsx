// H13: playback of the running model on a hand-driven animation clock.
import { act, renderHook } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { modelFor } from './model';
import { ViewActive } from '../../lib/viewActive';
import { MAX_FRAME_S, MAX_STEPS_PER_FRAME, usePlayback, usePrefersReducedMotion } from './playback';
import { Simulation } from './sim';
import type { HeatfieldArtifact } from './types';

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const model = modelFor(ART);

/** A hand-driven requestAnimationFrame: `run(now)` calls every queued frame once at time `now` (ms). */
function installRaf() {
  let next = 1;
  const queue = new Map<number, (now: number) => void>();
  vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => {
    queue.set(next, cb);
    return next++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id));
  return {
    pending: () => queue.size,
    run(now: number) {
      const cbs = [...queue.values()];
      queue.clear();
      act(() => cbs.forEach((cb) => cb(now)));
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

test('H13 play, speed and pause: model time runs only while playing, a stall is capped, and pausing freezes the model', () => {
  const raf = installRaf();
  const sim = new Simulation(model, model.initialState());
  const n0 = sim.state.n;
  const perMs = 0.001 / model.params.dt;
  const onUiTick = vi.fn();
  const { result, unmount } = renderHook(() => usePlayback(sim, false, onUiTick));
  expect(raf.pending()).toBe(0);
  raf.run(500);
  expect(sim.state.n).toBe(n0);

  act(() => result.current.setPlaying(true));
  const frames = (from: number, to: number) => {
    for (let now = from; now <= to; now += 20) raf.run(now);
  };
  raf.run(1000); // the first frame only starts the clock
  expect(sim.state.n).toBe(n0);
  frames(1020, 1100); // 100 ms at 1×
  expect(sim.state.n).toBe(n0 + Math.round(100 * perMs));
  act(() => result.current.setSpeed(2));
  frames(1120, 1200); // 100 ms at 2×
  const n1 = n0 + Math.round(300 * perMs);
  expect(sim.state.n).toBe(n1);
  raf.run(9000); // a long stall never runs away
  expect(sim.state.n).toBe(n1 + MAX_STEPS_PER_FRAME);

  onUiTick.mockClear();
  act(() => result.current.setPlaying(false));
  expect(onUiTick).toHaveBeenCalledTimes(1); // the frozen state is what the page shows
  expect(raf.pending()).toBe(0);
  raf.run(20_000);
  expect(sim.state.n).toBe(n1 + MAX_STEPS_PER_FRAME);

  act(() => result.current.setPlaying(true));
  expect(raf.pending()).toBe(1);
  unmount();
  expect(raf.pending()).toBe(0);
});

test('H13 usePrefersReducedMotion follows the system setting, also when it changes, and lets go of it on unmount', () => {
  const listeners = new Set<() => void>();
  const mq = {
    matches: true,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const matchMedia = vi.fn((_query: string) => mq);
  vi.stubGlobal('matchMedia', matchMedia);
  const { result, unmount } = renderHook(() => usePrefersReducedMotion());
  expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  expect(result.current).toBe(true);
  mq.matches = false;
  act(() => listeners.forEach((fn) => fn()));
  expect(result.current).toBe(false);
  unmount();
  expect(listeners.size).toBe(0);
});

test('A7 one long stall counts as at most 0.25 s: the rest is dropped, not fast-forwarded in the frames after it', () => {
  const raf = installRaf();
  const sim = new Simulation(model, model.initialState());
  renderHook(() => usePlayback(sim, true, () => {}));
  raf.run(1000);
  raf.run(9000); // an 8 s stall
  for (let now = 9010; now <= 9500; now += 10) raf.run(now);
  expect(sim.time).toBeCloseTo(MAX_FRAME_S + 0.5, 2);
});

test('A7 the clock stops while the view is not active (a hidden tab of the shell) and starts again with it', () => {
  const raf = installRaf();
  const sim = new Simulation(model, model.initialState());
  let active = false;
  const wrapper = ({ children }: { children: ReactNode }) => <ViewActive.Provider value={active}>{children}</ViewActive.Provider>;
  const { rerender } = renderHook(() => usePlayback(sim, true, () => {}), { wrapper });
  for (let now = 1000; now <= 1200; now += 20) raf.run(now);
  expect(sim.time).toBe(0);
  active = true;
  rerender();
  for (let now = 5000; now <= 5200; now += 20) raf.run(now);
  expect(sim.time).toBeCloseTo(0.2, 6);
});
