import { useEffect, useId, useMemo, useState } from 'react';
import { useViewActive } from '../../lib/viewActive';
import { Callout, Panel, formatWindow } from '../../design';
import { useArtifact } from '../../lib/artifacts';
import { Glossary, type GlossaryEntry } from '../../design/help/Glossary';
import { accuracy, resultSentence } from './accuracy';
import { Statistics, TIPS } from './AccuracyPanel';
import { ClaimedVsRecomputed, fixtureNotes } from './ClaimedVsRecomputed';
import { ForecastChart } from './ForecastChart';
import { INITIAL, advance, completeState, nextAction, visibility, type ForecastArtifact, type ReplayState } from './model';
import './forecast.css';

const FORECAST_TITLE = 'Can we predict the next stretch?';
/** What the signal is and that it is not live. */
const FORECAST_SOURCE = 'The signal is the heat leaking out of a plasma in a saved simulation (stella), not live.';
/** Shown instead of the result while a replay is under way, so it never gives away values still hidden. */
export const REPLAYING = 'For each stretch: first the guess, then what really happened.';

/** What the step button does next, shown beside it. */
export const STEP_HELP = {
  predict: 'Shows the guess for the next stretch.',
  reveal: 'Shows what really happened.',
  update: 'Scores this stretch and moves on.',
  done: 'Starts again from the first stretch.',
} as const;

/** The words this view uses, in plain language. */
const forecastGlossary = (a: ForecastArtifact): readonly GlossaryEntry[] => [
  { term: 'Heat flux', meaning: 'How much heat leaks out of the plasma. Shown in the simulation’s own units, as is time: not watts or seconds.' },
  { term: 'Stretch (window)', meaning: `${a.windowWidth} units of simulation time. Each point is the average heat flux over one stretch.` },
  { term: 'Same as last', meaning: 'A guess that the next stretch will equal the one before it. Also called persistence.' },
  { term: 'Same as start', meaning: `A guess that every stretch will equal the one just before the test (${formatWindow(a.initWindow)}). Also called frozen.` },
  { term: 'MAE', meaning: 'Mean absolute error: the average size of the miss, in heat-flux units.' },
  { term: 'MAPE', meaning: TIPS.mape },
  { term: '95% CI', meaning: TIPS.ci },
  { term: 'p (paired t-test)', meaning: TIPS.ttest },
  { term: 'Wobble', meaning: TIPS.variability },
  { term: 'PRD', meaning: 'The project’s requirements document. Its printed numbers are checked here.' },
  { term: 'Mismatch', meaning: 'The document’s printed number was not reproduced. The known cause is under Details.' },
];

export function ForecastView() {
  const state = useArtifact<ForecastArtifact>('forecast');
  if (state.status === 'loading') return <Panel title="Loading forecast…" />;
  if (state.status === 'error') {
    return (
      <Panel title="Forecast unavailable">
        <Callout tone="warn" title={`${state.file} failed to load`}>{state.message}</Callout>
      </Panel>
    );
  }
  return <Replay artifact={state.data} />;
}

function Replay({ artifact }: { artifact: ForecastArtifact }) {
  const windows = artifact.steps.length;
  const complete = useMemo(() => completeState(windows), [windows]);
  // null until the first Play or step: the view opens on every window.
  const [replay, setReplay] = useState<ReplayState | null>(null);
  const active = useViewActive();
  const [playing, setPlaying] = useState(false);
  const helpId = useId();
  const state = replay ?? complete;
  const action = nextAction(state, windows);
  const done = action === 'done';
  const overall = useMemo(() => accuracy(artifact.steps, complete), [artifact, complete]);

  useEffect(() => {
    if (!active || !playing || done) return;
    // Let the guess stand on its own before revealing what happened.
    const delay = action === 'reveal' ? 420 : action === 'update' ? 280 : 100;
    const timer = window.setTimeout(() => {
      const next = advance(state, windows);
      setReplay(next);
      if (nextAction(next, windows) === 'done') setPlaying(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [active, action, done, playing, state, windows]);

  const step = () => setReplay(advance(done ? INITIAL : state, windows));
  const togglePlayback = () => {
    if (!playing && done) step();
    setPlaying(!playing);
  };

  if (!overall) {
    return (
      <Panel title={FORECAST_TITLE}>
        <p>No saved windows</p>
        <ClaimedVsRecomputed artifact={artifact} />
      </Panel>
    );
  }
  const revealed = artifact.steps.filter((_, i) => visibility(state, i).observed).length;
  const notes = fixtureNotes(artifact);
  return (
    <Panel title={FORECAST_TITLE} subtitle={<span className="fc-result">{done ? resultSentence(overall) : REPLAYING}</span>}>
      <p className="fc-muted">{FORECAST_SOURCE}</p>
      <div className="fc-tools">
        <button type="button" className="fc-btn fc-btn--primary" onClick={togglePlayback}>
          {playing ? 'Pause' : done && replay ? 'Play again' : 'Play'}
        </button>
        <span role="status" className="fc-progress">{revealed} of {windows} tests shown</span>
      </div>
      <ForecastChart artifact={artifact} state={state} />
      <ClaimedVsRecomputed artifact={artifact} />
      <Statistics artifact={artifact} state={state} />
      <details className="fc-fold" data-testid="details">
        <summary>Details</summary>
        <div className="fc-fold__body">
          <div className="fc-step">
            <button type="button" className="fc-btn" disabled={playing} onClick={step} aria-describedby={helpId}>Next step</button>
            <span id={helpId} className="fc-muted">{STEP_HELP[action]}</span>
          </div>
          {notes.length > 0 && (
            <>
              <h3>Why claimed and recomputed can differ</h3>
              {notes.map((note) => <p key={note} className="fc-muted fc-note">{note}</p>)}
            </>
          )}
        </div>
      </details>
      <Glossary entries={forecastGlossary(artifact)} summary="Words used" />
    </Panel>
  );
}
