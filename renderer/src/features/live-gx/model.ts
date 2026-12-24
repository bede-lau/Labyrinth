// Plasma simulations (live GX) — pure mode/permission logic, clock tracking and playback series.
// The danger rules and the mode -> pill mapping are shared with the header: lib/liveStatus.ts.
import { formatNumber, type IconName, type SeriesId, type StatusKind } from '../../design';
import {
  fallbackCause,
  isLive,
  launchMayBeRunning,
  liveDanger,
  modePills,
  playableSavedRunId,
  sessionMayBeBilling,
  stopUnconfirmed,
  terminationProblem,
  type LiveState,
  type LiveStatus,
  type LiveWorker,
  type SavedRun,
  type TerminateAnswer,
  type TerminationProblem,
} from '../../lib/liveStatus';

export { SAVED_RUN_ID } from '../../lib/liveStatus';
export type { SavedRun } from '../../lib/liveStatus';

/** A saved run may be played as "saved GX rehearsal run" only if every check passed (D-018). */
export function savedRunQualified(run: SavedRun | null | undefined): boolean {
  if (!run) return false;
  const c = run.checks;
  return run.initVerified && run.continuationVerified && c.init && c.continuation && c.distinctDevices && c.overlap;
}

/** The saved run to fetch, or null: only when the API names one AND reports the service qualified. */
export function savedRunToFetch(s: LiveState): string | null {
  if (s.status !== 'ready' || s.data.mode === 'live') return null;
  return playableSavedRunId(s.data);
}

export interface Pill {
  status: StatusKind;
  text: string;
}
export interface ModeView {
  /** DESIGN.md §5 mapping of the API mode to indicator pills (danger first, never beside "Replay · $0"). */
  pills: Pill[];
  title: string;
  tone: 'info' | 'warn' | 'danger';
  icon: IconName;
}

/**
 * The panel's state label. `localProblem` is a failed Terminate answered to this page: it is a danger
 * state even if the status poll does not (yet) carry the marker.
 */
export function modeView(s: LiveState, localProblem: TerminationProblem | null = null): ModeView {
  const danger = liveDanger(s);
  let pills: Pill[] = modePills(s);
  if (!danger && localProblem) pills = [{ status: 'billing-risk', text: localProblem.marker }, ...pills.filter((p) => p.status !== 'replay')];
  const mode = s.status === 'ready' ? `the API reports mode "${s.data.mode}"` : 'the API is not answering';
  if (danger?.kind === 'connection-lost') {
    return { pills, title: 'STATE UNKNOWN — the live API stopped answering during a session', tone: 'danger', icon: 'danger' };
  }
  if (danger?.kind === 'stop-unconfirmed') {
    return { pills, title: `STOP NOT CONFIRMED — ${mode}`, tone: 'danger', icon: 'danger' };
  }
  if (danger || localProblem) {
    return { pills, title: `TERMINATION NOT CONFIRMED — ${mode}`, tone: 'danger', icon: 'danger' };
  }
  if (s.status === 'connecting') return { pills, title: 'REPLAY — connecting to the live API…', tone: 'info', icon: 'replay' };
  if (s.status === 'unreachable' && s.cause === 'stale') {
    return { pills, title: 'CHECKING — the last status is too old to show', tone: 'warn', icon: 'replay' };
  }
  if (s.status === 'unreachable') return { pills, title: 'REPLAY — live API unreachable', tone: 'warn', icon: 'replay' };
  // FE2-3: a launch from this page that may be running is never titled as an idle replay.
  if ((s.data.mode === 'idle' || s.data.mode === 'fallback') && launchMayBeRunning(s)) {
    const reports = `the API still reports ${s.data.mode}`;
    if (s.launchPhase === 'unknown') {
      return { pills, title: `LAUNCH NOT CONFIRMED — the request got no usable answer and ${reports}; waiting for a current status`, tone: 'warn', icon: 'alert' };
    }
    const what = s.launchPhase === 'sent' ? 'a launch request is on its way' : 'launch accepted';
    return { pills, title: `LAUNCHING — ${what}; ${reports}`, tone: 'info', icon: 'rehearsal' };
  }
  switch (s.data.mode) {
    case 'live':
      return { pills, title: 'LIVE — GX running on two GPUs', tone: 'info', icon: 'live' };
    case 'fallback':
      return { pills, title: `FALLBACK — ${fallbackCause(s.data)}`, tone: 'warn', icon: 'alert' };
    case 'launching':
      return { pills, title: 'LAUNCHING — not live until both workers report', tone: 'info', icon: 'rehearsal' };
    case 'unavailable':
      return { pills, title: 'REPLAY — live GX unavailable', tone: 'warn', icon: 'replay' };
    case 'terminated':
      return { pills, title: 'REPLAY — last live session terminated', tone: 'info', icon: 'replay' };
    case 'idle':
    default:
      // A session object that lists workers while it reads idle is one whose workers have not started yet
      // (the 202 answer's own snapshot): it may bill as soon as they do.
      return s.data.workers.length > 0
        ? { pills, title: 'LAUNCHING — the API reports idle while a session already lists workers', tone: 'warn', icon: 'rehearsal' }
        : { pills, title: 'REPLAY — qualified and idle; nothing is running', tone: 'info', icon: 'replay' };
  }
}

/**
 * cross-RX-10: the Workers panel's pill. Workers are listed, so never the replay ("$0") pill: LIVE only for
 * a live snapshot, the fallback's cause, "Launching…" while a session is starting, otherwise a neutral pill
 * naming the mode (the states shown are the last ones reported).
 */
export function workersPill(d: LiveStatus, live: boolean): Pill {
  if (live) return { status: 'live', text: 'LIVE' };
  if (d.mode === 'fallback') return { status: 'failed', text: fallbackCause(d) };
  if (d.mode === 'launching' || d.mode === 'idle') return { status: 'rehearsal', text: 'Launching…' };
  return { status: 'not-applicable', text: d.mode };
}

/**
 * FE2-2: a Terminate answer shown by this page holds only until a LATER snapshot (not the one on screen right
 * after the answer) settles it. A failure goes once a later snapshot shows a clean end: no danger and nothing
 * that may bill (the backend reports every termination confirmed). A confirmation goes once a later snapshot
 * reports a session (launching or live) that it does not describe.
 */
export function terminateAnswerExpired(answer: Pick<TerminateAnswer, 'confirmed' | 'seen'>, s: LiveState): boolean {
  if (s.status !== 'ready' || s.data === answer.seen) return false;
  if (answer.confirmed) return s.data.mode === 'launching' || s.data.mode === 'live';
  return liveDanger(s) === null && !sessionMayBeBilling(s.data);
}

/** A snapshot counts as fresh only with a timestamp, for `freshForMs` after it arrived. */
export function isFresh(s: LiveState, now: number): boolean {
  return s.status === 'ready' && s.receivedAt !== undefined && s.freshForMs !== undefined && now - s.receivedAt <= s.freshForMs;
}

/**
 * FA-3: the `live` flag for ProvenanceBadge (DESIGN.md §5 "Provenance never produces LIVE by itself"):
 * only a fresh, valid snapshot (the store holds validated ones only) whose mode is "live".
 */
export function provenanceIsLive(s: LiveState, now: number): boolean {
  return isLive(s) && isFresh(s, now);
}

const LAUNCH_LOCKED: Record<NonNullable<LiveState['launchPhase']>, string> = {
  sent: 'A launch request is on its way to the API.',
  accepted:
    'A launch request was already sent from this page and accepted. Launch stays disabled until the API reports another mode.',
  refused: 'The launch was refused; waiting for a status taken after the refusal.',
  unknown: 'The launch request got no usable answer; waiting for a current status to show whether a session started.',
};

/** FE2-2: a failed Terminate answered to this page blocks Launch for as long as it is shown. */
export const LOCAL_TERMINATE_UNCONFIRMED = 'The last Terminate sent from this page was not confirmed; GPUs may still be billing.';

/**
 * D-063: the budget guard's own reason, when the API gives one: `budget.reason`, else the guard's clause in the status
 * reason (service.py appends it to an idle status), else null.
 */
export function budgetGuardReason(d: LiveStatus): string | null {
  const own = d.budget.reason?.trim();
  if (own) return own;
  const at = d.reason.search(/budget guard (refused|approves)/i);
  return at >= 0 ? d.reason.slice(at).trim() : null;
}

/**
 * The first clause of a guard reason, without its "Budget guard refused:" prefix: what fits on the budget line
 * ("ledger not reconciled (billed $0.00, pending $8.10)"). The whole reason stays one click away.
 */
export function shortGuardReason(reason: string): string {
  const body = reason.replace(/^budget guard (refused|approves):?\s*/i, '').trim();
  const end = body.search(/[.;:]\s/);
  return (end >= 0 ? body.slice(0, end) : body.replace(/\.$/, '')).trim();
}

/**
 * cross-RX-5: `budget.slotFits` is the budget guard's approval (ledger reconciled, values usable, and under the
 * ceiling: budget_guard.py `"slotFits": self.approved`), not a ceiling fit. With `budget.reason` (D-063) its first
 * clause is named (the budget line holds the rest); otherwise the guard's clause in the status reason is quoted.
 */
function guardRefusal(d: LiveStatus): string {
  const own = d.budget.reason?.trim();
  if (own) return `The budget guard refuses this slot: ${shortGuardReason(own)}.`;
  const at = d.reason.search(/budget guard refused/i);
  return at >= 0 ? `The budget guard refuses this slot: "${d.reason.slice(at).trim()}"` : 'The budget guard refuses this slot (the API gives no reason).';
}

/**
 * L10: why Launch is not allowed right now, or null when it is. Allowed only for a fresh snapshot with mode
 * "idle", or a settled fallback of a qualified service (cross-RX-4: no termination or stop marker, i.e. every
 * termination confirmed; the service accepts the next launch and keeps the fallback label until then), whose
 * budget guard approves the slot (`budget.slotFits`), with no session left over, no launch lock held (FA-4:
 * after a 202 until the mode changes; after a 409 or no answer, until the next snapshot) and no failed
 * Terminate of this page still shown (`localTerminateFailed`).
 */
export function launchBlockedReason(s: LiveState, now: number, localTerminateFailed = false): string | null {
  if (s.status === 'connecting') return 'Waiting for /api/live/status.';
  if (s.status === 'unreachable') {
    if (s.cause === 'stale') return 'The last status is too old; waiting for a current one.';
    return liveDanger(s)
      ? 'The live API stopped answering; the session state is unknown.'
      : 'The live API is not reachable (static replay build).';
  }
  const d = s.data;
  if (d.mode !== 'idle' && d.mode !== 'fallback') return `Launch needs mode "idle"; the API reports "${d.mode}".`;
  if (terminationProblem(d) || stopUnconfirmed(d)) return 'A termination is unconfirmed; GPUs may still be billing.';
  if (localTerminateFailed) return LOCAL_TERMINATE_UNCONFIRMED;
  if (d.mode === 'fallback' && d.qualified !== true) return 'Launch after a fallback needs a qualified service; the API does not report one.';
  // A fallback lists the last state of its (terminated) workers; an idle snapshot that lists any is a session starting.
  if (d.mode === 'idle' && d.workers.length > 0) return 'The API still lists workers from a session.';
  if (d.budget.slotFits !== true) return guardRefusal(d);
  if (s.launchLocked) return LAUNCH_LOCKED[s.launchPhase ?? 'accepted'];
  if (!isFresh(s, now)) return 'The last status is not fresh; waiting for the next poll.';
  return null;
}

export function canLaunch(s: LiveState, now: number, localTerminateFailed = false): boolean {
  return launchBlockedReason(s, now, localTerminateFailed) === null;
}

/** What this page itself knows beyond the status poll. */
export interface LocalSessionFlags {
  /** The last Terminate sent from here was not confirmed. */
  terminateFailed: boolean;
  /** A launch was posted from here and neither refused nor followed by a confirmed terminate. */
  launchUnconfirmed: boolean;
}

/**
 * Terminate must stay available whenever a session may still be billing: the last valid snapshot was
 * not a clean idle one (also after the API stopped answering), a Terminate failed, or a launch is unconfirmed.
 */
export function canTerminate(s: LiveState, local: LocalSessionFlags): boolean {
  if (local.terminateFailed || local.launchUnconfirmed) return true;
  if (s.status === 'ready') return sessionMayBeBilling(s.data);
  if (s.status === 'unreachable') return s.lastKnown !== undefined && sessionMayBeBilling(s.lastKnown.data);
  return false;
}

/** What the page itself is showing or doing about a session, beyond the store's status. */
export interface LaunchPanelActivity {
  /** Terminate is available: something may still be billing (canTerminate). */
  terminateEnabled: boolean;
  /** An alert, an open confirmation, a request in flight or an answer to one that the reader has to see. */
  busy: boolean;
}

/**
 * D-066: the launch panel folds away only while live runs are unavailable (the API says so, or does not answer) and
 * nothing may be running or billing: no workers, no launch or stop request unresolved, no danger, nothing to report.
 * A stale status folds only if the last one said "unavailable". In every other state the panel is open.
 */
export function launchPanelFolds(s: LiveState, { terminateEnabled, busy }: LaunchPanelActivity): boolean {
  if (terminateEnabled || busy || s.launchLocked || s.launchPhase !== undefined || liveDanger(s) !== null) return false;
  if (s.status === 'ready') return s.data.mode === 'unavailable' && !sessionMayBeBilling(s.data);
  if (s.status !== 'unreachable') return false;
  return s.cause !== 'stale' || s.lastKnown?.data.mode === 'unavailable';
}

/** The spending guard's state in one short line, for the folded panel's summary. */
export function guardLine(s: LiveState): string {
  if (s.status !== 'ready') return 'Spending guard: not reachable.';
  const b = s.data.budget;
  const usd = (v: number) => `$${formatNumber(v, Number.isInteger(v) ? 0 : 2)}`;
  const spent = b.billedUsd > 0 ? `${usd(b.billedUsd)} billed, ` : '';
  return `Spending guard: next run ${b.slotFits ? 'approved' : 'blocked'}. ${spent}${usd(b.pendingUsd)} pending of ${usd(b.ceilingUsd)}`;
}

/* ---- sim clocks ------------------------------------------------------------------------ */
export interface ClockReading {
  simTime: number | null;
  /** When the status carrying this reading arrived (ms). */
  at: number;
}
export interface ClockTrack {
  latest: ClockReading;
  previous: ClockReading | null;
}
export type Clocks = Record<number, ClockTrack>;

/**
 * Record one reading per worker for the snapshot that arrived at `at`. Every new snapshot is a new
 * reading, also when the clock did not move — that is how a stalled solver is seen. The same snapshot
 * (same `at`) processed twice stays one reading.
 */
export function trackClocks(prev: Clocks, workers: readonly LiveWorker[], at: number): Clocks {
  const next: Clocks = {};
  for (const w of workers) {
    const p = prev[w.gpuIndex];
    next[w.gpuIndex] = p && p.latest.at === at ? p : { latest: { simTime: w.simTime, at }, previous: p ? p.latest : null };
  }
  return next;
}

/** Clock change between the last two timestamped readings, or null when there are not two usable ones. */
export function clockAdvance(c: ClockTrack | undefined): { delta: number; overMs: number } | null {
  if (!c || !c.previous || c.latest.simTime === null || c.previous.simTime === null) return null;
  const overMs = c.latest.at - c.previous.at;
  return overMs > 0 ? { delta: c.latest.simTime - c.previous.simTime, overMs } : null;
}

/** PRD: GPU 0 advances the bean tube, GPU 1 the triangular tube. */
export const EXPECTED_TUBE: Record<0 | 1, LiveWorker['tube']> = { 0: 'bean', 1: 'triangular' };

export interface OverlapClaim {
  /** A live session with two workers in state `running` and distinct, non-empty device IDs in the same status reading. */
  concurrent: boolean;
  /** Both device IDs are reported and equal. Never true while an ID is still missing. */
  sameDevice: boolean;
  text: string;
}

/**
 * `live` = the API reports mode "live" right now. Outside a live session the worker states are only
 * the last ones reported (after a fallback a terminated worker can still read "running"), so they
 * prove nothing about execution.
 */
export function overlapClaim(workers: readonly LiveWorker[], live: boolean): OverlapClaim {
  if (workers.length !== 2) {
    return { concurrent: false, sameDevice: false, text: `Concurrent execution not shown: ${workers.length} of 2 workers reported.` };
  }
  const ids = workers.map((w) => w.deviceId.trim());
  const missing = workers.filter((_, i) => ids[i] === '').map((w) => `GPU ${w.gpuIndex}`);
  const running = workers.filter((w) => w.state === 'running').length;
  const sameDevice = missing.length === 0 && ids[0] === ids[1];
  const warning = sameDevice ? ' Warning: both workers report the same device ID.' : '';
  if (!live) {
    return {
      concurrent: false,
      sameDevice,
      text: `Concurrent execution not shown: the session is not live, and the states above are the last ones each worker reported.${warning}`,
    };
  }
  if (running < 2) return { concurrent: false, sameDevice, text: `Concurrent execution not shown: ${running} of 2 workers running.${warning}` };
  if (missing.length > 0) {
    return { concurrent: false, sameDevice, text: `Concurrent execution not shown: device ID not reported yet by ${missing.join(' and ')}.` };
  }
  if (sameDevice) return { concurrent: false, sameDevice, text: `Concurrent execution not shown.${warning}` };
  return {
    concurrent: true,
    sameDevice,
    text: 'Both solvers are executing concurrently on separate devices. Basis: both workers report state "running" with distinct device IDs in this status reading.',
  };
}

/* ---- playback -------------------------------------------------------------------------- */
export interface PlaySeries {
  id: string;
  name: string;
  seriesId: SeriesId;
  t: number[];
  Q: number[];
}

/** Concatenate a saved run's phases per tube (phase 2 continues from the checkpoint). */
export function savedRunSeries(run: SavedRun): PlaySeries[] {
  const tubes: LiveWorker['tube'][] = ['bean', 'triangular'];
  return tubes
    .map((tube) => {
      const pts = run.phases.flatMap((p) => p.workers.filter((w) => w.tube === tube).flatMap((w) => w.samples));
      pts.sort((a, b) => a.t - b.t);
      return {
        id: `gx-${tube}`,
        name: `GX ${tube} (rehearsal ${run.savedRunId})`,
        seriesId: tube as SeriesId,
        t: pts.map((p) => p.t),
        Q: pts.map((p) => p.Q),
      };
    })
    .filter((s) => s.t.length > 0);
}

/** Number of samples with t ≤ cursor (t is sorted ascending). */
export function countUpTo(t: readonly number[], cursor: number): number {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((t[mid] as number) <= cursor) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
