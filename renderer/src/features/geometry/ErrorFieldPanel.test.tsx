// MODEL.md version 10 (D-051): the W7-X Model view's error-field correction control, the power panel against the
// symmetric split, the Rstd fixtures of Gao et al. 2026 (claimed vs computed, mismatches shown) and the
// "outside the attached model" marker.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { outsideAttached, powerTransfer, sweepOutside } from '../heatfield/transfer';
import { ErrorFieldControl } from './ErrorFieldControl';
import { fiveTargetScenario, meanPowerModel, scenarioHeating, startupSimulation } from './heatedEdge';
import { PowerFlow, shareFixtureRows, twoSignificantDecimals } from './PowerFlow';
import { StrikeMonitor } from './StrikeMonitor';
import { ParticleReadout } from './ParticleReadout';
import { createParticleTracks } from './particleTracks';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);

test('D-051 the correction control: a labelled model radiogroup, default Full with the artifact currents, keyboard operable, one tab stop', async () => {
  const user = userEvent.setup();
  const sim = startupSimulation(art);
  render(<ErrorFieldControl sim={sim} />);
  const group = screen.getByRole('radiogroup', { name: 'Error-field correction (model)' });
  const radios = within(group).getAllByRole('radio');
  expect(radios.map((r) => r.textContent)).toEqual([
    `Full (trim coils ${saved.model.parameters.trimCurrent.value} A + control coils ${saved.model.parameters.controlCurrent.value} A)`,
    'Trim only',
    'None',
  ]);
  expect(screen.getByRole('radio', { name: /^Full/ })).toHaveAttribute('aria-checked', 'true');
  expect(sim.correction).toBe('full');
  // One tab stop: the checked option.
  await user.tab();
  expect(screen.getByRole('radio', { name: /^Full/ })).toHaveFocus();
  await user.keyboard('{ArrowRight}');
  expect(sim.correction).toBe('trim');
  expect(screen.getByRole('radio', { name: 'Trim only' })).toHaveFocus();
  expect(screen.getByRole('radio', { name: 'Trim only' })).toHaveAttribute('aria-checked', 'true');
  await user.keyboard('{End}');
  expect(sim.correction).toBe('none');
  await user.keyboard('{Home}');
  expect(sim.correction).toBe('full');
  // The simulation is the source of truth: a change made elsewhere shows here.
  act(() => sim.setCorrection('none'));
  expect(screen.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
  // It says what the setting is on W7-X.
  expect(screen.getByTestId('error-field-correction')).toHaveTextContent(/once per discharge/);
  expect(screen.getByTestId('error-field-correction')).toHaveTextContent(/not part of the control loop/);
});

test('D-051 before Start reactor the panel shows the steady mean-power split; Full is the symmetric split, so nothing moves', () => {
  const sim = startupSimulation(art);
  const idle = meanPowerModel(art);
  render(<PowerFlow sim={sim} art={art} idle={idle} idleHeating={scenarioHeating(art).mean} />);
  // No heating has reached the edge: the panel says so and uses the steady split at the scenario's mean heating.
  expect(sim.edge().shares.every((v) => v === 0)).toBe(true);
  expect(screen.getByTestId('flow-preview')).toHaveTextContent(/No heating has reached the edge yet/);
  const t = powerTransfer(idle, 0, sim.coils, sim.f, 'full');
  expect(t.shares.reduce((a, b) => a + b, 0)).toBeGreaterThan(1);
  expect(within(screen.getByTestId('flow-row-1')).getAllByRole('cell')[0]).toHaveTextContent(t.shares[1]!.toFixed(2));
  const ring = screen.getByRole('img', { name: /Top view of the torus/ });
  expect(ring).toHaveAccessibleName(/No power is being moved between divertors\./);
  for (const d of t.delta) expect(d).toBe(0);
  // With None before starting, the preview already shows the power moved by the uncorrected error field.
  act(() => sim.setCorrection('none'));
  expect(ring.querySelectorAll('.geo-flow__arrow').length).toBeGreaterThan(0);
  expect(screen.getByTestId('flow-preview')).toBeInTheDocument();
});

test('D-051 with None the error field moves power against the symmetric split, through the edge; the cold divertor is marked outside the attached model', () => {
  const sim = startupSimulation(art);
  const dt = sim.model.params.dt;
  sim.advance(Math.round(1 / dt)); // heating on and filled
  render(<PowerFlow sim={sim} art={art} idle={meanPowerModel(art)} />);
  const ring = screen.getByRole('img', { name: /Top view of the torus/ });
  expect(ring.querySelectorAll('.geo-flow__arrow')).toHaveLength(0);
  expect(screen.queryByTestId('flow-preview')).toBeNull();
  expect(screen.queryByTestId('flow-outside-note')).toBeNull();

  act(() => sim.setCorrection('none'));
  const t = powerTransfer(sim.model, sim.state.n, sim.coils, sim.f, 'none');
  // The baseline is the symmetric split: every coil off, full correction, the same f.
  const sym = sim.model.edge(sim.state.n, [0, 0, 0, 0, 0], sim.f, 'full').shares;
  t.base.forEach((v, k) => expect(v).toBe(sym[k]));
  // Power is moved, not made; D5 (290°, e ≈ 0.30) loses most.
  expect(Math.abs(t.delta.reduce((a, b) => a + b, 0))).toBeLessThan(1e-12);
  expect(t.delta.indexOf(Math.min(...t.delta))).toBe(4);
  const arrows = [...ring.querySelectorAll<SVGPathElement>('.geo-flow__arrow')];
  expect(arrows.length).toBeGreaterThan(0);
  expect(arrows.some((a) => a.dataset.from === '4')).toBe(true);
  expect(within(screen.getByTestId('flow-row-4')).getAllByRole('cell')[1]).toHaveTextContent('−' + Math.abs(t.delta[4]!).toFixed(2));
  expect(screen.getByRole('row', { name: /^Total/ })).toHaveTextContent(/[±+−]0\.00$/);
  // D5's target is below tTargetMin: marked, not clamped (its computed T_t is printed).
  const edge = sim.edge();
  expect(edge.Tt[4]).toBeLessThan(sim.model.params.tTargetMin);
  expect(outsideAttached(edge, sim.model.params, 0.005)).toEqual([false, false, false, false, true]);
  expect(screen.getByTestId('flow-outside-4')).toHaveTextContent('outside the attached model');
  expect(within(screen.getByTestId('flow-row-4')).getAllByRole('cell')[2]).toHaveTextContent((1000 * edge.Tt[4]!).toFixed(1));
  expect(screen.getByTestId('flow-outside-note')).toHaveTextContent(/D5 \(\d+\.\d eV\): target temperature below 8 eV at the coldest point of the coil sweep/);
  // The text says what moves the power and that it never goes plate to plate.
  const fig = screen.getByRole('figure', { name: /Power between divertors/ });
  expect(fig).toHaveTextContent(/η = 0/);
  expect(fig).toHaveTextContent(/never from one plate to another/);
  expect(fig).toHaveTextContent(/symmetric split/);
});

test('D-051 the three Rstd fixtures: claimed (Gao et al. 2026) vs computed at 2 significant figures, each a visible Mismatch, with the source', () => {
  expect([0.27, 0.75, 0.067].map(twoSignificantDecimals)).toEqual([2, 2, 3]);
  const rows = shareFixtureRows(saved.model.shareFixtures);
  expect(rows.map((r) => r.printedDecimals)).toEqual([2, 2, 3]);
  const sim = startupSimulation(art);
  render(<PowerFlow sim={sim} art={art} />);
  const groups = screen.getAllByRole('group').filter((g) => g.classList.contains('lab-fixture'));
  expect(groups).toHaveLength(3);
  const expected = [['0.27', '0.25'], ['0.75', '0.54'], ['0.067', '0.000']];
  groups.forEach((g, i) => {
    expect(g).toHaveAttribute('data-outcome', 'mismatch');
    expect(within(g).getByTestId('claimed')).toHaveTextContent(expected[i]![0]!);
    expect(within(g).getByTestId('computed')).toHaveTextContent(expected[i]![1]!);
    expect(g).toHaveTextContent('Mismatch');
    expect(g).toHaveTextContent('Claimed (Gao et al. 2026)');
    expect(g).not.toHaveTextContent('PRD');
  });
  const fixtures = screen.getByRole('region', { name: /Error-field sharing against W7-X/ });
  expect(fixtures).toHaveTextContent(/"None" has no fixture/);
  expect(saved.model.shareFixtures.every((f) => f.source.includes('10.1088/1741-4326/ae738e'))).toBe(true);
  // Sources one click away, with the published DOIs.
  const links = within(fixtures).getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual(
    expect.arrayContaining(['https://doi.org/10.1088/1741-4326/ae738e', 'https://doi.org/10.1088/1361-6587/aae96b']),
  );
});

test('D-051 the strike monitor and the particle read-out mark a divertor outside the attached model', () => {
  const sim = startupSimulation(art);
  sim.advance(Math.round(1 / sim.model.params.dt));
  const tracks = createParticleTracks(art, sim);
  render(<><StrikeMonitor sim={sim} /><ParticleReadout sim={sim} tracks={tracks} followed={null} onFollow={() => {}} /></>);
  const strikeRows = () => [...document.querySelectorAll<HTMLElement>('.geo-strike__targets > div')];
  expect(strikeRows().every((r) => r.dataset.outside === 'false')).toBe(true);
  expect(screen.queryAllByTestId(/^tracer-outside-/)).toHaveLength(0);
  act(() => sim.setCorrection('none'));
  expect(strikeRows()[4]!.dataset.outside).toBe('true');
  expect(strikeRows()[4]!.querySelector<HTMLElement>('.geo-strike__outside')!.hidden).toBe(false);
  expect(strikeRows()[0]!.querySelector<HTMLElement>('.geo-strike__outside')!.hidden).toBe(true);
  const near5 = tracks.read().filter((r) => r.from === 4);
  expect(screen.queryAllByTestId(/^tracer-outside-/)).toHaveLength(near5.length);
});

test('D-051 the attached validity is judged at the coldest point of the coil sweep, as the build reports it; with the coils off it is the target now', () => {
  const model = meanPowerModel(art);
  const p = model.params;
  const n = 5000;
  const on = [1, 1, 1, 1, 1];
  const period = Math.round(1 / (p.sweepFrequency * p.dt));
  const r = sweepOutside(model, n, on, p.fRadMax, 'full', 0.005);
  const samples = Array.from({ length: 8 }, (_, j) => model.edge(n - j * Math.round(period / 8), on, p.fRadMax, 'full').Tt);
  for (let k = 0; k < 5; k++) {
    expect(r.coldest[k]).toBe(Math.min(...samples.map((tt) => tt[k]!)));
    expect(r.coldest[k]!).toBeLessThanOrEqual(model.edge(n, on, p.fRadMax, 'full').Tt[k]!);
    expect(r.outside[k]).toBe(r.coldest[k]! < p.tTargetMin);
  }
  const off = [0, 0, 0, 0, 0];
  const still = sweepOutside(model, n, off, p.fRad, 'none', 0.005);
  expect(Array.from(still.coldest)).toEqual(Array.from(model.edge(n, off, p.fRad, 'none').Tt));
  expect(still.outside).toEqual([false, false, false, false, true]);
});
