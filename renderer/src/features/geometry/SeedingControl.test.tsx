// D-060 (task 01 G13): the manual seeding lever of the W7-X view. Off (target fRad) or At the ceiling (fRadMax) through
// sim.setSeeding, mid-run; the radiated fraction follows with the model's lag τ_rad, so the live TM5h falls. Disabled
// while the control loop is on (the loop owns seeding); the lever always shows the target in force (read from the sim).
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';
import { readTm5h } from './MiddleTargetStatus';
import { SeedingControl } from './SeedingControl';

vi.setConfig({ testTimeout: 60_000 });

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
const group = () => screen.getByRole('radiogroup', { name: 'Seeding (model)' });
const radio = (name: string | RegExp) => within(group()).getByRole('radio', { name });
const hottest = (sim: ReturnType<typeof startupSimulation>) => Math.max(...readTm5h(sim).map((r) => r.tempC));

test('G13 the seeding lever renders Off and At the ceiling (f_rad 0.6, printed from the parameter), Off by default, enabled with the loop off', () => {
  const sim = startupSimulation(art);
  const view = render(<SeedingControl sim={sim} loopOn={false} />);
  expect(sim.model.params.fRadMax).toBe(0.6);
  expect(within(group()).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Off', 'At the ceiling (frad 0.6)']);
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
  expect(radio('At the ceiling (f_rad 0.6)')).toHaveAttribute('aria-checked', 'false');
  within(group()).getAllByRole('radio').forEach((r) => expect(r).toBeEnabled());
  const note = screen.getByTestId('seeding-note').textContent!.replace(/\s+/g, ' ');
  expect(note).toContain('f follows its target with the model\'s lag τrad = 0.09 s (95 % of the step in 3τrad ≈ 0.3 s)');
  expect(note).toContain('Starting again (Power off or a new heating choice) resets it to Off.');
  expect(screen.queryByTestId('seeding-loop-note')).toBeNull();
  view.unmount();
  expect(sim.listenerCount).toBe(0);
});

test('G13 with the control loop on the lever is disabled and says the loop sets seeding; it shows the target the loop commands', () => {
  const sim = startupSimulation(art);
  const view = render(<SeedingControl sim={sim} loopOn />);
  within(group()).getAllByRole('radio').forEach((r) => expect(r).toBeDisabled());
  expect(screen.getByTestId('seeding-loop-note')).toHaveTextContent(/^The control loop sets seeding while it is on; switching the loop off returns seeding to Off\.$/);
  // The loop commands seeding (as LoopController.apply does): the lever follows it.
  act(() => sim.setSeeding(sim.model.params.fRadMax));
  expect(radio(/At the ceiling/)).toHaveAttribute('aria-checked', 'true');
  // The loop switched off (ControlLoop.tsx returns the target to fRad): the lever, enabled again, shows Off.
  act(() => sim.setSeeding());
  view.rerender(<SeedingControl sim={sim} loopOn={false} />);
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
  within(group()).getAllByRole('radio').forEach((r) => expect(r).toBeEnabled());
  expect(screen.queryByTestId('seeding-loop-note')).toBeNull();
});

test('G13 At the ceiling sets sim.seeding to fRadMax mid-run; f follows with the lag τ_rad and the live TM5h falls; Off returns the target to fRad; reset restores Off', async () => {
  const sim = startupSimulation(art); // W7-X today, full correction (the default)
  const p = sim.model.params;
  expect(sim.correction).toBe('full');
  render(<SeedingControl sim={sim} loopOn={false} />);
  const user = userEvent.setup();
  const steps = (s: number) => Math.round(s / p.dt);
  // 10 s unseeded: the hottest TM5h is over its 650 °C limit (the heating swings with a 5 s period, so compare whole periods).
  act(() => sim.advance(steps(10)));
  const before = hottest(sim);
  expect(before).toBeGreaterThan(650);
  expect(sim.f).toBeCloseTo(p.fRad, 12);
  await user.click(radio(/At the ceiling/));
  expect(sim.seeding).toBe(p.fRadMax);
  expect(sim.seeded).toBe(true);
  expect(radio(/At the ceiling/)).toHaveAttribute('aria-checked', 'true');
  // Not at once: after one τ_rad, f has covered 1 − 1/e of the step (the model's exact first-order lag).
  const n = steps(p.tauRad);
  act(() => sim.advance(n));
  const expected = p.fRadMax - (p.fRadMax - p.fRad) * Math.exp(-n * p.dt / p.tauRad);
  expect(sim.f).toBeCloseTo(expected, 9);
  expect(sim.f).toBeGreaterThan(p.fRad);
  expect(sim.f).toBeLessThan(p.fRadMax - 0.05);
  // An unseeded twin at the same time and phase: seeding lowers the hottest TM5h.
  const twin = startupSimulation(art);
  const end = steps(20);
  act(() => sim.advance(end - (sim.state.n - sim.start.n)));
  twin.advance(end);
  expect(sim.time).toBeCloseTo(20, 9);
  expect(sim.f).toBeCloseTo(p.fRadMax, 9);
  const after = hottest(sim);
  expect(after).toBeLessThan(before); // the same phase of the 5 s heating cycle, two periods later
  expect(after).toBeLessThan(hottest(twin));
  expect(Math.round(before)).toBe(1004);
  expect(Math.round(after)).toBe(586);
  // Off: the target returns to fRad and f relaxes back with the same lag.
  await user.click(radio('Off'));
  expect(sim.seeding).toBe(p.fRad);
  expect(sim.seeded).toBe(false);
  act(() => sim.advance(steps(1)));
  expect(sim.f).toBeCloseTo(p.fRad, 3);
  // Reset (back to the spun-up start) restores Off.
  await user.click(radio(/At the ceiling/));
  act(() => sim.reset());
  expect(sim.seeding).toBe(p.fRad);
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
});

test('G13 the lever does not fight the loop: while the loop is on a click changes nothing', async () => {
  const sim = startupSimulation(art);
  render(<SeedingControl sim={sim} loopOn />);
  const user = userEvent.setup();
  await user.click(radio(/At the ceiling/));
  expect(sim.seeding).toBe(sim.model.params.fRad);
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
});
