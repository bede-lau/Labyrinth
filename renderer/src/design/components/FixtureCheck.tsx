import { useId, useState } from 'react';
import { formatNumber, formatSigned, spokenUnit } from '../format';
import type { FixtureCheckData } from '../types';
import { Icon, type IconName } from './Icon';
import { Unit } from './Unit';
import './components.css';

/**
 * `notComputable` (D-053): the fixture's status says the comparison has no defined value (e.g. no attached reference);
 * distinct from `unknown` ("Not recomputable": a value this repo could not recompute).
 */
export type FixtureOutcome = 'match' | 'mismatch' | 'unknown' | 'notComputable';

/**
 * What a match is backed by.
 * - `data` (default): the value was recomputed from data in this repo → "Match".
 * - `arithmetic`: only the arithmetic was redone, on inputs that are themselves PRD-reported
 *   (161 h × 288 processors = 46,368) → "Arithmetic consistent". It says the sum is right, not that
 *   the inputs are.
 */
export type FixtureBasis = 'data' | 'arithmetic';

/**
 * The claim side of a fixture: a printed value, a printed range (D-023), a lower bound ("at least", D-052), or nothing
 * to compare with.
 */
type Claim =
  | { kind: 'value'; value: number }
  | { kind: 'range'; lo: number; hi: number }
  | { kind: 'atLeast'; lo: number }
  | { kind: 'state'; value: string }
  | { kind: 'none' };

function claimOf(f: FixtureCheckData): Claim {
  // A categorical claim (D-053): "attached" against the model's state, compared as strings.
  if (typeof f.claimedState === 'string') return { kind: 'state', value: f.claimedState };
  // A range wins over `claimed`: an old artifact put the range's midpoint there, a value the PRD never printed.
  if (f.claimedRange) {
    const [a, b] = f.claimedRange;
    return { kind: 'range', lo: Math.min(a, b), hi: Math.max(a, b) };
  }
  if (f.claimed === null || !Number.isFinite(f.claimed)) return { kind: 'none' };
  return f.claimedAtLeast ? { kind: 'atLeast', lo: f.claimed } : { kind: 'value', value: f.claimed };
}

const inRange = (v: number, lo: number, hi: number) => v >= lo && v <= hi;

/** The most decimals toFixed() prints (it throws above this). */
const MAX_DECIMALS = 100;
/** The fixture's printedDecimals as places to print: the contract allows any integer ≥ 0; toFixed() stops at 100. */
const placesOf = (printed: number) => (Number.isFinite(printed) ? Math.min(MAX_DECIMALS, Math.max(0, Math.trunc(printed))) : 0);

/** The number a reader sees: `v` at `d` decimals, rounded as formatNumber prints it (ties to even, like Python). */
const printedValue = (v: number, d: number) => Number(formatNumber(v, d).replace('−', '-'));

/**
 * Every digit of `v`'s shortest round-trip form, in fixed notation ("0.00000000000000034907…", never
 * "3.49…e-16"), with a true minus sign. It reads back as `v`, so it is always on `v`'s own side of a bound.
 */
function fixedFull(v: number): string {
  const s = String(Math.abs(v));
  const m = /^(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  let out = s;
  if (m) {
    const digits = `${m[1] as string}${m[2] ?? ''}`;
    const point = (m[1] as string).length + Number(m[3]);
    if (point <= 0) out = `0.${'0'.repeat(-point)}${digits}`;
    else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length);
    else out = `${digits.slice(0, point)}.${digits.slice(point)}`;
  }
  return v < 0 ? `−${out}` : out;
}

/** Where the claim is printed (contract `claimSource`): "TASK.md" for "task", "published" for "published", else "PRD". */
type SourceWord = 'PRD' | 'TASK.md' | 'published';
const sourceWord = (f: FixtureCheckData): SourceWord =>
  f.claimSource === 'task' ? 'TASK.md' : f.claimSource === 'published' ? 'published' : 'PRD';

/**
 * Outcome, conservatively. A match needs BOTH the data's `matches` flag and the values: identical
 * printed strings for a claimed value, `lo ≤ computed ≤ hi` (unrounded) for a claimed range. If the
 * flag and the values disagree, it is a mismatch. With no claim, no computed value or no flag, unknown.
 * Printed strings round exact ties to even, as Python's round() does when it sets `matches`.
 */
export function fixtureOutcome(f: FixtureCheckData): { outcome: FixtureOutcome; inconsistent: boolean } {
  // The status wins over everything (D-053): a not-computable fixture is never a match, whatever its flag says.
  if (f.status === 'notComputable') return { outcome: 'notComputable', inconsistent: false };
  const claim = claimOf(f);
  if (claim.kind === 'state') {
    const c = f.computedState;
    if (typeof c !== 'string' || f.matches === null) return { outcome: 'unknown', inconsistent: false };
    const same = c === claim.value;
    if (f.matches && same) return { outcome: 'match', inconsistent: false };
    return { outcome: 'mismatch', inconsistent: f.matches !== same };
  }
  if (claim.kind === 'none' || f.computed === null || f.matches === null) return { outcome: 'unknown', inconsistent: false };
  const d = placesOf(f.printedDecimals);
  const agrees =
    claim.kind === 'range'
      ? inRange(f.computed, claim.lo, claim.hi)
      : claim.kind === 'atLeast'
        ? f.computed >= claim.lo
        : formatNumber(claim.value, d) === formatNumber(f.computed, d);
  if (f.matches && agrees) return { outcome: 'match', inconsistent: false };
  return { outcome: 'mismatch', inconsistent: f.matches !== agrees };
}

interface OutcomeWords {
  icon: IconName;
  text: string;
}
const OUTCOME: Record<FixtureOutcome, OutcomeWords> = {
  match: { icon: 'check', text: 'Match' },
  mismatch: { icon: 'cross', text: 'Mismatch' },
  unknown: { icon: 'dash', text: 'Not recomputable' },
  notComputable: { icon: 'ringDash', text: 'Not computable' },
};
/** A match whose basis is arithmetic only: its own words and glyph, never the ✓ of a data-backed match. */
const ARITHMETIC_MATCH: OutcomeWords = { icon: 'equals', text: 'Arithmetic consistent' };

/** The words that name the claim's source ("Inside PRD range", "No TASK.md value"). */
function words(outcome: FixtureOutcome, basis: FixtureBasis, claim: Claim, computedInRange: boolean | null, source: SourceWord): OutcomeWords {
  if (outcome === 'notComputable') return OUTCOME.notComputable;
  if (claim.kind === 'none') return { icon: 'dash', text: `No ${source} value` };
  if (outcome === 'match') {
    if (claim.kind === 'range')
      return basis === 'arithmetic' ? { icon: 'equals', text: `Arithmetic in ${source} range` } : { icon: 'check', text: `Inside ${source} range` };
    if (claim.kind === 'atLeast')
      return basis === 'arithmetic' ? { icon: 'equals', text: `Arithmetic at or above ${source} bound` } : { icon: 'check', text: `At or above ${source} bound` };
    return basis === 'arithmetic' ? ARITHMETIC_MATCH : OUTCOME.match;
  }
  // "Outside" only when the value is outside; a flag that says no to a value inside is a plain mismatch.
  if (outcome === 'mismatch' && claim.kind === 'range' && computedInRange === false) return { icon: 'cross', text: `Outside ${source} range` };
  if (outcome === 'mismatch' && claim.kind === 'atLeast' && computedInRange === false) return { icon: 'cross', text: `Below ${source} bound` };
  return OUTCOME[outcome];
}

/**
 * A computed value checked against a range, as printed. The check is unrounded, so the value is
 * printed with two more decimals than the claim's, and more when that would put the printed value on
 * the other side of a bound (15.000004 must not read "15.00" against 14–15; −3.49e-16 must not read
 * "0.00" against 0–1), up to the 100 places toFixed() prints. Nearer a bound than that (only a bound
 * at or near 0 allows it) the value prints with every digit of its shortest round-trip form, in fixed
 * notation, which reads back as v and so is always on v's own side.
 * `decimals` is how many places the text shows, for the Δ beside it.
 */
function rangeComputed(v: number, lo: number, hi: number, printed: number): { text: string; decimals: number } {
  const side = (x: number) => (x < lo ? -1 : x > hi ? 1 : 0);
  const truth = side(v);
  for (let d = Math.min(printed + 2, MAX_DECIMALS); d <= MAX_DECIMALS; d++)
    if (side(printedValue(v, d)) === truth) return { text: formatNumber(v, d), decimals: d };
  const text = fixedFull(v);
  return { text, decimals: /\.(\d+)$/.exec(text)?.[1]?.length ?? MAX_DECIMALS };
}

/**
 * The signed distance to the range at `decimals` places, with more places when that would print a
 * value outside the range as an unsigned zero (every digit, in fixed notation, past 100 places):
 * outside, Δ always carries its sign.
 */
function distanceText(distance: number, decimals: number): string {
  for (let d = Math.min(decimals, MAX_DECIMALS); d <= MAX_DECIMALS; d++) {
    const s = formatSigned(distance, d);
    if (distance === 0 || /^[+−]/.test(s)) return s;
  }
  return distance > 0 ? `+${fixedFull(distance)}` : fixedFull(distance);
}

/** A bound at the claim's decimals, unless that would change it (then every digit, in fixed notation). */
const boundText = (v: number, printed: number) => (printedValue(v, printed) === v ? formatNumber(v, printed) : fixedFull(v));
const spokenSigned = (s: string) => s.replace('−', 'minus ').replace('+', 'plus ');

/** Shown (and spoken) when a not-computable fixture carries no reason. */
export const REASON_MISSING = 'reason not given';
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Notes longer than this are clamped to two lines behind a "Show full note" toggle. */
export const FIXTURE_NOTE_CLAMP = 160;

export interface FixtureCheckProps {
  fixture: FixtureCheckData;
  unit?: string;
  /**
   * Label for the claimed column. Default "Claimed (PRD)", or "PRD range" when the fixture has a
   * `claimedRange`; "Claimed (TASK.md)" / "TASK.md range" when its `claimSource` is "task".
   */
  claimedLabel?: string;
  /**
   * What a match is backed by (see FixtureBasis). Default: the fixture's own `basis`, else 'data'.
   * It can only make a check more cautious: 'arithmetic' marks a data fixture as arithmetic-only, but
   * an arithmetic fixture stays arithmetic whatever is passed (D-023: the basis is the artifact's).
   * Never changes a mismatch or an unknown.
   */
  basis?: FixtureBasis;
  className?: string;
}

/**
 * A PRD number (or range) checked against the value this repo recomputes. A claimed value is
 * compared at the PRD's printed precision; a claimed range by `lo ≤ computed ≤ hi`, with no midpoint
 * anywhere. Mismatch is loud and textual (✗ + words + Δ), never colour alone. A fixture whose
 * `claimSource` is "task" is a TASK.md figure: every word that names the source says TASK.md.
 *
 * Reading order, in the DOM and in every layout: name → claimed → computed → Δ → outcome → note.
 * Only the explanatory note can collapse; the values, the Δ and the outcome are always shown.
 */
export function FixtureCheck({ fixture, unit, claimedLabel, basis: basisProp, className }: FixtureCheckProps) {
  const { outcome, inconsistent } = fixtureOutcome(fixture);
  const noteId = useId();
  const [expanded, setExpanded] = useState(false);
  // The prop may downgrade a data fixture, never upgrade an arithmetic one to a ✓ "Match".
  const basis: FixtureBasis = fixture.basis === 'arithmetic' ? 'arithmetic' : (basisProp ?? 'data');
  const claim = claimOf(fixture);
  const source = sourceWord(fixture);
  const d = placesOf(fixture.printedDecimals);
  const notComputable = outcome === 'notComputable';
  // A state claim has no number on either side (its computed side is `computedState`); a not-computable one has none.
  const c = claim.kind === 'state' || notComputable ? null : fixture.computed;
  const showUnit = Boolean(unit && unit !== 'dimensionless');
  const unitSpoken = showUnit ? ` ${spokenUnit(unit as string)}` : '';

  let claimedText: string;
  let computedText: string;
  let delta: string | null = null;
  let deltaKey = 'Δ';
  let claimedSpoken: string;
  let deltaSpoken = '';
  let computedInRange: boolean | null = null;
  if (claim.kind === 'range') {
    const lo = boundText(claim.lo, d);
    const hi = boundText(claim.hi, d);
    claimedText = `${lo}–${hi}`;
    claimedSpoken = `${capitalise(source)} range ${lo} to ${hi}${unitSpoken}`;
    deltaKey = 'Δ to range';
    if (c === null) computedText = formatNumber(c, d);
    else {
      const shown = rangeComputed(c, claim.lo, claim.hi, d);
      computedText = shown.text;
      computedInRange = inRange(c, claim.lo, claim.hi);
      // Distance to the nearer bound: 0 inside, negative below, positive above. Never a midpoint.
      const distance = c < claim.lo ? c - claim.lo : c > claim.hi ? c - claim.hi : 0;
      delta = distanceText(distance, shown.decimals);
      deltaSpoken = `, distance to the range ${spokenSigned(delta)}`;
    }
  } else if (claim.kind === 'atLeast') {
    // A lower bound: "≥ 10". Checked unrounded, printed as a range is (more decimals near the bound); Δ is the
    // distance below the bound, 0 at or above it.
    const lo = boundText(claim.lo, d);
    claimedText = `≥ ${lo}`;
    claimedSpoken = `${capitalise(source)} lower bound ${lo}${unitSpoken}`;
    deltaKey = 'Δ to bound';
    if (c === null) computedText = formatNumber(c, d);
    else {
      const shown = rangeComputed(c, claim.lo, Number.POSITIVE_INFINITY, d);
      computedText = shown.text;
      computedInRange = c >= claim.lo;
      delta = distanceText(c < claim.lo ? c - claim.lo : 0, shown.decimals);
      deltaSpoken = `, distance to the bound ${spokenSigned(delta)}`;
    }
  } else if (claim.kind === 'state') {
    // Categorical (D-053): the two states as words; no Δ (a difference of categories is not a number).
    claimedText = claim.value;
    claimedSpoken = `Claimed ${claim.value}`;
    computedText = notComputable || typeof fixture.computedState !== 'string' ? '—' : fixture.computedState;
  } else {
    claimedText = claim.kind === 'value' ? formatNumber(claim.value, d) : '—';
    claimedSpoken = claim.kind === 'value' ? `Claimed ${claimedText}${unitSpoken}` : 'Claimed value not available';
    computedText = formatNumber(c, d);
    if (claim.kind === 'value' && c !== null) {
      // The difference of the two printed values: 0 exactly when they match, never a zero beside a mismatch.
      delta = formatSigned(printedValue(c, d) - printedValue(claim.value, d), d);
      deltaSpoken = `, difference ${delta.replace('−', 'minus ')}`;
    }
  }
  const o = words(outcome, basis, claim, computedInRange, source);
  const disagreement =
    claim.kind === 'range' ? 'the range test' : claim.kind === 'atLeast' ? 'the bound test' : claim.kind === 'state' ? 'the states' : 'the printed values';
  const hasComputed = claim.kind === 'state' ? computedText !== '—' : c !== null;
  // The reason is shown when the fixture is not computable, and beside a computed mismatch (its stated cause).
  // A not-computable fixture always says why; with no reason given it says so (never a silent row).
  const reason = notComputable ? fixture.reason || REASON_MISSING : fixture.reason && outcome === 'mismatch' ? fixture.reason : null;
  const spoken =
    `${fixture.label}: ${o.text}. ${claimedSpoken}, ` +
    (hasComputed ? `computed ${computedText}${claim.kind === 'state' ? '' : unitSpoken}` : 'computed value not available') +
    deltaSpoken +
    (inconsistent ? `. The match flag disagrees with ${disagreement}.` : '') +
    (reason ? `. ${notComputable ? 'Why' : 'Stated cause'}: ${reason}` : '');
  const longNote = Boolean(fixture.note) && (fixture.note as string).length > FIXTURE_NOTE_CLAMP;

  return (
    <div
      className={['lab-fixture', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={spoken}
      data-outcome={outcome}
      data-basis={basis}
      data-claim={claim.kind}
    >
      <div className="lab-fixture__label">
        <span className="lab-fixture__name">{fixture.label}</span>
      </div>
      <div className="lab-fixture__cell">
        <span className="lab-fixture__k">
          {claimedLabel ?? (claim.kind === 'range' ? `${source} range` : claim.kind === 'atLeast' ? `${source} lower bound` : `Claimed (${source})`)}
        </span>
        <span className="lab-fixture__v lab-num" data-testid="claimed">
          {/* A range never breaks at its dash ("3100–" / "3200"); only the unit after it may wrap. */}
          {claim.kind === 'range' ? <span className="lab-fixture__range">{claimedText}</span> : claimedText}
          {/* A range is not a quantity without its unit; a single claimed value keeps the compact form.
              <wbr>: the unit's own break opportunity (the range span offers none), so a narrow column
              puts it on the next line instead of running it into the computed value. */}
          {claim.kind === 'range' && showUnit && (
            <>
              <wbr />
              <Unit unit={unit as string} className="lab-fixture__unit" />
            </>
          )}
        </span>
      </div>
      <div className="lab-fixture__cell">
        <span className="lab-fixture__k">Computed</span>
        <span className="lab-fixture__v lab-num" data-testid="computed">
          {computedText}
          {/* No unit after the em dash of a value that could not be recomputed: "— Q_gB" reads as a quantity. */}
          {c !== null && !notComputable && showUnit && <Unit unit={unit as string} className="lab-fixture__unit" />}
        </span>
      </div>
      <div className="lab-fixture__cell">
        <span className="lab-fixture__k">{deltaKey}</span>
        <span className="lab-fixture__v lab-fixture__delta lab-num">{delta ?? '—'}</span>
      </div>
      <div className="lab-fixture__outcome">
        <span className="lab-fixture__glyph" aria-hidden="true">
          <Icon name={o.icon} size={12} />
        </span>
        <span className="lab-fixture__outcome-text">{o.text}</span>
      </div>
      {(fixture.note || inconsistent || reason) && (
        <div className="lab-fixture__notes">
          {reason && (
            <span className="lab-fixture__note lab-fixture__reason" data-testid="fixture-reason">
              <span className="lab-fixture__reason-key">{notComputable ? 'Why not computable' : 'Stated cause'}:</span> {reason}
            </span>
          )}
          {inconsistent && (
            <span className="lab-fixture__note lab-fixture__note--warn">
              Match flag disagrees with {disagreement} — treated as a mismatch.
            </span>
          )}
          {fixture.note && (
            <span id={noteId} className="lab-fixture__note" data-clamped={longNote && !expanded ? 'true' : undefined}>
              {fixture.note}
            </span>
          )}
          {longNote && (
            <button
              type="button"
              className="lab-fixture__more"
              aria-expanded={expanded}
              aria-controls={noteId}
              onClick={() => setExpanded((e) => !e)}
            >
              {expanded ? 'Show less' : 'Show full note'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
