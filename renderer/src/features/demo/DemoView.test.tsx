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
import { streamColor } from './Schematic';
import { plasmaMaterials } from '../../design';
import { SHARES_TRIM, SHARES_TRIM_CC, tm5hOnsetMW } from '../geometry/tm5hLoop';
import { TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_UNIT_MW } from '../geometry/middleTarget';

const RAW = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
const saved: HeatfieldArtifact = JSON.parse(RAW);
const Tcool = saved.model.parameters.Tcool.value;
const fRad = saved.model.parameters.fRad.value;

/** A clock the test steps by hand: each tick runs the frame callbacks queued so far. */
function manualClock() {
  let now = 0;
  let next = 0;
  const queued = new Map<number, () => void>();
  const timers = new Map<number, { at: number; cb: () => void }>();
  const clock: DemoClock & { tick(ms: number, times?: number): void } = {
    now: () => now,
    request: (cb) => { queued.set(++next, cb); return next; },
    cancel: (id) => { queued.delete(id); },
    later: (cb, ms) => {
      const id = ++next;
      timers.set(id, { at: now + ms, cb });
      return () => { timers.delete(id); };
    },
    tick(ms, times = 1) {
      for (let i = 0; i < times; i++) {
        now += ms;
        const run = [...queued.values()];
        queued.clear();
        const due = [...timers].filter(([, t]) => t.at <= now);
        for (const [id] of due) timers.delete(id);
        act(() => { run.forEach((f) => f()); due.forEach(([, t]) => t.cb()); });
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
  expect(banner()).toHaveTextContent('Heating up — forecast: divertor 5 (top) will overheat');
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
  expect(banner()).toHaveTextContent('Its middle tile is over its 650 °C limit. The coils are on: it is cooling down.');
  clock.tick(250, 12); // 3 s wall = 60 s of experiment: back under 650 °C (≈ 48 s)
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(banner()).toHaveTextContent('Control loop is protecting the divertors');
  expect(screen.getByTestId('demo-tile-5u')).toHaveAttribute('data-hot', 'false');
  expect(screen.getAllByTestId('demo-chart-loop-on')).toHaveLength(1);
});

test('A7 the field chip reads the live coil current and the change cues show where heat moved, for a few seconds', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(100, 5);
  const chip = screen.getByTestId('demo-field-chip');
  expect(chip).toHaveTextContent('Magnetic field: partly corrected — control coils off');
  expect(screen.queryByTestId('demo-halo-5u')).toBeNull();
  await user.click(loop());
  clock.tick(100);
  expect(chip).toHaveTextContent('Magnetic field: corrected — control coils 480 A');
  expect(screen.getByTestId('demo-halo-5u')).toHaveClass('demo-tile-halo--less');
  expect(screen.getAllByTestId(/^demo-halo-/).some((h) => h.classList.contains('demo-tile-halo--more'))).toBe(true);
  // The tile shows its temperature beside it.
  expect(screen.getByTestId('demo-tile-5u').parentElement).toHaveTextContent(/\d+°/);
  clock.tick(250, 17); // past 4 s of wall time
  expect(screen.queryByTestId('demo-halo-5u')).toBeNull();
  await user.click(loop());
  clock.tick(100);
  expect(chip).toHaveTextContent('partly corrected');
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
  expect(banner()).toHaveTextContent('Its middle tile is over its 650 °C limit. The coils are on: it is cooling down.');
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('Magnetic field: corrected — control coils 480 A');
  expect(screen.getAllByTestId(/^demo-coil-/).filter((c) => c.getAttribute('data-sign') !== 'off')).toHaveLength(5);
  expect(screen.getByTestId('demo-halo-5u')).toHaveClass('demo-tile-halo--less');
  await user.click(heating());
  expect(screen.getAllByTestId(/^demo-coil-/).every((c) => c.getAttribute('data-sign') === 'off')).toBe(true);
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('partly corrected');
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

test('A7 after a switch the changed units get a ghost of the old width and a more/less halo, no words; they expire by the timer while paused', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  const { container } = render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(250, 40);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  const wideBefore = parseFloat(screen.getByTestId('demo-stream-5u').style.strokeWidth);
  await user.click(loop());
  const tileGroup = screen.getByTestId('demo-tile-5u').parentElement!;
  expect(within(tileGroup as unknown as HTMLElement).getByText('5 ▲')).toBeInTheDocument();
  // 5 top gets less: a cool halo and a ghost at its old (wider) width.
  expect(screen.getByTestId('demo-halo-5u')).toHaveClass('demo-tile-halo', 'demo-tile-halo--less');
  const ghost = screen.getByTestId('demo-ghost-5u');
  expect(ghost).toHaveClass('demo-stream-ghost--less');
  expect(Number(ghost.getAttribute('height'))).toBeCloseTo(wideBefore, 6);
  expect(parseFloat(screen.getByTestId('demo-stream-5u').style.strokeWidth)).toBeLessThan(wideBefore);
  const moreUnits = screen.getAllByTestId(/^demo-halo-/).filter((h) => h.classList.contains('demo-tile-halo--more'));
  expect(moreUnits.length).toBeGreaterThan(0);
  expect(screen.getAllByTestId(/^demo-ghost-/).some((g) => g.classList.contains('demo-stream-ghost--more'))).toBe(true);
  // No hint words anywhere on the drawing.
  expect(container).not.toHaveTextContent(/heat arriving|heat moving|less heat arriving|more heat arriving/);
  expect(container.querySelector('svg.demo-schematic__svg')!.textContent).not.toMatch(/less|more|arriving|moving/);
  // The visually hidden summary says it in words.
  const summary = screen.getByTestId('demo-heat-summary');
  expect(summary).toHaveClass('lab-visually-hidden');
  expect(summary).toHaveAttribute('role', 'status');
  expect(summary.textContent).toMatch(/^Heat moved: less now reaches [^;]*divertor 5 top[^;]*; more now reaches divertor /);
  clock.tick(1000, 3); // 3 s: still shown
  expect(screen.getByTestId('demo-halo-5u')).toBeInTheDocument();
  clock.tick(1000, 2); // past 4 s, still paused: the timer removes them
  expect(screen.queryByTestId('demo-halo-5u')).toBeNull();
  expect(screen.queryAllByTestId(/^demo-ghost-/)).toHaveLength(0);
  expect(summary).toBeEmptyDOMElement();
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 3:20'); // no time passed while paused
});

test('A7 each stream is coloured by its power: the hottest unit stream differs from a low-power one; heat off shows no streams', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  const streams = screen.getAllByTestId(/^demo-stream-\d[ul]$/);
  const rel = (el: HTMLElement) => Number(el.getAttribute('data-rel'));
  const hi = streams.reduce((m, el) => (rel(el) > rel(m) ? el : m));
  const lo = streams.reduce((m, el) => (rel(el) < rel(m) ? el : m));
  expect(hi).toBe(screen.getByTestId('demo-stream-5u'));
  expect(rel(hi)).toBeGreaterThan(rel(lo));
  expect(hi.style.stroke).not.toBe(lo.style.stroke);
  expect(streamColor(rel(hi))).not.toBe(streamColor(rel(lo)));
  expect(streamColor(0)).toBe(plasmaMaterials.heatGlowCore);
  expect(streamColor(1)).toBe(plasmaMaterials.temperature[14]);
  await user.click(heating());
  clock.tick(5000); // past the change cues
  for (const el of screen.getAllByTestId(/^demo-stream-\d[ul]$/)) {
    expect(parseFloat(el.style.strokeWidth)).toBe(0);
    expect(el.style.opacity).toBe('0');
  }
  expect(document.querySelectorAll('.demo-spark')).toHaveLength(0);
  expect(screen.queryAllByTestId(/^demo-ghost-/)).toHaveLength(0);
});

test('A7 the banner sub-line names the middle tile when overheating; amber says "forecast"', () => {
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  expect(banner()).toHaveTextContent('Heating up — forecast: divertor 5 (top) will overheat');
  clock.tick(250, 40);
  expect(banner()).toHaveTextContent('Divertor 5 (top) is overheating!');
  expect(banner()).toHaveTextContent('Its middle tile is over its 650 °C limit. Switch on the control loop.');
  expect(screen.getByRole('heading', { name: /Divertor weak-spot temperatures \(middle tile\)/ })).toBeInTheDocument();
});

test('A7 loop on with no heat to spread reads "standing by — no heat to spread" as the switch description; it goes once the coils are on', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  expect(screen.queryByTestId('demo-switch-note')).toBeNull();
  await user.click(heating()); // heating off
  await user.click(loop()); // loop on: nothing to protect
  expect(loop()).toHaveAttribute('aria-checked', 'true');
  const note = within(loop()).getByTestId('demo-switch-note');
  expect(note).toHaveTextContent('standing by — no heat to spread');
  expect(screen.getByRole('switch', { name: 'Control loop' })).toHaveAccessibleDescription('standing by — no heat to spread');
  expect(loop()).toHaveAttribute('aria-describedby', note.id);
  await user.click(heating()); // heating on: the forecast is over 650 °C at 0 A, so the coils go on
  expect(screen.queryByTestId('demo-switch-note')).toBeNull();
  expect(loop()).not.toHaveAttribute('aria-describedby');
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('corrected — control coils 480 A');
});

test('A7 tab order: both switches come before Pause and Restart', () => {
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  const order = [heating(), loop(), screen.getByRole('button', { name: 'Pause' }), screen.getByRole('button', { name: 'Restart' })];
  for (let i = 1; i < order.length; i++) {
    expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});

test('A7 the small print states the power window, the tile loads and the main-tile limit, all computed', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} mainLimitC={saved.model.parameters.tileLimit.value} clockImpl={manualClock()} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const n = demoNumbers(Tcool, fRad);
  const one = (v: number) => v.toFixed(1);
  const two = (v: number) => v.toFixed(2);
  expect(n.onsetMW.trim).toBe(tm5hOnsetMW(SHARES_TRIM, fRad, Tcool));
  expect(n.onsetMW.cc).toBe(tm5hOnsetMW(SHARES_TRIM_CC, fRad, Tcool));
  const pSol = 3.6 * (1 - fRad);
  const q = (sh: ArrayLike<number>) => (TM5H_EMC3_PEAK_MW_M2 * (pSol / 10) * Math.max(...Array.from(sh))) / TM5H_EMC3_UNIT_MW;
  expect(n.loadMWm2.off).toBeCloseTo(q(SHARES_TRIM), 12);
  expect(n.loadMWm2.on).toBeCloseTo(q(SHARES_TRIM_CC), 12);
  expect(two(n.loadMWm2.on)).toBe('0.88');
  expect(two(n.loadMWm2.off)).toBe('1.15');
  const win = screen.getByTestId('demo-how-window');
  expect(win).toHaveTextContent('“loaded to the limit in almost all plasma discharges”, despite use of the trim and control coils');
  expect(win).toHaveTextContent(`below ${one(n.onsetMW.trim)} MW the tile stays under 650 °C without the control coils; between ${one(n.onsetMW.trim)} and ${one(n.onsetMW.cc)} MW the coils are needed and enough (the demo runs at 3.6 MW); above ${one(n.onsetMW.cc)} MW they cannot keep it under.`);
  const unc = screen.getByTestId('demo-how-uncertainty');
  expect(unc).toHaveTextContent(`${two(n.loadMWm2.off)} MW/m² with the loop off (above that rating)`);
  expect(unc).toHaveTextContent(`if the tile's real capability is below ${two(n.loadMWm2.on)} MW/m², the hottest middle tile passes 650 °C even with the loop on`);
  expect(screen.getByTestId('demo-how-sharing')).toHaveTextContent('at 1.8 MW of heating');
  expect(screen.getByTestId('demo-how-sharing')).toHaveTextContent('each a single discharge');
  expect(screen.getByTestId('demo-how-weak-spot')).toHaveTextContent('Each divertor has a weak spot');
  expect(screen.getByRole('tabpanel', { name: 'How it works' })).toHaveTextContent('main targets are rated for 1200 °C');
  expect(screen.getByTestId('demo-how-loop')).toHaveTextContent('uses a model to predict');
});
