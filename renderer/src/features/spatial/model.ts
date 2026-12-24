// Spatial view data -> props logic (pure). Which panel shows which PRD figure, and what backs each
// figure, are read from the artifact's `fixtures` (D-023), never typed in here.
import { fixtureOutcome, type FixtureCheckData, type StatusKind } from '../../design';
import type { SpatialArtifact } from './types';

/** The fixture ids the backend emits for spatial (main/…/features/spatial/artifact.py). */
export const SPATIAL_FIXTURE = {
  speedup: 'speedup',
  runs: 'controlled-runs-passed',
  cpuMean: 'cpu-mean-s',
  gpuMean: 'gpu-mean-s',
} as const;

export function fixtureById(a: SpatialArtifact, id: string): FixtureCheckData | null {
  return a.fixtures.find((f) => f.id === id) ?? null;
}

/** What backs the figures of one panel, as a status pill. */
export interface Backing {
  status: Extract<StatusKind, 'derived' | 'prd-reported' | 'mismatch' | 'unverified'>;
  /** True when the figures stand as the PRD states them: nothing in this repo recomputes them. */
  reported: boolean;
}

/**
 * The status of a panel's PRD figures, from their fixtures, most cautious first:
 * - a fixture missing from the artifact → "Unverified" (nothing checks that figure);
 * - any mismatch (by flag or by printed value) → "Mismatch";
 * - every one recomputed from data and matching → "Derived";
 * - otherwise (not recomputable, or only arithmetic on PRD-reported inputs) → "PRD-reported".
 */
export function backing(fixtures: (FixtureCheckData | null)[]): Backing {
  if (fixtures.length === 0 || fixtures.some((f) => f === null)) return { status: 'unverified', reported: false };
  const checks = fixtures as FixtureCheckData[];
  const outcomes = checks.map((f) => fixtureOutcome(f).outcome);
  if (outcomes.includes('mismatch')) return { status: 'mismatch', reported: false };
  if (outcomes.every((o) => o === 'match') && checks.every((f) => (f.basis ?? 'data') === 'data'))
    return { status: 'derived', reported: false };
  return { status: 'prd-reported', reported: true };
}

/** Panel backings: the timing panel by its two means, the run panel by its tally. */
export function spatialBacking(a: SpatialArtifact): { timing: Backing; runs: Backing } {
  return {
    timing: backing([fixtureById(a, SPATIAL_FIXTURE.cpuMean), fixtureById(a, SPATIAL_FIXTURE.gpuMean)]),
    runs: backing([fixtureById(a, SPATIAL_FIXTURE.runs)]),
  };
}

/** How many GPUs the test used, from the ranks' devices. */
export const gpuCount = (a: SpatialArtifact): number => new Set(a.ranks.map((r) => r.device)).size;

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four'];
const gpus = (a: SpatialArtifact) => {
  const n = gpuCount(a);
  return `${COUNT_WORDS[n] ?? n} ${n === 1 ? 'GPU' : 'GPUs'}`;
};

export function spatialTitle(a: SpatialArtifact): string {
  const s = gpus(a);
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}, one simulation`;
}

const TEST_KIND: Record<Backing['status'], string> = {
  derived: 'A recorded test',
  'prd-reported': 'A reported test',
  mismatch: 'A test whose timings differ from the reference',
  unverified: 'An unverified test',
};

/** The result in one plain sentence (D-066): direction and size from the two mean times, its standing from their backing. */
export function resultSentence(a: SpatialArtifact): string {
  const ratio = a.timing.cpuMeanS / a.timing.gpuMeanS;
  const times = (v: number) => `${v.toFixed(2)}×`;
  const effect =
    times(ratio) === times(1) ? 'made no clear difference to this simulation'
    : ratio > 1 ? `made this simulation ${times(ratio)} faster`
    : `made this simulation ${times(1 / ratio)} slower`;
  return `${TEST_KIND[spatialBacking(a).timing.status]} (not W7-X): adding ${gpus(a)} ${effect}.`;
}
