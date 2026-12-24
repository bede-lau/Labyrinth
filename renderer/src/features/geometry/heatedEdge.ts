import { createModel, paramsOf, type HeatModel } from '../heatfield/model';
import { colourRanges } from '../heatfield/scene';
import { Simulation } from '../heatfield/sim';
import type { Diverter, HeatfieldArtifact } from '../heatfield/types';

// Place the five schematic targets on actual sampled planes. The saved fixture stays intact.
export function fiveTargetScenario(art: HeatfieldArtifact): HeatfieldArtifact {
  const ids = ['D1', 'D2', 'D3', 'D4', 'D5'] as const;
  const items: Diverter[] = ids.map((id, k) => {
    const phi = 2 * Math.PI * Math.round(k * art.grid.nPhi / ids.length) / art.grid.nPhi;
    return { id, phi, label: id };
  });
  return { ...art, diverters: { ...art.diverters, items } };
}

// The scenario's heating (display choices, stated in the view): the heaters switch on at HEATING_ON and ramp in over
// HEATING_RAMP, then the power is modulated by ±MODULATION at period 2π/OMEGA (a power-modulation experiment).
const HEATING_ON = 0.2;
const HEATING_RAMP = 0.3;
const MODULATION = 0.12;
const OMEGA = 2 * Math.PI / 5;

/**
 * The view's heating choice (D-058), made before Start (a per-discharge choice): *W7-X today* (the default: SCENARIO_POWER
 * × P_heat = 7.7 MW mean, modulated ±MODULATION) or *Full heating* (FULL_HEATING_MW steady, no modulation: a modulation
 * experiment above the heating capability is not meaningful). Only the heating power differs: the artifact's P_heat and
 * every other parameter stay as written.
 */
export type HeatingScenarioId = 'today' | 'full' | 'ecrh';
export interface HeatingScenario {
  id: HeatingScenarioId;
  label: string;
  /** Mean heating once on (MW, steady); absent: SCENARIO_POWER × the model's P_heat. */
  meanMW?: number;
  /** Relative amplitude of the power modulation (0: steady). */
  modulation: number;
}
/** The full-heating scenario's power (MW, steady): at and slightly beyond W7-X's ~16 MW capability (D-058). */
export const FULL_HEATING_MW = 17;
/**
 * D-061: the W7-X ECRH scenario's power (MW, steady): the geometric middle of the window in which the measured unit shares
 * (Gao et al. 2026, Fig. 7) put the hottest TM5h over 650 °C with trim coils only (onset 3.14 MW) and under it with trim +
 * control coils (4.09 MW), at the 3.0 MW/m² reading (tm5hLoop.ts; tm5hLoop.test.ts recomputes both onsets).
 */
export const ECRH_HEATING_MW = 3.6;
export const HEATING_SCENARIOS: Record<HeatingScenarioId, HeatingScenario> = {
  today: { id: 'today', label: 'W7-X today', modulation: MODULATION },
  full: { id: 'full', label: `Full heating (${FULL_HEATING_MW} MW)`, meanMW: FULL_HEATING_MW, modulation: 0 },
  ecrh: { id: 'ecrh', label: `W7-X ECRH ${ECRH_HEATING_MW} MW`, meanMW: ECRH_HEATING_MW, modulation: 0 },
};
/** The heating choices in the order the view offers them. */
export const HEATING_SCENARIO_IDS: readonly HeatingScenarioId[] = ['today', 'ecrh', 'full'];
export const DEFAULT_HEATING_SCENARIO: HeatingScenarioId = 'today';

/** A scenario by name, or an explicit one (tests: e.g. 16 MW steady, the capability). */
export type HeatingChoice = HeatingScenarioId | HeatingScenario;
const resolveScenario = (s: HeatingChoice): HeatingScenario => (typeof s === 'string' ? HEATING_SCENARIOS[s] : s);
/** Per-artifact caches keyed by what fixes the heating (mean, modulation). */
function cached<T>(store: WeakMap<HeatfieldArtifact, Map<string, T>>, art: HeatfieldArtifact, s: HeatingScenario, make: () => T): T {
  let byKey = store.get(art);
  if (!byKey) {
    byKey = new Map();
    store.set(art, byKey);
  }
  const key = `${s.meanMW ?? 'factor'}|${s.modulation}`;
  let v = byKey.get(key);
  if (v === undefined) {
    v = make();
    byKey.set(key, v);
  }
  return v;
}

function ramp(time: number, duration: number) {
  const u = Math.max(0, Math.min(1, time / duration));
  return u * u * (3 - 2 * u);
}

/**
 * 0-D core energy balance (physical): dW/dt = P_in(t) − W/τ_E(P_in(t)), with τ_E the ISS04 confinement time at the
 * heating power of the moment (τ_E ∝ P^−0.61: confinement degrades as the power rises). The power that leaves the core,
 * W/τ_E, is what crosses the LCFS and reaches the divertors (energy conserved: until the core has filled, part of the
 * heating goes into stored energy). The core temperature follows from W (flat density, T_e = T_i, the MODEL.md profile)
 * and the edge temperature from the two-point law T_u ∝ P^(1/ν).
 */
const coreEnergies = new WeakMap<HeatfieldArtifact, Map<string, ReturnType<typeof buildCoreEnergy>>>();
/** The scenario's core energy balance, one instance per artifact and scenario (its W(t) cache is shared by every reader). */
export function scenarioCoreEnergy(art: HeatfieldArtifact, scenario: HeatingChoice = DEFAULT_HEATING_SCENARIO) {
  const s = resolveScenario(scenario);
  return cached(coreEnergies, art, s, () => buildCoreEnergy(art, s));
}

/** The heating switch of one running simulation (D-065): the heaters go off at once, or on again with their ramp. */
export interface HeatingSwitch {
  /** Switch the heaters at model time t (s). */
  set(on: boolean, t: number): void;
  /** Back to the scenario's own start (heaters on at HEATING_ON). */
  reset(): void;
}

function buildCoreEnergy(art: HeatfieldArtifact, scenario: HeatingScenario) {
  const p = paramsOf(art);
  const nominal = createModel(art);
  const mean = scenario.meanMW ?? SCENARIO_POWER * p.Pheat;
  const modulation = scenario.modulation;
  /** τ_E at the scenario's mean power (the frequency response of the modulation is quoted with it). */
  const tau = nominal.confinementTime(mean);
  let switches = [{ t: HEATING_ON, on: true }];
  const lastSwitch = (t: number) => switches.filter((s) => s.t <= t).at(-1) ?? switches[0]!;
  const heating = (t: number) => {
    const s = lastSwitch(t);
    return s.on ? mean * ramp(t - s.t, HEATING_RAMP) * (1 + modulation * Math.sin(OMEGA * Math.max(0, t - s.t))) : 0;
  };
  /** ISS04 τ_E at the power of time t. Below 1 % of the mean power the heating is off and nothing is stored; τ is held
   * at that floor so it stays finite (ISS04 diverges as P → 0). */
  // With the heaters switched off, the power that sets τ_E is what still leaks out, P = W/τ_E(P): with τ_E ∝ P^−a,
  // P = P_mean (W/W_steady)^(1/(1−a)), which starts at the steady loss and falls as the core drains.
  const degradation = Math.log2(tau / nominal.confinementTime(2 * mean));
  // The same leak still sets τ_E while re-lit heaters ramp up again, until they pass it: the loss never jumps at a switch.
  const leaking = (W: number) => mean * (W / (mean * p.MW * tau)) ** (1 / (1 - degradation));
  const tauWith = (t: number, W: number) => nominal.confinementTime(Math.max(
    heating(t), lastSwitch(t) === switches[0] && switches[0]!.on ? 0 : leaking(W), 0.01 * mean));
  const tauAt = (t: number) => tauWith(t, energyAt(t));
  // W on the model's time grid (exponential integrator with τ_E frozen over a step: exact for P and τ constant over it),
  // extended on demand.
  const dt = p.dt;
  let W = [0];
  const energyAt = (t: number): number => {
    const n = Math.max(0, t / dt);
    while (W.length <= Math.ceil(n)) {
      const k = W.length - 1;
      const tk = tauWith(k * dt, W[k]!);
      const decay = Math.exp(-dt / tk);
      W.push(W[k]! * decay + heating(k * dt) * p.MW * tk * (1 - decay));
    }
    const k = Math.floor(n);
    const f = n - k;
    return (1 - f) * W[k]! + f * W[Math.min(k + 1, W.length - 1)]!;
  };
  const lossPower = (t: number) => energyAt(t) / tauAt(t) / p.MW; // MW crossing the LCFS
  const upstreamNominal = (() => {
    const u = nominal.upstream(0, art.diverters.items.map(() => 0));
    let s = 0;
    for (const v of u) s += v;
    return s / u.length;
  })();
  const edgeT = (P: number) => upstreamNominal * Math.max(0, P / p.Pheat) ** (1 / p.conductionExponent);
  const coreT = (W: number, P: number) => {
    const mean = W / (3 * p.coreDensity * nominal.plasmaVolume * p.keV);
    const te = edgeT(P);
    return Math.max(te, te + 3 * (mean - te));
  };
  const control: HeatingSwitch = {
    set(on, t) {
      const kept = switches.filter((s) => s.t < t);
      // Off and on again at the same instant (while paused) is no change at all.
      switches = kept.at(-1)?.on === on ? kept : [...kept, { t: kept.length ? t : Math.max(t, HEATING_ON), on }];
      W = W.slice(0, Math.floor(t / dt + 1e-9) + 1); // what was computed past t assumed the old switch
    },
    reset() {
      switches = [{ t: HEATING_ON, on: true }];
      W = [0];
    },
  };
  return {
    control,
    tau,
    mean,
    modulation,
    heating,
    lossPower,
    coreAt: (t: number) => coreT(energyAt(t), lossPower(t)),
    /** Stored energy W (J) at time t, from the energy balance. */
    energyAt,
    /** Steady stored energy (J) at the scenario's mean power: W = P·τ_E(P). */
    steadyEnergy: mean * p.MW * tau,
    /** τ_E (s) at time t: ISS04 at the heating power of that moment. */
    tauAt,
    /** Steady state at a constant power P (MW): W = P·τ_E(P). */
    steadyCore: (P: number) => coreT(P * p.MW * nominal.confinementTime(P), P),
  };
}

export function heatedRanges(art: HeatfieldArtifact, sim: Simulation, scenario: HeatingChoice = DEFAULT_HEATING_SCENARIO) {
  const ranges = colourRanges(art, sim.model, sim.start.T);
  const core = scenarioCoreEnergy(art, scenario);
  const h = scenarioHeating(art, scenario);
  // One shared LINEAR scale for the edge and the core slice (D-038): 0 to the hottest core the scenario reaches, so the
  // cold edge reads blue and the hot core red.
  const hot = core.steadyCore(h.hi);
  ranges.lcfsT = [0, hot];
  ranges.sliceT = [0, hot];
  return ranges;
}

export function startupSimulation(art: HeatfieldArtifact, scenario: HeatingChoice = DEFAULT_HEATING_SCENARIO) {
  // Cold start: no heating before HEATING_ON, so no stored energy, no power on the targets and no scrape-off layer.
  // The ECRH scenario's heaters can be switched while it runs (D-065), so its simulation has a core balance of its own.
  const own = scenario === 'ecrh' ? buildCoreEnergy(art, HEATING_SCENARIOS.ecrh) : undefined;
  const model = heatedEdge(art, scenario, own);
  const sim = new Simulation(model, model.initialState(), 0.35);
  if (own) ownCores.set(sim, own);
  return sim;
}

const ownCores = new WeakMap<Simulation, ReturnType<typeof buildCoreEnergy>>();
/** The core balance a simulation runs on: its own if its heaters can be switched, else the scenario's shared one. */
export const coreEnergyOf = (sim: Simulation, art: HeatfieldArtifact, scenario?: HeatingChoice) => ownCores.get(sim) ?? scenarioCoreEnergy(art, scenario);
/** The heating switch of a simulation, if it has one. */
export const heatingSwitchOf = (sim: Simulation): HeatingSwitch | undefined => ownCores.get(sim)?.control;

/**
 * Heating power of the plasma explorer's scenario relative to the model's nominal P_heat (7 MW since version 14, D-056; 7.5 MW before): 7.7 MW on average,
 * modulated by ±12 % (W7-X: ECRH, with NBI at the top). A display scenario, stated in the view
 * (`scenarioHeating`), chosen in version 9 so that every divertor passed the tile limit with every coil off. Version 12
 * (D-053) uses the wetted area W7-X measured, and the owner kept this factor (not retuned to make the loop busy): with
 * every coil off and the error field fully corrected the tiles now peak at about 180–190 °C (SCENARIO_PEAKS_C, version 14), every
 * divertor is detached (the reduced closure) and the control loop stays idle; overload needs about 16 MW uncorrected (15.8 MW at version 14)
 * (OVERLOAD_PHEAT_MW). Pinned by scenarioRegime.test.ts and loopHeadless.test.ts.
 */
export const SCENARIO_POWER = 1.1;

/**
 * The scenario's peak tile temperatures (°C, whole degrees) between 4 s and 12 s, every coil off, as the view states
 * them (version 12, D-053; re-measured at version 14's 7 MW, D-056: version 12 had 190–202 and 303): [coolest divertor's peak, hottest divertor's peak] with the error field fully corrected, and
 * the hottest with none. Measured from the simulation; scenarioRegime.test.ts recomputes them and fails if they differ
 * at this precision.
 */
export const SCENARIO_PEAKS_C = { full: [179, 190], noneHottest: 284 } as const;

/**
 * Where this model's tiles reach the limit (D-053), as the artifact's limitations report it (the build's power envelope:
 * P_heat at which the hottest coils-off tile reaches tileLimit after 10 s, four divertors): ≈ 15.8 MW uncorrected,
 * ≈ 17.9 MW with full correction (version 14, D-056; version 12: 16.2 and 18.3); and W7-X's heating capability, about 16 MW (a sum of system figures, not a published
 * total). The view quotes the uncorrected value rounded to whole MW, attributed to that envelope, and says what its own
 * five targets do at that mean heating (measured at version 12, 4–12 s, every coil off, mean 16.2 MW: uncorrected the hottest
 * reached 1244 °C, past the limit; full correction 600–666 °C; the test re-checks the claim at 15.8 MW), which scenarioRegime.test.ts pins; GeometryView.test.tsx checks
 * both envelope values against model.limitations.
 */
export const OVERLOAD_PHEAT_MW = { none: 15.8, full: 17.9 } as const;
export const HEATING_CAPABILITY_MW = 16;

/**
 * D-058: what the view's five-target simulation gives under Full heating (FULL_HEATING_MW steady), headless, every coil
 * off, control loop off, as the view states it: per correction, the divertor that crosses the tile limit, when (s, 0.1 s)
 * and where its tile settles (°C, whole degrees; steady by about 8 s: the maximum over 8–14 s); with full correction the
 * [coolest, hottest] divertor; and the hottest uncorrected tile at HEATING_CAPABILITY_MW steady. Measured from the
 * simulation (2026-12-13: none D2 3.721 s, 798.5 / 1277.7 / 729.3 / 990.7 / 97.8 °C; trim D4 3.745 s, 925.9 / 697.4 /
 * 373.7 / 1276.1 / 270.3 °C; full 592.0 / 665.1 / 625.5 / 656.0 / 604.3 °C; 16 MW none 689.6 / 1112.5 / 625.0 / 862.0 /
 * 91.6 °C). scenarioRegime.test.ts recomputes them and fails if they differ at this precision.
 */
export const FULL_HEATING_PEAKS_C = {
  none: { divertor: 'D2', crossS: 3.7, steadyC: 1278 },
  trim: { divertor: 'D4', crossS: 3.7, steadyC: 1276 },
  full: [592, 665],
  capabilityNoneHottest: 1112,
} as const;
/**
 * D-058: each divertor's regime at 14 s under Full heating, every coil off (the model's closure): uncorrected D1–D4 are
 * attached and D5, which the error field starves, stays detached; with full correction all five are attached.
 * scenarioRegime.test.ts recomputes them.
 */
export const FULL_HEATING_REGIMES = {
  none: ['attached', 'attached', 'attached', 'attached', 'detached'],
  full: ['attached', 'attached', 'attached', 'attached', 'attached'],
} as const;

/**
 * The scenario's heating once on (MW): its mean and the range of the power crossing the LCFS (the heating modulation
 * as the core passes it on, amplitude reduced by 1/√(1 + (ωτ_E)²)).
 */
export function scenarioHeating(art: HeatfieldArtifact, scenario: HeatingChoice = DEFAULT_HEATING_SCENARIO) {
  const core = scenarioCoreEnergy(art, scenario);
  const swing = core.modulation / Math.hypot(1, OMEGA * core.tau);
  const factor = resolveScenario(scenario).meanMW === undefined ? SCENARIO_POWER : core.mean / paramsOf(art).Pheat;
  return { scenario: resolveScenario(scenario).id, mean: core.mean, lo: core.mean * (1 - swing), hi: core.mean * (1 + swing), factor, modulation: core.modulation, tauE: core.tau };
}

/**
 * The plasma explorer's scenario: the power crossing the LCFS, relative to the nominal P_heat, on every LCFS cell
 * (toroidally uniform: fast parallel transport spreads it round the torus), from the 0-D core energy balance; and the
 * axis temperature from the core's stored energy. Each divertor takes its sector's power (MODEL.md step 6).
 */
export function heatedEdge(art: HeatfieldArtifact, scenario: HeatingChoice = DEFAULT_HEATING_SCENARIO, core = scenarioCoreEnergy(art, scenario)) {
  const { nTheta, nPhi } = art.grid;
  const p = paramsOf(art);
  const weight = new Float64Array(nTheta * nPhi);
  return createModel(art, (time) => {
    weight.fill(core.lossPower(time) / p.Pheat);
    return weight;
  }, (time) => core.coreAt(time));
}

const meanModels = new WeakMap<HeatfieldArtifact, Map<string, HeatModel>>();
/**
 * The scenario held at its mean heating, steady (the power crossing the LCFS equals the heating once the core has
 * filled): what the divertors take before the reactor is started, so the power split and the error field's effect can be
 * read without running anything. One instance per artifact.
 */
export function meanPowerModel(art: HeatfieldArtifact, scenario: HeatingChoice = DEFAULT_HEATING_SCENARIO): HeatModel {
  return cached(meanModels, art, resolveScenario(scenario), () => {
    const { nTheta, nPhi } = art.grid;
    const p = paramsOf(art);
    const core = scenarioCoreEnergy(art, scenario);
    const weight = new Float64Array(nTheta * nPhi).fill(core.mean / p.Pheat);
    return createModel(art, () => weight, () => core.steadyCore(core.mean));
  });
}
