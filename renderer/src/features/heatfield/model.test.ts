// @vitest-environment node
// H8: the TypeScript port of tasks/10-heat-field/MODEL.md reads every input from the committed artifact and
// reproduces every golden checkpoint of the Python reference to model.golden.relativeTolerance.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  coilsAt,
  correctionAt,
  createModel,
  errorFieldWeights,
  gauss,
  paramsOf,
  residualField,
  seedingAt,
  spunUpState,
  stepsFor,
  totalRadiatedFraction,
  wrap,
  type Diagnostics,
} from './model';
import { Simulation } from './sim';
import { PARAMETER_NAMES, type HeatfieldArtifact } from './types';

const ART = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
const MODEL_SRC = readFileSync(resolve(__dirname, 'model.ts'), 'utf8');
const model = createModel(ART);
const P = model.params;
const OFF = [0, 0, 0, 0];
const ALL_ON = [1, 1, 1, 1];

/** Relative error, with a tiny absolute floor only for exact zeros. */
const relErr = (got: number, want: number) => Math.abs(got - want) / Math.max(Math.abs(want), 1e-300);

// Runs the full model to every golden checkpoint (~5–8 s alone): the 5 s default timed out under load (Run 6/7 findings).
test('H8 the port reproduces every golden checkpoint of the Python reference to relativeTolerance', { timeout: 60_000 }, () => {
  const tol = ART.model.golden.relativeTolerance;
  expect(tol).toBe(2e-6);
  expect(ART.model.golden.scenarios.map((s) => s.id)).toEqual(['coils-off', 'coils-D1-D3', 'switch-at-1s', 'seeding-at-1s', 'uncorrected-at-1s']);
  let compared = 0;
  let worst = 0;
  for (const sc of ART.model.golden.scenarios) {
    const { checkpoints } = model.run(
      sc.coilSchedule,
      sc.checkpoints.map((c) => c.step),
    );
    expect(checkpoints.map((c) => c.step)).toEqual(sc.checkpoints.map((c) => c.step));
    sc.checkpoints.forEach((want, n) => {
      const got = checkpoints[n] as Diagnostics;
      const where = `${sc.id} step ${want.step}`;
      expect(got.t, where).toBeCloseTo(want.t, 12);
      // Version 11 (D-052): the closure's branch of every divertor, exactly.
      expect(want.detached, where).toHaveLength(4);
      expect(got.detached, where).toEqual(want.detached);
      const pairs: [string, number, number][] = [
        ['meanT', got.meanT, want.meanT],
        ['fRad', got.fRad, want.fRad],
        ...want.probesT.map((v, k): [string, number, number] => [`probesT[${k}]`, got.probesT[k]!, v]),
        ...want.peakTileC.map((v, k): [string, number, number] => [`peakTileC[${k}]`, got.peakTileC[k]!, v]),
        ...want.peakHeatFlux.map((v, k): [string, number, number] => [`peakHeatFlux[${k}]`, got.peakHeatFlux[k]!, v]),
      ];
      for (const [name, g, v] of pairs) {
        const e = relErr(g, v);
        worst = Math.max(worst, e);
        expect(e, `${where} ${name}: got ${g}, golden ${v}`).toBeLessThanOrEqual(tol);
        compared++;
      }
    });
  }
  // 5 scenarios × 3 checkpoints × (1 mean + 1 radiated fraction + 8 probes + 4 tiles + 4 fluxes).
  expect(compared).toBe(5 * 3 * 18);
  // uncorrected-at-1s (version 10): the correction "none" of step 1000 is the same entry's, not inherited.
  const unc = ART.model.golden.scenarios.find((s) => s.id === 'uncorrected-at-1s')!;
  expect(unc.coilSchedule).toEqual([{ fromStep: 0, coils: OFF }, { fromStep: 1000, coils: OFF, errorFieldCorrection: 'none' }]);
  // seeding-at-1s: its state 1000 is coils-off's (the target of step 1000 first acts on f_1001), then f follows the lag.
  const seeded = ART.model.golden.scenarios.find((s) => s.id === 'seeding-at-1s')!;
  expect(seeded.coilSchedule[1]!.seeding).toBe(P.fRadMax);
  expect(seeded.checkpoints[0]!.fRad).toBe(P.fRad);
  expect(seeded.checkpoints[1]!.fRad).toBeLessThan(P.fRadMax);
  expect(seeded.checkpoints[1]!.peakTileC[0]).toBeLessThan(ART.model.golden.scenarios[0]!.checkpoints[2]!.peakTileC[0]!);
  expect(worst).toBeLessThan(tol);
});

test('H8 every input comes from the artifact: grid, |B|, ι, θ_d, φ_k and every parameter as written there', () => {
  const lcfs = ART.surfaces[ART.surfaces.length - 1]!;
  expect(model.nTheta).toBe(ART.grid.nTheta);
  expect(model.nPhi).toBe(ART.grid.nPhi);
  expect(Array.from(model.Bs)).toEqual(lcfs.B);
  expect(model.iota).toBe(lcfs.iota);
  expect(model.thetaD).toBe(ART.diverters.thetaCentre);
  expect(model.phiK).toEqual(ART.diverters.items.map((d) => d.phi));
  expect(model.probes).toEqual(ART.model.probes);
  for (const name of PARAMETER_NAMES) expect(P[name]).toBe(ART.model.parameters[name].value);
  expect(paramsOf(ART).kRef).toBe(300); // NB31 CFC through the thickness at room temperature (version 12, D-053)
  expect(paramsOf(ART).Pheat).toBe(7); // the scenario's 7 MW of ECRH (Geiger et al. 2010; D-056), the only operating-point choice (version 12: 7.5 MW)

  // A changed parameter in the artifact changes the result: nothing is cached in the code.
  const hotter = structuredClone(ART);
  hotter.model.parameters.sinkResistance.value = 2 * ART.model.parameters.sinkResistance.value;
  const a = createModel(ART).advance(createModel(ART).initialState(), OFF, 200);
  const b = createModel(hotter).advance(createModel(hotter).initialState(), OFF, 200);
  const rise = (x: Float64Array) => Math.max(...x) - ART.model.parameters.Tcool.value;
  expect(rise(b.tiles)).toBeGreaterThan(rise(a.tiles));
  const shifted = structuredClone(ART);
  shifted.diverters.thetaCentre = ART.diverters.thetaCentre + 0.2;
  expect(createModel(shifted).strikeLines(OFF, 0)[0]).toBeCloseTo(ART.diverters.thetaCentre + 0.2, 12);
});

test('H8 model.ts holds no duplicated model constant: its only numeric literals are 0, 1, 2 and 0.5', () => {
  const code = MODEL_SRC.replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g, '""');
  const literals = [...code.matchAll(/(?<![\w.])(\d+(?:\.\d+)?(?:e-?\d+)?)(?![\w.])/g)].map((m) => Number(m[1]));
  expect(literals.length).toBeGreaterThan(10);
  expect([...new Set(literals)].sort()).toEqual(expect.arrayContaining([0, 1, 2]));
  expect(literals.filter((v) => ![0, 0.5, 1, 2].includes(v))).toEqual([]);
  // Every parameter name is read through `p.<name>` / params, never typed in as a number.
  for (const v of [165, 1200, 0.00072, 0.02830189, 0.3, 0.06, 0.12, 2.5, 0.02, 0.001, 3000, 48, 72]) expect(literals).not.toContain(v);
});

test('H8 with no heating there is no plasma and no load; the step is deterministic', () => {
  const unheated = structuredClone(ART);
  unheated.model.parameters.Pheat.value = 0;
  const m = createModel(unheated);
  const st = m.advance(m.initialState(), OFF, 50);
  expect(st.T.every((v) => v === 0)).toBe(true);
  expect(st.tiles.every((v) => v === P.Tcool)).toBe(true);
  // Same inputs, same bits.
  const x = model.advance(model.initialState(), [1, 0, 1, 0], 300);
  const y = model.advance(model.initialState(), [1, 0, 1, 0], 300);
  expect(Buffer.from(x.T.buffer).equals(Buffer.from(y.T.buffer))).toBe(true);
  expect(Buffer.from(x.tiles.buffer).equals(Buffer.from(y.tiles.buffer))).toBe(true);
  // step() and advance() agree, and neither changes its input.
  const s0 = model.initialState();
  const copy = Float64Array.from(s0.T);
  const one = model.step(s0, OFF);
  expect(one.n).toBe(1);
  expect(Array.from(model.advance(s0, OFF, 1).T)).toEqual(Array.from(one.T));
  expect(Array.from(model.advance(s0, OFF, 1).tiles)).toEqual(Array.from(one.tiles));
  expect(Array.from(s0.T)).toEqual(Array.from(copy));
});

test('H8 energy is conserved: the power on the wetted areas is the heating power less the radiated part', () => {
  // Version 12 (D-053, W7-X's measured wetted area): at the operating point (7 MW since version 14, D-056) every divertor is past the fold,
  // detached; the attached branch is checked on a copy at 20 MW, above the build's attachedAbove (≈ 15.7 MW, every
  // coil off, full correction).
  const hotArt = structuredClone(ART);
  hotArt.model.parameters.Pheat.value = 20;
  const hot = createModel(hotArt);
  for (const [m, attached] of [[model, false], [hot, true]] as const) {
    const Q = m.params;
    for (const coils of [OFF, ALL_ON]) {
      for (const n of [0, 77, 250]) {
        const e = m.edge(n, coils);
        expect(e.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(Q.Pheat * (1 - Q.fRad), 9);
        // The two-point solution: Spitzer conduction T_u^ν − T_t^ν = ν q_∥ L/κ_0, and T_t < T_u.
        for (let k = 0; k < 4; k++) {
          const qPar = (e.qT[k]! * Q.MW) / Math.sin(Q.incidence);
          const nu = Q.conductionExponent;
          // The fixed-count iteration converges to ~1e-9 at 7.5 MW; at 20 MW measured 1.3e-9, so 1e-8 there.
          expect(relErr(e.Tu[k]! ** nu - e.Tt[k]! ** nu, (nu * qPar * Q.connectionLength) / Q.kappa0)).toBeLessThan(attached ? 1e-8 : 1e-9);
          expect(e.detached[k]).toBe(!attached);
          if (attached) {
            // Version 11 (D-052): the target power balance with the ionisation cost and pressure balance:
            // q_∥ = n_t·c_s(T_t)·e·(γT_t + E_ion), n_t = n_u·T_u/(2·T_t), c_s = √(2·T_t·keV/(m_i·amu)).
            const nT = (Q.nSep * e.Tu[k]!) / (2 * e.Tt[k]!);
            const cS = Math.sqrt((2 * e.Tt[k]! * Q.keV) / (Q.ionMass * Q.amu));
            expect(relErr(nT * cS * Q.keV * (Q.sheathGamma * e.Tt[k]! + Q.ionisationCost), qPar)).toBeLessThan(1e-6);
            expect(relErr(e.Gamma[k]!, nT * cS)).toBeLessThan(1e-6);
            expect(relErr(e.nUpOut[k]!, Q.nSep)).toBeLessThan(1e-6);
          } else {
            // Detached (D-052 closure, D-053 operating point): T_t held at T* = E_ion/γ, Γ_t = q_∥/(2·e·E_ion), and the
            // upstream density the closure gives falls below n_u.
            expect(e.Tt[k]).toBe(m.foldTemperature());
            expect(relErr(e.Gamma[k]!, qPar / (2 * Q.keV * Q.ionisationCost))).toBeLessThan(1e-9);
            expect(e.nUpOut[k]!).toBeLessThan(Q.nSep);
          }
          expect(e.Tt[k]).toBeLessThan(e.Tu[k]!);
        }
      }
    }
  }
});

test('H8 T stays between the target and upstream temperatures; the only explicit update (the tiles) is stable', () => {
  const k = model.stabilityNumber();
  const dz = P.tileThickness / P.tileCells;
  const back = P.kRef / dz + 1 / (dz / (2 * P.kRef) + P.sinkResistance);
  expect(k).toBe((P.dt * Math.max((2 * P.kRef) / dz, back)) / (P.tileDensity * P.cpRef * dz));
  expect(k).toBeLessThanOrEqual(1);
  expect(ART.model.discretization).toContain(`here ${k.toFixed(4)}`);
  const sched = ART.model.golden.scenarios.find((s) => s.id === 'switch-at-1s')!.coilSchedule;
  let st = model.initialState();
  for (let n = 0; n < 1600; n += 100) {
    const coils = coilsAt(sched, n);
    st = model.advance(st, coils, 100);
    const e = model.edge(st.n, coils);
    for (const v of st.T) {
      expect(v).toBeGreaterThanOrEqual(Math.min(...e.Tt) * (1 - 1e-12));
      expect(v).toBeLessThanOrEqual(Math.max(...e.Tu) * (1 + 1e-12));
    }
  }
});

test('H8 a coil moves the strike line by A_s·cos(2πft) and changes |B| by ε at its centre; coils follow the schedule convention', () => {
  const f = P.sweepFrequency;
  for (const n of [0, 60, 125, 250, 400]) {
    const t = model.time(n);
    const lines = model.strikeLines([1, 0, 0, 0], n);
    expect(lines[0]).toBeCloseTo(model.thetaD + P.sweepAmplitude * Math.cos(2 * Math.PI * f * t), 12);
    expect(lines[1]).toBe(model.thetaD); // a coil that is off leaves its strike line alone
  }
  // At t = 0 (cos = 1) the D1 coil raises |B| at its centre by ε·h, h = 1 at (θ_d, φ_1) up to the grid's offset from θ_d.
  const iD = Math.round(model.thetaD / model.dTheta);
  const c = 0 * model.nTheta + iD;
  const B = model.field([1, 0, 0, 0], 0);
  const hCentre = gauss(wrap(model.theta[iD]! - model.thetaD), P.sigmaCoilTheta) * gauss(wrap(model.phi[0]! - model.phiK[0]!), P.sigmaCoilPhi);
  expect(hCentre).toBeGreaterThan(1 - 1e-9);
  expect(B[c]! / model.Bs[c]! - 1).toBeCloseTo(P.epsilon * hCentre, 12);
  // Half a period later (cos = −1) it lowers it by the same amount; with every coil off, |B| is VMEC's.
  const half = Math.round(1 / (2 * f) / P.dt);
  expect(model.field([1, 0, 0, 0], half)[c]! / model.Bs[c]! - 1).toBeCloseTo(-P.epsilon * hCentre, 9);
  expect(Array.from(model.field(OFF, 123))).toEqual(Array.from(model.Bs));
  // Schedule: the entry with the largest fromStep ≤ n.
  const sched = [
    { fromStep: 1000, coils: ALL_ON },
    { fromStep: 0, coils: OFF },
  ];
  expect(coilsAt(sched, 0)).toEqual(OFF);
  expect(coilsAt(sched, 999)).toEqual(OFF);
  expect(coilsAt(sched, 1000)).toEqual(ALL_ON);
  expect(() => coilsAt([{ fromStep: 5, coils: OFF }], 10)).toThrow(/starts at step 0/);
});

test('H8 diagnostics: probes, mean, tile peaks and heat-flux peaks of a state; sweeping lowers the tile peak', () => {
  const st = model.advance(model.initialState(), OFF, 500);
  const d = model.diagnostics(st, OFF);
  expect(d.step).toBe(500);
  expect(d.t).toBeCloseTo(0.5, 12);
  expect(d.probesT).toEqual(model.probes.map(([i, j]) => st.T[j * model.nTheta + i]));
  expect(d.meanT).toBeCloseTo(st.T.reduce((s, v) => s + v, 0) / st.T.length, 14);
  const loads = model.stripLoads(st, OFF);
  for (let k = 0; k < 4; k++) {
    expect(d.peakTileC[k]).toBe(Math.max(...st.tiles.subarray(k * model.nTheta, (k + 1) * model.nTheta)));
    expect(d.peakHeatFlux[k]).toBe(Math.max(...loads.subarray(k * model.nTheta, (k + 1) * model.nTheta)));
  }
  // The view's start: every coil off for parameters.spinup; it equals the golden coils-off checkpoint at that step.
  const start = spunUpState(model);
  expect(start.n).toBe(stepsFor(model, P.spinup));
  const golden = ART.model.golden.scenarios[0]!.checkpoints.find((c) => c.step === start.n)!;
  model.diagnostics(start, OFF).peakTileC.forEach((v, k) => expect(relErr(v, golden.peakTileC[k]!)).toBeLessThan(2e-6));
  expect(spunUpState(model)).toBe(start); // computed once per model
  // Sweeping a diverter's strike line (its coil on) lowers that diverter's peak tile temperature.
  const sim = new Simulation(model, start);
  const off = sim.predict(1000, OFF);
  const on = sim.predict(1000, [1, 0, 0, 0]);
  // The physical sweep (a few cm, D-046) lowers the swept peak by a few percent, not more. Version 12 (D-053): the tiles
  // are at ~200 °C, so that is a few °C (measured 206.4 → 202.7 °C, 1.8 %), no longer the > 5 °C of version 11.
  expect(on.peakTileC[0]).toBeLessThan(off.peakTileC[0]! * 0.99);
  expect(on.peakTileC[0]).toBeGreaterThan(off.peakTileC[0]! * 0.9);
  // The AC sweep has zero mean (η 0, D-045): no power moves, so D2 is untouched.
  expect(on.peakTileC[1]).toBeCloseTo(off.peakTileC[1]!, 6);
  expect(sim.state.n).toBe(start.n); // predict never moves the running state
});

test('H8 heat-flow vector and cross-section fields follow MODEL.md', () => {
  const st = spunUpState(model);
  const { fPhi, fTheta } = model.heatFlow(st, OFF);
  // Uniform temperature carries no heat flow.
  const flat = model.heatFlow({ n: 0, T: new Float64Array(model.nCells).fill(0.1), tiles: st.tiles, slab: st.slab, f: P.fRad }, OFF);
  expect(flat.fPhi.every((v) => v === 0) && flat.fTheta.every((v) => v === 0)).toBe(true);
  // The LCFS sits at the sectors' upstream temperatures (version 7): nearly isothermal, so the flow along it is weak
  // and runs from the hotter D1 sector (T_u ≈ 0.222 keV) towards the cooler D2 sector (≈ 0.211 keV) at φ = 45°.
  expect(fPhi.every((v) => Math.abs(v) < 1e-2)).toBe(true);
  expect(fPhi[(model.nPhi / 8) * model.nTheta]).toBeGreaterThan(0);
  expect(st.T.every((t, c) => Math.abs(t - st.T[Math.floor(c / model.nTheta) * model.nTheta]!) < 1e-15)).toBe(true);
  expect(Number.isFinite(fTheta[0]!)).toBe(true);

  const xs = model.crossSection(st, ALL_ON, 0);
  const nT = model.nTheta;
  const last = ART.surfaces.length - 1;
  // ρ = 1: the LCFS values; ρ = 0: the core temperature T_0 on the axis.
  const B = model.field(ALL_ON, st.n);
  for (let i = 0; i < nT; i++) {
    expect(xs.T[last * nT + i]).toBeCloseTo(st.T[i]!, 12);
    expect(xs.B[last * nT + i]).toBeCloseTo(B[i]!, 12);
    expect(xs.T[i]).toBeCloseTo(P.Tcore0, 12);
    expect(xs.B[i]).toBe(ART.surfaces[0]!.B[i]); // ρ² = 0: no perturbation on the axis
  }
  // Inside ρ_b the core profile alone, from the plane's upstream temperature (a blend of the divertors' T_u) to T_0.
  const m = ART.surfaces.findIndex((s) => s.rho === 0.5);
  const c = (1 - 0.25) ** 2;
  const edgeT = (xs.T[m * nT]! - P.Tcore0 * c) / (1 - c);
  const e = model.edge(st.n, ALL_ON);
  expect(edgeT).toBeGreaterThanOrEqual(Math.min(...e.Tu) * (1 - 1e-9));
  expect(edgeT).toBeLessThanOrEqual(Math.max(...e.Tu) * (1 + 1e-9));
});
test('H8 the CFC tile conducts heat into the water and conserves energy every step (MODEL.md step 11)', () => {
  // Material fits: k falls and c rises with temperature (~1600 J/kg/K at 800 °C). Version 12 (D-053): kRef 300 W/m/K
  // (NB31 through the thickness at room temperature) with kScale unchanged gives k(800 °C) ≈ 142 W/m/K (version 11's
  // kRef 350 gave ≈ 170).
  expect(model.conductivity(P.Tref)).toBe(P.kRef);
  expect(model.conductivity(800)).toBeCloseTo(141.9, 1);
  expect(model.conductivity(800)).toBeLessThan(model.conductivity(P.Tref));
  expect(model.heatCapacity(P.Tref)).toBe(P.cpRef);
  expect(Math.abs(model.heatCapacity(800) / 1600 - 1)).toBeLessThan(0.05);

  // Energy: what enters the surface either stays in the tile cells or goes to the water.
  const nZ = model.tileCells;
  const dz = P.tileThickness / nZ;
  let st = model.advance(model.initialState(), OFF, 300);
  for (let s = 0; s < 50; s++) {
    const q = model.stripLoads(st, OFF);
    const next = model.step(st, OFF);
    for (let x = 0; x < q.length; x += 7) {
      let stored = 0;
      for (let z = 0; z < nZ; z++) {
        const t = st.slab[x * nZ + z]!;
        stored += (P.tileDensity * model.heatCapacity(t) * dz * (next.slab[x * nZ + z]! - t)) / P.dt;
      }
      const back = st.slab[x * nZ + nZ - 1]!;
      const sink = (back - P.Tcool) / (dz / (2 * model.conductivity(back)) + P.sinkResistance);
      expect(Math.abs(stored + sink - q[x]! * P.MW)).toBeLessThan(1e-6 * P.MW);
    }
    st = next;
  }

  // Steady state under a uniform load: the closed form with k(T) and the sink resistance, reached by the scheme.
  const flat = structuredClone(ART);
  const one = createModel(flat);
  const Q = 10;
  const back = P.Tcool + Q * P.MW * P.sinkResistance;
  const want = P.Tref + P.kScale * ((1 + (back - P.Tref) / P.kScale) * Math.exp((Q * P.MW * P.tileThickness) / (P.kRef * P.kScale)) - 1);
  expect(one.steadySurface(Q)).toBeCloseTo(want, 9);
  expect(one.steadySurface(0)).toBeCloseTo(P.Tcool, 9);
  // the steady surface rises with the load, and a hotter limit needs more load
  expect(one.steadySurface(12)).toBeGreaterThan(one.steadySurface(10));
});

test('H8 each strip deposits exactly its divertor plate power P_k·p_k: it narrows as 1/B and widens with w_k as A_wet does (MODEL.md step 9, versions 5, 8 and 11)', () => {
  const areaPerRadian = P.wettedArea / (Math.sqrt(2 * Math.PI) * P.sigmaTheta);
  for (const coils of [OFF, [1, 1, 1, 1]]) {
    const st = model.advance(model.initialState(), coils, 137);
    const q = model.stripLoads(st, coils);
    const { shares, plateFraction } = model.edge(st.n, coils);
    for (let k = 0; k < model.nDiverters; k++) {
      let sum = 0;
      for (let i = 0; i < model.nTheta; i++) sum += q[k * model.nTheta + i]!;
      expect(plateFraction[k]!).toBeLessThan(1);
      expect(Math.abs((sum * model.dTheta * areaPerRadian) / (shares[k]! * plateFraction[k]!) - 1)).toBeLessThan(2e-4); // the grid sum of the narrowest Gaussian (σ_θ·w/b, w ≈ 0.95)
    }
  }
});

test('the TS confinement time and plasma volume are the reference ISS04 values (MODEL.md, version 7; at the version-14 7 MW, D-056)', () => {
  // The reference: τ_E 0.155 s at 7 MW (version 12: 0.149 s at 7.5 MW), V 30.5 m³ (main/tests/test_heatfield.py).
  expect(P.Pheat).toBe(7);
  expect(model.confinementTime(P.Pheat)).toBeCloseTo(0.155, 3);
  expect(model.plasmaVolume).toBeCloseTo(30.496, 2);
  // Stored energy at P_heat reproduces the written axis temperature: T_0 = T_e + 3(<T> − T_e).
  const mean = (model.confinementTime(P.Pheat) * P.Pheat * P.MW) / (3 * P.coreDensity * model.plasmaVolume * P.keV);
  const up = model.upstream(0, OFF);
  const te = up.reduce((a, b) => a + b, 0) / up.length;
  expect(Math.abs((te + 3 * (mean - te)) / P.Tcore0 - 1)).toBeLessThan(1e-5);
});

test('H8 version 9: the seeding target is clamped to [fRad, fRadMax] and f follows it with the exact first-order lag', () => {
  // The clamp (MODEL.md step 13): undefined and anything below fRad is fRad; anything above fRadMax is fRadMax.
  expect(model.seedingTarget()).toBe(P.fRad);
  expect(model.seedingTarget(0)).toBe(P.fRad);
  expect(model.seedingTarget(0.45)).toBe(0.45);
  expect(model.seedingTarget(0.95)).toBe(P.fRadMax);
  // The lag, f_(n+1) = f_n + (r − f_n)(1 − exp(−Δt/τ_rad)), written out by hand.
  const a = 1 - Math.exp(-P.dt / P.tauRad);
  expect(model.radiationStep(P.fRad, P.fRadMax)).toBe(P.fRad + (P.fRadMax - P.fRad) * a);
  expect(model.radiationStep(0.5)).toBe(0.5 + (P.fRad - 0.5) * a); // no seeding: back towards fRad
  expect(model.radiationStep(0.42, 0.42)).toBe(0.42); // at its target f stays exactly
  expect(model.radiationStep(0.3, 2)).toBe(model.radiationStep(0.3, P.fRadMax)); // the clamp applies inside the step
  // The 10–90 % rise of a step target is ln 9·τ_rad ≈ 200 ms (W7-X's closed-loop rise time, D-047).
  let st = model.initialState();
  let t10 = -1, t90 = -1;
  for (let n = 1; n <= 400; n++) {
    st = model.step(st, OFF, P.fRadMax);
    const x = (st.f - P.fRad) / (P.fRadMax - P.fRad);
    if (t10 < 0 && x >= 0.1) t10 = n * P.dt;
    if (t90 < 0 && x >= 0.9) t90 = n * P.dt;
  }
  expect(t90 - t10).toBeCloseTo(Math.log(9) * P.tauRad, 2);
  expect(t90 - t10).toBeLessThan(0.21);
  // advance() over many steps equals step() repeated, f included.
  let one = model.initialState();
  for (let n = 0; n < 37; n++) one = model.step(one, ALL_ON, 0.5);
  const many = model.advance(model.initialState(), ALL_ON, 37, undefined, 0.5);
  expect(many.f).toBe(one.f);
  expect(Array.from(many.tiles)).toEqual(Array.from(one.tiles));
  expect(Array.from(many.T)).toEqual(Array.from(one.T));
  // Energy: with f the edge carries P_heat (1 − f), the rest is radiated.
  expect(model.edge(0, OFF, 0.5).shares.reduce((x, y) => x + y, 0)).toBeCloseTo(P.Pheat * 0.5, 9);
});

test('H8 version 9: one step with f_n ≠ fRad follows the order of operations (loads with f_n, then f_(n+1), then T with f_(n+1))', () => {
  const base = model.advance(model.initialState(), ALL_ON, 400);
  const st = { ...base, T: base.T, f: 0.45 }; // a state whose radiated fraction is not fRad
  const r = 0.55;
  const next = model.step(st, ALL_ON, r);
  // (c) f_(n+1) by hand.
  const fNext = 0.45 + (r - 0.45) * (1 - Math.exp(-P.dt / P.tauRad));
  expect(next.f).toBe(fNext);
  // (d) the new state's LCFS map is the upstream temperature at t_(n+1) with the same coils and f_(n+1), not f_n.
  const up = model.upstream(st.n + 1, ALL_ON, fNext);
  for (let j = 0; j < model.nPhi; j++) expect(next.T[j * model.nTheta]).toBe(up[j]);
  expect(next.T[0]).not.toBe(model.upstream(st.n + 1, ALL_ON, 0.45)[0]);
  // (a), (b) the tiles: one conduction step by hand from the loads at t_n with f_n (MODEL.md step 11).
  const q = model.stripLoads(st, ALL_ON);
  const e = model.edge(st.n, ALL_ON, 0.45);
  expect(Math.max(...q.subarray(0, model.nTheta))).toBeLessThanOrEqual(e.qT[0]! * (1 + 1e-12));
  const nZ = model.tileCells;
  const dz = P.tileThickness / nZ;
  const k = model.conductivity;
  const c = model.heatCapacity;
  for (const x of [0, 12, 60, 150]) {
    const S = Array.from(st.slab.subarray(x * nZ, (x + 1) * nZ));
    const net = new Array<number>(nZ).fill(0);
    const qx = q[x]! * P.MW;
    net[0] = qx;
    for (let z = 0; z + 1 < nZ; z++) {
      const G = (2 * k(S[z]!) * k(S[z + 1]!)) / (dz * (k(S[z]!) + k(S[z + 1]!)));
      const F = G * (S[z]! - S[z + 1]!);
      net[z] = net[z]! - F;
      net[z + 1] = net[z + 1]! + F;
    }
    net[nZ - 1] = net[nZ - 1]! - (S[nZ - 1]! - P.Tcool) / (dz / (2 * k(S[nZ - 1]!)) + P.sinkResistance);
    const Snew = S.map((s, z) => s + (P.dt * net[z]!) / (P.tileDensity * c(s) * dz));
    Snew.forEach((v, z) => expect(relErr(next.slab[x * nZ + z]!, v)).toBeLessThan(1e-14));
    expect(relErr(next.tiles[x]!, Snew[0]! + (qx * dz) / (2 * k(Snew[0]!)))).toBeLessThan(1e-14);
  }
  // The loads used f_n: a step from the same state at fRad deposits more on the tiles.
  const atF0 = model.step({ ...st, f: P.fRad }, ALL_ON, r);
  expect(atF0.tiles[model.nTheta / 4]).toBeGreaterThan(next.tiles[model.nTheta / 4]!);
  // Diagnostics carry the state's f.
  expect(model.diagnostics(next, ALL_ON).fRad).toBe(fNext);
});

test('seedingAt: the seeding of the same schedule entry as the coils, not inherited', () => {
  const sched = [
    { fromStep: 0, coils: OFF },
    { fromStep: 100, coils: OFF, seeding: 0.6 },
    { fromStep: 200, coils: ALL_ON },
  ];
  expect(seedingAt(sched, 99)).toBeUndefined();
  expect(seedingAt(sched, 100)).toBe(0.6);
  expect(seedingAt(sched, 199)).toBe(0.6);
  expect(seedingAt(sched, 200)).toBeUndefined(); // an entry without seeding means fRad
  const { checkpoints } = model.run(sched, [100, 101, 200, 250]);
  expect(checkpoints.map((d) => d.fRad)).toEqual([P.fRad, model.radiationStep(P.fRad, 0.6), expect.any(Number), expect.any(Number)]);
  // From step 200 the entry has no seeding: f relaxes back towards fRad, exactly as the lag gives.
  let f = checkpoints[2]!.fRad;
  expect(f).toBeGreaterThan(P.fRad);
  for (let n = 200; n < 250; n++) f = model.radiationStep(f, undefined);
  expect(checkpoints[3]!.fRad).toBeCloseTo(f, 12);
  expect(checkpoints[3]!.fRad).toBeLessThan(checkpoints[2]!.fRad);
});

// ---- version 10 (D-051): the error field and its correction share the power between the divertors -----------------

/** Population standard deviation over the mean (Gao et al. 2026, eq. 7, one half: divide by N). */
const rstd = (v: readonly number[]) => {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / v.length) / mean;
};

test('H8 version 10: with full correction every e_k is exactly 1 and the shares are the version-9 formula, bit for bit', () => {
  expect(model.errorWeights('full')).toEqual([1, 1, 1, 1]);
  // Version 9's share formula (no e_k), independently: u_k = mean_j s_k[j], P_k = P·(1 − f)·u_k·Σu/Σu.
  const u = model.phiK.map((_, k) => {
    let sum = 0;
    for (let j = 0; j < model.nPhi; j++) {
      const G = model.phiK.map((pk) => gauss(wrap(model.phi[j]! - pk), Math.PI / model.nDiverters));
      let den = G[0]!;
      for (let m = 1; m < model.nDiverters; m++) den = den + G[m]!;
      sum += G[k]! / den;
    }
    return sum / model.nPhi;
  });
  let total = u[0]!;
  for (let k = 1; k < 4; k++) total = total + u[k]!;
  for (const f of [P.fRad, P.fRadMax]) {
    const v9 = u.map((uk) => ((P.Pheat * (1 - f)) * uk * 1 * total) / total);
    expect(Array.from(model.edge(7, OFF, f, 'full').shares)).toEqual(v9);
    expect(Array.from(model.edge(7, OFF, f).shares)).toEqual(v9); // the default is full
  }
});

test('H8 version 10: step 6a weights follow the closed form; power is conserved and moved, never made', () => {
  const deg = Math.PI / 180;
  const closed = (phiDeg: number, b1: number, b2: number) =>
    Math.max(0, 1 + 0.72 * (b1 / 1e-4) * Math.cos((phiDeg + 15) * deg - 117 * deg) + 0.7 * (b2 / 1e-4) * Math.cos(2 * (phiDeg + 15) * deg - 84 * deg));
  const none = model.errorWeights('none');
  const trim = model.errorWeights('trim');
  none.forEach((e, k) => expect(e).toBeCloseTo(closed(90 * k, 0.5e-4, 0.5e-4), 5));
  trim.forEach((e, k) => expect(e).toBeCloseTo(closed(90 * k, 0, 0.5e-4), 5));
  // MODEL.md version 10: no correction gives D1…D4 1.131, 1.146, 1.281, 0.442.
  [1.130877, 1.146409, 1.280573, 0.442142].forEach((v, k) => expect(relErr(none[k]!, v)).toBeLessThan(1e-5));
  expect(model.errorFieldNorm).toBe(1e-4); // read from κ's unit "per 1e-4"
  for (const c of ['full', 'trim', 'none'] as const) {
    for (const coils of [OFF, ALL_ON, [1, 0, 1, 0]]) {
      const sh = model.edge(42, coils, P.fRad, c).shares;
      const sum = sh.reduce((a, b) => a + b, 0);
      expect(relErr(sum, P.Pheat * (1 - P.fRad))).toBeLessThan(1e-12);
    }
  }
  const sym = model.edge(42, OFF, P.fRad, 'full').shares;
  const unc = model.edge(42, OFF, P.fRad, 'none').shares;
  // D3 gains most and D4 loses: the n = 2 term puts the most power on D3, not on D2 (MODEL.md version 10).
  expect(unc.indexOf(Math.max(...unc))).toBe(2);
  expect(unc[3]! / sym[3]!).toBeLessThan(0.5);
  // The cache tells the settings apart, and an unknown setting is refused.
  expect(unc[0]).not.toBe(sym[0]);
  expect(() => model.edge(42, OFF, P.fRad, 'half' as never)).toThrow(/errorFieldCorrection must be one of/);
});

test('H8 version 10: the port reproduces model.shareFixtures from the five unit weights at φ = 72°·m (the clipped worst phase included)', () => {
  const ring = Array.from({ length: 5 }, (_, m) => (2 * Math.PI * m) / 5);
  const params = paramsOf(ART);
  const fx = Object.fromEntries(ART.model.shareFixtures.map((f) => [f.id, f]));
  expect(Object.keys(fx)).toEqual(['rstd-trim-best', 'rstd-trim-worst', 'rstd-full']);
  const residual: Record<string, [number, number]> = {
    'rstd-trim-best': [0, params.errorFieldB2],
    'rstd-trim-worst': [2 * params.errorFieldB1, params.errorFieldB2],
    'rstd-full': [0, 0],
  };
  for (const [id, beta] of Object.entries(residual)) {
    const w = errorFieldWeights(params, model.errorFieldNorm, ring, beta);
    const got = rstd(w);
    const want = fx[id]!.computed;
    expect(want === 0 ? Math.abs(got) : relErr(got, want), id).toBeLessThan(1e-6);
    if (id === 'rstd-trim-worst') expect(Math.min(...w)).toBe(0); // the m = 4 weight clips at 0
  }
  expect(fx['rstd-trim-worst']!.computed).toBeCloseTo(0.5426909, 6);
  // None matches at 2 significant figures: the artifact says so and the view shows it.
  expect(ART.model.shareFixtures.map((f) => f.matches)).toEqual([false, false, false]);
  expect(residualField(params, 'trim')).toEqual([0, params.errorFieldB2]);
  expect(residualField(params, 'none')).toEqual([params.errorFieldB1, params.errorFieldB2]);
});

test('correctionAt: the correction of the same schedule entry as the coils, "full" when omitted, not inherited', () => {
  const sched = [
    { fromStep: 0, coils: OFF },
    { fromStep: 10, coils: OFF, errorFieldCorrection: 'none' as const },
    { fromStep: 20, coils: ALL_ON },
    { fromStep: 30, coils: OFF, errorFieldCorrection: 'trim' as const },
  ];
  expect([0, 9, 10, 19, 20, 29, 30, 99].map((n) => correctionAt(sched, n))).toEqual(['full', 'full', 'none', 'none', 'full', 'full', 'trim', 'trim']);
  expect(() => correctionAt([{ fromStep: 0, coils: OFF, errorFieldCorrection: 'off' as never }], 0)).toThrow(/errorFieldCorrection must be one of/);
});

test('H8 sim.setCorrection reproduces golden uncorrected-at-1s at every checkpoint; the getter reports it; reset returns to full', { timeout: 60_000 }, () => {
  const tol = ART.model.golden.relativeTolerance;
  const sc = ART.model.golden.scenarios.find((s) => s.id === 'uncorrected-at-1s')!;
  const sim = new Simulation(model, model.initialState(), 0);
  expect(sim.correction).toBe('full');
  let notified = 0;
  sim.subscribe(() => notified++);
  const check = (want: (typeof sc.checkpoints)[number]) => {
    const got = sim.diagnostics();
    expect(got.step).toBe(want.step);
    const pairs: [number, number][] = [
      [got.meanT, want.meanT],
      [got.fRad, want.fRad],
      ...want.probesT.map((v, k): [number, number] => [got.probesT[k]!, v]),
      ...want.peakTileC.map((v, k): [number, number] => [got.peakTileC[k]!, v]),
      ...want.peakHeatFlux.map((v, k): [number, number] => [got.peakHeatFlux[k]!, v]),
    ];
    for (const [g, v] of pairs) expect(relErr(g, v), `step ${want.step}: got ${g}, golden ${v}`).toBeLessThanOrEqual(tol);
  };
  sim.advance(1000);
  sim.setCorrection('none'); // from step 1000 on, as the schedule entry
  expect(sim.correction).toBe('none');
  expect(notified).toBe(2);
  sim.setCorrection('none'); // no change, no notification
  expect(notified).toBe(2);
  check(sc.checkpoints[0]!);
  // The heat flux at state 1000 already uses "none"; the tiles do not yet (they are coils-off's).
  const off1000 = ART.model.golden.scenarios[0]!.checkpoints.find((c) => c.step === 1000)!;
  expect(sim.diagnostics().peakTileC).toEqual(sim.model.diagnostics(sim.state, OFF, 'full').peakTileC);
  expect(relErr(sim.diagnostics().peakHeatFlux[3]!, off1000.peakHeatFlux[3]!)).toBeGreaterThan(0.1);
  sim.advance(500);
  check(sc.checkpoints[1]!);
  sim.advance(1500);
  check(sc.checkpoints[2]!);
  expect(sim.appliedControls.correction).toBe('none');
  expect(sim.commandedControls.correction).toBe('none');
  sim.reset();
  expect(sim.correction).toBe('full');
  expect(() => sim.setCorrection('half' as never)).toThrow(/errorFieldCorrection must be one of/);
});

// ---- version 11 (D-052): the ionisation-cost target closure and detachment ----------------------------------------

test('H8 version 11: the target closure is the hot root of γs² − R·s + E_ion = 0, detached at T* = E_ion/γ past the fold', () => {
  const g = P.sheathGamma;
  const E = P.ionisationCost;
  const c0 = Math.sqrt((2 * P.keV) / (P.ionMass * P.amu));
  const Tstar = model.foldTemperature();
  expect(Tstar).toBe(E / g);
  expect(1000 * Tstar).toBeCloseTo(4.29, 2);
  const tu = 0.2;
  // R at the fold: R* = 2√(γE); q_∥ there.
  const qFold = (2 * Math.sqrt(g * E) * P.nSep * P.keV * tu * c0) / 2;
  for (const q of [1.05 * qFold, 2 * qFold, 10 * qFold, 100 * qFold]) {
    const [tt, detached] = model.targetClosure(q, tu);
    expect(detached).toBe(false);
    const R = (2 * q) / (P.nSep * P.keV * tu * c0);
    const s = Math.sqrt(tt);
    expect(Math.abs(g * s * s - R * s + E) / (R * s)).toBeLessThan(1e-12); // a root
    expect(s).toBeCloseTo((R + Math.sqrt(R * R - 4 * g * E)) / (2 * g), 12); // the hot one
    expect(tt).toBeGreaterThanOrEqual(Tstar);
    // The power balance with pressure balance: q_∥ = n_t c_s e (γT_t + E), n_t = n_u T_u/(2T_t).
    const nT = (P.nSep * tu) / (2 * tt);
    expect(relErr(nT * c0 * Math.sqrt(tt) * P.keV * (g * tt + E), q)).toBeLessThan(1e-9);
  }
  for (const q of [0.99 * qFold, 0.5 * qFold, 0.01 * qFold]) expect(model.targetClosure(q, tu)).toEqual([Tstar, true]);
  // Fluxes: detached, Γ_t = q_∥/(2·e·E_ion) and the upstream density is the output, below n_u.
  const qt = (0.5 * qFold * Math.sin(P.incidence)) / P.MW;
  const [G, nUp, frac] = model.targetFluxes(qt, tu, Tstar);
  expect(relErr(G, (0.5 * qFold) / (2 * P.keV * E))).toBeLessThan(1e-12);
  expect(nUp).toBeLessThan(P.nSep);
  expect(relErr(nUp, 0.5 * P.nSep)).toBeLessThan(1e-9); // Γ ∝ q at fixed T*: n_u,out scales with q
  expect(frac).toBeCloseTo((E + P.recombinationEnergy) / (2 * E), 12);
  expect(model.targetFluxes(0, tu, Tstar)).toEqual([0, 0, 1]);
});

test('H8 version 11: the closure is continuous at its fold (T_t − T* grows as √D, no jump) and Γ_t rolls over there', () => {
  const g = P.sheathGamma;
  const E = P.ionisationCost;
  const c0 = Math.sqrt((2 * P.keV) / (P.ionMass * P.amu));
  const tu = 0.2;
  const qFold = (2 * Math.sqrt(g * E) * P.nSep * P.keV * tu * c0) / 2;
  const Tstar = model.foldTemperature();
  // At D = 0 the hot root is T*.
  expect(relErr(model.targetClosure(qFold, tu)[0], Tstar)).toBeLessThan(1e-6); // D rounds to ±1e-16·R², T_t − T* ∝ √D
  for (const eps of [1e-4, 1e-6, 1e-8]) {
    const [above] = model.targetClosure(qFold * (1 + eps), tu);
    const [below, det] = model.targetClosure(qFold * (1 - eps), tu);
    expect(det).toBe(true);
    expect(below).toBe(Tstar);
    expect((above - Tstar) / Tstar).toBeLessThan(10 * Math.sqrt(eps)); // a kink, no jump
  }
  // Γ_t = q_∥/(e(γT_t + E)) peaks at the fold for fixed T_u... as q falls: attached flux rises to the fold, then ∝ q.
  const gammaAt = (q: number) => {
    const [tt] = model.targetClosure(q, tu);
    return model.targetFluxes((q * Math.sin(P.incidence)) / P.MW, tu, tt)[0];
  };
  const qs = [4, 2, 1.3, 1.01, 0.8, 0.5, 0.2].map((m) => m * qFold);
  const fluxes = qs.map(gammaAt);
  expect(fluxes.indexOf(Math.max(...fluxes))).toBe(3); // just above the fold
  expect(fluxes[6]!).toBeLessThan(fluxes[3]!);
});

test('H8 version 11: the plate fraction is applied to the strip and tile loads; q_t stays the conducted load', () => {
  const sc = ART.model.golden.scenarios.find((s) => s.id === 'seeding-at-1s')!;
  // Version 12 (D-053, W7-X's measured wetted area): every divertor is detached already at the intrinsic fRad, before
  // the seeding starts (v11: attached at step 1000, detached once seeded).
  expect(sc.checkpoints.map((c) => c.detached)).toEqual([[true, true, true, true], [true, true, true, true], [true, true, true, true]]);
  const st = model.advance(model.initialState(), OFF, 300);
  for (const f of [P.fRad, P.fRadMax]) {
    const s = { ...st, f };
    const e = model.edge(s.n, OFF, f);
    const loads = model.stripLoads(s, OFF);
    for (let k = 0; k < 4; k++) {
      const p = (P.sheathGamma * e.Tt[k]! + P.recombinationEnergy) / (P.sheathGamma * e.Tt[k]! + P.ionisationCost);
      expect(e.plateFraction[k]).toBeCloseTo(p, 14);
      expect(e.qPlate[k]).toBe(e.qT[k]! * e.plateFraction[k]!);
      expect(Math.max(...loads.subarray(k * model.nTheta, (k + 1) * model.nTheta))).toBeLessThanOrEqual(e.qPlate[k]! * (1 + 1e-12));
      // Spitzer still holds with the conducted load q_t (it alone sets T_u).
      const qPar = (e.qT[k]! * P.MW) / Math.sin(P.incidence);
      expect(relErr(e.Tu[k]! ** P.conductionExponent - e.Tt[k]! ** P.conductionExponent, (P.conductionExponent * qPar * P.connectionLength) / P.kappa0)).toBeLessThan(1e-9);
    }
    {
      // Version 12 (D-053): detached at fRad as well as at fRadMax, so the plate takes the detached fraction at both.
      expect(e.detached).toEqual([true, true, true, true]);
      e.plateFraction.forEach((v) => expect(v).toBeCloseTo((P.ionisationCost + P.recombinationEnergy) / (2 * P.ionisationCost), 12));
      e.nUpOut.forEach((v) => expect(v).toBeLessThan(P.nSep));
    }
  }
  // The tiles conduct the plate load: one step from the same state with E_rec = E_ion (plate fraction 1) heats them more.
  const all: HeatfieldArtifact = structuredClone(ART);
  all.model.parameters.recombinationEnergy.value = ART.model.parameters.ionisationCost.value;
  const m2 = createModel(all);
  const a = model.step(st, OFF);
  const b = m2.step(st, OFF);
  expect(b.tiles[model.nTheta / 4]!).toBeGreaterThan(a.tiles[model.nTheta / 4]!);
});

test('m2 review: still detached with no radiation at all (f = 0), a total radiated fraction of about 0.27, below W7-X’s 0.5', () => {
  // The model's f excludes the ionisation loss at the targets, which a bolometric f_rad includes; the view quotes the
  // totals these give, not f, against W7-X's f_rad ≈ 0.5.
  for (const correction of ['full', 'none'] as const) {
    for (const n of [0, 250]) expect(Array.from(model.edge(n, OFF, 0, correction).detached), `${correction} n ${n}`).toEqual([true, true, true, true]);
  }
  expect(totalRadiatedFraction(0, P)).toBeCloseTo(0.2733, 4);
  expect(totalRadiatedFraction(P.fRad, P)).toBeCloseTo(0.4913, 4);
  expect(totalRadiatedFraction(0, P).toFixed(2)).toBe('0.27');
  expect(totalRadiatedFraction(P.fRad, P).toFixed(2)).toBe('0.49');
});
