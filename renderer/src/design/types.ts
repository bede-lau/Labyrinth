// Structural mirrors of contracts/common.schema.json $defs used by the primitives.
// Kept structural (no imports from contracts) so any loader type with the same shape fits.

export interface Source {
  label: string;
  url: string;
  sha256: string;
  path?: string;
}

export type VerificationOutcome = 'passed' | 'failed' | 'blocked' | 'not-applicable';

export interface Verification {
  outcome: VerificationOutcome;
  details: string;
}

/**
 * contracts/common.schema.json#/$defs/provenance/properties/kind. `model` (D-027) = output of an
 * illustrative reduced model whose parameters were chosen for illustration, not fitted to measurements.
 */
export type ProvenanceKind = 'archive' | 'derived' | 'prd-reported' | 'live' | 'rehearsal' | 'model';

export interface Provenance {
  kind: ProvenanceKind;
  solverRevision: string;
  units: string;
  coverage: { description: string; tStart?: number | null; tEnd?: number | null };
  runtime: string;
  verification: Verification;
  sources: Source[];
}

/**
 * contracts/common.schema.json#/$defs/fixtureCheck (decision D-023).
 * - `claimed` is the single value the claim's source prints, or null when it prints a range instead.
 * - `claimSource` is where the claim is printed: "prd" (PRD.md, also when absent) or "task" (only the
 *   feature's tasks/<NN>/TASK.md prints it; it is labelled a TASK.md figure, never a PRD one).
 * - `claimedRange` [lo, hi] is that range; then `matches` means lo ≤ computed ≤ hi, unrounded.
 * - `claimedAtLeast` (renderer-only, D-052): `claimed` is a lower bound ("at least 10"); `matches` means
 *   computed ≥ claimed, unrounded. A range wins over it.
 * - `claimSource` "published" (renderer-only): the claim is a published paper's (named by the call site's
 *   `claimedLabel`); every word that names the source says "published", never PRD.
 * - `basis` "arithmetic" marks a check that only redid arithmetic on PRD-reported inputs; absent = "data".
 */
export interface FixtureCheckData {
  id: string;
  label: string;
  claimed: number | null;
  claimSource?: 'prd' | 'task' | 'published';
  claimedRange?: readonly [number, number];
  claimedAtLeast?: boolean;
  computed: number | null;
  printedDecimals: number;
  matches: boolean | null;
  basis?: 'data' | 'arithmetic';
  note?: string;
}
