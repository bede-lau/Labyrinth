// "Checked against published W7-X results" (D-066): every published claim the heat model is compared with, claimed beside
// computed, mismatches shown: how the error field shares the heat (Gao et al. 2026), when the plasma detaches (Schmitz,
// Jakubowski et al.) and the end-tile event (Hölbe, Lore, Śleczka et al.).
import { FixtureCheck, formatNumber, type FixtureCheckData } from '../../design';
import { paramsOf, totalRadiatedFraction } from '../heatfield/model';
import type { DetachmentFixture, HeatfieldArtifact, ShareFixture } from '../heatfield/types';

/** Decimals that print `v` at two significant figures (0.27 → 2, 0.067 → 3): the fixtures' printed precision. */
export function twoSignificantDecimals(v: number): number {
  if (!(Math.abs(v) > 0)) return 2;
  return Math.max(0, 1 - Math.floor(Math.log10(Math.abs(v))));
}

/** Extra words for each fixture beyond the artifact's description (MODEL.md version 10, D-051). */
const FIXTURE_NOTES: Record<string, string> = {
  'rstd-trim-worst': 'b11 about doubled (the worst scanned trim phase) to 10⁻⁴, the edge of the linear range: one unit\'s weight clips at 0. κ is not tuned to hit the measurement.',
  'rstd-full': 'The model has no residual field after full correction, so it computes 0 where W7-X measured 0.067.',
  'rstd-trim-best': 'κ is not tuned to hit the measurement.',
};

/** model.shareFixtures as design-system fixture rows: the claim is Gao et al. 2026's, printed at 2 significant figures. */
export function shareFixtureRows(fixtures: readonly ShareFixture[]): FixtureCheckData[] {
  return fixtures.map((f) => ({
    id: f.id,
    label: f.description,
    claimed: f.claimed,
    computed: f.computed,
    printedDecimals: twoSignificantDecimals(f.claimed),
    matches: f.matches,
    note: [FIXTURE_NOTES[f.id], `Source: ${f.source}.`].filter(Boolean).join(' '),
  }));
}

/** Short names of the detachment fixtures (the artifact's descriptions are long; they go in the note). */
const DETACHMENT_LABELS: Record<string, string> = {
  'rollover-frad': 'Radiated fraction at which the total target particle flux rolls over',
  'peak-heat-flux-reduction-085': 'Peak heat flux at the model’s f 0.35 over that at 0.85',
  'ion-flux-ratio-085': 'Strike-point ion flux at the model’s f 0.85 over that at 0.35',
  'ion-flux-drop-peak-to-09': 'Total target particle flux at its roll-over over that at the model’s f 0.9',
  'anchor-attached': 'W7-X discharge 20180814.024 (P_div ≈ 4.5 MW): attached or detached',
};

/** The first author's surname of a source ("O. Schmitz, Y. Feng, …" → "Schmitz"). */
export function firstAuthor(source: string): string {
  return /^(?:[A-Z]\.\s?)+([^\s,]+)/.exec(source)?.[1] ?? 'published';
}

/** The claimed column's label for a detachment fixture: its first author and year ("Claimed (Schmitz et al. 2021)"). */
export function detachmentClaimLabel(f: DetachmentFixture): string {
  const year = /\((\d{4})\)/.exec(f.source)?.[1];
  return `Claimed (${firstAuthor(f.source)} et al.${year ? ' ' + year : ''})`;
}

/**
 * model.detachmentFixtures as fixture rows (a published claim): "equal" at the artifact's printedDecimals, "atLeast" as a
 * lower bound ("≥ 10"), "range" as claimed–claimedMax ("3–5"), "state" as two words ("attached" vs "detached", D-053).
 * The verdict is the artifact's `matches`, which follows the same comparison (FixtureCheck flags any disagreement
 * between them); a "notComputable" status (D-053: no attached reference) reads "Not computable" with its reason, never a
 * match, and a computed mismatch shows its stated cause.
 */
export function detachmentFixtureRows(fixtures: readonly DetachmentFixture[]): FixtureCheckData[] {
  return fixtures.map((f) => {
    const state = f.comparison === 'state';
    const num = (v: number | string | null) => (typeof v === 'number' ? v : null);
    return {
      id: f.id,
      label: DETACHMENT_LABELS[f.id] ?? f.description,
      claimed: state ? null : num(f.claimed),
      claimSource: 'published' as const,
      ...(state ? { claimedState: String(f.claimed), computedState: typeof f.computed === 'string' ? f.computed : null } : {}),
      ...(f.comparison === 'range' && f.claimedMax !== undefined ? { claimedRange: [num(f.claimed) ?? Number.NaN, f.claimedMax] as const } : {}),
      ...(f.comparison === 'atLeast' ? { claimedAtLeast: true } : {}),
      computed: state ? null : num(f.computed),
      printedDecimals: f.printedDecimals,
      matches: f.matches,
      status: f.status,
      ...(f.reason !== undefined ? { reason: f.reason } : {}),
      note: `${f.description[0]!.toUpperCase()}${f.description.slice(1)}. Source: ${f.source}.`,
    };
  });
}

/** Counts of the detachment fixtures: a not-computable fixture is neither a match nor a mismatch (D-053). */
export function detachmentFixtureCounts(fixtures: readonly DetachmentFixture[]) {
  const computed = fixtures.filter((f) => f.status !== 'notComputable');
  return {
    match: computed.filter((f) => f.matches === true).length,
    mismatch: computed.filter((f) => f.matches === false).length,
    computed: computed.length,
    notComputable: fixtures.length - computed.length,
  };
}

/** Short names and claim labels of the event fixtures (the artifact's descriptions are long and stay in the note). */
const EVENT_FIXTURE_WORDS: Record<string, { label: string; claimed: string }> = {
  'holbe-lore-edge-overload': { label: 'End tile, coils off: overloaded at 22–32 kA, acceptable at 43 kA', claimed: 'Claimed (Hölbe et al. 2016; Lore et al. 2019)' },
  'lore-shift-5kA': { label: 'Strike-line shift for 5 kA of toroidal current (cm; a consistency check)', claimed: 'Claimed (Lore et al. 2019)' },
  'lore-shift-transform': { label: 'Strike-line shift for 13.5 kA (cm; a consistency check)', claimed: 'Claimed (Lore et al. 2019)' },
  'sleczka-peak-to-peak': { label: 'Strike-line movement for ±600 A, peak to peak (cm; a consistency check)', claimed: 'Claimed (Śleczka et al. 2018)' },
};

/** How many of the published claims the model does not match (shown on the closed section, so a mismatch is never hidden). */
export function mismatchCount(art: HeatfieldArtifact): number {
  const { shareFixtures, detachmentFixtures, event } = art.model;
  return [...shareFixtures, ...detachmentFixtures, ...event.fixtures].filter((f) => f.matches === false).length;
}

export function FixtureChecks({ art }: { art: HeatfieldArtifact }) {
  const p = paramsOf(art);
  const sources = art.provenance.sources.filter((s) => /D-051/.test(s.label) || /^(Feng|Schmitz|Jakubowski) et al\./.test(s.label));
  const detachRows = detachmentFixtureRows(art.model.detachmentFixtures);
  const detachCounts = detachmentFixtureCounts(art.model.detachmentFixtures);
  const anchor = art.model.detachmentFixtures.find((f) => f.id === 'anchor-attached' && f.status === 'computed');
  const eventRows = detachmentFixtureRows(art.model.event.fixtures);
  return (
    <div className="geo-checks">
      <h3>How evenly the heat is shared <span>claimed vs model</span></h3>
      <p className="geo-checks__note">
        Rstd = standard deviation over the mean of the five units' power (Gao et al., Nucl. Fusion 66 (2026) 076015, forward field,
        1.8 MW), claimed as measured there, computed by the model on five equally spaced units, compared at 2 significant figures.
        No measurement without correction exists in the forward field (the reference discharge was lost), so there is no claim for it.
      </p>
      <div className="geo-checks__list" data-testid="share-fixtures">
        {shareFixtureRows(art.model.shareFixtures).map((f) => (
          <FixtureCheck key={f.id} fixture={f} claimedLabel="Claimed (Gao et al. 2026)" />
        ))}
      </div>
      <h3 id="geo-flow-detachment">Detachment against W7-X <span>claimed vs model</span></h3>
      <p className="geo-checks__note" data-testid="detachment-fixtures-note">
        {detachCounts.notComputable > 0 ? (
          <>
            With W7-X's measured wetted area (version 12, D-053) every divertor in this model is detached at normal power, and still
            detached at f = 0, i.e. at a total radiated fraction of about {formatNumber(totalRadiatedFraction(0, p), 2)}, below W7-X's 0.5 (W7-X stays
            attached up to f<sub>rad</sub> ≈ 0.5). The model's f leaves out the ionisation loss at the targets, which a bolometric f<sub>rad</sub>
            includes: the intrinsic f = {formatNumber(p.fRad, 2)} is a total of about {formatNumber(totalRadiatedFraction(p.fRad, p), 2)}. The scan claims need
            an attached reference, so they are not computable here (no ratio between two detached states is formed).
          </>
        ) : (
          <>The numbers below come from the model's steady scan with every coil off, compared with W7-X at each claim's printed precision.</>
        )}
        {anchor && anchor.matches === false && ` The anchor discharge 20180814.024, ${String(anchor.claimed)} on W7-X, is ${String(anchor.computed)} in the model: a stated mismatch.`}
        {' '}Claims as the papers state them; nothing is tuned to them.
        {` ${detachCounts.match} of ${detachCounts.computed} computable ${detachCounts.computed === 1 ? 'fixture matches' : 'fixtures match'}; ${detachCounts.notComputable} not computable.`}
      </p>
      <div className="geo-checks__list" role="group" aria-labelledby="geo-flow-detachment" data-testid="detachment-fixtures">
        {art.model.detachmentFixtures.map((f, i) => (
          <FixtureCheck key={f.id} fixture={detachRows[i]!} claimedLabel={detachmentClaimLabel(f)} />
        ))}
      </div>
      <h3>The end-tile event <span>build result · claimed vs model</span></h3>
      <div className="geo-checks__list" role="group" aria-label="Event fixtures (build result)" data-testid="event-fixtures">
        {art.model.event.fixtures.map((f, i) => {
          const row = eventRows[i]!;
          const words = EVENT_FIXTURE_WORDS[f.id];
          return <FixtureCheck key={f.id} fixture={{ ...row, label: words?.label ?? row.label }} unit={f.comparison === 'state' ? undefined : 'cm'}
            claimedLabel={words?.claimed ?? detachmentClaimLabel(f)} />;
        })}
      </div>
      <details className="geo-checks__sources">
        <summary>Sources</summary>
        <ul>{sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}</ul>
      </details>
    </div>
  );
}
