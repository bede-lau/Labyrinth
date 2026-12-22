// Hash routes in rail order. `#gallery` is handled separately by main.tsx.
import type { ArtifactId } from '../lib/artifacts';

export type RouteId = 'demo' | 'locate' | 'advance' | 'forecast' | 'spatial';

export interface RouteDef {
  id: RouteId;
  /** Nav label, as named in the PRD (W7-X Model: the owner's redesign, 6c4b092). */
  label: string;
  /**
   * How the view's data arrives. Replay of saved evidence is the default and is not repeated in the nav; any other
   * source is named under the label. `model` = an illustrative model running in the browser.
   */
  source: 'replay' | 'live' | 'model';
  /** Files the view reads, named in error panels if the view fails. */
  files: string[];
}

const artifactFile = (id: ArtifactId) => `artifacts/${id}.json`;

export const ROUTES: readonly RouteDef[] = [
  // The owner's demonstration for a non-physics audience: two switches, a schematic and thermometers (the default view).
  { id: 'demo', label: 'Demo', source: 'model', files: [artifactFile('heatfield')] },
  { id: 'locate', label: 'W7-X Model', source: 'model', files: [artifactFile('geometry'), artifactFile('heatfield')] },
  // D-049: the live GX run (gated by the budget guard; nothing launches without confirmation), re-mounted.
  // D-050: Validation, Budget and Heat & field removed from the nav on the owner's decision.
  { id: 'advance', label: 'Advance plasma', source: 'live', files: ['/api/live/status', artifactFile('transport')] },
  { id: 'forecast', label: 'Forecast replay', source: 'replay', files: [artifactFile('forecast')] },
  { id: 'spatial', label: 'Spatial parallelism', source: 'replay', files: [artifactFile('spatial')] },
];

/** The words for a route's source: the nav prints them under the label of every view that is not a replay. */
export function sourceLabel(source: RouteDef['source']): string {
  return source === 'live' ? 'GX run · gated' : source === 'model' ? 'illustrative model' : 'replay';
}

/** The same words in plain language, shown as a tooltip on the nav's source label. */
export function sourceHint(source: RouteDef['source']): string {
  return source === 'live'
    ? 'Can start a real GX plasma simulation on paid cloud GPUs. Nothing starts without your confirmation, and spending is capped.'
    : source === 'model'
      ? 'A simplified model running in your browser, not measured W7-X data.'
      : 'Saved results from earlier runs, played back.';
}

export const DEFAULT_ROUTE: RouteId = 'demo';

export function hrefFor(id: RouteId): string {
  return `#/${id}`;
}

/** `#/spatial` -> 'spatial'. Empty and unknown hashes return null. */
export function parseHash(hash: string): RouteId | null {
  const m = /^#\/([a-z]+)\/?$/.exec(hash);
  const id = m?.[1];
  return ROUTES.some((r) => r.id === id) ? (id as RouteId) : null;
}

export function routeDef(id: RouteId): RouteDef {
  return ROUTES.find((r) => r.id === id) ?? (ROUTES[0] as RouteDef);
}
