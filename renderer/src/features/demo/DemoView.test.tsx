// The Demo view: the two switches, the plain-words banner driven by the simulation on an injected clock, the schematic's
// coils and heat streams, the footnote and the How-it-works tab.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ViewActive } from '../../lib/viewActive';
import { DemoContent, DemoView, type DemoClock } from './DemoView';
import { demoNumbers } from './demoSim';

const RAW = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
const saved: HeatfieldArtifact = JSON.parse(RAW);
const Tcool = saved.model.parameters.Tcool.value;
const fRad = saved.model.parameters.fRad.value;

/** A clock the test steps by hand: each tick runs the frame callbacks queued so far. */
function manualClock() {
  let now = 0;
  let next = 0;
  const queued = new Map<number, () => void>();
  const clock: DemoClock & { tick(ms: number, times?: number): void } = {
    now: () => now,
    request: (cb) => { queued.set(++next, cb); return next; },
    cancel: (id) => { queued.delete(id); },
    tick(ms, times = 1) {
      for (let i = 0; i < times; i++) {
        now += ms;
        const run = [...queued.values()];
        queued.clear();
        act(() => run.forEach((f) => f()));
      }
    },
  };
  return clock;
}

const heating = () => screen.getByRole('switch', { name: /Heating power/ });
const loop = () => screen.getByRole('switch', { name: /Control loop/ });
const banner = () => screen.getByTestId('demo-banner');

test('A7 both switches render with the start state (heating on, loop off) and toggle by click and keyboard', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  expect(heating()).toHaveAttribute('aria-checked', 'true');
  expect(loop()).toHaveAttribute('aria-checked', 'false');
  await user.click(loop());
  expect(loop()).toHaveAttribute('aria-checked', 'true');
  heating().focus();
  await user.keyboard(' ');
  expect(heating()).toHaveAttribute('aria-checked', 'false');
  await user.keyboard('{Enter}');
  expect(heating()).toHaveAttribute('aria-checked', 'true');
});

test('A7 loop off: the banner warns, then names the overheating divertor once it passes 650 °C (≈ 6 s of wall time)', () => {
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(banner()).toHaveTextContent('Heating up — divertor 5 (top) will overheat');
  clock.tick(100, 60); // 6.0 s wall = 120 s of experiment: not yet
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 2:00');
  clock.tick(100, 3); // 6.3 s wall = 126 s
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(banner()).toHaveTextContent('Divertor 5 (top) is overheating!');
  expect(screen.getByTestId('demo-tile-5u')).toHaveAttribute('data-hot', 'true');
  expect(screen.getByTestId('demo-thermo-5u')).toHaveAccessibleName(/Divertor 5 top: \d+ °C, over the 650 °C limit \(hottest\)/);
  // Coils dark with the loop off.
  for (let k = 1; k <= 5; k++) expect(screen.getByTestId(`demo-coil-${k}`)).toHaveAttribute('data-sign', 'off');
});

test('A7 switching the loop on: the coils light, heat moves off the hot divertor, and the banner reports protection', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(250, 40); // 10 s wall = 200 s: overheating
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  const widthBefore = parseFloat(screen.getByTestId('demo-stream-5u').style.strokeWidth);
  await user.click(loop());
  clock.tick(50);
  expect(screen.getAllByTestId(/^demo-coil-/).filter((c) => c.getAttribute('data-sign') !== 'off')).toHaveLength(5);
  expect(parseFloat(screen.getByTestId('demo-stream-5u').style.strokeWidth)).toBeLessThan(widthBefore);
  // Still over for a moment, cooling: the banner says the loop is acting.
  expect(banner()).toHaveTextContent('The control loop switched on the coils');
  clock.tick(250, 12); // 3 s wall = 60 s of experiment: back under 650 °C (≈ 48 s)
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(banner()).toHaveTextContent('Control loop is protecting the divertors');
  expect(screen.getByTestId('demo-tile-5u')).toHaveAttribute('data-hot', 'false');
  expect(screen.getAllByTestId('demo-chart-loop-on')).toHaveLength(1);
});

test('A7 the field chip reads the live coil current and the hints show where heat moved, for a few seconds', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(100, 5);
  const chip = screen.getByTestId('demo-field-chip');
  expect(chip).toHaveTextContent('Magnetic field: uncorrected — control coils off');
  expect(screen.queryByTestId('demo-hint-5u')).toBeNull();
  await user.click(loop());
  clock.tick(100);
  expect(chip).toHaveTextContent('Magnetic field: corrected — control coils 480 A');
  expect(screen.getByTestId('demo-hint-5u')).toHaveTextContent('▼ less heat');
  expect(screen.getAllByTestId(/^demo-hint-/).some((h) => h.textContent === '▲ more heat')).toBe(true);
  // The tile shows its temperature beside it.
  expect(screen.getByTestId('demo-tile-5u').parentElement).toHaveTextContent(/\d+°/);
  clock.tick(250, 17); // past 4 s of wall time
  expect(screen.queryByTestId('demo-hint-5u')).toBeNull();
  await user.click(loop());
  clock.tick(100);
  expect(chip).toHaveTextContent('uncorrected');
});

test('A7 heating off: the banner says cooling down and the coils go dark even with the loop on', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  await user.click(loop());
  clock.tick(100, 5);
  expect(banner()).toHaveAttribute('data-status', 'protected');
  await user.click(heating());
  clock.tick(100);
  expect(banner()).toHaveAttribute('data-status', 'cooling');
  expect(banner()).toHaveTextContent('Heating off — cooling down');
  for (let k = 1; k <= 5; k++) expect(screen.getByTestId(`demo-coil-${k}`)).toHaveAttribute('data-sign', 'off');
  expect(parseFloat(screen.getByTestId('demo-stream-5u').style.strokeWidth)).toBe(0);
});

test('A7 Pause stops the clock and Restart goes back to cold with the switches as chosen', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(250, 8);
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:40');
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  clock.tick(250, 8);
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:40');
  await user.click(loop());
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:00');
  expect(loop()).toHaveAttribute('aria-checked', 'true');
  expect(heating()).toHaveAttribute('aria-checked', 'true');
});

test('A7 the footnote says model, not a live machine, ×20, and its link opens How it works with the computed numbers', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  const foot = screen.getByTestId('demo-footnote');
  expect(foot).toHaveTextContent('not a live machine');
  expect(foot).toHaveTextContent('×20');
  expect(within(foot).getByText('Model')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Demo' })).toHaveAttribute('aria-selected', 'true');
  await user.click(within(foot).getByRole('button', { name: 'How it works →' }));
  const how = screen.getByRole('tab', { name: 'How it works' });
  expect(how).toHaveAttribute('aria-selected', 'true');
  expect(how).toHaveFocus();
  const panel = screen.getByRole('tabpanel', { name: 'How it works' });
  const n = demoNumbers(Tcool, fRad);
  expect(panel).toHaveTextContent(`settles at ${Math.round(n.settled.off)} °C`);
  expect(panel).toHaveTextContent(`${Math.round(n.band.on[0])}–${Math.round(n.band.on[1])} °C with it on`);
  expect(panel).toHaveTextContent('Gao et al.');
  expect(panel).toHaveTextContent('Naujoks et al.');
  // Arrow keys move between the two tabs.
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('tab', { name: 'Demo' })).toHaveFocus();
  expect(screen.getByRole('tab', { name: 'Demo' })).toHaveAttribute('aria-selected', 'true');
});

test('A7 the view loads artifacts/heatfield.json through the artifact gate', async () => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) =>
    String(input) === '/artifacts/heatfield.json' ? new Response(RAW, { status: 200 }) : new Response('', { status: 404 })));
  try {
    render(<DemoView />);
    expect(screen.getByText('Loading artifacts/heatfield.json…')).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: /Control loop/ }, { timeout: 10_000 })).toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('A7 while paused the switches still act: loop on shows protection wording, a corrected field, five lit coils and hints', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(250, 40); // 200 s of experiment: overheating
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  const before = screen.getByTestId('demo-clock').textContent;
  await user.click(loop());
  expect(screen.getByTestId('demo-clock').textContent).toBe(before); // no time has passed
  expect(banner()).toHaveTextContent('The control loop switched on the coils');
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('Magnetic field: corrected — control coils 480 A');
  expect(screen.getAllByTestId(/^demo-coil-/).filter((c) => c.getAttribute('data-sign') !== 'off')).toHaveLength(5);
  expect(screen.getByTestId('demo-hint-5u')).toHaveTextContent('▼ less heat');
  await user.click(heating());
  expect(screen.getAllByTestId(/^demo-coil-/).every((c) => c.getAttribute('data-sign') === 'off')).toBe(true);
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('uncorrected');
});

test('A7 from cold, switching the loop on reads "protecting" at once (no frame needed)', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'protected');
});

test('A7 the clock stops while the view is not active (a hidden tab of the shell)', () => {
  const clock = manualClock();
  render(<ViewActive.Provider value={false}><DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} /></ViewActive.Provider>);
  clock.tick(250, 20);
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:00');
});

test('A7 one long frame advances at most 0.25 s of wall time (5 s of experiment), not the whole gap', () => {
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(5000);
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:05');
});

test('A7 How it works pauses the simulation; going back resumes it (and a pause chosen before stays)', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(250, 4); // 0:20
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  clock.tick(250, 8);
  await user.click(screen.getByRole('tab', { name: 'Demo' }));
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:20');
  clock.tick(250, 4);
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:40');
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  await user.click(screen.getByRole('tab', { name: 'Demo' }));
  clock.tick(250, 4);
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:40');
  expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
});

test('A7 the tab panels are focusable and the field chip does not announce (the banner does)', () => {
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  expect(screen.getByRole('tabpanel', { name: 'Demo' })).toHaveAttribute('tabindex', '0');
  expect(screen.getByTestId('demo-field-chip')).not.toHaveAttribute('role');
});
