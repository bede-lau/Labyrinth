// The edge heat model of tasks/10-heat-field/MODEL.md (version 11, D-052: two-point scrape-off layer closed at the
// target by a power balance with the ionisation cost, detached past its fold (reduced closure); energy
// conserved, CFC tiles conducting through their depth, the radiated fraction a state that follows a seeding target
// (version 9, D-047), and the error field's power sharing between the divertors with its correction (version 10)),
// ported from the Python reference (main/), step by step. Pure TypeScript on Float64Arrays: no DOM, no three, no React.
//
// Every input is read from artifacts/heatfield.json exactly as written there (7 significant figures):
// B_s = surfaces[last].B, ι = surfaces[last].iota, φ_k = diverters.items[k].phi, θ_d = diverters.thetaCentre and
// every parameter = model.parameters[name].value. This file holds no constant of the model (H8; model.test.ts scans
// it): the only numbers here are 0, 0.5, 1 and 2 of the formulas themselves (Spitzer's 7/2 is the parameter ν; the
// error field's normalisation 10⁻⁴ is read from κ's unit, "per 1e-4").
//
// The coils of step n are those of the coil-schedule entry with the largest fromStep ≤ n; they drive step n → n+1
// and the diagnostics of the state after n steps (the reference's convention, written in model.discretization).
// The seeding target of step n is that same entry's `seeding` (not inherited; omitted: fRad), clamped to
// [fRad, fRadMax]. One step n → n+1 (version 9): (a) the edge at t_n with the coils of step n and f_n, and its strip
// loads; (b) the tiles; (c) f_(n+1) = f_n + (r_n − f_n)(1 − exp(−Δt/τ_rad)); (d) the new state's LCFS temperature at
// t_(n+1) with the coils of step n and f_(n+1). Version 10: the error-field correction of step n is that same entry's
// `errorFieldCorrection` (not inherited; omitted: "full"); it sets the weights e_k of step 6a wherever step n's coils
// are used (the loads, the tiles, the LCFS map of the new state and the heat-flux diagnostics). With "full" every e_k is
// exactly 1, so version 9's numbers are unchanged bit for bit.
import type { AppliedControls } from './controlRamp';
import {
  DEFAULT_CORRECTION,
  fieldNormalisation,
  isCorrection,
  type CoilScheduleEntry,
  type Correction,
  type HeatfieldArtifact,
  type ParameterName,
} from './types';

const TWO_PI = 2 * Math.PI;

/** Applied coil amplitudes in [0, 1], one per divertor. */
export type Coils = readonly number[];

export type Params = Readonly<Record<ParameterName, number>>;

export interface ModelState {
  /** Steps taken from the initial condition; t_n = n·Δt. */
  readonly n: number;
  /** LCFS temperature (keV), flat c = j·nTheta + i. */
  readonly T: Float64Array;
  /** Tile surface temperatures (°C): diverter k, θ index i at k·nTheta + i. */
  readonly tiles: Float64Array;
  /** Tile cells through the thickness (°C): strip cell x = k·nTheta + i, depth z (0 at the surface) at x·N_z + z. */
  readonly slab: Float64Array;
  /** Radiated fraction f_n (version 9, D-047): the loads of step n use it; f_0 = fRad. */
  readonly f: number;
}

export interface Diagnostics {
  step: number;
  t: number;
  probesT: number[];
  meanT: number;
  peakTileC: number[];
  peakHeatFlux: number[];
  /** The state's radiated fraction f_n. */
  fRad: number;
  /** Version 11: each divertor past the closure's fold at t_n (coils, correction of step n, f_n). */
  detached: boolean[];
}

/** wrap(x) = x − 2π·floor(x/(2π) + 0.5), into [−π, π). */
export function wrap(x: number): number {
  return x - TWO_PI * Math.floor(x / TWO_PI + 0.5);
}

/** g(x, σ) = exp(−x²/(2σ²)). */
export function gauss(x: number, sigma: number): number {
  return Math.exp(-(x * x) / (2 * sigma * sigma));
}

/** The schedule entry of step n: the one with the largest fromStep ≤ n. */
function scheduleEntry(schedule: readonly CoilScheduleEntry[], n: number): CoilScheduleEntry {
  const entries = [...schedule].sort((a, b) => a.fromStep - b.fromStep);
  if (entries.length === 0 || entries[0]!.fromStep !== 0) throw new Error('a coil schedule starts at step 0');
  let current = entries[0]!;
  for (const e of entries) if (e.fromStep <= n) current = e;
  return current;
}

/** Coils of step n: the schedule entry with the largest fromStep ≤ n. */
export function coilsAt(schedule: readonly CoilScheduleEntry[], n: number): Coils {
  return scheduleEntry(schedule, n).coils;
}

/**
 * Seeding target of step n: the `seeding` of the same entry as coilsAt, or undefined (no seeding: fRad) when that entry
 * has none. It is not inherited from an earlier entry (D-047).
 */
export function seedingAt(schedule: readonly CoilScheduleEntry[], n: number): number | undefined {
  return scheduleEntry(schedule, n).seeding;
}

/** A correction setting, checked: "full", "trim" or "none"; anything else is an error (MODEL.md version 10). */
export function checkCorrection(correction: unknown): Correction {
  if (!isCorrection(correction)) throw new Error(`errorFieldCorrection must be one of full, none, trim, got ${String(correction)}`);
  return correction;
}

/**
 * Error-field correction of step n (version 10, D-051): the `errorFieldCorrection` of the same entry as coilsAt, or
 * "full" when that entry has none. It is not inherited from an earlier entry.
 */
export function correctionAt(schedule: readonly CoilScheduleEntry[], n: number): Correction {
  return checkCorrection(scheduleEntry(schedule, n).errorFieldCorrection ?? DEFAULT_CORRECTION);
}

/** Step 6a: β_n = b_n·(1 − x_n), the |b_nn| left after the correction ((x_1, x_2) = (1, 1) full, (1, 0) trim, (0, 0) none). */
export function residualField(p: Params, correction: Correction): readonly [number, number] {
  const c = checkCorrection(correction);
  const x1 = c === 'none' ? 0 : 1;
  const x2 = c === 'full' ? 1 : 0;
  return [p.errorFieldB1 * (1 - x1), p.errorFieldB2 * (1 - x2)];
}

/**
 * Step 6a (version 10, D-051): e_k = max(0, (1 + t_1) + t_2), t_n = κ_n·(β_n/b_norm)·cos(n·(φ_k + δ) − ψ_n), with b_norm
 * κ's field normalisation (its unit "per 1e-4", read from the artifact). With β = 0 every e_k is exactly 1.
 */
export function errorFieldWeights(p: Params, norm: number, phis: readonly number[], beta: readonly [number, number]): number[] {
  const d = p.unitPhaseOffset;
  return phis.map((phi) => {
    const t1 = p.shareKappa1 * (beta[0] / norm) * Math.cos(1 * (phi + d) - p.errorFieldPhase1);
    const t2 = p.shareKappa2 * (beta[1] / norm) * Math.cos(2 * (phi + d) - p.errorFieldPhase2);
    return Math.max(0, (1 + t1) + t2);
  });
}

/** κ's field normalisation (10⁻⁴) from the artifact's unit of shareKappa1 and shareKappa2, which must agree. */
export function errorFieldNorm(art: HeatfieldArtifact): number {
  const a = fieldNormalisation(art.model.parameters.shareKappa1.unit);
  const b = fieldNormalisation(art.model.parameters.shareKappa2.unit);
  if (!(a > 0) || a !== b) throw new Error('shareKappa1 and shareKappa2 need the same unit "per <field>" (MODEL.md step 6a)');
  return a;
}

export interface HeatModel {
  readonly nTheta: number;
  readonly nPhi: number;
  readonly nCells: number;
  readonly nDiverters: number;
  readonly dTheta: number;
  readonly dPhi: number;
  /** θ_i (rad). */
  readonly theta: Float64Array;
  /** φ_j (rad). */
  readonly phi: Float64Array;
  readonly params: Params;
  readonly iota: number;
  readonly thetaD: number;
  readonly phiK: readonly number[];
  /** LCFS |B| from VMEC (T). */
  readonly Bs: Float64Array;
  /** Coil envelopes h_k[c] (dimensionless), k = 0…3. */
  readonly h: readonly Float64Array[];
  /** Probe cells [i, j]. */
  readonly probes: readonly (readonly [number, number])[];
  initialState(): ModelState;
  time(n: number): number;
  /** Step 1: a_k = c_k·cos(2πf·t). */
  drive(coils: Coils, t: number): Float64Array;
  /** Step 3: B[c] at t_n for these coils (T). */
  field(coils: Coils, n: number, out?: Float64Array): Float64Array;
  /** Step 4: strike-line θ of every diverter at t_n. */
  strikeLines(coils: Coils, n: number): Float64Array;
  /**
   * One step n → n+1 (a new state; the input is not changed) with the seeding target `seeding` (undefined: no
   * seeding, r = fRad).
   */
  step(state: ModelState, coils: Coils, seeding?: number, correction?: Correction): ModelState;
  /**
   * `steps` steps using the supplied coil envelope, or fixed coils by default, with one seeding target held over all of
   * them (undefined: fRad) and one error-field correction (default "full", version 10). Seeding is never cross-faded:
   * its lag τ_rad is the physical response (D-047); the correction is a per-discharge DC setting, applied as it is.
   */
  advance(state: ModelState, coils: Coils, steps: number, controlsAt?: (step: number) => AppliedControls, seeding?: number, correction?: Correction): ModelState;
  /** Step 13: the clamped seeding target r = min(max(seeding, fRad), fRadMax); undefined is fRad. */
  seedingTarget(seeding?: number): number;
  /** Step 13: f_(n+1) = f_n + (r_n − f_n)(1 − exp(−Δt/τ_rad)). */
  radiationStep(f: number, seeding?: number): number;
  /** Step 9 for the state's time t_n, these coils, the correction and the state's f_n: Q_k[i] (MW/m²) at k·nTheta + i. */
  stripLoads(state: ModelState, coils: Coils, correction?: Correction): Float64Array;
  /**
   * Steps 6a–10 at t_n with radiated fraction f (undefined: fRad) and the correction (default "full"): each divertor's
   * power share, peak target load and two-point temperatures.
   */
  edge(n: number, coils: Coils, f?: number, correction?: Correction): EdgeSolution;
  /** Upstream temperature of every φ plane at t_n with radiated fraction f (keV): T_u[j] = Σ_k s_k[j]·T_u,k. */
  upstream(n: number, coils: Coils, f?: number, correction?: Correction): Float64Array;
  diagnostics(state: ModelState, coils: Coils, correction?: Correction): Diagnostics;
  /** Step 6a: the error-field weight e_k of every divertor for this correction (exactly 1 with "full"). */
  errorWeights(correction: Correction): readonly number[];
  /** κ's field normalisation (10⁻⁴), read from the artifact (the unit of shareKappa1/2). */
  readonly errorFieldNorm: number;
  /** Run from the initial condition with a coil schedule; diagnostics at each checkpoint step. */
  run(schedule: readonly CoilScheduleEntry[], checkpoints: readonly number[]): { checkpoints: Diagnostics[]; state: ModelState };
  /** Conducted heat flow along the field lines in angle space (renderer only): F_φ and F_θ per cell. */
  heatFlow(state: ModelState, coils: Coils): { fPhi: Float64Array; fTheta: Float64Array };
  /** Cross-section fields at plane j (MODEL.md) of the state (its f_n): T_xs and |B|_xs for surface m, θ index i at m·nTheta + i. */
  crossSection(state: ModelState, coils: Coils, j: number, correction?: Correction): { T: Float64Array; B: Float64Array; rho: Float64Array };
  /** The tile conduction's stability number (≤ 1 is monotone): the only explicit update (the edge is quasi-steady). */
  stabilityNumber(): number;
  /** ISS04 energy confinement time (s) at a heating power P (MW), ι at ρ = 2/3 from the written surfaces. */
  confinementTime(P: number): number;
  /** Plasma volume 2π²Ra² (m³). */
  readonly plasmaVolume: number;
  /** Version 11: the closure's fold temperature T* = E_ion/γ (keV). */
  foldTemperature(): number;
  /** Version 11: step 10's target closure, [T_t, detached] from q_∥ (W/m²) and T_u (keV). */
  targetClosure(qPar: number, tu: number): [number, boolean];
  /** Version 11: [Γ_t, n_u,out, plate fraction] from q_t (MW/m²), T_u and T_t (keV). */
  targetFluxes(qt: number, tu: number, tt: number): [number, number, number];
  /** Number of tile cells through the thickness. */
  readonly tileCells: number;
  /** CFC conductivity k(T) (W m⁻¹ K⁻¹). */
  conductivity(T: number): number;
  /** CFC specific heat c(T) (J kg⁻¹ K⁻¹). */
  heatCapacity(T: number): number;
  /** Steady surface temperature (°C) under a uniform load Q (MW/m²): continuous k(T) and the sink resistance. */
  steadySurface(Q: number): number;
}

/**
 * The plate fraction of a detached divertor (version 11, D-052): T_t = E_ion/γ in p = (γT_t + E_rec)/(γT_t + E_ion) gives
 * p̄ = (E_ion + E_rec)/(2·E_ion). The rest, (1 − p̄) of the conducted power, is the hydrogen ionisation and excitation loss.
 */
export function detachedPlateFraction(p: Pick<Params, 'ionisationCost' | 'recombinationEnergy'>): number {
  return (p.ionisationCost + p.recombinationEnergy) / (2 * p.ionisationCost);
}

/**
 * The total radiated fraction of a detached edge, f + (1 − f)(1 − p̄) (m2 review): the model's f excludes the ionisation
 * loss at the targets, which a bolometric f_rad (W7-X's) includes, so W7-X's numbers compare with this, not with f.
 */
export function totalRadiatedFraction(f: number, p: Pick<Params, 'ionisationCost' | 'recombinationEnergy'>): number {
  return f + (1 - f) * (1 - detachedPlateFraction(p));
}

/** Every parameter value as written in the artifact. */
export function paramsOf(art: HeatfieldArtifact): Params {
  return Object.fromEntries(Object.entries(art.model.parameters).map(([k, v]) => [k, v.value])) as Params;
}

/**
 * Two-point solution of every divertor at one time: power share (MW), conducted peak target load (MW/m², it sets T_u and
 * w), T_u and T_t (keV), and (version 11, D-052) whether the target closure is past its fold, the target ion flux, the
 * output upstream density, the plate fraction and the plate load the strip and the tiles receive.
 */
export interface EdgeSolution {
  shares: Float64Array;
  /** Conducted peak target load q_t (MW/m²). */
  qT: Float64Array;
  Tu: Float64Array;
  Tt: Float64Array;
  /** Detached (reduced closure, T_t held at T* = E_ion/γ) at this time. */
  detached: boolean[];
  /** Target ion flux Γ_t (m⁻² s⁻¹, along B). */
  Gamma: Float64Array;
  /** Upstream density the closure gives (m⁻³): nSep while attached, lower when detached. */
  nUpOut: Float64Array;
  /** Plate fraction p_k = (γT_t + E_rec)/(γT_t + E_ion) (1 with no plasma). */
  plateFraction: Float64Array;
  /** Plate load q_plate = q_t·p_k (MW/m²). */
  qPlate: Float64Array;
}

/**
 * The model of an artifact. `heating` (optional) gives the relative heating power density on every LCFS cell at a
 * time (1 everywhere is the nominal P_heat); `coreTemperature` (optional) the axis temperature of the cross-section.
 */
export function createModel(art: HeatfieldArtifact, heating?: (time: number) => Float64Array, coreTemperature?: (time: number) => number): HeatModel {
  const nTheta = art.grid.nTheta;
  const nPhi = art.grid.nPhi;
  const nCells = nTheta * nPhi;
  const surfaces = art.surfaces;
  const lcfs = surfaces[surfaces.length - 1]!;
  const p = paramsOf(art);
  const iota = lcfs.iota;
  const thetaD = art.diverters.thetaCentre;
  const phiK = art.diverters.items.map((d) => d.phi);
  const nDiv = phiK.length;
  const probes = art.model.probes.map(([i, j]) => [i, j] as const);
  const Bs = Float64Array.from(lcfs.B);
  const nu = p.conductionExponent;

  const dTheta = TWO_PI / nTheta;
  const dPhi = TWO_PI / nPhi;
  const theta = new Float64Array(nTheta);
  const phi = new Float64Array(nPhi);
  for (let i = 0; i < nTheta; i++) theta[i] = (TWO_PI * i) / nTheta;
  for (let j = 0; j < nPhi; j++) phi[j] = (TWO_PI * j) / nPhi;

  // Step 2 (time independent): h_k[c] = g(wrap(φ_j − φ_k), σ_cφ)·g(wrap(θ_i − θ_d), σ_cθ).
  const gThetaD = new Float64Array(nTheta);
  for (let i = 0; i < nTheta; i++) gThetaD[i] = gauss(wrap(theta[i]! - thetaD), p.sigmaCoilTheta);
  const h = phiK.map((pk) => {
    const out = new Float64Array(nCells);
    for (let j = 0; j < nPhi; j++) {
      const gp = gauss(wrap(phi[j]! - pk), p.sigmaCoilPhi);
      for (let i = 0; i < nTheta; i++) out[j * nTheta + i] = gp * gThetaD[i]!;
    }
    return out;
  });
  // Step 6: toroidal sectors s_k(φ_j) = G_k/Σ_m G_m, G_k = g(wrap(φ_j − φ_k), π/N_div).
  const sector = phiK.map(() => new Float64Array(nPhi));
  for (let j = 0; j < nPhi; j++) {
    const G = phiK.map((pk) => gauss(wrap(phi[j]! - pk), Math.PI / nDiv));
    let sum = G[0]!;
    for (let k = 1; k < nDiv; k++) sum = sum + G[k]!;
    for (let k = 0; k < nDiv; k++) sector[k]![j] = G[k]! / sum;
  }
  // Step 7: the divertor planes j_k = round(φ_k/dφ) mod nPhi.
  const jK = phiK.map((pk) => ((Math.round(pk / dPhi) % nPhi) + nPhi) % nPhi);
  // Field-line neighbours (pitch ι in cells) for the heat-flow vector.
  const sigmaCells = (iota * dPhi) / dTheta;
  const shift = Math.floor(sigmaCells);
  const w = sigmaCells - shift;
  const mod = (a: number, b: number) => ((a % b) + b) % b;
  const take = (dj: number, di: number) => {
    const out = new Int32Array(nCells);
    for (let j = 0; j < nPhi; j++)
      for (let i = 0; i < nTheta; i++) out[j * nTheta + i] = mod(j + dj, nPhi) * nTheta + mod(i + di, nTheta);
    return out;
  };
  const plus0 = take(1, shift);
  const plus1 = take(1, shift + 1);
  const minus0 = take(-1, -shift);
  const minus1 = take(-1, -shift - 1);

  const time = (n: number) => n * p.dt;

  const drive = (coils: Coils, t: number) => {
    const c = Math.cos(TWO_PI * p.sweepFrequency * t);
    const a = new Float64Array(nDiv);
    for (let k = 0; k < nDiv; k++) a[k] = (coils[k] ?? 0) * c;
    return a;
  };

  const fieldAt = (a: Float64Array, c: number) => {
    let pert = a[0]! * h[0]![c]!;
    for (let k = 1; k < nDiv; k++) pert = pert + a[k]! * h[k]![c]!;
    return Bs[c]! * (1 + p.epsilon * pert);
  };
  const fieldFromDrive = (a: Float64Array, out: Float64Array) => {
    for (let c = 0; c < nCells; c++) out[c] = fieldAt(a, c);
    return out;
  };

  /** Step 6: u_k = mean_c(w[c]·s_k[c]) (w ≡ 1 without a heating scenario). */
  const uniformSectors = Float64Array.from(sector, (s) => {
    let sum = 0;
    for (let j = 0; j < nPhi; j++) sum += s[j]!;
    return sum / nPhi;
  });
  const sectorsAt = (t: number) => {
    const weight = heating?.(t);
    if (!weight) return uniformSectors;
    return Float64Array.from(sector, (s) => {
      let sum = 0;
      for (let j = 0; j < nPhi; j++) {
        let row = 0;
        for (let i = 0; i < nTheta; i++) row += weight[j * nTheta + i]!;
        sum += s[j]! * row;
      }
      return sum / nCells;
    });
  };
  /** The radiated fraction to use: f, or the intrinsic fRad when undefined. */
  const radiated = (f?: number) => (f === undefined ? p.fRad : f);
  // Step 6a (version 10): the error-field weights of each correction setting, once per model.
  const norm = errorFieldNorm(art);
  const weightsOf: Record<Correction, readonly number[]> = {
    full: errorFieldWeights(p, norm, phiK, residualField(p, 'full')),
    trim: errorFieldWeights(p, norm, phiK, residualField(p, 'trim')),
    none: errorFieldWeights(p, norm, phiK, residualField(p, 'none')),
  };
  const errorWeights = (correction: Correction) => weightsOf[checkCorrection(correction)];
  /**
   * Step 6: f_k = 1 − η·c_k, P_k = P_heat·(1 − f_rad)·u_k·e_k·f_k·(Σ u_m)/(Σ u_m·e_m·f_m) (MW), with f_rad the state's
   * radiated fraction f_n (version 9) and e_k the error-field weight of step 6a (version 10): the coils and the error
   * field move power between the divertors, never make it.
   */
  const sharesAt = (t: number, coils: Coils, fRad: number, correction: Correction) => {
    const u = sectorsAt(t);
    const e = errorWeights(correction);
    const f = Float64Array.from(u, (_, k) => 1 - p.shareShift * (coils[k] ?? 0));
    let total = u[0]!;
    let weighted = u[0]! * e[0]! * f[0]!;
    for (let k = 1; k < nDiv; k++) {
      total = total + u[k]!;
      weighted = weighted + u[k]! * e[k]! * f[k]!;
    }
    // No heating reaches the edge (a scenario's cold start): nothing to share.
    if (!(weighted > 0)) return new Float64Array(nDiv);
    return Float64Array.from(u, (uk, k) => ((((p.Pheat * (1 - fRad)) * uk) * e[k]!) * f[k]! * total) / weighted);
  };

  /** Step 8b (version 8): footprint width relative to T_λ, w = (T_u/T_λ)^e_λ (conduction-limited SOL, e_λ = −5/4); 1 with no plasma. */
  const widthFactor = (tu: number) => (tu > 0 ? Math.pow(tu / p.widthRefTu, p.widthExponent) : 1);

  /** c_0 = √(2·keV/(m_i·amu)): c_s(T_t) = c_0·√T_t (T_e = T_i). */
  const c0 = Math.sqrt((2 * p.keV) / (p.ionMass * p.amu));
  /**
   * Step 10's target closure (version 11, D-052): [T_t, detached] from q_∥ (W/m²) and T_u (keV). The power balance
   * q_∥ = Γ_t·e·(γT_t + E_ion) with Γ_t = n_t·c_0·√T_t and 2n_tT_t = n_uT_u is, with s = √T_t, γs² − R·s + E_ion = 0,
   * R = 2q_∥/(n_u·keV·T_u·c_0). D = R·R − 4γE_ion ≥ 0: the hot (attached) root s = (R + √D)/(2γ), T_t = s·s; D < 0, past
   * the fold: detached, T_t = T* = E_ion/γ (the reduced closure; the upstream density is the output). The products are
   * left to right as in the reference (the 4 of the discriminant is written 2·2, exactly 4, H8's literal rule).
   */
  const targetClosure = (qPar: number, tu: number): [number, boolean] => {
    const g = p.sheathGamma;
    const e = p.ionisationCost;
    const r = (2 * qPar) / (p.nSep * p.keV * tu * c0);
    const d = r * r - 2 * 2 * g * e;
    if (d >= 0) {
      const sq = (r + Math.sqrt(d)) / (2 * g);
      return [sq * sq, false];
    }
    return [e / g, true];
  };
  /**
   * Version 11: [Γ_t, n_u,out, p_k] from the conducted load q_t (MW/m²) and the edge temperatures (keV):
   * Γ_t = q_∥/(keV·(γT_t + E_ion)), n_t = Γ_t/(c_0·√T_t), n_u,out = 2n_tT_t/T_u, p_k = (γT_t + E_rec)/(γT_t + E_ion).
   * No plasma: [0, 0, 1].
   */
  const targetFluxes = (qt: number, tu: number, tt: number): [number, number, number] => {
    if (!(qt > 0 && tt > 0 && tu > 0)) return [0, 0, 1];
    const g = p.sheathGamma;
    const qPar = (qt * p.MW) / Math.sin(p.incidence);
    const gammaT = qPar / (p.keV * (g * tt + p.ionisationCost));
    const nt = gammaT / (c0 * Math.sqrt(tt));
    return [gammaT, (2 * nt * tt) / tu, (g * tt + p.recombinationEnergy) / (g * tt + p.ionisationCost)];
  };

  /**
   * Steps 8, 8b, 10 together for one divertor (version 8; closure version 11): [q_t, T_u, T_t, w, detached] from
   * load = P_k·b_k (MW). One fixed-point loop of N_2pt passes, no tolerance exit: each computes q_∥ from q_t, T_t from the
   * target closure (10), T_u, then the width w (8b), the load q_t = load/(A_wet·w) (8) and X. detached is the last pass's.
   */
  const edgePoint = (load: number): [number, number, number, number, boolean] => {
    if (!(load > 0)) return [0, 0, 0, 1, false];
    let w = 1;
    let qt = load / p.wettedArea;
    let x = (((nu * qt * p.MW) / Math.sin(p.incidence)) * p.connectionLength) / p.kappa0;
    let tu = Math.pow(x, 1 / nu);
    let tt = 0;
    let detached = false;
    for (let it = 0; it < p.twoPointIterations; it++) {
      const qPar = (qt * p.MW) / Math.sin(p.incidence);
      [tt, detached] = targetClosure(qPar, tu);
      tu = Math.pow(Math.pow(tt, nu) + x, 1 / nu);
      w = widthFactor(tu);
      qt = load / (p.wettedArea * w);
      x = (((nu * qt * p.MW) / Math.sin(p.incidence)) * p.connectionLength) / p.kappa0;
    }
    return [qt, tu, tt, w, detached];
  };

  /**
   * Steps 1, 4, 6a–10 at t_n for these coils, radiated fraction f (undefined: fRad) and error-field correction; the last
   * few cached per (n, coils, f, correction).
   */
  const cache = new Map<string, { a: Float64Array; strike: Float64Array; b: Float64Array; w: Float64Array; edge: EdgeSolution }>();
  const solve = (n: number, coils: Coils, fIn?: number, correction: Correction = DEFAULT_CORRECTION) => {
    const fRad = radiated(fIn);
    const key = n + ':' + Array.from({ length: nDiv }, (_, k) => coils[k] ?? 0).join(',') + ':' + fRad + ':' + checkCorrection(correction);
    const hit = cache.get(key);
    if (hit) return hit;
    const a = drive(coils, time(n));
    const strike = new Float64Array(nDiv);
    for (let k = 0; k < nDiv; k++) strike[k] = thetaD + p.sweepAmplitude * a[k]!;
    const shares = sharesAt(time(n), coils, fRad, correction);
    const qT = new Float64Array(nDiv);
    const Tu = new Float64Array(nDiv);
    const Tt = new Float64Array(nDiv);
    const bK = new Float64Array(nDiv);
    const wK = new Float64Array(nDiv);
    const detached = new Array<boolean>(nDiv).fill(false);
    const Gamma = new Float64Array(nDiv);
    const nUpOut = new Float64Array(nDiv);
    const plateFraction = new Float64Array(nDiv);
    const qPlate = new Float64Array(nDiv);
    for (let k = 0; k < nDiv; k++) {
      // Step 7: |B| at the strike line on plane j_k, linear in θ between grid nodes.
      const x = strike[k]! / dTheta;
      const i0 = Math.floor(x);
      const fr = x - i0;
      const row = jK[k]! * nTheta;
      const b = ((1 - fr) * fieldAt(a, row + mod(i0, nTheta)) + fr * fieldAt(a, row + mod(i0 + 1, nTheta))) / p.B0;
      bK[k] = b;
      [qT[k], Tu[k], Tt[k], wK[k], detached[k]] = edgePoint(shares[k]! * b); // 8, 8b, 10
      [Gamma[k], nUpOut[k], plateFraction[k]] = targetFluxes(qT[k]!, Tu[k]!, Tt[k]!); // 10, after the loop
      qPlate[k] = qT[k]! * plateFraction[k]!;
    }
    const out = { a, strike, b: bK, w: wK, edge: { shares, qT, Tu, Tt, detached, Gamma, nUpOut, plateFraction, qPlate } };
    // A small bound (any will do; the grid's θ count avoids a numeric literal, H8): a step reads t_n and t_(n+1) only.
    if (cache.size > nTheta) cache.clear();
    cache.set(key, out);
    return out;
  };

  /** Step 9: Q_k[i] = q_plate,k·g(wrap(θ_i − θ_s,k), σ_θ·w_k/b_k) (version 11: the plate load, q_t·p_k): the flux tube
   * narrows as 1/B and widens with w_k (as A_wet does), so the strip deposits P_k·p_k. */
  const loadsInto = (s: ReturnType<typeof solve>, out: Float64Array) => {
    for (let k = 0; k < nDiv; k++) {
      const ts = s.strike[k]!;
      const q = s.edge.qPlate[k]!;
      const width = (p.sigmaTheta * s.w[k]!) / s.b[k]!;
      for (let i = 0; i < nTheta; i++) out[k * nTheta + i] = q * gauss(wrap(theta[i]! - ts), width);
    }
    return out;
  };

  /** Upstream temperature of every φ plane: T_u[j] = Σ_k s_k[j]·T_u,k. */
  const upstreamOf = (edge: EdgeSolution) => {
    const out = new Float64Array(nPhi);
    for (let j = 0; j < nPhi; j++) {
      let t = sector[0]![j]! * edge.Tu[0]!;
      for (let k = 1; k < nDiv; k++) t = t + sector[k]![j]! * edge.Tu[k]!;
      out[j] = t;
    }
    return out;
  };

  /**
   * Step 12 (version 7): the LCFS sits at its plane's upstream temperature, T[c] = T_u[j] = Σ_k s_k[j]·T_u,k. The
   * island divertor's targets lie outside the LCFS: the two-point drop to T_t is at the targets (the plates).
   */
  const lcfsInto = (n: number, coils: Coils, f: number, correction: Correction, out: Float64Array) => {
    const up = upstreamOf(solve(n, coils, f, correction).edge);
    for (let j = 0; j < nPhi; j++) out.fill(up[j]!, j * nTheta, (j + 1) * nTheta);
    return out;
  };

  // Step 11: the CFC tiles, N_z cells through the thickness d of every strip cell.
  const nZ = p.tileCells;
  const dz = p.tileThickness / nZ;
  const nStrip = nDiv * nTheta;
  const conductivity = (T: number) => p.kRef / (1 + (T - p.Tref) / p.kScale);
  const heatCapacity = (T: number) => p.cpHigh - (p.cpHigh - p.cpRef) * Math.exp(-(T - p.Tref) / p.cpScale);
  const loads = new Float64Array(nStrip);
  const kz = new Float64Array(nZ);
  const net = new Float64Array(nZ);
  /**
   * Step 11: one explicit conduction step of every tile from the loads at t_n (coils and correction of step n, f_n), and
   * the new surface temperatures.
   */
  const tilesInto = (n: number, f: number, slab: Float64Array, coils: Coils, correction: Correction, slabN: Float64Array, tilesN: Float64Array) => {
    loadsInto(solve(n, coils, f, correction), loads);
    for (let x = 0; x < nStrip; x++) {
      const o = x * nZ;
      const q = loads[x]! * p.MW;
      for (let z = 0; z < nZ; z++) {
        kz[z] = conductivity(slab[o + z]!);
        net[z] = 0;
      }
      net[0] = q;
      for (let z = 0; z + 1 < nZ; z++) {
        const flux = ((2 * kz[z]! * kz[z + 1]!) / (dz * (kz[z]! + kz[z + 1]!))) * (slab[o + z]! - slab[o + z + 1]!);
        net[z] = net[z]! - flux;
        net[z + 1] = net[z + 1]! + flux;
      }
      const back = slab[o + nZ - 1]!;
      net[nZ - 1] = net[nZ - 1]! - (back - p.Tcool) / (dz / (2 * kz[nZ - 1]!) + p.sinkResistance);
      for (let z = 0; z < nZ; z++) {
        const t = slab[o + z]!;
        slabN[o + z] = t + (p.dt * net[z]!) / (p.tileDensity * heatCapacity(t) * dz);
      }
      const top = slabN[o]!;
      tilesN[x] = top + (q * dz) / (2 * conductivity(top));
    }
  };

  const off = new Array<number>(nDiv).fill(0);
  /**
   * A state whose LCFS map (step 12) is computed only when read: the edge is quasi-steady, so a forecast that reads
   * only the tiles (the control loop's look-ahead) never pays for the map.
   */
  const stateAt = (n: number, coils: Coils, tiles: Float64Array, slab: Float64Array, f: number, correction: Correction): ModelState => {
    const fixed = Array.from({ length: nDiv }, (_, k) => coils[k] ?? 0);
    let T: Float64Array | undefined;
    return {
      n,
      tiles,
      slab,
      f,
      // Step 12 at t_n with the coils and correction of the step into this state and this state's own f_n.
      get T() {
        T ??= lcfsInto(n, fixed, f, correction, new Float64Array(nCells));
        return T;
      },
    };
  };
  const initialState = (): ModelState => ({
    n: 0,
    T: lcfsInto(0, off, p.fRad, DEFAULT_CORRECTION, new Float64Array(nCells)),
    tiles: new Float64Array(nStrip).fill(p.Tcool),
    slab: new Float64Array(nStrip * nZ).fill(p.Tcool),
    f: p.fRad,
  });

  /** Step 13: r = min(max(seeding, fRad), fRadMax); undefined (no seeding) is fRad. */
  const seedingTarget = (seeding?: number) => Math.min(Math.max(seeding === undefined ? p.fRad : seeding, p.fRad), p.fRadMax);
  /** Step 13: f_(n+1) = f_n + (r_n − f_n)(1 − exp(−Δt/τ_rad)) (exact for a target held over the step). */
  const radiationStep = (f: number, seeding?: number) => f + (seedingTarget(seeding) - f) * (1 - Math.exp(-p.dt / p.tauRad));

  const step = (st: ModelState, coils: Coils, seeding?: number, correction: Correction = DEFAULT_CORRECTION): ModelState => {
    const c = checkCorrection(correction);
    const tiles = new Float64Array(nStrip);
    const slab = new Float64Array(nStrip * nZ);
    tilesInto(st.n, st.f, st.slab, coils, c, slab, tiles); // (a) the loads with f_n, (b) the tiles
    const f = radiationStep(st.f, seeding); // (c)
    return stateAt(st.n + 1, coils, tiles, slab, f, c); // (d) T at t_(n+1) with the same coils and correction and f_(n+1)
  };

  const advance = (st: ModelState, coils: Coils, steps: number, controlsAt?: (step: number) => AppliedControls, seeding?: number,
    correction: Correction = DEFAULT_CORRECTION): ModelState => {
    if (steps <= 0) return st;
    const c = checkCorrection(correction);
    const tiles = new Float64Array(nStrip);
    let slab = new Float64Array(nStrip * nZ);
    let slab2 = new Float64Array(nStrip * nZ);
    let last: Coils = controlsAt?.(st.n)?.coils ?? coils;
    tilesInto(st.n, st.f, st.slab, last, c, slab, tiles);
    let f = radiationStep(st.f, seeding);
    for (let s = 1; s < steps; s++) {
      last = controlsAt?.(st.n + s)?.coils ?? coils;
      tilesInto(st.n + s, f, slab, last, c, slab2, tiles);
      f = radiationStep(f, seeding);
      [slab, slab2] = [slab2, slab];
    }
    // The edge is quasi-steady: only the final state's LCFS temperature is needed (the coils of its last step, its f).
    return stateAt(st.n + steps, last, tiles, slab, f, c);
  };

  const field = (coils: Coils, n: number, out = new Float64Array(nCells)) => fieldFromDrive(drive(coils, time(n)), out);

  const strikeLines = (coils: Coils, n: number) => {
    const a = drive(coils, time(n));
    return a.map((ak) => thetaD + p.sweepAmplitude * ak);
  };

  const stripLoads = (st: ModelState, coils: Coils, correction: Correction = DEFAULT_CORRECTION) =>
    loadsInto(solve(st.n, coils, st.f, correction), new Float64Array(nDiv * nTheta));

  const edge = (n: number, coils: Coils, f?: number, correction: Correction = DEFAULT_CORRECTION): EdgeSolution =>
    solve(n, coils, f, correction).edge;
  const upstream = (n: number, coils: Coils, f?: number, correction: Correction = DEFAULT_CORRECTION) =>
    upstreamOf(solve(n, coils, f, correction).edge);

  const maxPerDiverter = (arr: Float64Array) =>
    Array.from({ length: nDiv }, (_, k) => {
      let m = -Infinity;
      for (let i = 0; i < nTheta; i++) m = Math.max(m, arr[k * nTheta + i]!);
      return m;
    });

  const diagnostics = (st: ModelState, coils: Coils, correction: Correction = DEFAULT_CORRECTION): Diagnostics => {
    let sum = 0;
    for (let c = 0; c < nCells; c++) sum += st.T[c]!;
    return {
      step: st.n,
      t: time(st.n),
      probesT: probes.map(([i, j]) => st.T[j * nTheta + i]!),
      meanT: sum / nCells,
      peakTileC: maxPerDiverter(st.tiles),
      peakHeatFlux: maxPerDiverter(stripLoads(st, coils, correction)),
      fRad: st.f,
      detached: [...solve(st.n, coils, st.f, correction).edge.detached],
    };
  };

  const run = (schedule: readonly CoilScheduleEntry[], checkpoints: readonly number[]) => {
    const wanted = [...new Set(checkpoints)].sort((x, y) => x - y);
    const last = wanted[wanted.length - 1] ?? 0;
    let st = initialState();
    const out: Diagnostics[] = [];
    for (;;) {
      if (wanted.includes(st.n)) out.push(diagnostics(st, coilsAt(schedule, st.n), correctionAt(schedule, st.n)));
      if (st.n >= last) return { checkpoints: out, state: st };
      // Advance with fixed coils, seeding target and correction up to the next schedule change or checkpoint.
      const coils = coilsAt(schedule, st.n);
      const nextChange = schedule.map((e) => e.fromStep).filter((s) => s > st.n);
      const nextStop = Math.min(last, ...wanted.filter((s) => s > st.n), ...nextChange);
      st = advance(st, coils, nextStop - st.n, undefined, seedingAt(schedule, st.n), correctionAt(schedule, st.n));
    }
  };

  /** Conducted heat flow along the field lines (renderer only): F_φ = −T^(ν−1)·∂T/∂φ along ℓ, F_θ = ι·F_φ. */
  const heatFlow = (st: ModelState, _coils: Coils) => {
    const fPhi = new Float64Array(nCells);
    const fTheta = new Float64Array(nCells);
    const T = st.T;
    for (let c = 0; c < nCells; c++) {
      const tp = (1 - w) * T[plus0[c]!]! + w * T[plus1[c]!]!;
      const tm = (1 - w) * T[minus0[c]!]! + w * T[minus1[c]!]!;
      const fp = (-Math.pow(T[c]!, nu - 1) * (tp - tm)) / (2 * dPhi);
      fPhi[c] = fp;
      fTheta[c] = iota * fp;
    }
    return { fPhi, fTheta };
  };

  /** Cross-section at plane j: the core profile from the plane's upstream temperature (the state's f_n) to T_0 on the axis. */
  const crossSection = (st: ModelState, coils: Coils, j: number, correction: Correction = DEFAULT_CORRECTION) => {
    const nSurf = surfaces.length;
    const s = solve(st.n, coils, st.f, correction);
    const a = s.a;
    const Txs = new Float64Array(nSurf * nTheta);
    const Bxs = new Float64Array(nSurf * nTheta);
    const rho = Float64Array.from(surfaces, (sf) => sf.rho);
    const edgeT = upstreamOf(s.edge)[j]!;
    const axisT = coreTemperature?.(time(st.n)) ?? p.Tcore0;
    for (let m = 0; m < nSurf; m++) {
      const rm = rho[m]!;
      const core = edgeT + (axisT - edgeT) * (1 - rm * rm) ** 2;
      const blend = Math.max(0, (rm - p.rhoBlend) / (1 - p.rhoBlend)) ** 2;
      const Bm = surfaces[m]!.B;
      for (let i = 0; i < nTheta; i++) {
        const c = j * nTheta + i;
        Txs[m * nTheta + i] = core + blend * (st.T[c]! - edgeT);
        let pert = 0;
        for (let k = 0; k < nDiv; k++) pert += a[k]! * h[k]![c]!;
        Bxs[m * nTheta + i] = Bm[c]! * (1 + rm * rm * p.epsilon * pert);
      }
    }
    return { T: Txs, B: Bxs, rho };
  };

  // ι at ρ = 2/3, linear between the written surfaces around it (as the reference's iota_at).
  const rho23 = 2 / (2 + 1);
  let iota23 = Number.NaN;
  for (let m = 0; m + 1 < surfaces.length; m++) {
    const a0 = surfaces[m]!;
    const a1 = surfaces[m + 1]!;
    if (a0.rho <= rho23 && rho23 <= a1.rho) {
      const w = (rho23 - a0.rho) / (a1.rho - a0.rho);
      iota23 = (1 - w) * a0.iota + w * a1.iota;
      break;
    }
  }
  /** ISS04: τ_E = C·a^α_a·R^α_R·P^α_P·(n̄/n_unit)^α_n·B_0^α_B·ι_2/3^α_ι (s). */
  const confinementTime = (P: number) => {
    if (!Number.isFinite(iota23)) throw new Error('no written surfaces bracket ρ = 2/3 (ISS04 needs ι there)');
    return p.iss04C * p.minorRadius ** p.iss04A * p.majorRadius ** p.iss04R * P ** p.iss04P *
    (p.coreDensity / p.densityUnit) ** p.iss04N * p.B0 ** p.iss04B * iota23 ** p.iss04Iota;
  };
  const plasmaVolume = 2 * Math.PI ** 2 * p.majorRadius * p.minorRadius ** 2;

  /** Δt·(largest outflow conductance: inner 2k/dz, back k/dz + 1/(dz/2k + R_sink))/(ρ·c·dz), k and c at T_ref. */
  const stabilityNumber = () => {
    const inner = (2 * p.kRef) / dz;
    const back = p.kRef / dz + 1 / (dz / (2 * p.kRef) + p.sinkResistance);
    return (p.dt * Math.max(inner, back)) / (p.tileDensity * p.cpRef * dz);
  };

  /** Steady state with k(T) (Kirchhoff): ∫k dT = q·d through the CFC, T_back = T_cool + q·R_sink behind it. */
  const steadySurface = (Q: number) => {
    const q = Q * p.MW;
    const back = p.Tcool + q * p.sinkResistance;
    return p.Tref + p.kScale * ((1 + (back - p.Tref) / p.kScale) * Math.exp((q * p.tileThickness) / (p.kRef * p.kScale)) - 1);
  };

  return {
    nTheta,
    nPhi,
    nCells,
    nDiverters: nDiv,
    dTheta,
    dPhi,
    theta,
    phi,
    params: p,
    iota,
    thetaD,
    phiK,
    Bs,
    h,
    probes,
    initialState,
    time,
    drive,
    field,
    strikeLines,
    step,
    advance,
    seedingTarget,
    radiationStep,
    stripLoads,
    edge,
    upstream,
    diagnostics,
    errorWeights,
    errorFieldNorm: norm,
    foldTemperature: () => p.ionisationCost / p.sheathGamma,
    targetClosure,
    targetFluxes,
    run,
    heatFlow,
    crossSection,
    stabilityNumber,
    tileCells: nZ,
    confinementTime,
    plasmaVolume,
    conductivity,
    heatCapacity,
    steadySurface,
  };
}

const models = new WeakMap<HeatfieldArtifact, HeatModel>();

/** The model of an artifact object, built once per object (the view and its tests share it). */
export function modelFor(art: HeatfieldArtifact): HeatModel {
  let m = models.get(art);
  if (!m) {
    m = createModel(art);
    models.set(art, m);
  }
  return m;
}

/** Number of steps in `seconds` of model time (Δt from the artifact). */
export function stepsFor(model: HeatModel, seconds: number): number {
  return Math.round(seconds / model.params.dt);
}

const spunUp = new WeakMap<HeatModel, ModelState>();

/** The view's starting state: the model run for parameters.spinup with every coil off (cached per model). */
export function spunUpState(model: HeatModel): ModelState {
  let st = spunUp.get(model);
  if (!st) {
    st = model.advance(model.initialState(), new Array<number>(model.nDiverters).fill(0), stepsFor(model, model.params.spinup));
    spunUp.set(model, st);
  }
  return st;
}

export function cloneState(st: ModelState): ModelState {
  return { n: st.n, T: Float64Array.from(st.T), tiles: Float64Array.from(st.tiles), slab: Float64Array.from(st.slab), f: st.f };
}
