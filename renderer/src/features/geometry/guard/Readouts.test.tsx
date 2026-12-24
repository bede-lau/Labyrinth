// The hottest-divertor chart's labels: the limit label at the left end under its line, and one "loop on" label (the
// latest switch-on) at the top of its marker, above the curve, flipped left near the right edge.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import type { HeatfieldArtifact } from '../../heatfield/types';
import { CHART_DEFAULT_SIZE, HottestChart, hottestUnit } from './Readouts';
import { GuardSim } from './guardSim';

const trace = Array.from({ length: 301 }, (_, t) => ({ t, hottestC: 30 + 711 * (1 - Math.exp(-t / 60)), forecastC: 741, icc: 0 }));
const num = (el: Element, a: string) => Number(el.getAttribute(a));

test('D3 the limit is named where the curve cannot strike through it: a red "650" tick left of the plot and a key in the header; the loop-on label above the curve', () => {
  render(<HottestChart trace={trace} events={[{ t: 60, on: true }]} nowS={300} />);
  const limitLine = document.querySelector('.guard-chart__svg .guard-chart__limit')!;
  const limit = screen.getByTestId('guard-chart-limit-label');
  expect(limit).toHaveTextContent(/^650$/);
  // In the axis gutter (right-aligned before the plot's left edge), level with the limit line.
  expect(limit).toHaveAttribute('text-anchor', 'end');
  expect(num(limit, 'x')).toBeLessThan(num(limitLine, 'x1'));
  expect(Math.abs(num(limit, 'y') - num(limitLine, 'y1'))).toBeLessThan(6);
  // Every point of the curve is right of the plot's left edge, so it can never cross the gutter label.
  const xs = document.querySelector('.guard-chart__line')!.getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[0]));
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(num(limitLine, 'x1') - 0.05);
  // The words are in the header key, outside the drawing; the drawing holds no "650 °C limit" text.
  expect(screen.getByTestId('guard-chart-limit-key')).toHaveTextContent('650 °C limit');
  expect(screen.getByTestId('guard-chart-limit-key').closest('svg')).toBeNull();
  expect(document.querySelector('.guard-chart__svg')!.textContent).not.toMatch(/limit/);
  // No "600" tick beside the red "650", so the two never crowd each other.
  const ticks = [...document.querySelectorAll('.guard-chart__tick:not(.guard-chart__xtick)')].map((t) => t.textContent);
  expect(ticks).toEqual(['0', '200', '400', '800']);
  const on = screen.getByTestId('guard-chart-event-label');
  expect(on).toHaveAttribute('text-anchor', 'start');
  // Its baseline sits above the highest point of the curve (smaller y is higher).
  const ys = document.querySelector('.guard-chart__line')!.getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[1]));
  expect(num(on, 'y')).toBeLessThan(Math.min(...ys) - 2);
});

test('A7 near the right edge the loop-on label flips left of its marker; with two switch-ons only the latest is labelled', () => {
  render(<HottestChart trace={trace} events={[{ t: 60, on: true }, { t: 200, on: false }, { t: 290, on: true }]} nowS={300} />);
  expect(screen.getAllByTestId('guard-chart-loop-on')).toHaveLength(2);
  const labels = screen.getAllByTestId('guard-chart-event-label');
  expect(labels).toHaveLength(1);
  const marker = screen.getAllByTestId('guard-chart-loop-on')[1]!;
  expect(labels[0]).toHaveAttribute('text-anchor', 'end');
  expect(num(labels[0]!, 'x')).toBeLessThan(num(marker, 'x1'));
});

test('A7 the chart shows a sliding window of the last 10 min and drops markers outside it', () => {
  const long = Array.from({ length: 1501 }, (_, t) => ({ t, hottestC: 600, forecastC: 600, icc: 0 }));
  render(<HottestChart trace={long} events={[{ t: 100, on: true }, { t: 1300, on: true }]} nowS={1500} />);
  // 900 s is the window's start: 15 → 25 min on the axis.
  const ticks = [...document.querySelectorAll('.guard-chart__xtick')].map((t) => t.textContent);
  expect(ticks[0]).toBe('15');
  expect(ticks[ticks.length - 1]).toBe('25');
  expect(screen.getAllByTestId('guard-chart-loop-on')).toHaveLength(1);
  const pts = document.querySelector('.guard-chart__line')!.getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[0]));
  expect(Math.min(...pts)).toBeGreaterThanOrEqual(64 - 0.05);
  expect(screen.getByRole('img', { name: /last 10 minutes/ })).toBeInTheDocument();
});

test('A7 under 10 min the chart starts at 0 on at least a 5 min axis', () => {
  render(<HottestChart trace={trace.slice(0, 121)} events={[]} nowS={120} />);
  const ticks = [...document.querySelectorAll('.guard-chart__xtick')].map((t) => t.textContent);
  expect(ticks).toEqual(['0', '1', '2', '3', '4', '5']);
});

test('A7 a loop-off switch gets a dashed marker, labelled "loop off" when it is the latest event; loop-on time is shaded', () => {
  render(<HottestChart trace={trace} events={[{ t: 60, on: true }, { t: 150, on: false }]} nowS={300} />);
  const off = screen.getByTestId('guard-chart-loop-off');
  expect(off).toHaveClass('guard-chart__marker--off');
  expect(screen.getAllByTestId('guard-chart-event-label')).toHaveLength(1);
  expect(screen.getByTestId('guard-chart-event-label')).toHaveTextContent('loop off');
  const span = screen.getByTestId('guard-chart-on-span');
  const on = screen.getByTestId('guard-chart-loop-on');
  expect(Number(span.getAttribute('x'))).toBeCloseTo(Number(on.getAttribute('x1')), 6);
  expect(Number(span.getAttribute('x')) + Number(span.getAttribute('width'))).toBeCloseTo(Number(off.getAttribute('x1')), 6);
});

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../../artifacts/heatfield.json'), 'utf8'));
const simChart = (setup: (s: GuardSim) => void) => {
  const sim = new GuardSim(saved.model.parameters.Tcool.value, saved.model.parameters.fRad.value);
  setup(sim);
  render(<HottestChart trace={sim.trace} events={sim.loopEvents} nowS={sim.t} forecast={{ predict: (dt) => sim.predictHottest(dt), crossS: sim.secondsToLimit(), tone: sim.status() === 'recovering' ? 'recovering' : 'warning' }} />);
  return sim;
};
const xOf = (el: Element) => Number(el.getAttribute('cx'));

test('A7 forecast: a dashed path from now forward with an amber-classed dot where it crosses 650 °C (warning)', () => {
  const sim = simChart((s) => s.advance(30));
  expect(sim.status()).toBe('warning');
  const path = screen.getByTestId('guard-chart-forecast');
  const pts = path.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
  // It starts at now (the end of the measured curve) and runs right, rising.
  const curve = document.querySelector('.guard-chart__line')!.getAttribute('points')!.split(' ').at(-1)!.split(',').map(Number);
  expect(pts[0]![0]).toBeCloseTo(curve[0]!, 1);
  expect(pts[0]![1]).toBeCloseTo(curve[1]!, 1);
  expect(pts.at(-1)![0]).toBeGreaterThan(pts[0]![0]);
  expect(pts.at(-1)![1]).toBeLessThan(pts[0]![1]);
  expect(screen.getByTestId('guard-chart-forecast-key')).toHaveTextContent('forecast');
  const dot = screen.getByTestId('guard-chart-cross');
  expect(dot).toHaveClass('guard-chart__cross--warning');
  expect(dot).not.toHaveClass('guard-chart__cross--recovering');
  const limitY = Number(document.querySelector('.guard-chart__svg .guard-chart__limit')!.getAttribute('y1'));
  expect(Number(dot.getAttribute('cy'))).toBeCloseTo(limitY, 6);
  // At the computed crossing time: the axis is 0–5 min over 64..548.
  const tCross = sim.t + sim.secondsToLimit()!;
  expect(xOf(dot)).toBeCloseTo(64 + (tCross / 300) * (560 - 64 - 12), 6);
  expect(screen.getByRole('img', { name: /dashed line is the model's forecast, crossing the limit at 2:0\d/ })).toBeInTheDocument();
});

test('A7 forecast: recovering, the dot marks where the forecast is back under 650 °C and takes the recovering (blue) class', () => {
  const sim = simChart((s) => { s.advance(200); s.setLoop(true); });
  expect(sim.status()).toBe('recovering');
  const dot = screen.getByTestId('guard-chart-cross');
  expect(dot).toHaveClass('guard-chart__cross--recovering');
  expect(dot).not.toHaveClass('guard-chart__cross--warning');
});

test('A7 forecast: no crossing dot when the forecast stays under 650 °C (loop on)', () => {
  const sim = simChart((s) => { s.setLoop(true); s.advance(30); });
  expect(sim.status()).toBe('protected');
  expect(screen.getByTestId('guard-chart-forecast')).toBeInTheDocument();
  expect(screen.queryByTestId('guard-chart-cross')).toBeNull();
});

test('A7 forecast: with a forecast the window reaches 2 min past now, so the forecast still has room after 10 min', () => {
  simChart((s) => s.advance(900));
  const ticks = [...document.querySelectorAll('.guard-chart__xtick')].map((t) => t.textContent);
  // Now is 15:00: the window runs 7 → 17 min.
  expect(ticks[0]).toBe('7');
  expect(ticks[ticks.length - 1]).toBe('17');
  const pts = screen.getByTestId('guard-chart-forecast').getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[0]));
  expect(Math.max(...pts) - Math.min(...pts)).toBeGreaterThan(80);
});

test('D3/D4 the chart is drawn at its box size (true-px text, no letterboxing), taller by default, with fewer minute labels when narrow', () => {
  // Without a layout (jsdom): the default size, taller than the old 560 x 160.
  const { unmount } = render(<HottestChart trace={trace} events={[]} nowS={300} />);
  const svg = () => document.querySelector('.guard-chart__svg')!;
  expect(svg().getAttribute('viewBox')).toBe(`0 0 ${CHART_DEFAULT_SIZE.w} ${CHART_DEFAULT_SIZE.h}`);
  expect(CHART_DEFAULT_SIZE.h).toBeGreaterThanOrEqual(200);
  unmount();
  // With a layout: a phone-sized box of 330 x 200 px.
  class FakeRO {
    cb: ResizeObserverCallback;
    constructor(cb: ResizeObserverCallback) { this.cb = cb; }
    observe() { this.cb([{ contentRect: { width: 330, height: 200 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); }
    disconnect() {}
    unobserve() {}
  }
  vi.stubGlobal('ResizeObserver', FakeRO);
  try {
    const long = Array.from({ length: 901 }, (_, t) => ({ t, hottestC: 600, forecastC: 600, icc: 0 }));
    render(<HottestChart trace={long} events={[]} nowS={900} />);
    expect(svg().getAttribute('viewBox')).toBe('0 0 330 200');
    expect(svg().getAttribute('width')).toBe('330');
    expect(svg().getAttribute('height')).toBe('200');
    // The 10 min window (5 → 15 min) would put the minutes ~25 px apart: only every other one is labelled.
    const xt = [...document.querySelectorAll('.guard-chart__xtick')].map((t) => Number(t.textContent));
    expect(xt).toEqual([6, 8, 10, 12, 14]);
    const xs = [...document.querySelectorAll('.guard-chart__xtick')].map((t) => Number(t.getAttribute('x')));
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(28);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('D6 the hottest unit is named only when it stands out at the shown precision', () => {
  expect(hottestUnit([30, 30, 30])).toBeNull();
  expect(hottestUnit([30.2, 29.9, 30.1])).toBeNull(); // all read 30°
  expect(hottestUnit([30, 31, 30])).toBe(1);
  expect(hottestUnit([600, 741, 741])).toBeNull();
});
