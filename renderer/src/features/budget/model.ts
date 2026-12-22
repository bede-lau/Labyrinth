// Budget view data -> props logic (pure).
// A fixture row is drawn by the design system's FixtureCheck from the artifact alone: a PRD range comes
// from `claimedRange` and the basis of a match from `basis` (D-023), never from a list kept here.
import type { FixtureCheckData, Provenance } from '../../design';

/** TS mirror of contracts/budget.schema.json. */
export interface BudgetScenario {
  id: string;
  title: string;
  headline: string;
  inputs: Record<string, number | string>;
  derivation: string;
  interpretation: string;
  provenance: Provenance;
}
/**
 * The live budget guard's own plan (D-015, D-023), computed by the backend with the guard itself:
 * posted spend + rehearsals + one live slot, each priced with setup, idle and storage/egress allowances.
 */
export interface GuardPlan {
  slotEstimateUsd: number;
  rehearsalEstimateUsd: number;
  slotHardTimeoutS: number;
  rehearsalHardTimeoutS: number;
  plannedTotalUsd: number;
  /** The guard's allowances (not PRD numbers) and whether every step fits the ceiling, in words. */
  assumptions: string;
}
export interface BudgetArtifact {
  schemaVersion: 1;
  ceilingUsd: number;
  postedUsd: number;
  /** The PRD's plan: Includes GPU, CPU and RAM. */
  plannedUsd: number;
  remainingAfterPlanUsd: number;
  scenarios: BudgetScenario[];
  fixtures: FixtureCheckData[];
  guardPlan: GuardPlan;
}


