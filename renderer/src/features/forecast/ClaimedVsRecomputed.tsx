// The project document's own scores beside the values recomputed here, always visible, mismatches flagged (honesty rule).
import { FixtureCheck } from '../../design';
import { FLUX_UNIT, FORECASTERS, FORECASTER_LABEL, type ForecastArtifact } from './model';

/** The chart's own name for the guess a score belongs to (fixture ids "mae-persistence", "mae-frozen"); else the artifact's label. */
const scoreLabel = (id: string, label: string) => {
  const f = FORECASTERS.find((x) => id === `mae-${x}`);
  return f ? `${FORECASTER_LABEL[f]}: average miss (MAE)` : label;
};

/** The scores without their long notes: `fixtureNotes` shows each note once, in the Details fold. */
export function ClaimedVsRecomputed({ artifact }: { artifact: ForecastArtifact }) {
  if (!artifact.fixtures.length) return null;
  return (
    <section className="fc-claims" aria-labelledby="fc-claims-title">
      <h3 id="fc-claims-title">Claimed vs recomputed</h3>
      <p className="fc-muted">As printed in the project document (PRD), and as recomputed here.</p>
      {artifact.fixtures.map(({ note: _note, ...fixture }) => (
        <FixtureCheck key={fixture.id} fixture={{ ...fixture, label: scoreLabel(fixture.id, fixture.label) }} unit={FLUX_UNIT} />
      ))}
    </section>
  );
}

/** Each different note of the fixtures, once (both scores carry the same one). */
export const fixtureNotes = (artifact: ForecastArtifact): string[] => [
  ...new Set(artifact.fixtures.flatMap((f) => (f.note ? [f.note] : []))),
];
