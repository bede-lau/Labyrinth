// Hash routes: the W7-X Model first, then the pages of the Research menu.
import type { ArtifactId } from '../lib/artifacts';
import { isLive, modePills, type LiveState } from '../lib/liveStatus';

export type RouteId = 'locate' | 'advance' | 'forecast' | 'spatial';

export interface RouteDef {
  id: RouteId;
  /** Name in the navigation, the page title and announcements. */
  label: string;
  /** How the view's data arrives. `model` = a model running in the browser; `live` = saved results, or a live run. */
  source: 'replay' | 'live' | 'model';
  /** The source in plain words, printed under the label (a live view's changes with the live status: routeNote). */
  note: string;
  /** Files the view reads, named in error panels if the view fails. */
  files: string[];
}

const artifactFile = (id: ArtifactId) => `artifacts/${id}.json`;

export const ROUTES: readonly RouteDef[] = [
  // First and default (D-065). The others sit in the Research menu (D-066).
  { id: 'locate', label: 'W7-X Model', source: 'model', note: 'interactive model', files: [artifactFile('geometry'), artifactFile('heatfield')] },
  { id: 'advance', label: 'Plasma simulations', source: 'live', note: 'saved results', files: ['/api/live/status', artifactFile('transport')] },
  { id: 'forecast', label: 'Forecast test', source: 'replay', note: 'saved results', files: [artifactFile('forecast')] },
  { id: 'spatial', label: 'Two-GPU test', source: 'replay', note: 'recorded test, not W7-X', files: [artifactFile('spatial')] },
];

/** What the W7-X Model's "model" label means, as its tooltip. */
export const MODEL_HINT = 'A simplified model running in your browser, not measured W7-X data.';

/** The store's pill for a status it cannot vouch for yet (lib/liveStatus.ts). */
const CHECKING_PILL_TEXT = 'Checking status…';

/** The line under a route's name. A view that can go live never says "saved results" while a run may be active. */
export function routeNote(route: RouteDef, live: LiveState): string {
  if (route.source !== 'live') return route.note;
  const pills = modePills(live); // the same reading of the status as the page's own pills; a danger leads
  if (pills.some((p) => p.status === 'billing-risk')) return 'live run, state not confirmed';
  if (isLive(live)) return 'live run now';
  if (pills.some((p) => p.status === 'rehearsal')) return 'live run starting';
  if (pills.some((p) => p.text === CHECKING_PILL_TEXT)) return 'checking status';
  return route.note;
}

export const DEFAULT_ROUTE: RouteId = 'locate';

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
