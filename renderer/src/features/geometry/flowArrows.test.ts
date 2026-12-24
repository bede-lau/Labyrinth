// @vitest-environment node
// D-043: the heat flow is the scrape-off layer's plasma streaming along the field onto the plates. Each fed divertor has
// two legs (from both stagnation planes), the ions speed up from rest to the sound speed (isothermal SOL Mach profile),
// they are born at unsynchronised times (a steady stream, no looping pulse), and their number follows the particle flux.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import type { HeatfieldArtifact } from '../heatfield/types';
import { plasmaMaterials } from '../../design/tokens';
import { buildFlowArrows, inverseMachPotential, ionAt, mach, machPotential, SLOTS, UNIT_SECONDS } from './flowArrows';
import { fiveTargetScenario, startupSimulation } from './heatedEdge';

const saved: HeatfieldArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8'));
/**
 * Version 12 (D-053, W7-X's measured wetted area): at the view's power every plate is detached (T_t = T*), so the
 * attached relations (fewer watts, more ions; seeding cools the target; a detaching divertor dims) are checked on an
 * explicitly illustrative copy at 2x P_heat, where every divertor is attached with full correction (measured T_t
 * 10.4–12.8 eV at fRad).
 */
const hot2x: HeatfieldArtifact = (() => {
  const a: HeatfieldArtifact = JSON.parse(JSON.stringify(saved));
  a.model.parameters.Pheat.value *= 2;
  return a;
})();
/** At 2.5x P_heat (measured T_t 24.7–28.2 eV with full correction) a detached plate's ion carries a fifth of the
 * hottest plate's heat, as at version 11's operating point: the dimming tests use it. */
const hot25x: HeatfieldArtifact = (() => {
  const a: HeatfieldArtifact = JSON.parse(JSON.stringify(saved));
  a.model.parameters.Pheat.value *= 2.5;
  return a;
})();
const angle = (v: THREE.Vector3) => Math.atan2(v.y, v.x);
const gap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test('the isothermal SOL Mach profile: M rises from 0 at stagnation to 1 at the plate, dF/dx = 1/M, F inverts', () => {
  expect(mach(1)).toBeCloseTo(1, 12);
  expect(mach(0.01)).toBeCloseTo(0.005, 4);
  expect(machPotential(1)).toBeCloseTo(0, 12);
  for (const x of [0.15, 0.4, 0.7, 0.95]) {
    const h = 1e-6;
    expect((machPotential(x + h) - machPotential(x - h)) / (2 * h)).toBeCloseTo(1 / mach(x), 4);
    expect(inverseMachPotential(machPotential(x))).toBeCloseTo(x, 4);
  }
  // An ion moves at its local Mach number: over a short time dt it advances M(x)·dt (units of L and L/c_s).
  const ion = ionAt(0, 3, 50);
  let c = 50;
  let probe = ion;
  while (!probe.alive || probe.x > 0.6) probe = ionAt(0, 3, (c += 0.05));
  const later = ionAt(0, 3, c + 1e-3);
  expect(later.alive).toBe(true);
  expect((later.x - probe.x) / 1e-3).toBeCloseTo(mach(probe.x), 2);
});

test('A7 the streams show on the light scene too: painted with the brightness as opacity, where added light would vanish into white', () => {
  const art = fiveTargetScenario(saved);
  const sim = startupSimulation(art);
  sim.advance(Math.round(2 / sim.model.params.dt));
  const drawn = (theme: 'light' | 'dark') => {
    const flow = buildFlowArrows(THREE, art, theme);
    flow.update(sim, true);
    const heads = flow.group.getObjectByName('heat comets') as THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
    const c = heads.geometry.getAttribute('color');
    const spots = (flow.group.getObjectByName('catchers') as THREE.Points).geometry.getAttribute('color');
    return { blending: heads.material.blending, spots: Array.from({ length: spots.count }, (_, k) => spots.getW(k)), rows: Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getW(i)] as const) };
  };
  const light = drawn('light'), dark = drawn('dark');
  expect(dark.blending).toBe(THREE.AdditiveBlending);
  expect(light.blending).toBe(THREE.NormalBlending);
  const on = light.rows.filter(([, a]) => a > 0);
  expect(on.length).toBeGreaterThan(10);
  expect(new Set(on.map(([r]) => r)).size).toBe(1); // one colour; the strength is the opacity
  // The spot over a tile stays faint, so the tile's temperature colour shows through.
  light.spots.forEach((a) => expect(a).toBeLessThanOrEqual(0.25));
  // The same ions, equally strong, in both themes.
  const top = new THREE.Color(plasmaMaterials.heatGlowCore).r;
  light.rows.forEach(([, a], i) => expect(a).toBeCloseTo(dark.rows[i]![0] / top, 5));
});

test('births are not synchronised: at one moment the ions of a leg sit at many different places', () => {
  const xs: number[] = [];
  for (let s = 0; s < SLOTS; s++) {
    const ion = ionAt(4, s, 123.4);
    if (ion.alive) xs.push(ion.x);
  }
  expect(xs.length).toBeGreaterThan(SLOTS / 5);
  const sorted = [...xs].sort((a, b) => a - b);
  expect(sorted.at(-1)! - sorted[0]!).toBeGreaterThan(0.4);
  // A slot never restarts with the same birth place: successive generations differ.
  const births = new Set<number>();
  for (let c = 0; c < 60; c += 0.25) {
    const ion = ionAt(4, 0, c);
    if (ion.alive) births.add(Math.round(ion.x0 * 1e6));
  }
  expect(births.size).toBeGreaterThan(5);
});

test('every fed divertor gets two SOL legs from the stagnation planes, ions only move toward the plate, and flux sets their number', () => {
  const art = fiveTargetScenario(saved);
  const sim = startupSimulation(art);
  const n = sim.model.nDiverters;
  const dt = sim.model.params.dt;
  const flow = buildFlowArrows(THREE, art);
  // Before the heating: nothing flows.
  flow.update(sim, true);
  expect(flow.paths()).toHaveLength(0);

  sim.advance(Math.round(1 / dt));
  flow.update(sim, true);
  let legs = flow.paths();
  expect(legs).toHaveLength(2 * n);
  for (let k = 0; k < n; k++) expect(legs.filter((l) => l.divertor === k)).toHaveLength(2);
  legs.forEach((leg, l) => {
    // The plate end sits at the divertor's toroidal angle, the stagnation end halfway to a neighbour.
    expect(gap(angle(flow.pointAlong(l, 1)), sim.model.phiK[leg.divertor]!)).toBeLessThan(0.02);
    expect(gap(angle(flow.pointAlong(l, 0)), sim.model.phiK[leg.divertor]!)).toBeGreaterThan(0.5);
    // The leg runs just outside the LCFS: it is continuous (no jump between neighbouring samples).
    for (let s = 1; s <= 40; s++) expect(flow.pointAlong(l, s / 40).distanceTo(flow.pointAlong(l, (s - 1) / 40))).toBeLessThan(0.5);
  });

  // Ions only move toward the plate between frames, unless one has landed and a new one is born.
  const before = Array.from({ length: SLOTS }, (_, s) => flow.ion(0, s));
  const clock0 = flow.clock(legs[0]!.divertor);
  sim.advance(20);
  flow.update(sim, true);
  expect(flow.clock(legs[0]!.divertor)).toBeGreaterThan(clock0);
  let moved = 0;
  before.forEach((b, s) => {
    const a = flow.ion(0, s);
    if (b.alive && a.alive && a.x0 === b.x0) {
      expect(a.x).toBeGreaterThan(b.x);
      moved++;
    }
  });
  expect(moved).toBeGreaterThan(3);
  // The slow-motion factor is UNIT_SECONDS over L_c/c_s at the 30 eV reference: ~600×, as the heat story says.
  const P = sim.model.params;
  const cs = (T: number) => Math.sqrt((2 * T * P.keV) / (P.ionMass * P.amu));
  expect(flow.slowdown()).toBeCloseTo(UNIT_SECONDS / (P.connectionLength / cs(0.03)), 9);
  expect(flow.slowdown()).toBeGreaterThan(300);
  expect(flow.slowdown()).toBeLessThan(1000);
  // Each plate's clock runs at its own c_s(T_t): over one more step the increments are in the ratio of the sound speeds.
  const c0 = Array.from({ length: n }, (_, k) => flow.clock(k));
  sim.advance(1);
  const tt = sim.model.edge(sim.state.n, sim.coils).Tt;
  flow.update(sim, true);
  for (let k = 0; k < n; k++) expect((flow.clock(k) - c0[k]!) / (dt / UNIT_SECONDS)).toBeCloseTo(cs(tt[k]!) / cs(0.03), 6);
  // The inventory of a leg is Γ/c_s(T_t) with the model's Γ (version 11: from the target closure,
  // Γ = q_∥/(e(γT_t + E_ion))), so the arrival rate is ∝ Γ; the slots in use are SLOTS × inventory. Each ion carries
  // γT_t + E_rec to the plate.
  const e = sim.model.edge(sim.state.n, sim.coils);
  const stock = (k: number) => e.Gamma[k]! / cs(e.Tt[k]!);
  for (let k = 0; k < n; k++) {
    const qPar = (e.qT[k]! * P.MW) / Math.sin(P.incidence);
    expect(e.Gamma[k]).toBeCloseTo(qPar / (P.keV * (P.sheathGamma * e.Tt[k]! + P.ionisationCost)), -10);
  }
  const fullest = Math.max(...Array.from({ length: n }, (_, k) => stock(k)));
  const perIon = (tt: number) => P.sheathGamma * tt + P.recombinationEnergy;
  for (const leg of flow.paths()) {
    expect(leg.inventory).toBeCloseTo(stock(leg.divertor) / fullest, 9);
    expect(leg.active).toBeCloseTo(SLOTS * leg.inventory, 9);
    expect(leg.energy).toBeCloseTo(perIon(e.Tt[leg.divertor]!) / Math.max(...Array.from(e.Tt, perIon)), 12);
  }

  // D3's coil on: the AC sweep (η = 0, D-045) moves no power between divertors, so every plate keeps its share.
  const before3 = Array.from(sim.model.edge(sim.state.n, sim.coils).shares);
  sim.setCoil(2, true);
  sim.advance(sim.responseSteps + 2);
  flow.update(sim, true);
  legs = flow.paths();
  expect(legs.every((l) => l.name.startsWith('SOL to D'))).toBe(true);
  const after3 = sim.model.edge(sim.state.n, sim.coils).shares;
  // η = 0: exactly the coils-off split at the same moment (the heating modulation moves both alike)
  const off3 = sim.model.edge(sim.state.n, new Array<number>(n).fill(0)).shares;
  after3.forEach((v, k) => expect(v).toBeCloseTo(off3[k]!, 12));
  expect(before3.length).toBe(n);

  // H13 reduced motion: only the moving ions are hidden; the paths and the catchers' glow stay.
  const shown = () => flow.group.children.filter((c) => c.visible).length;
  const all = shown();
  flow.update(sim, true, true);
  expect(flow.group.visible).toBe(true);
  expect(shown()).toBe(all - 1);
  expect(flow.group.children.find((c) => !c.visible)).toBe(flow.comets);
  flow.update(sim, true);
  expect(shown()).toBe(all);

  flow.update(sim, false);
  expect(flow.group.visible).toBe(false);
});

test('a plate that catches less power gets MORE ions, each carrying less heat (two-point model, fixed n_u; attached, 2x copy)', () => {
  // A share shift (η 0.3, a DC island shift) makes D3 catch least, so the relation can be checked.
  const shifted: HeatfieldArtifact = JSON.parse(JSON.stringify(hot2x));
  shifted.model.parameters.shareShift.value = 0.3;
  const art = fiveTargetScenario(shifted);
  const sim = startupSimulation(art);
  const flow = buildFlowArrows(THREE, art);
  sim.advance(Math.round(1 / sim.model.params.dt));
  sim.setCoil(2, true);
  sim.advance(sim.responseSteps + 2);
  flow.update(sim, true);
  const legs = flow.paths();
  const d3 = legs.filter((l) => l.divertor === 2);
  expect(d3[0]!.weight).toBe(Math.max(...legs.map((l) => l.weight)));
  expect(d3[0]!.energy).toBe(Math.min(...legs.map((l) => l.energy)));
  const power = (l: (typeof legs)[number]) => l.weight * l.energy;
  expect(power(d3[0]!)).toBeCloseTo(Math.min(...legs.map(power)), 12);
  const shares = sim.model.edge(sim.state.n, sim.coils).shares;
  expect(shares[2]).toBe(Math.min(...shares));
});

test('the drawn ion density along a leg is the isothermal SOL fluid density, n ∝ x/M = 1 + √(1 − x²)', () => {
  // Sample every slot over many clocks; bin the live ions on [0.1, 1] and compare with the fluid density there.
  const bins = new Array<number>(9).fill(0);
  for (let slot = 0; slot < SLOTS; slot++)
    for (let c = 0; c < 4000; c += 0.37) {
      const ion = ionAt(7, slot, c);
      if (ion.alive && ion.x >= 0.1) bins[Math.min(8, Math.floor((ion.x - 0.1) / 0.1))]!++;
    }
  const total = bins.reduce((a, b) => a + b, 0);
  const fluid = bins.map((_, i) => {
    let s = 0;
    for (let j = 0; j < 100; j++) {
      const x = 0.1 + 0.1 * i + (0.1 * (j + 0.5)) / 100;
      s += 1 + Math.sqrt(1 - x * x);
    }
    return s;
  });
  const fluidTotal = fluid.reduce((a, b) => a + b, 0);
  bins.forEach((b, i) => expect(b / total).toBeCloseTo(fluid[i]! / fluidTotal, 2));
  // Densest near stagnation (the slow middle), thinnest at the plate.
  expect(bins[0]!).toBeGreaterThan(1.5 * bins[8]!);
});

test('the SOL flow reads the edge at the simulation\'s radiated fraction: seeding cools the targets, so the clocks slow (D-047; attached, 2x copy)', () => {
  const art = fiveTargetScenario(hot2x);
  const sim = startupSimulation(art);
  const n = sim.model.nDiverters;
  const { dt, keV, ionMass, amu } = sim.model.params;
  const cs = (T: number) => Math.sqrt((2 * T * keV) / (ionMass * amu));
  const flow = buildFlowArrows(THREE, art);
  sim.advance(Math.round(1 / dt));
  sim.setSeeding(sim.model.params.fRadMax);
  sim.advance(Math.round(0.5 / dt)); // f near the ceiling
  expect(sim.f).toBeGreaterThan(0.59);
  flow.update(sim, true);
  const c0 = Array.from({ length: n }, (_, k) => flow.clock(k));
  sim.advance(1);
  flow.update(sim, true);
  const seeded = sim.model.edge(sim.state.n, sim.coils, sim.f).Tt;
  const unseeded = sim.model.edge(sim.state.n, sim.coils).Tt;
  for (let k = 0; k < n; k++) {
    expect(seeded[k]).toBeLessThan(unseeded[k]!); // the radiating edge leaves colder targets
    expect((flow.clock(k) - c0[k]!) / (dt / UNIT_SECONDS)).toBeCloseTo(cs(seeded[k]!) / cs(0.03), 6);
  }
});

test('D-051 with no error-field correction a divertor that gains power glows brighter and one that loses glows dimmer (scaled to the symmetric split; 2.5x copy)', () => {
  const art = fiveTargetScenario(hot25x);
  const glow = (correction: 'full' | 'none') => {
    const sim = startupSimulation(art);
    const flow = buildFlowArrows(THREE, art);
    sim.advance(Math.round(1 / sim.model.params.dt));
    sim.setCorrection(correction);
    flow.update(sim, true);
    const points = flow.catchers.children[0] as THREE.Points;
    const col = points.geometry.getAttribute('color');
    const legs = flow.paths();
    const energy = Array.from({ length: sim.model.nDiverters }, (_, k) => legs.find((l) => l.divertor === k)?.energy ?? 0);
    return { sim, red: Array.from({ length: sim.model.nDiverters }, (_, k) => col.getX(k)), energy, shares: Array.from(sim.edge().shares) };
  };
  const full = glow('full');
  const none = glow('none');
  // The catcher glow follows P_k against the symmetric split: every gainer brightens, every loser dims.
  for (let k = 0; k < full.shares.length; k++) {
    const gained = none.shares[k]! > full.shares[k]!;
    if (gained) expect(none.red[k]!).toBeGreaterThan(full.red[k]!);
    else expect(none.red[k]!).toBeLessThan(full.red[k]!);
  }
  // D5 loses most (e ≈ 0.30): its ions carry far less heat each than with full correction.
  expect(none.energy[4]!).toBeLessThan(0.5 * full.energy[4]!);
  // With full correction (unseeded) the reference is the split now: heat per ion γT_t + E_rec over the largest.
  const e = full.sim.edge();
  const P = full.sim.model.params;
  const perIon = (tt: number) => P.sheathGamma * tt + P.recombinationEnergy;
  expect(full.energy[1]!).toBeCloseTo(perIon(e.Tt[1]!) / Math.max(...Array.from(e.Tt, perIon)), 12);
});

test('D-052 a detached divertor looks dim: fewer ions per second, each faint, once its flux has rolled over, and seeding at the ceiling dims every plate (2.5x copy)', () => {
  const art = fiveTargetScenario(hot25x);
  const look = (correction: 'full' | 'none', seeded: boolean) => {
    const sim = startupSimulation(art);
    const flow = buildFlowArrows(THREE, art);
    sim.advance(Math.round(1 / sim.model.params.dt));
    sim.setCorrection(correction);
    if (seeded) {
      sim.setSeeding(sim.model.params.fRadMax);
      sim.advance(Math.round(1 / sim.model.params.dt));
    }
    flow.update(sim, true);
    const points = flow.catchers.children[0] as THREE.Points;
    const col = points.geometry.getAttribute('color');
    const legs = flow.paths();
    const leg = (k: number) => legs.find((l) => l.divertor === k)!;
    return { sim, edge: sim.edge(), leg, glow: (k: number) => col.getX(k) };
  };
  const full = look('full', false);
  const none = look('none', false);
  // No correction: D5 (e ≈ 0.30) is detached; its ion flux has rolled over below its attached value, so fewer ions
  // arrive per second, each carrying only γT* + E_rec, and its catcher is dim. (The ions DRAWN on a leg are Γ/c_s, the
  // target density: at T* ≈ 4.3 eV they move ~3× slower, so the leg holds as many as before or more, slow and faint.)
  expect(none.edge.detached[4]).toBe(true);
  expect(none.edge.Gamma[4]!).toBeLessThan(full.edge.Gamma[4]!);
  expect(none.leg(4).inventory).toBeGreaterThanOrEqual(full.leg(4).inventory);
  expect(none.leg(4).energy).toBeLessThan(0.25);
  expect(none.glow(4)).toBeLessThan(0.5 * full.glow(4));
  // Seeding at the ceiling: every divertor detached, every plate and every ion dimmer than unseeded.
  const seeded = look('full', true);
  expect(seeded.edge.detached.every(Boolean)).toBe(true);
  for (let k = 0; k < 5; k++) {
    expect(seeded.leg(k).energy).toBeLessThan(0.25);
    expect(seeded.glow(k)).toBeLessThan(full.glow(k));
  }
});

test('D-053 at the view power every plate is detached: every ion carries the same heat γT* + E_rec, and the ion count follows the power', () => {
  const art = fiveTargetScenario(saved);
  const sim = startupSimulation(art);
  const flow = buildFlowArrows(THREE, art);
  sim.advance(Math.round(1 / sim.model.params.dt));
  for (const correction of ['full', 'none'] as const) {
    sim.setCorrection(correction);
    flow.update(sim, true);
    const e = sim.edge();
    const P = sim.model.params;
    expect(e.detached.every(Boolean)).toBe(true);
    e.Tt.forEach((t) => expect(t).toBe(sim.model.foldTemperature()));
    // Γ = q_∥/(2·e·E_ion) on the detached closure: proportional to each plate's conducted load.
    for (let k = 0; k < 5; k++) {
      const qPar = (e.qT[k]! * P.MW) / Math.sin(P.incidence);
      expect(e.Gamma[k]!).toBeCloseTo(qPar / (2 * P.keV * P.ionisationCost), -10);
    }
    for (const leg of flow.paths()) expect(leg.energy).toBe(1);
  }
});
