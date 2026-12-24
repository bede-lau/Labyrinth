// The control panel of the W7-X Model view (D-065; the former Demo's tests): the two switches, the plain-words banner, the
// countdown, the 3D labels' cues, the footnote and the How-it-works tab, on the real Tm5hLoopSim (tm5hLoopSim.ts) riding on
// a stand-in for the plasma simulation that only keeps time. The whole view is tested in GeometryView.test.tsx.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState, useSyncExternalStore } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HeatfieldArtifact } from '../../heatfield/types';
import type { Simulation } from '../../heatfield/sim';
import { Tm5hLoopSim } from '../tm5hLoopSim';
import { sceneLabels, shownCues } from './cues';
import { GuardPanel, bannerWords } from './GuardPanel';
import { GuardSim, TIME_ACCEL, TM5H_LIMIT_C, TM5H_TAU_S, guardNumbers } from './guardSim';
import { clock as mss } from './Readouts';
import { parseCss, rulesFor } from '../../../design/cssRules';
import { SHARES_TRIM, SHARES_TRIM_CC, tm5hOnsetMW } from '../tm5hLoop';
import { TM5H_EMC3_PEAK_MW_M2, TM5H_EMC3_UNIT_MW } from '../middleTarget';

const RAW = readFileSync(resolve(__dirname, '../../../../../artifacts/heatfield.json'), 'utf8');
const saved: HeatfieldArtifact = JSON.parse(RAW);
const Tcool = saved.model.parameters.Tcool.value;
const fRad = saved.model.parameters.fRad.value;

const IDS = ['D1', 'D2', 'D3', 'D4', 'D5'];

/** The control panel on a TM5h loop whose plasma simulation only keeps time; each tick is one frame of `ms` wall time. */
function manualClock() {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((fn) => fn());
  const plasma = {
    time: 0, absoluteTime: 0, f: fRad, setCorrection() {}, refresh: changed,
    subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); },
    reset() { plasma.time = 0; changed(); },
  };
  const loop = new Tm5hLoopSim(plasma as unknown as Simulation, saved);
  const clock = {
    loop,
    running: true,
    tick(ms: number, times = 1) {
      for (let i = 0; i < times; i++) act(() => {
        vi.advanceTimersByTime(ms);
        if (clock.running) { plasma.time = Math.round(1000 * plasma.time + ms) / 1000; changed(); }
      });
    },
  };
  return clock;
}
type Clock = ReturnType<typeof manualClock>;

/** The 3D scene's D1–D5 labels, as HeatScene writes them. */
function Labels({ loop }: { loop: Tm5hLoopSim }) {
  useSyncExternalStore((fn) => loop.subscribe(fn), () => loop.version);
  return <>{sceneLabels(loop, IDS).map((r, k) => (
    <span key={k} data-testid={`label-${k + 1}`} data-hot={r.hot} data-cue={r.cue ?? ''} data-target={r.target ?? ''}>{r.text}</span>))}</>;
}

function Panel({ clock, mainLimitC }: { clock: Clock; mainLimitC?: number }) {
  const { loop } = clock;
  const [running, setRunning] = useState(true);
  const run = (on: boolean) => { clock.running = on; setRunning(on); };
  return (
    <GuardPanel sim={loop.guard} subscribe={(fn) => loop.subscribe(fn)} version={() => loop.version}
      onHeating={(on) => loop.setHeating(on)} onLoop={(on) => loop.setLoop(on)} onRestart={() => loop.restart()}
      onCues={() => loop.sim.refresh()} running={running} setRunning={run} mainLimitC={mainLimitC} details={<p>the experts' details</p>}>
      <Labels loop={loop} />
    </GuardPanel>
  );
}

const label = (k: number) => screen.getByTestId(`label-${k}`);
/** The control coils carrying current in the 3D scene (module 2's share of the n = 2 pattern is zero). */
const litCoils = (clock: Clock) => clock.loop.coilCurrentsKA().filter((kA) => Math.abs(kA) > 0.001).length;

// The cues expire by a timer: fake it, so the tests do not wait. (testing-library looks for fake timers under `jest`.)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const setup = () => userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

const heating = () => screen.getByRole('switch', { name: /Heating power/ });
const loop = () => screen.getByRole('switch', { name: /Control loop/ });
const banner = () => screen.getByTestId('guard-banner');

test('A7 both switches render with the start state (heating on, loop off) and toggle by click and keyboard', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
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
  render(<Panel clock={clock} />);
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(banner()).toHaveTextContent('Divertor 5 (top) will overheat Turn on the control loop.');
  clock.tick(100, 60); // 6.0 s wall = 120 s of experiment: not yet
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(clock.loop.guard.t).toBeCloseTo(120, 6);
  clock.tick(100, 3); // 6.3 s wall = 126 s
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(banner()).toHaveTextContent('Divertor 5 (top) is too hot! Turn on the control loop.');
  expect(label(5)).toHaveAttribute('data-hot', 'true');
  expect(screen.getByTestId('guard-thermo-5u')).toHaveAccessibleName(/Divertor 5 top: \d+ °C, over the 650 °C limit \(hottest\)/);
  // Coils dark with the loop off.
  expect(litCoils(clock)).toBe(0);
});

test('A7 switching the loop on: the coils light, heat moves off the hot divertor, and the banner reports protection', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(250, 40); // 10 s wall = 200 s: overheating
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  const powerBefore = clock.loop.drawnPowers()[4]!;
  await user.click(loop());
  clock.tick(50);
  expect(litCoils(clock)).toBe(4);
  expect(clock.loop.drawnPowers()[4]!).toBeLessThan(powerBefore);
  // Still over for a moment, cooling: the banner says the loop is acting (not the red alarm).
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(banner()).toHaveTextContent('Cooling down Still over 650 °C.');
  clock.tick(250, 12); // 3 s wall = 60 s of experiment: back under 650 °C (≈ 48 s)
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(banner()).toHaveTextContent('Safe: the heat is spread out The coils changed the magnetic field.');
  expect(label(5)).toHaveAttribute('data-hot', 'false');
  expect(screen.getAllByTestId('guard-chart-loop-on')).toHaveLength(1);
});

test('A7 the field chip reads the live coil current and the change cues show where heat moved, for a few seconds', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(100, 5);
  const chip = screen.getByTestId('guard-field-chip');
  expect(chip).toHaveTextContent(/^Magnetic field: uneven$/);
  expect(label(5)).toHaveAttribute('data-cue', '');
  await user.click(loop());
  clock.tick(100);
  expect(chip).toHaveTextContent(/^Magnetic field: evened out by the control coils \(480\sA\)$/);
  expect(label(5)).toHaveAttribute('data-cue', 'less');
  expect([1, 2, 3, 4].some((k) => label(k).dataset.cue === 'more')).toBe(true);
  // The thermometers ring all ten, the bottom divertors (not drawn on the model) included: exactly the units that changed.
  const tubes = () => ['1l', '2l', '3l', '4l', '5l', '1u', '2u', '3u', '4u', '5u'].map((id) => screen.getByTestId(`guard-thermo-${id}`).querySelector<HTMLElement>('.guard-thermo__tube')!);
  expect(tubes().map((t) => t.dataset.cue ?? null)).toEqual(clock.loop.guard.cues());
  expect(tubes().slice(0, 5).some((t) => t.dataset.cue)).toBe(true);
  expect(tubes()[9]!.style.outline).toContain('dashed');
  // A cue is an arrow and a word, not only a ring; every divertor's label is its number and temperature.
  expect(label(5)).toHaveTextContent(/^5 · \d+\s°C ↓ less$/);
  expect(screen.getByTestId('guard-thermo-5u').querySelector('.guard-thermo__cue')).toHaveTextContent('↓');
  clock.tick(250, 17); // past 4 s of wall time
  expect(label(5)).toHaveAttribute('data-cue', '');
  expect(label(5)).toHaveTextContent(/^5 · \d+\s°C$/);
  expect(document.querySelector('.guard-thermo__cue')).toBeNull();
  expect(tubes().every((t) => t.dataset.cue === undefined && !t.style.outline)).toBe(true);
  await user.click(loop());
  clock.tick(100);
  expect(chip).toHaveTextContent('uneven');
});

test('A7 heating off: the banner says cooling down and the coils go dark even with the loop on', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  await user.click(loop());
  clock.tick(100, 5);
  expect(banner()).toHaveAttribute('data-status', 'protected');
  await user.click(heating());
  clock.tick(100);
  expect(banner()).toHaveAttribute('data-status', 'cooling');
  expect(banner()).toHaveTextContent('Heating off, cooling down');
  expect(litCoils(clock)).toBe(0);
  expect(clock.loop.drawnPowers()[4]!).toBe(0);
});

test('A7 Pause stops the clock and Restart goes back to cold at the starting switches (heating on, loop off)', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(250, 8);
  expect(clock.loop.guard.t).toBeCloseTo(40, 6);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  clock.tick(250, 8);
  expect(clock.loop.guard.t).toBeCloseTo(40, 6);
  await user.click(loop());
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  expect(clock.loop.guard.t).toBeCloseTo(0, 6);
  expect(loop()).toHaveAttribute('aria-checked', 'false');
  expect(heating()).toHaveAttribute('aria-checked', 'true');
  // From a pause it also runs again: a replay that stands still looks broken (D-066).
  expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  clock.tick(250, 8);
  expect(clock.loop.guard.t).toBeGreaterThan(0);
});

test('D1 Restart replays the story: from heating off + loop on it goes back to 0:00, heating on, loop off, and the warning plays again', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  await user.click(heating());
  await user.click(loop());
  clock.tick(250, 8);
  expect(banner()).toHaveAttribute('data-status', 'cooling');
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  expect(clock.loop.guard.t).toBeCloseTo(0, 6);
  expect(heating()).toHaveAttribute('aria-checked', 'true');
  expect(loop()).toHaveAttribute('aria-checked', 'false');
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(screen.getByTestId('guard-field-chip')).toHaveTextContent('uneven');
  expect(screen.queryAllByTestId('guard-chart-loop-on')).toHaveLength(0);
  clock.tick(250, 40); // the story plays again: overheating with the loop off
  expect(banner()).toHaveAttribute('data-status', 'overheating');
});

test('A7 the footnote says model, not a live machine, ×20, and its link opens How it works with the computed numbers', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  const foot = screen.getByTestId('guard-footnote');
  expect(foot).toHaveTextContent('a fusion machine in Germany. Not live.');
  expect(foot).toHaveTextContent('20× faster than real');
  expect(within(foot).getByText('Model')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Model' })).toHaveAttribute('aria-selected', 'true');
  await user.click(within(foot).getByRole('button', { name: 'How it works' }));
  const how = screen.getByRole('tab', { name: 'How it works' });
  expect(how).toHaveAttribute('aria-selected', 'true');
  expect(how).toHaveFocus();
  const panel = screen.getByRole('tabpanel', { name: 'How it works' });
  const n = guardNumbers(Tcool, fRad);
  expect(panel).toHaveTextContent(`settles at ${Math.round(n.settled.off)} °C`);
  expect(panel).toHaveTextContent(`${Math.round(n.band.on[0])}–${Math.round(n.band.on[1])} °C with it on`);
  expect(panel).toHaveTextContent('Gao et al.');
  expect(panel).toHaveTextContent('Naujoks et al.');
  // Arrow keys move between the two tabs.
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('tab', { name: 'Model' })).toHaveFocus();
  expect(screen.getByRole('tab', { name: 'Model' })).toHaveAttribute('aria-selected', 'true');
});

test('A7 while paused the switches still act: loop on shows protection wording, an evened-out field, lit coils and cues', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(250, 40); // 200 s of experiment: overheating
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  const before = clock.loop.guard.t;
  await user.click(loop());
  expect(clock.loop.guard.t).toBe(before); // no time has passed
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(screen.getByTestId('guard-field-chip')).toHaveTextContent('evened out by the control coils');
  expect(litCoils(clock)).toBe(4);
  expect(label(5)).toHaveAttribute('data-cue', 'less');
  await user.click(heating());
  expect(litCoils(clock)).toBe(0);
  expect(screen.getByTestId('guard-field-chip')).toHaveTextContent('uneven');
  // Still over and cooling, but because the heating is off: the banner must not claim the coils are on.
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(banner()).not.toHaveTextContent(/coils/);
  expect(banner()).toHaveTextContent('Cooling down Still over 650 °C.');
});

test('A7 from cold, switching the loop on reads "protecting" at once (no frame needed)', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'protected');
});

test('A7 How it works pauses the simulation; going back resumes it (and a pause chosen before stays)', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(250, 4); // 0:20
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  clock.tick(250, 8);
  await user.click(screen.getByRole('tab', { name: 'Model' }));
  expect(clock.loop.guard.t).toBeCloseTo(20, 6);
  clock.tick(250, 4);
  expect(clock.loop.guard.t).toBeCloseTo(40, 6);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  await user.click(screen.getByRole('tab', { name: 'Model' }));
  clock.tick(250, 4);
  expect(clock.loop.guard.t).toBeCloseTo(40, 6);
  expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
});

test('D7/S9 the model panel is no extra tab stop (its first content, the heating switch, takes focus); How it works, which starts with text, is focusable', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  const panel = screen.getByRole('tabpanel', { name: 'Model' });
  expect(panel).not.toHaveAttribute('tabindex');
  screen.getByRole('tab', { name: 'Model' }).focus();
  await user.tab();
  expect(heating()).toHaveFocus();
  expect(document.querySelector('#guard-panel-how')).toHaveAttribute('tabindex', '0');
  // Its only control is the closed fold with the sources.
  expect([...document.querySelectorAll('#guard-panel-how :is(button, a, input, summary, [tabindex])')].map((e) => e.textContent)).toEqual(['Sources and limits']);
  expect(screen.getByTestId('guard-field-chip')).not.toHaveAttribute('role');
});

test('A7 the field chip does not announce (the banner does)', () => {
  render(<Panel clock={manualClock()} />);
  expect(screen.getByTestId('guard-field-chip')).not.toHaveAttribute('role');
});

test('A7 after a switch the changed divertors are marked more/less for a few seconds, also while paused; the words are for screen readers', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(250, 40);
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  await user.click(loop());
  expect(label(5)).toHaveAttribute('data-cue', 'less');
  const summary = screen.getByTestId('guard-heat-summary');
  expect(summary).toHaveClass('lab-visually-hidden');
  expect(summary).toHaveAttribute('role', 'status');
  // It names all ten units' changes, also the bottom ones the scene does not draw.
  expect(summary.textContent).toMatch(/^Heat moved: less now reaches [^;]*divertor 5 top[^;]*; more now reaches divertor /);
  expect(summary.textContent).toMatch(/bottom/);
  clock.tick(1000, 3); // 3 s: still shown
  expect(label(5)).toHaveAttribute('data-cue', 'less');
  clock.tick(1000, 2); // past 4 s, still paused: the timer removes them
  expect(label(5)).toHaveAttribute('data-cue', '');
  expect(summary).toBeEmptyDOMElement();
  expect(clock.loop.guard.t).toBeCloseTo(200, 6); // no time passed while paused
});

test('A7 the banner has a title and at most one short line in every state, without dashes or the internal words', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  const said = () => [banner().querySelector('.guard-banner__title')!.textContent, banner().querySelector('.guard-banner__detail')?.textContent ?? null];
  const seen: Record<string, (string | null)[]> = {};
  const note = () => { seen[banner().dataset.status!] = said(); };
  note();
  clock.tick(250, 40);
  note();
  await user.click(loop());
  note();
  clock.tick(250, 20);
  note();
  await user.click(heating());
  note();
  expect(seen).toEqual({
    warning: ['Divertor 5 (top) will overheat', 'Turn on the control loop.'],
    overheating: ['Divertor 5 (top) is too hot!', 'Turn on the control loop.'],
    recovering: ['Cooling down', `Still over ${TM5H_LIMIT_C} °C.`],
    protected: ['Safe: the heat is spread out', 'The coils changed the magnetic field.'],
    cooling: ['Heating off, cooling down', null],
  });
});

test('D-066 the banner with the coils on and the prediction still over the limit says the coils are not enough; safe names no divertor', () => {
  const words = (over: Partial<GuardSim>) => bannerWords(({
    hottest: () => ({ unit: 9, tempC: 700 }), bannerUnit: () => 9, heating: true, loop: true, icc: 480, ...over,
  } as unknown as GuardSim), 'overheating');
  expect(words({})).toEqual({ title: 'Divertor 5 (top) is too hot!', detail: 'The coils are not enough.' });
  expect(words({ heating: false } as Partial<GuardSim>).detail).toBeNull();
  expect(bannerWords(new GuardSim(Tcool, fRad), 'safe')).toEqual({ title: 'All divertors are safe', detail: null });
});

test('A7 loop on with no heat to spread reads "standing by" as the switch description; it goes once the coils are on', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  expect(screen.queryByTestId('guard-switch-note')).toBeNull();
  await user.click(heating()); // heating off
  await user.click(loop()); // loop on: nothing to protect
  expect(loop()).toHaveAttribute('aria-checked', 'true');
  const note = within(loop()).getByTestId('guard-switch-note');
  expect(note).toHaveTextContent('standing by');
  expect(screen.getByRole('switch', { name: 'Control loop' })).toHaveAccessibleDescription('standing by');
  expect(loop()).toHaveAttribute('aria-describedby', note.id);
  await user.click(heating()); // heating on: the forecast is over 650 °C at 0 A, so the coils go on
  expect(screen.queryByTestId('guard-switch-note')).toBeNull();
  expect(loop()).not.toHaveAttribute('aria-describedby');
  expect(screen.getByTestId('guard-field-chip')).toHaveTextContent('evened out');
});

test('A7 tab order: both switches come before Pause and Restart', () => {
  render(<Panel clock={manualClock()} />);
  const order = [heating(), loop(), screen.getByRole('button', { name: 'Pause' }), screen.getByRole('button', { name: 'Restart' })];
  for (let i = 1; i < order.length; i++) {
    expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});

test('A7 the small print states the power window, the tile loads and the main-tile limit, all computed', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} mainLimitC={saved.model.parameters.tileLimit.value} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const n = guardNumbers(Tcool, fRad);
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
  const win = screen.getByTestId('guard-how-window');
  expect(win).toHaveTextContent('“loaded to the limit in almost all plasma discharges”, despite use of the trim and control coils');
  expect(win).toHaveTextContent(`below ${one(n.onsetMW.trim)} MW the tile stays under 650 °C without the control coils; between ${one(n.onsetMW.trim)} and ${one(n.onsetMW.cc)} MW the coils are needed and enough (this scenario runs at 3.6 MW); above ${one(n.onsetMW.cc)} MW they cannot keep it under.`);
  const unc = screen.getByTestId('guard-how-uncertainty');
  expect(unc).toHaveTextContent(`${two(n.loadMWm2.off)} MW/m² with the loop off (above that rating)`);
  expect(unc).toHaveTextContent(`if the tile's real capability is below ${two(n.loadMWm2.on)} MW/m², the hottest middle tile passes 650 °C even with the loop on`);
  expect(screen.getByTestId('guard-how-sharing')).toHaveTextContent('at 1.8 MW of heating');
  expect(screen.getByTestId('guard-how-sharing')).toHaveTextContent('each a single discharge');
  expect(screen.getByTestId('guard-how-weak-spot')).toHaveTextContent('Each divertor has a weak spot');
  expect(screen.getByRole('tabpanel', { name: 'How it works' })).toHaveTextContent('main targets are rated for 1200 °C');
  expect(screen.getByTestId('guard-how-loop')).toHaveTextContent('uses a model to predict');
});

const CSS = parseCss(readFileSync(resolve(__dirname, 'guard.css'), 'utf8'));
/** Paused at `seconds` of experiment time (heating on, loop off). */
async function pausedAt(seconds: number) {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  if (seconds > 0) clock.tick(250, Math.round(seconds / (0.25 * TIME_ACCEL)));
  await user.click(screen.getByRole('button', { name: 'Pause' }));
  return { user, clock };
}

test('A7 cue 1: after loop on, divertors that lose power get a DASHED (less) ring, those that gain a SOLID (more) ring; in the scene and on the thermometers', async () => {
  const { user, clock } = await pausedAt(0);
  const before = clock.loop.drawnPowers();
  await user.click(loop());
  const after = clock.loop.drawnPowers();
  const seen = before.map((b, k) => {
    const d = after[k]! - b;
    const want = Math.abs(d) < 0.08 ? '' : d < 0 ? 'less' : 'more';
    expect(label(k + 1), `D${k + 1}`).toHaveAttribute('data-cue', want);
    return want;
  });
  expect(seen).toContain('less');
  expect(seen).toContain('more');
  expect(before[4]! - after[4]!).toBeGreaterThan(0.08);
  const ring = (cue: string) => CSS.filter((r) => r.selectors.some((x) => x.includes(`[data-cue='${cue}']`))).map((r) => JSON.stringify(r.decl)).join();
  expect(ring('less')).toMatch(/dashed/);
  expect(ring('more')).toMatch(/solid/);
});

test('A7 cue 2: loop on while 5 top is over 650 °C reads "recovering" (blue, own icon), the 3D label keeps its red style; then protected', async () => {
  const { user, clock } = await pausedAt(200);
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(banner()).toHaveClass('guard-banner--danger');
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(banner()).toHaveClass('guard-banner--recover');
  expect(banner()).not.toHaveClass('guard-banner--danger');
  expect(banner()).not.toHaveClass('guard-banner--safe');
  expect(screen.getByTestId('guard-banner').querySelector('[data-icon]')).toHaveAttribute('data-icon', 'cooling-down');
  expect(banner()).toHaveTextContent('Cooling down');
  expect(banner()).not.toHaveTextContent('too hot');
  expect(label(5)).toHaveAttribute('data-hot', 'true');
  // The banner's colours are info tokens, distinct from the alarm and the all-clear.
  const color = rulesFor(CSS, '.guard-banner--recover', null)[0]!.decl.color;
  expect(color).toBe('var(--lab-callout-info-fg)');
  expect(color).not.toBe(rulesFor(CSS, '.guard-banner--danger', null)[0]!.decl.color);
  expect(color).not.toBe(rulesFor(CSS, '.guard-banner--safe', null)[0]!.decl.color);
  await user.click(screen.getByRole('button', { name: 'Resume' }));
  clock.tick(250, 12); // 60 s of experiment: back under
  expect(banner()).toHaveAttribute('data-status', 'protected');
});

test('A7 cue 3: the bar drains with the computed time to 650 °C while warning, and again while recovering; it has no digits (they would run ×20); none when settled safe', async () => {
  const clock = manualClock();
  const user = setup();
  render(<Panel clock={clock} />);
  const ref = new GuardSim(Tcool, fRad);
  const tCross = ref.secondsToLimit()!;
  expect(tCross).toBeGreaterThan(100);
  expect(screen.getByTestId('guard-countdown')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByTestId('guard-countdown').textContent).toBe('');
  expect(parseFloat(screen.getByTestId('guard-countdown-fill').style.width)).toBe(100);
  clock.tick(250, 8); // 40 s of experiment
  ref.advance(40);
  const w1 = parseFloat(screen.getByTestId('guard-countdown-fill').style.width);
  expect(w1).toBeCloseTo((100 * ref.secondsToLimit()!) / tCross, 1);
  expect(w1).toBeLessThan(100);
  clock.tick(250, 32); // 200 s: over, loop off: no countdown (it is not coming back under)
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(screen.queryByTestId('guard-countdown')).toBeNull();
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(parseFloat(screen.getByTestId('guard-countdown-fill').style.width)).toBe(100);
  clock.tick(250, 20); // 100 s: protected
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(screen.queryByTestId('guard-countdown')).toBeNull();
});

test('A7 cue 5: the control-loop switch glows while the loop is off and a divertor is heading over or over; static under reduced motion', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  expect(banner()).toHaveAttribute('data-status', 'warning');
  expect(loop()).toHaveClass('guard-switch--nudge');
  expect(heating()).not.toHaveClass('guard-switch--nudge');
  clock.tick(250, 40);
  expect(banner()).toHaveAttribute('data-status', 'overheating');
  expect(loop()).toHaveClass('guard-switch--nudge');
  await user.click(loop());
  expect(loop()).not.toHaveClass('guard-switch--nudge');
  await user.click(loop());
  await user.click(heating()); // heating off: nothing to fix with the loop
  expect(loop()).not.toHaveClass('guard-switch--nudge');
  expect(rulesFor(CSS, '.guard-switch--nudge', null)[0]!.decl.animation).toMatch(/guard-nudge/);
  const still = rulesFor(CSS, '.guard-switch--nudge', /prefers-reduced-motion: reduce/);
  expect(still).toHaveLength(1);
  expect(still[0]!.decl.animation).toBe('none');
  expect(still[0]!.decl['box-shadow']).toMatch(/var\(--lab-/);
});

test('A7 cue 6: the 3D label and thermometer the banner names carry a target ring in its colour', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  // Warning at t = 0: every tile is equally cold, but the banner (forecast) names 5 top, and so does the target.
  expect([1, 2, 3, 4, 5].filter((k) => label(k).dataset.target)).toEqual([5]);
  expect(label(5)).toHaveAttribute('data-target', 'warning');
  expect(screen.getByTestId('guard-thermo-5u')).toHaveClass('is-target', 'guard-thermo--warning');
  expect(document.querySelectorAll('.guard-thermo.is-target')).toHaveLength(1);
  clock.tick(250, 40);
  expect(label(5)).toHaveAttribute('data-target', 'overheating');
  await user.click(loop());
  expect(label(5)).toHaveAttribute('data-target', 'recovering');
  expect(screen.getByTestId('guard-thermo-5u')).toHaveClass('guard-thermo--recovering');
  clock.tick(250, 20);
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect([1, 2, 3, 4, 5].filter((k) => label(k).dataset.target)).toEqual([]);
  expect(document.querySelectorAll('.guard-thermo.is-target')).toHaveLength(0);
});

test('D-066 the picture key names the four parts, the coil lights up in it with the coils on, and no switch cue or current sign needs an entry', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  const key = within(screen.getByRole('list', { name: 'What the picture shows' }));
  expect(key.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'plasma ring (hot inside)', 'heat streaming out', 'divertor (plate that catches the heat), top five shown', 'control coil (lights up when on)']);
  const coil = () => screen.getByTestId('guard-key-coil').querySelector<HTMLElement>('.guard-key__coil')!.style.borderColor;
  const off = coil();
  await user.click(loop());
  expect(coil()).not.toBe(off);
  expect(screen.queryByTestId('guard-coil-signs')).toBeNull();
  // One title only: the tab says Model, so the card repeats none.
  expect(screen.getByRole('region', { name: '3D model' }).querySelector('h1, h2, h3')).toBeNull();
  expect(screen.getByRole('heading', { name: /^Divertor temperatures/ })).toHaveTextContent('Divertor temperatures weakest part of each');
});

test('D-066 heating off and on moves every divertor the same way, so no divertor is marked and nothing is announced', async () => {
  const { user, clock } = await pausedAt(40);
  for (const dir of ['less', 'more']) {
    await user.click(heating());
    expect(new Set(clock.loop.guard.cues())).toEqual(new Set([dir])); // the simulation does compare them
    expect([1, 2, 3, 4, 5].map((k) => label(k).dataset.cue)).toEqual(Array(5).fill(''));
    expect(document.querySelector('.guard-thermo__tube[data-cue]')).toBeNull();
    expect(screen.getByTestId('guard-heat-summary')).toBeEmptyDOMElement();
  }
  expect(shownCues(['more', null, 'less'])).toEqual(['more', null, 'less']);
  expect(shownCues(['more', null])).toBeUndefined();
  expect(shownCues(undefined)).toBeUndefined();
});

test('A7 cue 4: the chart draws the forecast with its key; the crossing dot is warning-coloured in warning, recovering-coloured when recovering, gone once protected', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  expect(screen.getByTestId('guard-chart-forecast')).toBeInTheDocument();
  expect(screen.getByTestId('guard-chart-forecast-key')).toHaveTextContent('predicted');
  expect(screen.getByTestId('guard-chart-cross')).toHaveClass('guard-chart__cross--warning');
  clock.tick(250, 40);
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'recovering');
  expect(screen.getByTestId('guard-chart-cross')).toHaveClass('guard-chart__cross--recovering');
  expect(rulesFor(CSS, '.guard-chart__cross--warning', null)[0]!.decl.stroke).toBe('var(--lab-callout-warn-fg)');
  expect(rulesFor(CSS, '.guard-chart__cross--recovering', null)[0]!.decl.stroke).toBe('var(--lab-callout-info-fg)');
  await user.click(loop());
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'protected');
  expect(screen.getByTestId('guard-chart-forecast')).toBeInTheDocument();
  expect(screen.queryByTestId('guard-chart-cross')).toBeNull();
  expect(TM5H_LIMIT_C).toBe(650);
});

test('A7 How it works explains each new cue in one short line, as the model\'s prediction', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const signs = screen.getByTestId('guard-how-signs');
  expect(signs).toHaveTextContent("model's prediction");
  expect(signs).toHaveTextContent('↓ and a dashed ring, less');
  expect(signs).toHaveTextContent('With the coils on: D1 + · D2 off · D3 − · D4 + · D5 −.');
  expect(signs).toHaveTextContent('The dashed line on the chart');
});

test('D9 How it works describes the forecast line as on screen: no colour word, and the dot only when a crossing is forecast', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const signs = screen.getByTestId('guard-how-signs');
  expect(signs).not.toHaveTextContent(/grey|gray/i);
  expect(signs).toHaveTextContent('a dot appears only where it is predicted to cross 650 °C');
  // The line's colour is the muted text colour (dark in light theme), not a grey token.
  expect(rulesFor(CSS, '.guard-chart__forecast', null)[0]!.decl.stroke).toBe('var(--lab-color-text-muted)');
});

test('D8 the small print glosses its jargon on first use', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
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
});

test('A7 screen readers get one fixed sentence per countdown, not a ticking one', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  const ref = new GuardSim(Tcool, fRad);
  const words = screen.getByTestId('guard-countdown-words');
  expect(words).toHaveClass('lab-visually-hidden');
  expect(banner()).toContainElement(words);
  const first = `The model predicts it passes 650 °C at ${mss(Math.ceil(ref.secondsToLimit()!))} on the chart.`;
  expect(words).toHaveTextContent(first);
  expect(screen.getByTestId('guard-countdown')).toHaveAttribute('title', expect.stringMatching(/^Time left until/));
  clock.tick(250, 8); // 40 s later: the bar moved, the sentence did not
  expect(screen.getByTestId('guard-countdown-words')).toHaveTextContent(first);
  expect(document.body).not.toHaveTextContent(/experiment time/i);
  clock.tick(250, 32); // 200 s: overheating, loop off: no countdown, no sentence
  expect(screen.queryByTestId('guard-countdown-words')).toBeNull();
  await user.click(loop());
  ref.advance(200);
  ref.setLoop(true);
  expect(screen.getByTestId('guard-countdown-words')).toHaveTextContent(
    `The model predicts every divertor is back under 650 °C at ${mss(Math.ceil(200 + ref.secondsToLimit()!))} on the chart.`);
});

test('D2 the banner keeps one height in every state: a fixed grid, one-line title, a reserved line under it and a countdown slot that stays when empty', async () => {
  const user = setup();
  const clock = manualClock();
  render(<Panel clock={clock} />);
  const slot = () => banner().querySelector('.guard-countdown');
  expect(slot()).toHaveAttribute('data-testid', 'guard-countdown'); // warning: the countdown
  await user.click(loop()); // protected: no countdown, but its slot stays
  expect(screen.queryByTestId('guard-countdown')).toBeNull();
  expect(slot()).toHaveClass('guard-countdown--empty');
  expect(slot()).toHaveAttribute('aria-hidden', 'true');
  expect(slot()).toBeEmptyDOMElement();
  // The title carries its full text as a hover title (the ellipsis is only a guard).
  expect(banner().querySelector('.guard-banner__title')).toHaveAttribute('title', 'Safe: the heat is spread out');
  const base = rulesFor(CSS, '.guard-banner', null)[0]!.decl;
  expect(base.display).toBe('grid');
  const title = rulesFor(CSS, '.guard-banner__title', null)[0]!.decl;
  expect(title['white-space']).toBe('nowrap');
  expect(title['text-overflow']).toBe('ellipsis');
  expect(base['grid-template-rows']).toBe('auto minmax(var(--lab-line-height-md), auto)');
  expect(rulesFor(CSS, '.guard-countdown', null)[0]!.decl['min-width']).toMatch(/^\d+px$/);
  // The switches' height has room for the "standing by" note, so it never grows when the note appears.
  expect(rulesFor(CSS, '.guard-switch', null)[0]!.decl['min-height']).toMatch(/line-height-xl\) \+ var\(--lab-line-height-sm\)/);
  // The field chip's "on" outline is a shadow, not a thicker border (which would move the drawing).
  expect(rulesFor(CSS, '.guard-field-chip.is-on', null)[0]!.decl['border-width']).toBeUndefined();
  expect(rulesFor(CSS, '.guard-field-chip.is-on', null)[0]!.decl.border).toBeUndefined();
});

test('D5 on narrow screens the compact banner sits above the switches (order only: the tab order is unchanged), with a row kept for the bar', () => {
  const narrow = /max-width: 599px/;
  expect(rulesFor(CSS, '.guard-banner', narrow)[0]!.decl.order).toBe('-1');
  expect(rulesFor(CSS, '.guard-banner', narrow)[0]!.decl['grid-template-areas']).toBe("'icon title' 'icon detail' 'count count'");
  expect(rulesFor(CSS, '.guard-countdown', narrow)[0]!.decl['min-height']).toBe('16px');
  // The banner is not focusable, so moving it does not change the keyboard order (switches first).
  render(<Panel clock={manualClock()} />);
  expect(banner()).not.toHaveAttribute('tabindex');
  expect(banner().querySelector('button, a, [tabindex]')).toBeNull();
});

test('D4 the thermometers: readings of at least 11 px, one limit label for a line drawn across all ten, columns 1 to 5, and top or bottom said by a word or, when narrow, by its drawing', () => {
  render(<Panel clock={manualClock()} />);
  expect(rulesFor(CSS, '.guard-thermo__value', null)[0]!.decl['font-size']).toMatch(/^clamp\(var\(--lab-font-size-2xs\)/);
  const card = screen.getByRole('region', { name: /Divertor temperatures/ });
  expect(card.textContent!.split('650 °C limit')).toHaveLength(2);
  expect(card.querySelectorAll('.guard-thermo__limit')).toHaveLength(10);
  expect([...card.querySelectorAll('.guard-thermos__label')].map((e) => e.textContent)).toEqual(['1', '2', '3', '4', '5']);
  expect([...card.querySelectorAll('.guard-thermo__where')].map((e) => e.textContent)).toEqual(Array(5).fill(['top', 'bottom']).flat());
  expect(card.querySelectorAll('.guard-thermo__where svg')).toHaveLength(10);
  expect(rulesFor(CSS, '.guard-thermo__where > span::first-letter', /max-width: 580px/)[0]!.decl['text-transform']).toBe('uppercase');
});

test('D6 no thermometer is singled out when no unit stands out (all equal at 0:00, heating off and loop on)', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  await user.click(heating());
  await user.click(loop());
  expect(banner()).toHaveAttribute('data-status', 'cooling');
  expect(document.querySelectorAll('.guard-thermo.is-hottest, .guard-thermo.is-target')).toHaveLength(0);
  for (const t of screen.getAllByTestId(/^guard-thermo-/)) expect(t.getAttribute('aria-label')).not.toMatch(/hottest/);
  // The hottest reading is bold only: no box (a box reads as "selected").
  expect(rulesFor(CSS, '.guard-thermo.is-hottest', null).some((r) => 'border-color' in r.decl || 'outline' in r.decl)).toBe(false);
});

test('D7 hovering a thermometer shows its name and temperature', () => {
  const clock = manualClock();
  render(<Panel clock={clock} />);
  clock.tick(250, 8);
  const t = screen.getByTestId('guard-thermo-5u').getAttribute('aria-label')!.match(/: (\d+) °C/)![1];
  const thermo = screen.getByTestId('guard-thermo-5u');
  const titled = [...thermo.querySelectorAll('[title]')];
  expect(titled.length).toBe(2);
  for (const el of titled) {
    expect(el).toHaveAttribute('title', `Divertor 5 top: ${t} °C`);
    expect(el).toHaveAttribute('aria-hidden', 'true'); // not read twice as a description
  }
  expect(thermo).not.toHaveAttribute('title');
});

test('D-066 How it works: under 90 words and one caveat in the open, everything else in one closed fold; nothing of the model or its details shows there', async () => {
  const user = setup();
  render(<Panel clock={manualClock()} />);
  expect(screen.getByText("the experts' details")).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  const story = screen.getByTestId('guard-how-story').textContent!;
  expect(story.trim().split(/\s+/).length).toBeLessThan(90);
  for (const word of ['Plasma', 'magnets', 'ten plates', 'uneven', '650 °C', 'control loop', 'cools']) expect(story).toContain(word);
  expect(screen.getByTestId('guard-how-caveat')).toHaveTextContent('This is a model. Real W7-X operation has not shown this yet (Naujoks et al. 2026).');
  expect(screen.getAllByRole('listitem').filter((li) => li.closest('.guard-how__steps'))).toHaveLength(3);
  const folds = document.querySelectorAll('#guard-panel-how details');
  expect(folds).toHaveLength(1);
  expect(folds[0]).not.toHaveAttribute('open');
  expect(screen.getByText("the experts' details")).not.toBeVisible();
  expect(banner()).not.toBeVisible();
});

test('D-066 nothing has a fixed height, so nothing is cut off or drawn over what follows; expanded, the 3D model takes the full width in the page', () => {
  const heights = CSS.filter((r) => 'height' in r.decl && r.selectors.some((x) => /^(\.guard|\.guard-(panel|main|side|scene)|#guard-panel-how)$/.test(x)));
  expect(heights).toEqual([]);
  expect(CSS.some((r) => r.selectors.some((x) => x.includes('#guard-panel-how')))).toBe(false);
  expect(rulesFor(CSS, ".guard-main:has(.hf-scene[data-expanded='true'])", null)[0]!.decl['grid-template-columns']).toBe('minmax(0, 1fr)');
  const expanded = rulesFor(CSS, ".guard-scene .hf-scene[data-expanded='true'] .hf-scene__canvas", null)[0]!.decl;
  expect(expanded.height).toMatch(/vh/);
  expect(expanded.position).toBeUndefined();
  // The hidden tab panel is really gone: its own display rule would otherwise beat the browser's [hidden].
  expect(rulesFor(CSS, '.guard-panel[hidden]', null)[0]!.decl.display).toBe('none');
});
