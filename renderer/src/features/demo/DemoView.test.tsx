// The Demo view: the two switches, the plain-words banner driven by the simulation on an injected clock, the schematic's
// coils and heat streams, the footnote and the How-it-works tab.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ViewActive } from '../../lib/viewActive';
import { DemoContent, DemoView, type DemoClock } from './DemoView';
import { DemoSim, TIME_ACCEL, TM5H_LIMIT_C, TM5H_TAU_S, demoNumbers } from './demoSim';
import { SCHEMATIC_VIEWBOX, STREAM_STOPS, TARGET_PULSE, TARGET_R, streamColor, tileLabelPlacement } from './Schematic';
import { clock as mss } from './Readouts';
import { TEMP_STOPS, tempColor } from './tempColor';
import { plasmaMaterials } from '../../design';
import { hexToRgb } from '../../design/color';
import { compareSpecificity, parseCss, rulesFor } from '../../design/cssRules';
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
  // Still over for a moment, cooling: the banner says the loop is acting (not the red alarm).
  expect(banner()).toHaveAttribute('data-status', 'recovering');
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

test('A7 Pause stops the clock and Restart goes back to cold at the starting switches (heating on, loop off)', async () => {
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
  expect(loop()).toHaveAttribute('aria-checked', 'false');
  expect(heating()).toHaveAttribute('aria-checked', 'true');
});

test('D1 Restart replays the story: from heating off + loop on it goes back to 0:00, heating on, loop off, and the warning plays again', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  await user.click(heating());
  await user.click(loop());
  clock.tick(250, 8);
  expect(banner()).toHaveAttribute('data-status', 'cooling');
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  expect(screen.getByTestId('demo-clock')).toHaveTextContent('Experiment time 0:00');
  expect(heating()).toHaveAttribute('aria-checked', 'true');
  expect(loop()).toHaveAttribute('aria-checked', 'false');
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('partly corrected — control coils off');
  expect(screen.queryAllByTestId('demo-chart-loop-on')).toHaveLength(0);
  clock.tick(250, 40); // the story plays again: overheating with the loop off
  expect(banner()).toHaveAttribute('data-status', 'overheating');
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
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(banner()).toHaveTextContent('Its middle tile is over its 650 °C limit. The coils are on: it is cooling down.');
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('Magnetic field: corrected — control coils 480 A');
  expect(screen.getAllByTestId(/^demo-coil-/).filter((c) => c.getAttribute('data-sign') !== 'off')).toHaveLength(5);
  expect(screen.getByTestId('demo-halo-5u')).toHaveClass('demo-tile-halo--less');
  await user.click(heating());
  expect(screen.getAllByTestId(/^demo-coil-/).every((c) => c.getAttribute('data-sign') === 'off')).toBe(true);
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('partly corrected');
  // Still over and cooling, but because the heating is off: the banner must not claim the coils are on.
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(banner()).not.toHaveTextContent('The coils are on');
  expect(banner()).toHaveTextContent('The heating is off: it is cooling down.');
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

test('D7/S9 the Demo panel is no extra tab stop (its first content, the heating switch, takes focus); How it works, text only, is focusable', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  const panel = screen.getByRole('tabpanel', { name: 'Demo' });
  expect(panel).not.toHaveAttribute('tabindex');
  screen.getByRole('tab', { name: 'Demo' }).focus();
  await user.tab();
  expect(heating()).toHaveFocus();
  expect(document.querySelector('#demo-panel-how')).toHaveAttribute('tabindex', '0');
  expect(document.querySelector('#demo-panel-how')!.querySelector('button, a, input, [tabindex]')).toBeNull();
  expect(screen.getByTestId('demo-field-chip')).not.toHaveAttribute('role');
});

test('A7 the field chip does not announce (the banner does)', () => {
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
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
  expect(streamColor(1)).toBe(plasmaMaterials.fieldChange[4]);
  await user.click(heating());
  clock.tick(5000); // past the change cues
  for (const el of screen.getAllByTestId(/^demo-stream-\d[ul]$/)) {
    expect(parseFloat(el.style.strokeWidth)).toBe(0);
    expect(el.style.opacity).toBe('0');
  }
  expect(document.querySelectorAll('.demo-spark')).toHaveLength(0);
  expect(screen.queryAllByTestId(/^demo-ghost-/)).toHaveLength(0);
});

test('A7 the banner sub-line names the middle tile when overheating; the warning says "forecast"', () => {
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

const CSS = parseCss(readFileSync(resolve(__dirname, 'demo.css'), 'utf8'));
const rels = () => Object.fromEntries(screen.getAllByTestId(/^demo-stream-\d[ul]$/).map((el) => [el.getAttribute('data-testid')!.slice(12), Number(el.getAttribute('data-rel'))]));
/** Paused at `seconds` of experiment time (heating on, loop off). */
async function pausedAt(seconds: number) {
  const user = userEvent.setup();
  const clock = manualClock();
  const view = render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  if (seconds > 0) clock.tick(250, Math.round(seconds / (0.25 * TIME_ACCEL)));
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  return { user, clock, view };
}

test('A7 cue 1: after loop on, units that lose power get a DASHED (less) ring, units that gain a SOLID (more) ring; the legend matches', async () => {
  const { user } = await pausedAt(0);
  const before = rels();
  await user.click(loop());
  const after = rels();
  let less = 0, more = 0;
  for (const id of Object.keys(before)) {
    const d = after[id]! - before[id]!;
    const halo = screen.queryByTestId(`demo-halo-${id}`);
    if (Math.abs(d) < 0.08) { expect(halo, id).toBeNull(); continue; }
    const ring = screen.getByTestId(`demo-halo-ring-${id}`);
    if (d < 0) {
      less++;
      expect(halo).toHaveClass('demo-tile-halo--less');
      expect(ring.getAttribute('stroke-dasharray')).toMatch(/^\d+ \d+$/);
    } else {
      more++;
      expect(halo).toHaveClass('demo-tile-halo--more');
      expect(ring).not.toHaveAttribute('stroke-dasharray');
    }
  }
  expect(less).toBeGreaterThan(0);
  expect(more).toBeGreaterThan(0);
  expect(before['5u']! - after['5u']!).toBeGreaterThan(0.08);
  // The ring is crisp: the blur is on the glow only, so the dashes stay visible.
  expect(rulesFor(CSS, '.demo-tile-halo__ring', null).some((r) => 'filter' in r.decl)).toBe(false);
  expect(screen.getByTestId('demo-halo-key-less').style.borderStyle).toBe('dashed');
  expect(screen.getByTestId('demo-halo-key-more').style.borderStyle).toBe('solid');
  expect(screen.getByTestId('demo-halo-key-less').parentElement).toHaveTextContent('getting less');
  expect(screen.getByTestId('demo-halo-key-more').parentElement).toHaveTextContent('getting more');
});

test('A7 cue 2: loop on while 5 top is over 650 °C reads "recovering" (blue, own icon), the tile keeps its red border; then protected', async () => {
  const { user, clock } = await pausedAt(200);
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(banner()).toHaveClass('demo-banner--danger');
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(banner()).toHaveClass('demo-banner--recover');
  expect(banner()).not.toHaveClass('demo-banner--danger');
  expect(banner()).not.toHaveClass('demo-banner--safe');
  expect(screen.getByTestId('demo-banner').querySelector('[data-icon]')).toHaveAttribute('data-icon', 'cooling-down');
  expect(banner()).toHaveTextContent('Cooling back down — divertor 5 (top)');
  expect(banner()).not.toHaveTextContent('is overheating!');
  expect(screen.getByTestId('demo-tile-5u')).toHaveAttribute('data-hot', 'true');
  expect(screen.getByTestId('demo-tile-5u')).toHaveClass('is-hot');
  // The banner's colours are info tokens, distinct from the alarm and the all-clear.
  const color = rulesFor(CSS, '.demo-banner--recover', null)[0]!.decl.color;
  expect(color).toBe('var(--lab-callout-info-fg)');
  expect(color).not.toBe(rulesFor(CSS, '.demo-banner--danger', null)[0]!.decl.color);
  expect(color).not.toBe(rulesFor(CSS, '.demo-banner--safe', null)[0]!.decl.color);
  await user.click(screen.getByRole('button', { name: 'Resume' }));
  clock.tick(250, 12); // 60 s of experiment: back under
  expect(banner()).toHaveAttribute('data-status', 'protected');
});

test('A7 cue 3: the countdown shows the computed time to 650 °C while warning, drains as time runs, and counts the recovery; none when settled safe', async () => {
  const clock = manualClock();
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  const ref = new DemoSim(Tcool, fRad);
  const tCross = ref.secondsToLimit()!;
  expect(tCross).toBeGreaterThan(100);
  expect(screen.getByTestId('demo-countdown-time')).toHaveTextContent(mss(Math.ceil(tCross)));
  expect(screen.getByTestId('demo-countdown')).toHaveAttribute('aria-hidden', 'true');
  expect(parseFloat(screen.getByTestId('demo-countdown-fill').style.width)).toBe(100);
  clock.tick(250, 8); // 40 s of experiment
  ref.advance(40);
  expect(screen.getByTestId('demo-countdown-time')).toHaveTextContent(mss(Math.ceil(ref.secondsToLimit()!)));
  const w1 = parseFloat(screen.getByTestId('demo-countdown-fill').style.width);
  expect(w1).toBeCloseTo((100 * ref.secondsToLimit()!) / tCross, 1);
  expect(w1).toBeLessThan(100);
  clock.tick(250, 32); // 200 s: over, loop off: no countdown (it is not coming back under)
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(screen.queryByTestId('demo-countdown')).toBeNull();
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(parseFloat(screen.getByTestId('demo-countdown-fill').style.width)).toBe(100);
  ref.advance(160);
  ref.setLoop(true);
  expect(screen.getByTestId('demo-countdown-time')).toHaveTextContent(mss(Math.ceil(ref.secondsToLimit()!)));
  clock.tick(250, 20); // 100 s: protected
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(screen.queryByTestId('demo-countdown')).toBeNull();
});

test('A7 cue 5: the control-loop switch glows while the loop is off and a divertor is heading over or over; static under reduced motion', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(loop()).toHaveClass('demo-switch--nudge');
  expect(heating()).not.toHaveClass('demo-switch--nudge');
  clock.tick(250, 40);
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(loop()).toHaveClass('demo-switch--nudge');
  await user.click(loop());
  expect(loop()).not.toHaveClass('demo-switch--nudge');
  await user.click(loop());
  await user.click(heating()); // heating off: nothing to fix with the loop
  expect(loop()).not.toHaveClass('demo-switch--nudge');
  expect(rulesFor(CSS, '.demo-switch--nudge', null)[0]!.decl.animation).toMatch(/demo-nudge/);
  const still = rulesFor(CSS, '.demo-switch--nudge', /prefers-reduced-motion: reduce/);
  expect(still).toHaveLength(1);
  expect(still[0]!.decl.animation).toBe('none');
  expect(still[0]!.decl['box-shadow']).toMatch(/var\(--lab-/);
});

test('A7 cue 6: the tile and thermometer the banner names carry a target ring in its colour; every tile has a hover title', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  // Warning at t = 0: every tile is equally cold, but the banner (forecast) names 5 top, and so does the target.
  expect(screen.getAllByTestId(/^demo-target-/)).toHaveLength(1);
  expect(screen.getByTestId('demo-target-5u')).toHaveClass('demo-tile-target--warning');
  expect(screen.getByTestId('demo-thermo-5u')).toHaveClass('is-target', 'demo-thermo--warning');
  expect(document.querySelectorAll('.demo-thermo.is-target')).toHaveLength(1);
  clock.tick(250, 40);
  expect(screen.getByTestId('demo-target-5u')).toHaveClass('demo-tile-target--overheating');
  await user.click(loop());
  expect(screen.getByTestId('demo-target-5u')).toHaveClass('demo-tile-target--recovering');
  expect(screen.getByTestId('demo-thermo-5u')).toHaveClass('demo-thermo--recovering');
  clock.tick(250, 20);
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(screen.queryAllByTestId(/^demo-target-/)).toHaveLength(0);
  expect(document.querySelectorAll('.demo-thermo.is-target')).toHaveLength(0);
  // Hover titles read the tile's own temperature.
  const t5 = screen.getByTestId('demo-thermo-5u').getAttribute('aria-label')!.match(/: (\d+) °C/)![1];
  const titles = [...document.querySelectorAll('svg.demo-schematic__svg title')].map((t) => t.textContent);
  expect(titles).toContain(`Divertor 5 top: ${t5} °C`);
  expect(titles.filter((t) => /^Divertor \d (top|bottom): \d+ °C$/.test(t ?? ''))).toHaveLength(10);
  expect(screen.getByTestId('demo-tile-5u').parentElement!.querySelector(':scope > title')).toHaveTextContent(`Divertor 5 top: ${t5} °C`);
});

test('A7 cue 7: the legend shows the coil as icons with one word, no "coil current direction" sentence; the audited wording stays', () => {
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  const legend = screen.getByTestId('demo-legend-coil');
  expect(legend.textContent!.trim()).toBe('coil');
  expect(legend.querySelectorAll('svg')).toHaveLength(2);
  expect(legend.querySelector('.demo-coil--off')).not.toBeNull();
  expect(legend.querySelector('.demo-coil--plus')).not.toBeNull();
  expect(document.body).not.toHaveTextContent('coil current direction');
  expect(screen.getByTestId('demo-field-chip')).toHaveTextContent('Magnetic field: partly corrected — control coils off');
  expect(screen.getByRole('heading', { name: /Divertor weak-spot temperatures \(middle tile\)/ })).toBeInTheDocument();
});

test('A7 cue 8a: the deepest stream colour is a token outside the tile temperature ramp, well away from every tile colour', () => {
  const deep = STREAM_STOPS[STREAM_STOPS.length - 1]![1];
  expect(TEMP_STOPS.map(([, c]) => c)).not.toContain(deep);
  expect(streamColor(1)).toBe(deep);
  const y = hexToRgb(deep);
  let nearest = Infinity;
  for (let T = 30; T <= 800; T += 0.5) {
    const x = hexToRgb(tempColor(T));
    nearest = Math.min(nearest, 255 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]));
  }
  expect(nearest).toBeGreaterThan(25); // in 0–255 RGB units
});

test('A7 cue 8b: heating off gives every divertor a dashed "less" ring and heating on a solid "more" ring', async () => {
  const { user } = await pausedAt(40);
  await user.click(heating());
  const halos = screen.getAllByTestId(/^demo-halo-\d[ul]$/);
  expect(halos).toHaveLength(10);
  for (const h of halos) expect(h).toHaveClass('demo-tile-halo--less');
  for (const r of screen.getAllByTestId(/^demo-halo-ring-/)) expect(r).toHaveAttribute('stroke-dasharray');
  await user.click(heating());
  const again = screen.getAllByTestId(/^demo-halo-\d[ul]$/);
  expect(again).toHaveLength(10);
  for (const h of again) expect(h).toHaveClass('demo-tile-halo--more');
  for (const r of screen.getAllByTestId(/^demo-halo-ring-/)) expect(r).not.toHaveAttribute('stroke-dasharray');
  expect(screen.getByTestId('demo-heat-summary').textContent).toMatch(/^Heat moved: more now reaches /);
});

test('A7 cue 8b: chevrons are closer together and faster on a stream with more power', () => {
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  const r = rels();
  const ids = Object.keys(r);
  const hi = ids.reduce((m, id) => (r[id]! > r[m]! ? id : m));
  const lo = ids.reduce((m, id) => (r[id]! < r[m]! ? id : m));
  expect(r[hi]!).toBeGreaterThan(r[lo]!);
  const step = (id: string) => parseFloat(screen.getByTestId(`demo-sparks-${id}`).style.getPropertyValue('--spark-step'));
  const period = (id: string) => parseFloat(screen.getByTestId(`demo-sparks-${id}`).style.animationDuration);
  expect(step(hi)).toBeLessThan(step(lo));
  expect(period(hi)).toBeLessThan(period(lo));
  // Speed (step per period) is higher too.
  expect(step(hi) / period(hi)).toBeGreaterThan(step(lo) / period(lo));
});

test('A7 cue 8c: the ghost of a shrunk stream is filled by a CSS modifier class, not an inline style', async () => {
  const { user } = await pausedAt(0);
  await user.click(loop());
  const ghost = screen.getByTestId('demo-ghost-5u');
  expect(ghost).toHaveClass('demo-stream-ghost--less');
  expect(ghost.getAttribute('style')).toBeNull();
  // The modifier's fill must win over the base rule's `fill: none`: higher specificity, or equal and later in the file.
  const idx = (sel: string) => CSS.findIndex((r) => r.at.length === 0 && r.selectors.includes(sel) && 'fill' in r.decl);
  const base = idx('.demo-stream-ghost');
  const mod = CSS.findIndex((r) => r.at.length === 0 && 'fill' in r.decl && r.selectors.some((s) => s.includes('.demo-stream-ghost--less')));
  expect(base).toBeGreaterThanOrEqual(0);
  expect(mod).toBeGreaterThanOrEqual(0);
  const modSel = CSS[mod]!.selectors.find((s) => s.includes('.demo-stream-ghost--less'))!;
  const cmp = compareSpecificity(modSel, '.demo-stream-ghost');
  expect(cmp > 0 || (cmp === 0 && mod > base)).toBe(true);
  expect(CSS[mod]!.decl.fill).toMatch(/^var\(--lab-/);
  expect(CSS[base]!.decl.fill).toBe('none');
});

test('A7 cue 4: the chart draws the forecast with its key; the crossing dot is warning-coloured in warning, recovering-coloured when recovering, gone once protected', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  expect(screen.getByTestId('demo-chart-forecast')).toBeInTheDocument();
  expect(screen.getByTestId('demo-chart-forecast-key')).toHaveTextContent('forecast');
  expect(screen.getByTestId('demo-chart-cross')).toHaveClass('demo-chart__cross--warning');
  clock.tick(250, 40);
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(screen.getByTestId('demo-chart-cross')).toHaveClass('demo-chart__cross--recovering');
  expect(rulesFor(CSS, '.demo-chart__cross--warning', null)[0]!.decl.stroke).toBe('var(--lab-callout-warn-fg)');
  expect(rulesFor(CSS, '.demo-chart__cross--recovering', null)[0]!.decl.stroke).toBe('var(--lab-callout-info-fg)');
  await user.click(loop());
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(screen.getByTestId('demo-chart-forecast')).toBeInTheDocument();
  expect(screen.queryByTestId('demo-chart-cross')).toBeNull();
  expect(TM5H_LIMIT_C).toBe(650);
});

test('A7 How it works explains each new cue in one short line, as the model\'s prediction', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const signs = screen.getByTestId('demo-how-signs');
  expect(signs).toHaveTextContent("model's forecast");
  expect(signs).toHaveTextContent("model's prediction");
  expect(signs).toHaveTextContent('A dashed ring: less');
  expect(signs).toHaveTextContent('The dashed line on the chart');
});

test('D9 How it works describes the forecast line as on screen: no colour word, and the dot only when a crossing is forecast', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const signs = screen.getByTestId('demo-how-signs');
  expect(signs).not.toHaveTextContent(/grey|gray/i);
  expect(signs).toHaveTextContent('a dot appears only where it is forecast to cross 650 °C');
  // The line's colour is the muted text colour (dark in light theme), not a grey token.
  expect(rulesFor(CSS, '.demo-chart__forecast', null)[0]!.decl.stroke).toBe('var(--lab-color-text-muted)');
});

test('D8 the small print glosses its jargon on first use, and How it works uses two columns on wide screens', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const panel = screen.getByRole('tabpanel', { name: 'How it works' });
  expect(panel).toHaveTextContent('ECRH (heating by microwaves)');
  expect(panel).toHaveTextContent('trim coils: extra magnets that already even out the field in part; on throughout here');
  expect(panel).toHaveTextContent(`time constant ${TM5H_TAU_S} s: how fast a tile warms`);
  expect(panel).toHaveTextContent('EMC3-Lite, a computer model of where the heat lands');
  expect(panel).toHaveTextContent('MW/m² (megawatts of heat per square metre of tile)');
  // Each gloss comes at the term's first use.
  const text = panel.textContent!;
  for (const [term, gloss] of [['ECRH', 'ECRH (heating by'], ['trim coils', 'trim coils: extra'], ['MW/m²', 'MW/m² (megawatts'], ['EMC3-Lite', 'EMC3-Lite, a computer'], ['time constant', `time constant ${TM5H_TAU_S} s: how`]] as const) {
    expect(text.indexOf(term), term).toBe(text.indexOf(gloss));
  }
  const wide = rulesFor(CSS, '.demo-how', /min-width: 1000px/);
  expect(wide).toHaveLength(1);
  expect(wide[0]!.decl['grid-template-columns']).toBe('minmax(0, 1fr) minmax(0, 1fr)');
  expect(panel.querySelector('.demo-how__story')).not.toBeNull();
  expect(panel.querySelector('.demo-how__small-print')!.parentElement).toBe(panel.querySelector('.demo-how'));
});

test('A7 the countdown is labelled experiment time (title) and screen readers get one fixed sentence per countdown, not a ticking one', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  const ref = new DemoSim(Tcool, fRad);
  const words = screen.getByTestId('demo-countdown-words');
  expect(words).toHaveClass('lab-visually-hidden');
  expect(banner()).toContainElement(words);
  const first = `The model forecasts it passes the limit at ${mss(Math.ceil(ref.secondsToLimit()!))} experiment time.`;
  expect(words).toHaveTextContent(first);
  expect(screen.getByTestId('demo-countdown')).toHaveAttribute('title', expect.stringMatching(/^Experiment time until/));
  clock.tick(250, 8); // 40 s later: the visible countdown moved, the sentence did not
  expect(screen.getByTestId('demo-countdown-words')).toHaveTextContent(first);
  expect(screen.getByTestId('demo-countdown-time')).not.toHaveTextContent(mss(Math.ceil(ref.secondsToLimit()!)));
  clock.tick(250, 32); // 200 s: overheating, loop off: no countdown, no sentence
  expect(screen.queryByTestId('demo-countdown-words')).toBeNull();
  await user.click(loop());
  ref.advance(200);
  ref.setLoop(true);
  expect(screen.getByTestId('demo-countdown-words')).toHaveTextContent(
    `The model forecasts it is back under the limit at ${mss(Math.ceil(200 + ref.secondsToLimit()!))} experiment time.`);
});

test('D2 the banner keeps one height in every state: a fixed grid, one-line title, two reserved detail lines and a countdown slot that stays when empty', async () => {
  const user = userEvent.setup();
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  const slot = () => banner().querySelector('.demo-countdown');
  expect(slot()).toHaveAttribute('data-testid', 'demo-countdown'); // warning: the countdown
  await user.click(loop()); // protected: no countdown, but its slot stays
  expect(screen.queryByTestId('demo-countdown')).toBeNull();
  expect(slot()).toHaveClass('demo-countdown--empty');
  expect(slot()).toHaveAttribute('aria-hidden', 'true');
  expect(slot()).toBeEmptyDOMElement();
  // The title carries its full text as a hover title (the ellipsis is only a guard).
  expect(banner().querySelector('.demo-banner__title')).toHaveAttribute('title', 'Control loop is protecting the divertors');
  const base = rulesFor(CSS, '.demo-banner', null)[0]!.decl;
  expect(base.display).toBe('grid');
  const title = rulesFor(CSS, '.demo-banner__title', null)[0]!.decl;
  expect(title['white-space']).toBe('nowrap');
  expect(title['text-overflow']).toBe('ellipsis');
  expect(rulesFor(CSS, '.demo-banner__detail', null)[0]!.decl['min-height']).toBe('calc(2 * var(--lab-line-height-md))');
  expect(rulesFor(CSS, '.demo-countdown', null)[0]!.decl['min-width']).toMatch(/^\d+px$/);
  // The switches' height has room for the "standing by" note, so it never grows when the note appears.
  expect(rulesFor(CSS, '.demo-switch', null)[0]!.decl['min-height']).toMatch(/line-height-xl\) \+ var\(--lab-line-height-sm\)/);
  // The field chip's "on" outline is a shadow, not a thicker border (which would move the drawing).
  expect(rulesFor(CSS, '.demo-field-chip.is-on', null)[0]!.decl['border-width']).toBeUndefined();
  expect(rulesFor(CSS, '.demo-field-chip.is-on', null)[0]!.decl.border).toBeUndefined();
});

test('D5 on narrow screens the compact banner sits above the switches (order only: the tab order is unchanged) and reserves two title lines', () => {
  const narrow = /max-width: 599px/;
  expect(rulesFor(CSS, '.demo-banner', narrow)[0]!.decl.order).toBe('-1');
  const t = rulesFor(CSS, '.demo-banner__title', narrow)[0]!.decl;
  expect(t['min-height']).toBe('calc(2 * var(--lab-line-height-lg))');
  expect(t['-webkit-line-clamp']).toBe('2');
  // The banner is not focusable, so moving it does not change the keyboard order (switches first).
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  expect(banner()).not.toHaveAttribute('tabindex');
  expect(banner().querySelector('button, a, [tabindex]')).toBeNull();
});

test('D4 narrow thermometer readings stay at least 11 px, with ▲ / ▼ above the number', () => {
  const value = rulesFor(CSS, '.demo-thermo__value', null)[0]!.decl['font-size'];
  expect(value).toMatch(/^clamp\(var\(--lab-font-size-2xs\)/);
  const narrow = rulesFor(CSS, '.demo-thermo__where', /max-width: 480px/);
  expect(narrow).toHaveLength(1);
  expect(narrow[0]!.decl.display).toBe('block');
  expect(narrow[0]!.decl['font-size']).toBe('1em');
});

test('S8 every tile label clears its own tile\'s target ring (at the top of its pulse), stays inside the drawing and does not overlap another label', () => {
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  const ring = Number(screen.getByTestId('demo-target-5u').getAttribute('r'));
  expect(ring).toBe(TARGET_R);
  for (let u = 0; u < 10; u++) {
    const p = tileLabelPlacement(u);
    // The text starts at the anchor and runs away from the tile: its nearest point is the anchor's horizontal offset.
    expect(Math.abs(p.x - p.tileX), `unit ${u}`).toBeGreaterThanOrEqual(TARGET_R * TARGET_PULSE + 4);
    expect(p.anchor).toBe(p.x > p.tileX ? 'start' : 'end');
    // Room for "888°" (≈ 4 × 17 units at the narrow 28 px) inside the drawing on either side.
    const far = p.anchor === 'start' ? p.x + 70 : p.x - 70;
    expect(far).toBeGreaterThanOrEqual(SCHEMATIC_VIEWBOX.x);
    expect(far).toBeLessThanOrEqual(SCHEMATIC_VIEWBOX.x + SCHEMATIC_VIEWBOX.w);
    expect(p.y - 20).toBeGreaterThanOrEqual(SCHEMATIC_VIEWBOX.y);
    expect(p.y + 22).toBeLessThanOrEqual(SCHEMATIC_VIEWBOX.y + SCHEMATIC_VIEWBOX.h);
  }
  // No two labels' boxes (≈ 70 units wide for "888°", from 20 above to 22 below the baseline) overlap.
  const box = (u: number) => { const p = tileLabelPlacement(u); const x0 = p.anchor === 'start' ? p.x : p.x - 70; return { x0, x1: x0 + 70, y0: p.y - 20, y1: p.y + 22 }; };
  for (let a = 0; a < 10; a++) for (let b = a + 1; b < 10; b++) {
    const A = box(a), B = box(b);
    expect(A.x1 <= B.x0 || B.x1 <= A.x0 || A.y1 <= B.y0 || B.y1 <= A.y0, `labels ${a} and ${b}`).toBe(true);
  }
  // The target pulses no further than TARGET_PULSE.
  const pulse = CSS.find((r) => r.at.some((a) => /keyframes demo-target/.test(a)) && /50%/.test(r.selectors.join()));
  if (pulse) expect(pulse.decl.transform).toBe(`scale(${TARGET_PULSE})`);
  // The aspect ratio matches the drawing's box.
  expect(rulesFor(CSS, '.demo-schematic__svg', null)[0]!.decl['aspect-ratio']).toBe(`${SCHEMATIC_VIEWBOX.w} / ${SCHEMATIC_VIEWBOX.h}`);
});

test('D6 no thermometer is singled out when no unit stands out (all equal at 0:00, heating off and loop on)', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  await user.click(heating());
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'cooling');
  expect(document.querySelectorAll('.demo-thermo.is-hottest, .demo-thermo.is-target')).toHaveLength(0);
  for (const t of screen.getAllByTestId(/^demo-thermo-/)) expect(t.getAttribute('aria-label')).not.toMatch(/hottest/);
  // The hottest reading is bold only: no box (a box reads as "selected").
  expect(rulesFor(CSS, '.demo-thermo.is-hottest', null).some((r) => 'border-color' in r.decl || 'outline' in r.decl)).toBe(false);
});

test('D7 hovering a tile or a thermometer shows its name and temperature', () => {
  const clock = manualClock();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={clock} />);
  clock.tick(250, 8);
  const t = screen.getByTestId('demo-thermo-5u').getAttribute('aria-label')!.match(/: (\d+) °C/)![1];
  expect(screen.getByTestId('demo-tile-5u').parentElement!.querySelector(':scope > title')).toHaveTextContent(`Divertor 5 top: ${t} °C`);
  const thermo = screen.getByTestId('demo-thermo-5u');
  const titled = [...thermo.querySelectorAll('[title]')];
  expect(titled.length).toBe(2);
  for (const el of titled) {
    expect(el).toHaveAttribute('title', `Divertor 5 top: ${t} °C`);
    expect(el).toHaveAttribute('aria-hidden', 'true'); // not read twice as a description
  }
  expect(thermo).not.toHaveAttribute('title');
});

test('D2 (600–1179 px) the note cannot widen or grow a switch: equal switch columns, a wrapping note and two reserved note lines on the loop switch', async () => {
  const user = userEvent.setup();
  render(<DemoContent Tcool={Tcool} fRad={fRad} clockImpl={manualClock()} />);
  expect(loop()).toHaveClass('demo-switch--note-slot');
  expect(heating()).not.toHaveClass('demo-switch--note-slot');
  await user.click(heating());
  await user.click(loop());
  expect(within(loop()).getByTestId('demo-switch-note')).toBeInTheDocument();
  expect(loop()).toHaveClass('demo-switch--note-slot'); // the same class with or without the note: no layout change
  const band = /min-width: 600px\) and \(max-width: 1179px/;
  expect(rulesFor(CSS, '.demo-switch', band)[0]!.decl.flex).toBe('1 1 0');
  expect(rulesFor(CSS, '.demo-switch__note', band)[0]!.decl['white-space']).toBe('normal');
  expect(rulesFor(CSS, '.demo-switch--note-slot', band)[0]!.decl['min-height']).toMatch(/2 \* var\(--lab-line-height-sm\)/);
});

test('D2/D5 (narrow) the countdown has its own reserved row, so the title and detail get the full width; three detail lines on the smallest phones', () => {
  const narrow = /max-width: 599px/;
  expect(rulesFor(CSS, '.demo-banner', narrow)[0]!.decl['grid-template-areas']).toBe("'icon title title' 'detail detail detail' 'count count count'");
  expect(rulesFor(CSS, '.demo-countdown', narrow)[0]!.decl['min-height']).toBe('var(--lab-line-height-lg)');
  const smallest = rulesFor(CSS, '.demo-banner__detail', /max-width: 380px/)[0]!.decl;
  expect(smallest['min-height']).toBe('calc(3 * var(--lab-line-height-xs))');
  expect(smallest['-webkit-line-clamp']).toBe('3');
});
