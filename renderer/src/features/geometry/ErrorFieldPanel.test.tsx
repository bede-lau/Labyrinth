// MODEL.md version 10 (D-051): the W7-X Model view's error-field correction control, the power panel against the
// symmetric split, the Rstd fixtures of Gao et al. 2026 (claimed vs computed, mismatches shown) and the
// target-regime markers (version 11, D-052: detached, reduced closure; near detachment) and the detachment fixtures.
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HeatfieldArtifact } from '../heatfield/types';
import { powerTransfer, sweepRegimes, targetRegimes } from '../heatfield/transfer';
import { ErrorFieldControl } from './ErrorFieldControl';
import { fiveTargetScenario, meanPowerModel, scenarioHeating, startupSimulation } from './heatedEdge';
import { PowerFlow, detachmentClaimLabel, detachmentFixtureRows, firstAuthor, shareFixtureRows, twoSignificantDecimals } from './PowerFlow';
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

test('D-051 D-052 with None the error field moves power against the symmetric split, through the edge; the cold divertor is marked detached (reduced closure)', () => {
  const sim = startupSimulation(art);
  const dt = sim.model.params.dt;
  sim.advance(Math.round(1 / dt)); // heating on and filled
  render(<PowerFlow sim={sim} art={art} idle={meanPowerModel(art)} />);
  const ring = screen.getByRole('img', { name: /Top view of the torus/ });
  expect(ring.querySelectorAll('.geo-flow__arrow')).toHaveLength(0);
  expect(screen.queryByTestId('flow-preview')).toBeNull();
  expect(screen.queryByTestId('flow-detached-note')).toBeNull();
  expect(screen.queryByTestId('flow-near-note')).toBeNull();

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
  // Version 11: D5 (e ≈ 0.30) is past the closure's fold: detached, T_t held at T* = E_ion/γ, n_u,out below n_u.
  const edge = sim.edge();
  const P = sim.model.params;
  expect(edge.detached).toEqual([false, false, false, false, true]);
  expect(edge.Tt[4]).toBe(sim.model.foldTemperature());
  expect(edge.nUpOut[4]!).toBeLessThan(P.nSep);
  expect(targetRegimes(edge, P, 0.005)).toEqual(['attached', 'attached', 'attached', 'attached', 'detached']);
  expect(screen.getByTestId('flow-detached-4')).toHaveTextContent(`detached (reduced closure) · nu,out ${(edge.nUpOut[4]! / 1e19).toFixed(2)}·10¹⁹ m⁻³`);
  expect(screen.queryByTestId('flow-near-4')).toBeNull();
  expect(within(screen.getByTestId('flow-row-4')).getAllByRole('cell')[2]).toHaveTextContent('4.3');
  const note = screen.getByTestId('flow-detached-note');
  expect(note).toHaveTextContent(/^D5: detached \(reduced closure, model\)\. The closure holds the plate temperature at Eion\/γ ≈ 4\.3 eV; it is not computed below that\./);
  expect(note).toHaveTextContent(/ion flux to the plate rolls over and falls/);
  expect(note).toHaveTextContent(/nu,out, drops below nu = 4\.00·10¹⁹ m⁻³/);
  expect(note).toHaveTextContent(/Stated mismatch: W7-X measured the upstream drop in temperature, with the separatrix density roughly constant \(Schmitz et al\. 2021\)/);
  expect(screen.queryByText(/outside the attached model/)).toBeNull();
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
  const groups = within(screen.getByTestId('share-fixtures')).getAllByRole('group').filter((g) => g.classList.contains('lab-fixture'));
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

test('D-052 the strike monitor and the particle read-out mark a detached divertor', () => {
  const sim = startupSimulation(art);
  sim.advance(Math.round(1 / sim.model.params.dt));
  const tracks = createParticleTracks(art, sim);
  render(<><StrikeMonitor sim={sim} /><ParticleReadout sim={sim} tracks={tracks} followed={null} onFollow={() => {}} /></>);
  const strikeRows = () => [...document.querySelectorAll<HTMLElement>('.geo-strike__targets > div')];
  expect(strikeRows().every((r) => r.dataset.regime === 'attached')).toBe(true);
  expect(screen.queryAllByTestId(/^tracer-(detached|near)-/)).toHaveLength(0);
  act(() => sim.setCorrection('none'));
  expect(strikeRows()[4]!.dataset.regime).toBe('detached');
  expect(strikeRows()[4]!.querySelector<HTMLElement>('.geo-strike__detached')!.hidden).toBe(false);
  expect(strikeRows()[4]!.querySelector<HTMLElement>('.geo-strike__detached')).toHaveTextContent('Detached (reduced closure): plate held at 4.3 eV');
  expect(strikeRows()[4]!.querySelector<HTMLElement>('.geo-strike__outside')!.hidden).toBe(true);
  expect(strikeRows()[0]!.querySelector<HTMLElement>('.geo-strike__detached')!.hidden).toBe(true);
  const near5 = tracks.read().filter((r) => r.from === 4);
  expect(screen.queryAllByTestId(/^tracer-detached-/)).toHaveLength(near5.length);
});

test('D-052 regimes: detached past the fold, "near detachment" for an attached target below tTargetMin, judged over the sweep', () => {
  const P = meanPowerModel(art).params;
  const Ts = P.ionisationCost / P.sheathGamma;
  expect(targetRegimes({ shares: [1, 1, 1, 0], Tt: [0.03, 0.006, Ts, 0], detached: [false, false, true, false] }, P, 0.005)).toEqual(
    ['attached', 'near', 'detached', 'none']);
  const model = meanPowerModel(art);
  const n = 5000;
  const on = [1, 1, 1, 1, 1];
  const period = Math.round(1 / (P.sweepFrequency * P.dt));
  const r = sweepRegimes(model, n, on, 0.5, 'full', 0.005);
  const samples = Array.from({ length: 8 }, (_, j) => model.edge(n - j * Math.round(period / 8), on, 0.5, 'full'));
  for (let k = 0; k < 5; k++) {
    expect(r.coldest[k]).toBe(Math.min(...samples.map((e) => e.Tt[k]!)));
    const detachedAny = samples.some((e) => e.detached[k]);
    expect(r.regimes[k]).toBe(detachedAny ? 'detached' : r.coldest[k]! < P.tTargetMin ? 'near' : 'attached');
  }
  // With every coil off there is no sweep: the regime is the one now.
  const off = [0, 0, 0, 0, 0];
  const still = sweepRegimes(model, n, off, P.fRad, 'none', 0.005);
  expect(Array.from(still.coldest)).toEqual(Array.from(model.edge(n, off, P.fRad, 'none').Tt));
  expect(still.regimes).toEqual(['attached', 'attached', 'attached', 'attached', 'detached']);
});

test('D-052 a divertor near detachment (attached, below 8 eV) is marked "near detachment (momentum loss not modelled)" in the power panel', () => {
  const sim = startupSimulation(art);
  sim.setSeeding(0.55);
  sim.advance(Math.round(2 / sim.model.params.dt));
  render(<PowerFlow sim={sim} art={art} />);
  const { regimes, coldest } = sweepRegimes(sim.model, sim.state.n, sim.coils, sim.f, sim.correction, 0.005);
  const near = regimes.flatMap((g, k) => (g === 'near' ? [k] : []));
  expect(near.length).toBeGreaterThan(0);
  for (const k of near) {
    expect(coldest[k]!).toBeLessThan(sim.model.params.tTargetMin);
    expect(coldest[k]!).toBeGreaterThan(sim.model.foldTemperature());
    expect(screen.getByTestId('flow-near-' + k)).toHaveTextContent('near detachment (momentum loss not modelled)');
  }
  expect(screen.getByTestId('flow-near-note')).toHaveTextContent(/attached, but below 8 eV at the coldest point of the coil sweep/);
});

test('D-052 the four detachment fixtures: claimed (Feng et al. / Schmitz et al. 2021) as a value, a lower bound or a range vs computed; the verdict is the artifact\'s matches', () => {
  const fx = saved.model.detachmentFixtures;
  expect(fx.map((f) => f.id)).toEqual(['rollover-frad', 'peak-heat-flux-reduction-085', 'ion-flux-ratio-085', 'ion-flux-drop-peak-to-09']);
  const rows = detachmentFixtureRows(fx);
  expect(rows.map((r) => r.printedDecimals)).toEqual(fx.map((f) => f.printedDecimals));
  expect(fx.map((f) => f.comparison)).toEqual(['equal', 'atLeast', 'equal', 'range']);
  expect(rows[1]!.claimedAtLeast).toBe(true);
  expect(rows[3]!.claimedRange).toEqual([3, 5]);
  expect(rows.every((r) => r.claimSource === 'published')).toBe(true);
  expect(fx.map(detachmentClaimLabel)).toEqual(['Claimed (Feng et al. 2021)', 'Claimed (Schmitz et al. 2021)', 'Claimed (Schmitz et al. 2021)', 'Claimed (Feng et al. 2021)']);
  expect(firstAuthor('O. Schmitz, Y. Feng, M. Jakubowski et al.')).toBe('Schmitz');
  const sim = startupSimulation(art);
  render(<PowerFlow sim={sim} art={art} />);
  const list = screen.getByTestId('detachment-fixtures');
  const groups = within(list).getAllByRole('group').filter((g) => g.classList.contains('lab-fixture'));
  expect(groups).toHaveLength(4);
  // Claimed as the papers state it; computed printed at the claim's precision (two more decimals for a bound or range).
  const expected: [string, string, string, string][] = [
    ['0.50', '0.56', 'mismatch', 'Mismatch'],
    ['≥ 10', '12.60', 'match', 'At or above published bound'],
    ['0.30', '0.43', 'mismatch', 'Mismatch'],
    ['3–5', '4.39', 'match', 'Inside published range'],
  ];
  groups.forEach((g, i) => {
    const [claimed, computed, outcome, words] = expected[i]!;
    expect(fx[i]!.matches).toBe(outcome === 'match');
    expect(g).toHaveAttribute('data-outcome', outcome);
    expect(within(g).getByTestId('claimed').textContent).toBe(claimed);
    expect(within(g).getByTestId('computed').textContent).toBe(computed);
    expect(g.querySelector('.lab-fixture__outcome-text')).toHaveTextContent(words);
    expect(within(g).queryByText(/flag disagrees/)).toBeNull();
    expect(g).not.toHaveTextContent('PRD');
    // The note starts with the artifact's description (total vs local flux, the ~5 % hydrogen loss) and names the source.
    const note = g.querySelector('.lab-fixture__note')!.textContent!;
    expect(note.toLowerCase().startsWith(fx[i]!.description.slice(0, 40).toLowerCase())).toBe(true);
    expect(note).toContain('Source: ');
  });
  expect([fx[0]!, fx[3]!].every((f) => /total target particle flux/.test(f.description))).toBe(true);
  expect(fx.slice(1).every((f) => /excludes the hydrogen ionisation/.test(f.description))).toBe(true);
  expect(screen.getByTestId('detachment-fixtures-note')).toHaveTextContent(/Seeding at its ceiling \(0\.60\) detaches every divertor in this model/);
  const links = within(screen.getByRole('region', { name: /Error-field sharing against W7-X/ })).getAllByRole('link').map((a) => a.getAttribute('href'));
  expect(links).toEqual(expect.arrayContaining(['https://doi.org/10.1088/1741-4326/ac0772', 'https://doi.org/10.1088/1741-4326/abb51e']));
});
