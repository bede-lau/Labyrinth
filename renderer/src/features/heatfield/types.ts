// TypeScript mirror of contracts/heatfield.schema.json (D-027) and the structural check the view's
// artifact gate runs on it. JSON Schema cannot compare array lengths with the grid, so this does.
import type { Provenance } from '../../design';

export const PARAMETER_NAMES = [
  'Tcore0',
  'majorRadius',
  'minorRadius',
  'coreDensity',
  'densityUnit',
  'iss04C',
  'iss04A',
  'iss04R',
  'iss04P',
  'iss04N',
  'iss04B',
  'iss04Iota',
  'rhoBlend',
  'B0',
  'sigmaTheta',
  'widthExponent',
  'widthRefTu',
  'sweepAmplitude',
  'sweepFrequency',
  'epsilon',
  'sigmaCoilPhi',
  'sigmaCoilTheta',
  'shareShift',
  'Pheat',
  'fRad',
  'fRadMax',
  'tauRad',
  'wettedArea',
  'connectionLength',
  'kappa0',
  'conductionExponent',
  'twoPointIterations',
  'sheathGamma',
  // Version 11 (D-052): the target closure's ionisation cost and the surface recombination energy.
  'ionisationCost',
  'recombinationEnergy',
  'nSep',
  'ionMass',
  'incidence',
  'keV',
  'amu',
  'MW',
  'tileThickness',
  'tileCells',
  'tileDensity',
  'kRef',
  'kScale',
  'cpRef',
  'cpHigh',
  'cpScale',
  'Tref',
  'sinkResistance',
  'Tcool',
  'tileLimit',
  'dt',
  'spinup',
  // Version 10 (D-051): the error field and its correction share the power between the divertors.
  'errorFieldB1',
  'errorFieldB2',
  'shareKappa1',
  'shareKappa2',
  'errorFieldPhase1',
  'errorFieldPhase2',
  'unitPhaseOffset',
  'trimCurrent',
  'controlCurrent',
  'tTargetMin',
  // Version 14 (D-056): the predicted toroidal-current overload of the edge tiles and the DC control coils as the fix.
  'currentInf',
  'currentTau',
  'currentWindowStart',
  'strikeAt43',
  'strikeAt43Low',
  'strikeAt43High',
  'strikeShift',
  'strikeShiftLow',
  'strikeShiftHigh',
  'coilShift',
  'coilShiftHigh',
  'footprintWidth',
  'elementLength',
  'edgeTileLength',
  'targetCells',
  'ratingEdge',
  'qualificationEdge',
  'ratingTopEnd',
  'ratingMain',
  'coilCurrentMax',
  'coilRampRate',
  'loopMargin',
  'loopHorizon',
  'eventStep',
  'eventEndTau',
] as const;
export type ParameterName = (typeof PARAMETER_NAMES)[number];

export interface ModelParameter {
  value: number;
  unit: string;
  symbol: string;
  description: string;
}

export interface Source {
  label: string;
  url: string;
  sha256: string;
  path?: string;
}

export interface HeatSurface {
  rho: number;
  s: number;
  iota: number;
  /** m, flat c = j*nTheta + i */
  R: number[];
  /** m */
  Z: number[];
  /** |B| in T */
  B: number[];
}

export interface FieldLine {
  alpha: number;
  phi: number[];
  x: number[];
  y: number[];
  z: number[];
  B: number[];
}

export const DIVERTER_IDS = ['D1', 'D2', 'D3', 'D4'] as const;
export type DiverterId = (typeof DIVERTER_IDS)[number] | 'D5';

export interface Diverter {
  id: DiverterId;
  phi: number;
  label: string;
}

/**
 * Error-field correction (MODEL.md version 10, D-051): "full" = trim coils (n = 1) and the n = 2 control-coil pattern
 * (every e_k = 1), "trim" = n = 1 only, "none" = the uncorrected intrinsic error field.
 */
export const CORRECTIONS = ['full', 'trim', 'none'] as const;
export type Correction = (typeof CORRECTIONS)[number];
export const DEFAULT_CORRECTION: Correction = 'full';
export const isCorrection = (v: unknown): v is Correction => (CORRECTIONS as readonly unknown[]).includes(v);

export interface CoilScheduleEntry {
  fromStep: number;
  coils: number[];
  /** Radiated-fraction target from fromStep on (D-047), in [fRad, fRadMax]; omitted: fRad (no seeding, not inherited). */
  seeding?: number;
  /** Error-field correction from fromStep on (version 10, D-051); omitted: "full" (not inherited). */
  errorFieldCorrection?: Correction;
}

/**
 * The error-field power sharing compared with Gao et al., Nucl. Fusion 66 (2026) 076015 (version 10): the published
 * relative standard deviation of the five units' power (claimed) against the model's (computed); `matches` at the
 * claim's printed precision (2 significant figures).
 */
export interface ShareFixture {
  id: string;
  description: string;
  claimed: number;
  computed: number;
  matches: boolean;
  source: string;
}

export interface Checkpoint {
  step: number;
  t: number;
  probesT: number[];
  meanT: number;
  peakTileC: number[];
  peakHeatFlux: number[];
  /** The state's radiated fraction f_n (D-047). */
  fRad: number;
  /** Version 11 (D-052): each divertor past the closure's fold (written by the reference for every checkpoint). */
  detached?: boolean[];
}

/**
 * Version 11 (D-052), amended by version 12 (D-053): the detachment closure compared with W7-X (Schmitz et al. 2021;
 * Feng et al. 2021; the anchor discharge of Jakubowski et al., arXiv:2001.02067). claimed = the published claim as the
 * paper states it (claimedMax closes a range; a string for "state"); computed = the model's value; matches follows
 * comparison: "equal" at printedDecimals, "atLeast" computed ≥ claimed, "range" claimed ≤ computed ≤ claimedMax, "state"
 * the same string. status "notComputable" (version 12: no attached reference): computed and matches are null and
 * reason says why; it is never a match. reason may also state a computed mismatch's cause.
 */
export const DETACHMENT_COMPARISONS = ['equal', 'atLeast', 'range', 'state'] as const;
export type DetachmentComparison = (typeof DETACHMENT_COMPARISONS)[number];
export const FIXTURE_STATUSES = ['computed', 'notComputable'] as const;
export type FixtureStatus = (typeof FIXTURE_STATUSES)[number];
export interface DetachmentFixture {
  id: string;
  description: string;
  /** A number, or a string for comparison "state" (e.g. "attached"). */
  claimed: number | string;
  claimedMax?: number;
  comparison: DetachmentComparison;
  /** Null exactly when status is "notComputable"; a string for comparison "state". */
  computed: number | string | null;
  printedDecimals: number;
  /** Null exactly when status is "notComputable". */
  matches: boolean | null;
  status: FixtureStatus;
  /** Why it is not computable, or a computed mismatch's stated cause. */
  reason?: string;
  source: string;
}

export interface GoldenScenario {
  id: string;
  description: string;
  coilSchedule: CoilScheduleEntry[];
  checkpoints: Checkpoint[];
}

export interface ModelEquation {
  id: string;
  text: string;
  meaning: string;
}

/** Version 14 (D-056): the zone values of one divertor (edge tile, top-end tile, main area). */
export interface EventZoneValues {
  edge: number;
  topEnd: number;
  main: number;
}

export interface EventOverSpan {
  firstT: number;
  firstItor: number;
  lastT: number;
  lastItor: number;
  duration: number;
}

export interface EventBand {
  s43: number;
  kI: number;
  kcc: number;
}

/** (a) every coil off. */
export interface EventCoilsOff {
  summary: { itor: number; t: number; s: number; gapFraction: number; loadRatio: EventZoneValues[]; load: EventZoneValues[] }[];
  maxLoadRatio: EventZoneValues[];
  overRating: Record<keyof EventZoneValues, EventOverSpan | null>[];
  anyOverRating: boolean;
  end43: { itor: number; s: number; gapFraction: number; loadRatio: EventZoneValues[]; overRating: boolean };
  runEnd: { t: number; itor: number; loadRatio: EventZoneValues[]; gapFraction: number };
  gapFraction: { atStart: number; max: number; atEnd: number };
}

/** (b) with the control loop. */
export interface EventLoop {
  perDivertor: {
    maxLoadRatio: EventZoneValues;
    iccMin: number;
    iccAtStart: number;
    iccAtEnd: number;
    timeAtCap: number;
    releasedAt: number | null;
  }[];
  maxLoadRatio: number;
  withinRating: boolean;
  timeOverRating: number;
  iccMin: number;
  timeAtCap: number;
  seedingUsed: boolean;
  timeSeeded: number;
  gapFraction: { atStart: number; max: number };
}

export interface EventCorner {
  band: EventBand;
  startS: number;
  coilsOffOverRating: boolean;
  edgeFirstOverItor: number | null;
  end43OverRating: boolean;
  coilsOffMaxLoadRatio: number;
  loopMaxLoadRatio: number;
  loopWithinRating: boolean;
  loopTimeOverRating: number;
  failureReason: string | null;
  iccMin: number;
  timeAtCap: number;
  seedingUsed: boolean;
  pass: boolean;
}

/**
 * Version 14 (D-056): W7-X's PREDICTED toroidal-current overload of the edge tiles (never measured as an event) and the
 * DC control coils as the fix, computed by the build on the target coordinate s. A build result: the view shows it as
 * "build result · not this run" and recomputes what it compares in the browser.
 */
export interface EventReport {
  scenario: { t0: number; tEnd: number; itorStart: number; itorEnd: number; step: number };
  footprint: { sigma: number; lambdaInt: number; wettedLengthRef: number; wettedLength: number[]; platePeak: number[]; platePower: number[] };
  targetGrid: { length: number; nCells: number; ds: number };
  zones: { id: keyof EventZoneValues; label: string; from: number; to: number; rating: number }[];
  midpoint: {
    band: EventBand;
    coilsOff: EventCoilsOff;
    loop: EventLoop;
    entryWithoutPreramp: { description: string; maxLoadRatio: number; timeOverRating: number };
    pass: boolean;
    startS: number;
    /** The midpoint run every 10th step (1 s): the reference the browser's runs are compared with, never plotted as a run. */
    series: {
      t: number[];
      itor: number[];
      edgeRatioOff: number[][];
      edgeRatioLoop: number[][];
      maxZoneRatioLoop: number[][];
      icc: number[][];
      sOff: number[];
      sLoop: number[][];
      gapFractionOff: number[];
    };
  };
  corners: EventCorner[];
  /** D-057: `pass` = the event could be computed; whether a zone is over its rating is reported, not required. */
  required: { coilsOffOverRating: boolean; loopWithinRating: boolean; pass: true };
  /** Claimed vs computed (the shared fixture shape). */
  fixtures: DetachmentFixture[];
  priorFixtures: { id: string; status: 'stillValid' | 'notApplicable'; reason: string }[];
  limitations: { id: string; text: string }[];
}

export interface HeatfieldArtifact {
  schemaVersion: 1;
  equilibrium: { name: string; configuration: string; nfp: number; source: Source };
  grid: { nTheta: number; nPhi: number; layout: string; angles: string };
  surfaces: HeatSurface[];
  fieldLines: FieldLine[];
  diverters: { note: string; thetaCentre: number; halfWidthTheta: number; items: Diverter[] };
  model: {
    name: string;
    version: number;
    summary: string;
    equations: ModelEquation[];
    discretization: string;
    parameters: Record<ParameterName, ModelParameter>;
    probes: [number, number][];
    golden: { relativeTolerance: number; scenarios: GoldenScenario[] };
    /** Version 10 (D-051): claimed vs computed Rstd of the error-field power sharing. */
    shareFixtures: ShareFixture[];
    /** Version 11 (D-052): claimed vs computed detachment numbers. */
    detachmentFixtures: DetachmentFixture[];
    limitations: string;
    /** Version 14 (D-056): the predicted edge-tile event (required). */
    event: EventReport;
  };
  geometryProvenance: Provenance;
  provenance: Provenance;
}

/**
 * The field normalisation of a modulation parameter's unit "per <field>" (κ is per 1e-4 of |b_nn|, MODEL.md step 6a),
 * or NaN when the unit is not of that form.
 */
export function fieldNormalisation(unit: unknown): number {
  const m = typeof unit === 'string' ? /^per\s+(\S+)$/.exec(unit.trim()) : null;
  const v = m ? Number(m[1]) : Number.NaN;
  return Number.isFinite(v) && v > 0 ? v : Number.NaN;
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const allFinite = (a: unknown): boolean => Array.isArray(a) && a.every(isNum);

/**
 * Structural check beyond the schema version: grid sizes, every array length against the grid, field
 * lines of equal-length arrays, the four diverters, finite parameters, probes inside the grid, and the two
 * provenance kinds the contract pins (model output `model`, geometry `derived`).
 * Returns a message naming the problem, or null when the artifact can be drawn and modelled.
 */
export function checkHeatfield(a: HeatfieldArtifact): string | null {
  const grid = a?.grid;
  if (!grid || !isInt(grid.nTheta) || !isInt(grid.nPhi) || grid.nTheta < 8 || grid.nPhi < 8) {
    return 'grid.nTheta and grid.nPhi must be integers of at least 8';
  }
  const { nTheta, nPhi } = grid;
  if (nPhi % 4 !== 0) return `grid.nPhi = ${nPhi} is not a multiple of 4 (the four diverters must lie on grid planes)`;
  const cells = nTheta * nPhi;

  if (!Array.isArray(a.surfaces) || a.surfaces.length < 2) return 'surfaces must hold at least the magnetic axis and the LCFS';
  for (const [m, s] of a.surfaces.entries()) {
    if (!isNum(s?.rho) || !isNum(s?.iota)) return `surfaces[${m}] has no finite rho or iota`;
    for (const key of ['R', 'Z', 'B'] as const) {
      const arr = s[key];
      if (!Array.isArray(arr) || arr.length !== cells) {
        return `surfaces[${m}].${key} has ${Array.isArray(arr) ? arr.length : 'no'} values, expected nTheta × nPhi = ${nTheta} × ${nPhi} = ${cells}`;
      }
      if (!allFinite(arr)) return `surfaces[${m}].${key} holds a value that is not a finite number`;
    }
    if (s.B.some((b) => b <= 0)) return `surfaces[${m}].B holds a non-positive |B|`;
  }
  if (a.surfaces[0]!.rho !== 0) return 'surfaces[0] must be the magnetic axis (rho 0)';
  if (a.surfaces[a.surfaces.length - 1]!.rho !== 1) return 'the last surface must be the LCFS (rho 1)';

  if (!Array.isArray(a.fieldLines) || a.fieldLines.length < 1) return 'fieldLines is empty';
  for (const [k, f] of a.fieldLines.entries()) {
    const n = Array.isArray(f?.phi) ? f.phi.length : -1;
    if (n < 2) return `fieldLines[${k}].phi needs at least 2 samples`;
    for (const key of ['phi', 'x', 'y', 'z', 'B'] as const) {
      const arr = f[key];
      if (!Array.isArray(arr) || arr.length !== n) {
        return `fieldLines[${k}].${key} has ${Array.isArray(arr) ? arr.length : 'no'} values, expected ${n} (as phi)`;
      }
      if (!allFinite(arr)) return `fieldLines[${k}].${key} holds a value that is not a finite number`;
    }
    if (!isNum(f.alpha)) return `fieldLines[${k}].alpha is not a finite number`;
  }

  const d = a.diverters;
  if (!d || !Array.isArray(d.items) || d.items.length !== 4) {
    return `expected exactly four diverters D1–D4, found ${Array.isArray(d?.items) ? d.items.length : 'none'}`;
  }
  const ids = d.items.map((x) => x?.id).join(',');
  if (ids !== DIVERTER_IDS.join(',')) return `diverters must be D1, D2, D3, D4 in order, found ${ids}`;
  if (d.items.some((x) => !isNum(x.phi))) return 'a diverter has no finite phi';
  if (!isNum(d.thetaCentre) || !isNum(d.halfWidthTheta) || d.halfWidthTheta <= 0) {
    return 'diverters.thetaCentre and diverters.halfWidthTheta (> 0) must be finite numbers';
  }

  const m = a.model;
  if (!m || !m.parameters) return 'model.parameters is missing';
  for (const name of PARAMETER_NAMES) {
    if (!isNum(m.parameters[name]?.value)) return `model.parameters.${name}.value is missing or not finite`;
    if (name === 'tileCells' && !(isInt(m.parameters[name].value) && m.parameters[name].value >= 2))
      return 'model.parameters.tileCells.value must be a whole number of at least 2';
  }
  if (!(m.parameters.dt.value > 0)) return 'model.parameters.dt must be positive';
  const { fRad, fRadMax, tauRad } = m.parameters;
  if (!(0 <= fRad.value && fRad.value <= fRadMax.value && fRadMax.value < 1 && tauRad.value > 0)) {
    return 'the radiated fraction needs 0 ≤ fRad ≤ fRadMax < 1 and tauRad > 0 (D-047)';
  }
  // Version 10 (D-051): the error field's amplitudes and modulations are non-negative, and κ's unit names its field
  // normalisation ("per 1e-4"), which the model reads from there.
  for (const name of ['errorFieldB1', 'errorFieldB2', 'shareKappa1', 'shareKappa2'] as const) {
    if (!(m.parameters[name].value >= 0)) return `model.parameters.${name} must not be negative (D-051)`;
  }
  for (const name of ['shareKappa1', 'shareKappa2'] as const) {
    if (!(fieldNormalisation(m.parameters[name].unit) > 0)) {
      return `model.parameters.${name}.unit must be "per <field>" with a positive field, found "${String(m.parameters[name].unit)}"`;
    }
  }
  if (!(m.parameters.tTargetMin.value > 0)) return 'model.parameters.tTargetMin must be positive (D-051)';
  // Version 11 (D-052): the closure needs γ > 0 and 0 ≤ E_rec ≤ E_ion (the plate cannot receive more than was conducted).
  const { sheathGamma, ionisationCost, recombinationEnergy } = m.parameters;
  if (!(sheathGamma.value > 0 && recombinationEnergy.value >= 0 && recombinationEnergy.value <= ionisationCost.value)) {
    return 'the target closure needs sheathGamma > 0 and 0 ≤ recombinationEnergy ≤ ionisationCost (D-052)';
  }
  if (!Array.isArray(m.detachmentFixtures) || m.detachmentFixtures.length < 1) return 'model.detachmentFixtures is missing or empty (D-052)';
  for (const f of m.detachmentFixtures) {
    if (typeof f?.id !== 'string' || !(isInt(f.printedDecimals) && f.printedDecimals >= 0) || typeof f.source !== 'string') {
      return `model.detachmentFixtures entry ${String(f?.id)} needs id, claimed, computed, printedDecimals (a whole number ≥ 0), matches, status and source`;
    }
    if (!(DETACHMENT_COMPARISONS as readonly unknown[]).includes(f.comparison)) {
      return `model.detachmentFixtures entry ${f.id}: comparison must be one of ${DETACHMENT_COMPARISONS.join(', ')}`;
    }
    if (!(FIXTURE_STATUSES as readonly unknown[]).includes(f.status)) {
      return `model.detachmentFixtures entry ${f.id}: status must be one of ${FIXTURE_STATUSES.join(', ')} (D-053)`;
    }
    if (f.reason !== undefined && typeof f.reason !== 'string') return `model.detachmentFixtures entry ${f.id}: reason must be a string (D-053)`;
    // Version 12 (D-053), as the contract's allOf: notComputable has computed and matches null and a reason; computed has both set.
    if (f.status === 'notComputable') {
      if (f.computed !== null || f.matches !== null || typeof f.reason !== 'string') {
        return `model.detachmentFixtures entry ${f.id}: a notComputable fixture needs computed and matches null and a reason (D-053)`;
      }
    } else if (f.computed === null || typeof f.matches !== 'boolean') {
      return `model.detachmentFixtures entry ${f.id}: a computed fixture needs a computed value and a boolean matches (D-053)`;
    }
    // A "state" claim is categorical (strings); every other comparison is numeric.
    const state = f.comparison === 'state';
    if (state ? typeof f.claimed !== 'string' : !isNum(f.claimed)) {
      return `model.detachmentFixtures entry ${f.id}: claimed must be ${state ? 'a string for a "state"' : 'a finite number for a numeric'} comparison`;
    }
    if (f.computed !== null && (state ? typeof f.computed !== 'string' : !isNum(f.computed))) {
      return `model.detachmentFixtures entry ${f.id}: computed must be ${state ? 'a string for a "state"' : 'a finite number for a numeric'} comparison`;
    }
    if (f.comparison === 'range' ? !(isNum(f.claimedMax) && f.claimedMax >= (f.claimed as number)) : f.claimedMax !== undefined) {
      return `model.detachmentFixtures entry ${f.id}: claimedMax (≥ claimed) belongs to a "range" comparison only`;
    }
  }
  if (!Array.isArray(m.shareFixtures) || m.shareFixtures.length < 1) return 'model.shareFixtures is missing or empty (D-051)';
  for (const f of m.shareFixtures) {
    if (typeof f?.id !== 'string' || !isNum(f.claimed) || !isNum(f.computed) || typeof f.matches !== 'boolean' || typeof f.source !== 'string') {
      return `model.shareFixtures entry ${String(f?.id)} needs id, claimed, computed, matches and source`;
    }
  }
  const eventProblem = checkEvent(m.event);
  if (eventProblem) return eventProblem;
  if (!Array.isArray(m.probes) || m.probes.length < 1) return 'model.probes is empty';
  for (const [k, p] of m.probes.entries()) {
    const [i, j] = Array.isArray(p) ? p : [];
    if (!isInt(i) || !isInt(j) || i < 0 || i >= nTheta || j < 0 || j >= nPhi) {
      return `model.probes[${k}] = [${String(i)}, ${String(j)}] is outside the grid (i < ${nTheta}, j < ${nPhi})`;
    }
  }
  const golden = m.golden;
  if (!golden || !isNum(golden.relativeTolerance) || golden.relativeTolerance <= 0 || !Array.isArray(golden.scenarios)) {
    return 'model.golden needs a positive relativeTolerance and a scenarios array';
  }
  for (const sc of golden.scenarios) {
    for (const c of sc.checkpoints ?? []) {
      if (!Array.isArray(c.probesT) || c.probesT.length !== m.probes.length) {
        return `golden scenario ${sc.id}, step ${c.step}: probesT has ${c.probesT?.length ?? 'no'} values, expected ${m.probes.length}`;
      }
      if (c.peakTileC?.length !== 4 || c.peakHeatFlux?.length !== 4) {
        return `golden scenario ${sc.id}, step ${c.step}: peakTileC and peakHeatFlux need four values`;
      }
      if (!isNum(c.fRad) || c.fRad < 0 || c.fRad > 1) return `golden scenario ${sc.id}, step ${c.step}: fRad must be a number in [0, 1]`;
      if (c.detached !== undefined && !(Array.isArray(c.detached) && c.detached.length === 4 && c.detached.every((d) => typeof d === 'boolean'))) {
        return `golden scenario ${sc.id}, step ${c.step}: detached needs four booleans (D-052)`;
      }
    }
    for (const e of sc.coilSchedule ?? []) {
      if (e.seeding !== undefined && !(isNum(e.seeding) && e.seeding >= 0 && e.seeding <= 1)) {
        return `golden scenario ${sc.id}, fromStep ${e.fromStep}: seeding must be a number in [0, 1]`;
      }
      if (e.errorFieldCorrection !== undefined && !isCorrection(e.errorFieldCorrection)) {
        return `golden scenario ${sc.id}, fromStep ${e.fromStep}: errorFieldCorrection must be one of ${CORRECTIONS.join(', ')}`;
      }
    }
  }
  if (!a.provenance?.kind || !a.geometryProvenance?.kind) return 'provenance or geometryProvenance is missing';
  // Pinned by contracts/heatfield.schema.json: model output can never be labelled as data, and the VMEC geometry
  // and |B| are derived (D-027, RV-HF-B1).
  if (a.provenance.kind !== 'model') return `provenance.kind must be "model" (the illustrative model's output), found "${String(a.provenance.kind)}"`;
  if (a.geometryProvenance.kind !== 'derived') {
    return `geometryProvenance.kind must be "derived" (VMEC geometry and |B|), found "${String(a.geometryProvenance.kind)}"`;
  }
  return null;
}

const isFour = (a: unknown): boolean => Array.isArray(a) && a.length === 4 && a.every(isNum);

/**
 * Version 14 (D-056): the structure of model.event the view reads. D-057: `required.pass` means the event could be
 * computed (the build stops otherwise); the coils-off overload and the loop's result are reported, not required. Here a
 * missing flag, a false `pass`, a zone list other than edge/topEnd/main, a corner count other than 8,
 * per-divertor arrays not of four, series of unequal length, or a malformed fixture or limitation is refused.
 */
export function checkEvent(e: EventReport | undefined): string | null {
  if (!e || typeof e !== 'object') return 'model.event is missing (version 14, D-056)';
  const r = e.required;
  if (!r || typeof r.coilsOffOverRating !== 'boolean' || typeof r.loopWithinRating !== 'boolean' || r.pass !== true) {
    return 'model.event.required needs boolean coilsOffOverRating and loopWithinRating and pass true (D-057: the event could be computed)';
  }
  const sc = e.scenario;
  if (!sc || ![sc.t0, sc.tEnd, sc.itorStart, sc.itorEnd, sc.step].every(isNum) || !(sc.step > 0) || !(sc.tEnd > sc.t0)) {
    return 'model.event.scenario needs finite t0 < tEnd, itorStart, itorEnd and a positive step';
  }
  const fp = e.footprint;
  if (!fp || !isNum(fp.sigma) || !(fp.sigma > 0) || !isFour(fp.platePeak) || !isFour(fp.wettedLength) || !isFour(fp.platePower)) {
    return 'model.event.footprint needs a positive sigma and four platePeak, wettedLength and platePower values';
  }
  if (!Array.isArray(e.zones) || e.zones.map((z) => z?.id).join(',') !== 'edge,topEnd,main' || !e.zones.every((z) => isNum(z.from) && isNum(z.to) && z.rating > 0)) {
    return 'model.event.zones must be edge, topEnd, main in order, each with from, to and a positive rating';
  }
  const mid = e.midpoint;
  if (!mid?.coilsOff || !mid.loop || !mid.series || !mid.entryWithoutPreramp) return 'model.event.midpoint needs coilsOff, loop, entryWithoutPreramp and series';
  if (!Array.isArray(mid.loop.perDivertor) || mid.loop.perDivertor.length !== 4) return 'model.event.midpoint.loop.perDivertor needs four divertors';
  if (!Array.isArray(mid.coilsOff.overRating) || mid.coilsOff.overRating.length !== 4) return 'model.event.midpoint.coilsOff.overRating needs four divertors';
  const se = mid.series;
  const n = Array.isArray(se.t) ? se.t.length : -1;
  if (n < 2 || !allFinite(se.t) || se.itor?.length !== n || se.sOff?.length !== n || se.gapFractionOff?.length !== n) {
    return 'model.event.midpoint.series needs t, itor, sOff and gapFractionOff of one length (at least 2)';
  }
  for (const key of ['edgeRatioOff', 'edgeRatioLoop', 'maxZoneRatioLoop', 'icc', 'sLoop'] as const) {
    const a = se[key];
    if (!Array.isArray(a) || a.length !== 4 || !a.every((row) => Array.isArray(row) && row.length === n && allFinite(row))) {
      return `model.event.midpoint.series.${key} needs four series of ${n} finite values`;
    }
  }
  if (!Array.isArray(e.corners) || e.corners.length !== 8) return `model.event.corners needs the 8 corners of the sourced band, found ${Array.isArray(e.corners) ? e.corners.length : 'none'}`;
  for (const c of e.corners) {
    if (typeof c?.pass !== 'boolean' || typeof c.loopWithinRating !== 'boolean' || !(c.failureReason === null || typeof c.failureReason === 'string')) {
      return 'model.event.corners: every corner needs pass, loopWithinRating and failureReason (a string or null)';
    }
    if (!c.loopWithinRating && typeof c.failureReason !== 'string') return 'model.event.corners: a failing corner must keep its reason';
  }
  if (!Array.isArray(e.fixtures) || e.fixtures.length < 1) return 'model.event.fixtures is missing or empty (D-056)';
  for (const f of e.fixtures) {
    if (typeof f?.id !== 'string' || typeof f.source !== 'string' || !(FIXTURE_STATUSES as readonly unknown[]).includes(f.status)
      || !(DETACHMENT_COMPARISONS as readonly unknown[]).includes(f.comparison)) {
      return `model.event.fixtures entry ${String(f?.id)} needs id, comparison, status and source`;
    }
    if (f.status === 'computed' && (f.computed === null || typeof f.matches !== 'boolean')) {
      return `model.event.fixtures entry ${f.id}: a computed fixture needs a computed value and a boolean matches`;
    }
  }
  if (!Array.isArray(e.limitations) || e.limitations.length < 1 || !e.limitations.every((l) => typeof l?.id === 'string' && typeof l.text === 'string' && l.text.length > 0)) {
    return 'model.event.limitations needs at least one {id, text}';
  }
  if (!Array.isArray(e.priorFixtures) || !e.priorFixtures.every((f) => (f?.status === 'stillValid' || f?.status === 'notApplicable') && typeof f.reason === 'string')) {
    return 'model.event.priorFixtures entries need a status (stillValid or notApplicable) and a reason';
  }
  return null;
}
