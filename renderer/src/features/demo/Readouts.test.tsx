// The hottest-divertor chart's labels: the limit label at the left end under its line, and one "loop on" label (the
// latest switch-on) at the top of its marker, above the curve, flipped left near the right edge.
import { render, screen } from '@testing-library/react';
import { HottestChart } from './Readouts';

const trace = Array.from({ length: 301 }, (_, t) => ({ t, hottestC: 30 + 711 * (1 - Math.exp(-t / 60)) }));
const num = (el: Element, a: string) => Number(el.getAttribute(a));

test('A7 the limit label sits at the left end just under the dashed line, on a halo, and the loop-on label above the curve', () => {
  render(<HottestChart trace={trace} events={[{ t: 60, on: true }]} nowS={300} />);
  const limitLine = document.querySelector('.demo-chart__limit')!;
  const limit = screen.getByTestId('demo-chart-limit-label');
  expect(limit).toHaveAttribute('text-anchor', 'start');
  expect(num(limit, 'x')).toBeLessThan(num(limitLine, 'x1') + 10);
  expect(num(limit, 'y')).toBeGreaterThan(num(limitLine, 'y1'));
  expect(limit).toHaveClass('demo-chart__halo');
  const on = screen.getByTestId('demo-chart-event-label');
  expect(on).toHaveAttribute('text-anchor', 'start');
  // Its baseline sits above the highest point of the curve (smaller y is higher).
  const ys = document.querySelector('.demo-chart__line')!.getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[1]));
  expect(num(on, 'y')).toBeLessThan(Math.min(...ys) - 2);
});

test('A7 near the right edge the loop-on label flips left of its marker; with two switch-ons only the latest is labelled', () => {
  render(<HottestChart trace={trace} events={[{ t: 60, on: true }, { t: 200, on: false }, { t: 290, on: true }]} nowS={300} />);
  expect(screen.getAllByTestId('demo-chart-loop-on')).toHaveLength(2);
  const labels = screen.getAllByTestId('demo-chart-event-label');
  expect(labels).toHaveLength(1);
  const marker = screen.getAllByTestId('demo-chart-loop-on')[1]!;
  expect(labels[0]).toHaveAttribute('text-anchor', 'end');
  expect(num(labels[0]!, 'x')).toBeLessThan(num(marker, 'x1'));
});

test('A7 the chart shows a sliding window of the last 10 min and drops markers outside it', () => {
  const long = Array.from({ length: 1501 }, (_, t) => ({ t, hottestC: 600 }));
  render(<HottestChart trace={long} events={[{ t: 100, on: true }, { t: 1300, on: true }]} nowS={1500} />);
  // 900 s is the window's start: 15 → 25 min on the axis.
  const ticks = [...document.querySelectorAll('.demo-chart__xtick')].map((t) => t.textContent);
  expect(ticks[0]).toBe('15');
  expect(ticks[ticks.length - 1]).toBe('25');
  expect(screen.getAllByTestId('demo-chart-loop-on')).toHaveLength(1);
  const pts = document.querySelector('.demo-chart__line')!.getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[0]));
  expect(Math.min(...pts)).toBeGreaterThanOrEqual(64 - 0.05);
  expect(screen.getByRole('img', { name: /last 10 minutes/ })).toBeInTheDocument();
});

test('A7 under 10 min the chart starts at 0 on at least a 5 min axis', () => {
  render(<HottestChart trace={trace.slice(0, 121)} events={[]} nowS={120} />);
  const ticks = [...document.querySelectorAll('.demo-chart__xtick')].map((t) => t.textContent);
  expect(ticks).toEqual(['0', '1', '2', '3', '4', '5']);
});

test('A7 a loop-off switch gets a dashed marker, labelled "loop off" when it is the latest event; loop-on time is shaded', () => {
  render(<HottestChart trace={trace} events={[{ t: 60, on: true }, { t: 150, on: false }]} nowS={300} />);
  const off = screen.getByTestId('demo-chart-loop-off');
  expect(off).toHaveClass('demo-chart__marker--off');
  expect(screen.getAllByTestId('demo-chart-event-label')).toHaveLength(1);
  expect(screen.getByTestId('demo-chart-event-label')).toHaveTextContent('loop off');
  const span = screen.getByTestId('demo-chart-on-span');
  const on = screen.getByTestId('demo-chart-loop-on');
  expect(Number(span.getAttribute('x'))).toBeCloseTo(Number(on.getAttribute('x1')), 6);
  expect(Number(span.getAttribute('x')) + Number(span.getAttribute('width'))).toBeCloseTo(Number(off.getAttribute('x1')), 6);
});
