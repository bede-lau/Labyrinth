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
import { PowerFlow, detachmentClaimLabel, detachmentFixtureCounts, detachmentFixtureRows, firstAuthor, shareFixtureRows, twoSignificantDecimals } from './PowerFlow';
import { StrikeMonitor } from './StrikeMonitor';
import { ParticleReadout } from './ParticleReadout';
import { createParticleTracks } from './particleTracks';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
const art = fiveTargetScenario(saved);
/**
 * Version 12 (D-053): at the view's power every divertor is detached, so the attached and "near detachment" markers are
 * exercised on an explicitly illustrative copy at 2x P_heat (16.5 MW in the view's scenario, beyond the W7-X ECRH
 * operating point): measured, every coil off, after 2 s: attached at T_t 10.4–12.8 eV with fRad 0.3; with the
 * seeding target 0.35, D1, D3 and D5 attached below 8 eV (5.8, 7.2, 6.4 eV: "near") and D2, D4 attached (8.6, 8.3 eV)
 * (version 12; at version 14, with T_λ re-derived at 7 MW and the copy held at 15 MW, D3 is attached above 8 eV).
 */
const hot2x = (() => {
  const a: HeatfieldArtifact = JSON.parse(JSON.stringify(saved));
  // Version 14 (D-056) lowered the nominal P_heat to 7 MW; the copy keeps its absolute power, 15 MW (2× version 12's
  // 7.5 MW), so it still has attached divertors to judge. A test-only stress copy, not the view.
  a.model.parameters.Pheat.value = 15;
  return fiveTargetScenario(a);
})();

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

test('D-051 before Start the plasma the panel shows the steady mean-power split; Full is the symmetric split, so nothing moves', () => {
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

test('D-051 D-053 with None the error field moves power against the symmetric split, through the edge; every divertor is marked detached (reduced closure), none "near"', () => {
  const sim = startupSimulation(art);
  const dt = sim.model.params.dt;
  sim.advance(Math.round(1 / dt)); // heating on and filled
  render(<PowerFlow sim={sim} art={art} idle={meanPowerModel(art)} />);
  const ring = screen.getByRole('img', { name: /Top view of the torus/ });
  expect(ring.querySelectorAll('.geo-flow__arrow')).toHaveLength(0);
  expect(screen.queryByTestId('flow-preview')).toBeNull();
  // Version 12 (D-053, W7-X's measured wetted area): with full correction every divertor is already detached at the
  // scenario power (v11: all attached here). Each carries the detached label; none the "near" (attached below
  // tTargetMin) label, although T* lies below tTargetMin: detached ranks first.
  const full = sim.edge();
  expect(full.detached).toEqual([true, true, true, true, true]);
  expect(Array.from(full.Tt).every((t) => t < sim.model.params.tTargetMin)).toBe(true);
  for (let k = 0; k < 5; k++) {
    expect(screen.getByTestId('flow-detached-' + k)).toHaveTextContent('detached (reduced closure)');
    expect(screen.queryByTestId('flow-near-' + k)).toBeNull();
  }
  expect(screen.getByTestId('flow-detached-note')).toHaveTextContent(/^D1, D2, D3, D4, D5: detached \(reduced closure, model\)\./);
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
  // Version 12 (D-053): uncorrected, every divertor is past the closure's fold too (v11: only D5, e ≈ 0.30): detached,
  // T_t held at T* = E_ion/γ, n_u,out below n_u, lowest where the least power arrives (D5).
  const edge = sim.edge();
  const P = sim.model.params;
  expect(edge.detached).toEqual([true, true, true, true, true]);
  edge.Tt.forEach((t) => expect(t).toBe(sim.model.foldTemperature()));
  edge.nUpOut.forEach((v) => expect(v).toBeLessThan(P.nSep));
  expect(edge.nUpOut.indexOf(Math.min(...edge.nUpOut))).toBe(4);
  expect(targetRegimes(edge, P, 0.005)).toEqual(['detached', 'detached', 'detached', 'detached', 'detached']);
  for (let k = 0; k < 5; k++) {
    expect(screen.getByTestId('flow-detached-' + k)).toHaveTextContent(`detached (reduced closure) · nu,out ${(edge.nUpOut[k]! / 1e19).toFixed(2)}·10¹⁹ m⁻³`);
    expect(screen.queryByTestId('flow-near-' + k)).toBeNull();
    expect(within(screen.getByTestId('flow-row-' + k)).getAllByRole('cell')[2]).toHaveTextContent('4.3');
  }
  const note = screen.getByTestId('flow-detached-note');
  expect(note).toHaveTextContent(/^D1, D2, D3, D4, D5: detached \(reduced closure, model\)\. The closure holds the plate temperature at Eion\/γ ≈ 4\.3 eV; it is not computed below that\./);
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

test('D-052 D-053 the strike monitor and the particle read-out mark a detached divertor: at the view power every one, with or without correction', () => {
  const sim = startupSimulation(art);
  sim.advance(Math.round(1 / sim.model.params.dt));
  const tracks = createParticleTracks(art, sim);
  render(<><StrikeMonitor sim={sim} /><ParticleReadout sim={sim} tracks={tracks} followed={null} onFollow={() => {}} /></>);
  const strikeRows = () => [...document.querySelectorAll<HTMLElement>('.geo-strike__targets > div')];
  const detachedAll = () => {
    expect(strikeRows().every((r) => r.dataset.regime === 'detached')).toBe(true);
    for (const r of strikeRows()) {
      expect(r.querySelector<HTMLElement>('.geo-strike__detached')!.hidden).toBe(false);
      expect(r.querySelector<HTMLElement>('.geo-strike__detached')).toHaveTextContent('Detached (reduced closure): plate held at 4.3 eV');
      // "Near detachment" (attached below tTargetMin) is never shown on a detached divertor.
      expect(r.querySelector<HTMLElement>('.geo-strike__outside')!.hidden).toBe(true);
    }
    expect(screen.queryAllByTestId(/^tracer-near-/)).toHaveLength(0);
    expect(screen.queryAllByTestId(/^tracer-detached-/)).toHaveLength(tracks.read().length);
  };
  // Version 12 (D-053): detached with full correction (v11: all attached here) ...
  detachedAll();
  // "Outside the attached model" belongs to an attached divertor below tTargetMin only: no visible text carries it here.
  expect(screen.queryAllByText(/outside the attached model/i).filter((el) => !el.closest('[hidden]'))).toHaveLength(0);
  // ... and uncorrected (v11: only D5).
  act(() => sim.setCorrection('none'));
  detachedAll();
});

test('D-052 D-053 the strike monitor marks attached divertors with nothing (2x copy, full correction)', () => {
  const sim = startupSimulation(hot2x);
  sim.advance(Math.round(2 / sim.model.params.dt));
  const tracks = createParticleTracks(hot2x, sim);
  render(<><StrikeMonitor sim={sim} /><ParticleReadout sim={sim} tracks={tracks} followed={null} onFollow={() => {}} /></>);
  const strikeRows = [...document.querySelectorAll<HTMLElement>('.geo-strike__targets > div')];
  expect(strikeRows.every((r) => r.dataset.regime === 'attached')).toBe(true);
  for (const r of strikeRows) expect(r.querySelector<HTMLElement>('.geo-strike__detached')!.hidden).toBe(true);
  expect(screen.queryAllByTestId(/^tracer-(detached|near)-/)).toHaveLength(0);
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
  // With every coil off there is no sweep: the regime is the one now. Version 12 (D-053): every divertor detached
  // uncorrected at the view power (v11: D5 only).
  const off = [0, 0, 0, 0, 0];
  const still = sweepRegimes(model, n, off, P.fRad, 'none', 0.005);
  expect(Array.from(still.coldest)).toEqual(Array.from(model.edge(n, off, P.fRad, 'none').Tt));
  expect(still.regimes).toEqual(['detached', 'detached', 'detached', 'detached', 'detached']);
  // On the 2x copy (steady at its mean power, intrinsic fRad) the same holds over the sweep, with attached divertors to judge.
  const m2 = meanPowerModel(hot2x);
  const r2 = sweepRegimes(m2, n, on, P.fRad, 'full', 0.005);
  const s2 = Array.from({ length: 8 }, (_, j) => m2.edge(n - j * Math.round(period / 8), on, P.fRad, 'full'));
  for (let k = 0; k < 5; k++) {
    expect(r2.coldest[k]).toBe(Math.min(...s2.map((e) => e.Tt[k]!)));
    expect(r2.regimes[k]).toBe(s2.some((e) => e.detached[k]) ? 'detached' : r2.coldest[k]! < P.tTargetMin ? 'near' : 'attached');
  }
  expect(r2.regimes.some((g) => g !== 'detached')).toBe(true);
});

test('D-052 D-053 a divertor near detachment (attached, below 8 eV) is marked "outside the attached model: near detachment (momentum loss not modelled)" in the power panel, strike monitor and particle read-out (2x copy)', () => {
  const sim = startupSimulation(hot2x);
  sim.setSeeding(0.35);
  sim.advance(Math.round(2 / sim.model.params.dt));
  const tracks = createParticleTracks(hot2x, sim);
  render(<><PowerFlow sim={sim} art={hot2x} /><StrikeMonitor sim={sim} /><ParticleReadout sim={sim} tracks={tracks} followed={null} onFollow={() => {}} /></>);
  const { regimes, coldest } = sweepRegimes(sim.model, sim.state.n, sim.coils, sim.f, sim.correction, 0.005);
  const near = regimes.flatMap((g, k) => (g === 'near' ? [k] : []));
  // Re-measured at version 14 (the re-derived T_λ at 7 MW shifts D3 to just above 8 eV): D1 and D5 near, the rest attached.
  expect(regimes).toEqual(['near', 'attached', 'attached', 'attached', 'near']);
  // An attached divertor at or above 8 eV carries no marker; nothing here is detached.
  for (const k of [1, 3]) {
    expect(screen.queryByTestId('flow-near-' + k)).toBeNull();
    expect(screen.queryByTestId('flow-detached-' + k)).toBeNull();
  }
  expect(screen.queryByTestId('flow-detached-note')).toBeNull();
  for (const k of near) {
    expect(coldest[k]!).toBeLessThan(sim.model.params.tTargetMin);
    expect(coldest[k]!).toBeGreaterThan(sim.model.foldTemperature());
    expect(screen.getByTestId('flow-near-' + k)).toHaveTextContent('outside the attached model: near detachment (momentum loss not modelled)');
  }
  expect(screen.getByTestId('flow-near-note')).toHaveTextContent(/attached, but below 8 eV at the coldest point of the coil sweep \(sampled at 8 phases\): outside the attached model, near detachment/);
  // The strike monitor and the particle read-out say the same, and only for those divertors.
  const strikeRows = [...document.querySelectorAll<HTMLElement>('.geo-strike__targets > div')];
  strikeRows.forEach((r, k) => {
    const outside = r.querySelector<HTMLElement>('.geo-strike__outside')!;
    expect(outside.hidden).toBe(!near.includes(k));
    expect(outside).toHaveTextContent('Outside the attached model: attached below 8 eV, near detachment (momentum loss not modelled)');
  });
  const tags = screen.queryAllByTestId(/^tracer-near-/);
  expect(tags.length).toBe(tracks.read().filter((r) => near.includes(r.from)).length);
  tags.forEach((t) => expect(t).toHaveTextContent('outside the attached model (near detachment)'));
});

test('D-052 D-053 the detachment fixtures: four not computable (no attached reference) with their reason, never a match; the anchor discharge a state Mismatch with its stated cause', () => {
  const fx = saved.model.detachmentFixtures;
  expect(fx.map((f) => f.id)).toEqual(['rollover-frad', 'peak-heat-flux-reduction-085', 'ion-flux-ratio-085', 'ion-flux-drop-peak-to-09', 'anchor-attached']);
  const rows = detachmentFixtureRows(fx);
  expect(rows.map((r) => r.printedDecimals)).toEqual(fx.map((f) => f.printedDecimals));
  expect(fx.map((f) => f.comparison)).toEqual(['equal', 'atLeast', 'equal', 'range', 'state']);
  expect(fx.map((f) => f.status)).toEqual(['notComputable', 'notComputable', 'notComputable', 'notComputable', 'computed']);
  expect(rows[1]!.claimedAtLeast).toBe(true);
  expect(rows[3]!.claimedRange).toEqual([3, 5]);
  expect(rows[4]).toMatchObject({ claimed: null, computed: null, claimedState: 'attached', computedState: 'detached', matches: false, status: 'computed' });
  expect(rows.every((r) => r.claimSource === 'published')).toBe(true);
  expect(rows.every((r, i) => r.reason === fx[i]!.reason && typeof r.reason === 'string')).toBe(true);
  expect(fx.map(detachmentClaimLabel)).toEqual(['Claimed (Feng et al. 2021)', 'Claimed (Schmitz et al. 2021)', 'Claimed (Schmitz et al. 2021)', 'Claimed (Feng et al. 2021)', 'Claimed (Jakubowski et al.)']);
  expect(firstAuthor('O. Schmitz, Y. Feng, M. Jakubowski et al.')).toBe('Schmitz');
  // Counts leave out the not-computable fixtures.
  expect(detachmentFixtureCounts(fx)).toEqual({ match: 0, mismatch: 1, computed: 1, notComputable: 4 });
  const sim = startupSimulation(art);
  render(<PowerFlow sim={sim} art={art} />);
  const list = screen.getByTestId('detachment-fixtures');
  const groups = within(list).getAllByRole('group').filter((g) => g.classList.contains('lab-fixture'));
  expect(groups).toHaveLength(5);
  // Claimed as the papers state it; nothing computed for the four, the two states for the anchor.
  const expected: [string, string, string, string][] = [
    ['0.50', '—', 'notComputable', 'Not computable'],
    ['≥ 10', '—', 'notComputable', 'Not computable'],
    ['0.30', '—', 'notComputable', 'Not computable'],
    ['3–5', '—', 'notComputable', 'Not computable'],
    ['attached', 'detached', 'mismatch', 'Mismatch'],
  ];
  groups.forEach((g, i) => {
    const [claimed, computed, outcome, words] = expected[i]!;
    expect(g).toHaveAttribute('data-outcome', outcome);
    expect(within(g).getByTestId('claimed').textContent).toBe(claimed);
    expect(within(g).getByTestId('computed').textContent).toBe(computed);
    expect(g.querySelector('.lab-fixture__outcome-text')).toHaveTextContent(words);
    expect(g.querySelector('.lab-fixture__outcome-text')!.textContent).not.toMatch(/Match|Inside|At or above/);
    expect(within(g).queryByText(/flag disagrees/)).toBeNull();
    expect(g).not.toHaveTextContent('PRD');
    // The reason is shown in full: why not computable, or the mismatch's stated cause (Feng et al. 2021).
    expect(within(g).getByTestId('fixture-reason')).toHaveTextContent(`${i < 4 ? 'Why not computable' : 'Stated cause'}: ${fx[i]!.reason}`);
    // The note starts with the artifact's description and names the source.
    const note = [...g.querySelectorAll('.lab-fixture__note')].find((n) => n.getAttribute('data-testid') !== 'fixture-reason')!.textContent!;
    expect(note.toLowerCase().startsWith(fx[i]!.description.slice(0, 40).toLowerCase())).toBe(true);
    expect(note).toContain('Source: ');
  });
  expect(fx.slice(0, 4).every((f) => /no attached reference/.test(f.reason!) && /f_rad ≈ 0\.5/.test(f.reason!))).toBe(true);
  expect(fx[4]!.reason).toMatch(/Feng et al\. 2021: the one-dimensional closure misses the cross-field transport in the islands/);
  // No measured W7-X target temperature is quoted anywhere in the panel.
  expect(list.textContent).not.toMatch(/20–40|20-40/);
  const note = screen.getByTestId('detachment-fixtures-note');
  // m2 review: compared with W7-X as a total radiated fraction (the model's f leaves out the ionisation loss).
  expect(note).toHaveTextContent(/every divertor in this model is detached at normal power, and still detached at f = 0, i\.e\. at a total radiated fraction of about 0\.27, below W7-X's 0\.5 \(W7-X stays attached up to frad ≈ 0\.5\)/);
  expect(note).toHaveTextContent(/the intrinsic f = 0\.30 is a total of about 0\.49\./);
  expect(note).not.toHaveTextContent(/detached at the intrinsic radiated fraction \(0\.30\)[^.]*whereas W7-X/);
  expect(note).toHaveTextContent(/The anchor discharge 20180814\.024, attached on W7-X, is detached in the model: a stated mismatch\./);
  expect(note).toHaveTextContent(/0 of 1 computable fixture matches; 4 not computable\./);
  expect(note).not.toHaveTextContent(/Seeding at its ceiling/);
  // The limitation says the closure detaches where W7-X stayed attached, and why (Feng et al. 2021).
  expect(screen.getByTestId('detachment-limitation')).toHaveTextContent(/This simple closure detaches where W7-X stayed attached: the anchor discharge 20180814\.024 \(Pdiv ≈ 4\.5 MW\) was attached \(Jakubowski et al\.\) and is detached in the model\. The likely cause is the cross-field transport and the long connection length in the islands \(Feng et al\. 2021\)/);
  const links = within(screen.getByRole('region', { name: /Error-field sharing against W7-X/ })).getAllByRole('link').map((a) => a.getAttribute('href'));
  expect(links).toEqual(expect.arrayContaining(['https://doi.org/10.1088/1741-4326/ac0772', 'https://doi.org/10.1088/1741-4326/abb51e', 'https://arxiv.org/abs/2001.02067']));
});
