// D-049: the shell keeps a visited view mounted while hidden, so the replay clock must hold while its tab is not shown.
import { act, render, screen } from '@testing-library/react';
import { ViewActive } from '../../lib/viewActive';
import { Playback } from './Playback';
import type { PlaySeries } from './model';

const plotly = vi.hoisted(() => ({ react: vi.fn(), purge: vi.fn() }));
vi.mock('plotly.js-dist-min', () => ({ default: plotly }));

const SERIES: PlaySeries[] = [{ id: 's', name: 'stella bean (archive)', seriesId: 'bean', t: [0, 30, 60], Q: [1, 2, 3] }];
const clock = () => Number(screen.getByRole('slider').getAttribute('value') ?? (screen.getByRole('slider') as HTMLInputElement).value);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('the replay clock advances while the view is shown and holds while its tab is hidden', () => {
  const view = (active: boolean) => (
    <ViewActive.Provider value={active}>
      <Playback kind="replay" label="archived evidence" series={SERIES} autoPlay />
    </ViewActive.Provider>
  );
  const r = render(view(true));
  expect(clock()).toBe(0);
  act(() => { vi.advanceTimersByTime(1000); });
  const shown = clock();
  expect(shown).toBeGreaterThan(0);

  r.rerender(view(false));
  act(() => { vi.advanceTimersByTime(10_000); });
  expect(clock()).toBe(shown);

  r.rerender(view(true));
  act(() => { vi.advanceTimersByTime(500); });
  expect(clock()).toBeGreaterThan(shown);
});
