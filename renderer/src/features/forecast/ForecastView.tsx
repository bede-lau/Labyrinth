import { useEffect, useState } from 'react';
import { useViewActive } from '../../lib/viewActive';
import { Callout, Panel, formatWindow } from '../../design';
import { useArtifact } from '../../lib/artifacts';
import { Glossary, type GlossaryEntry } from '../../design/help/Glossary';
import { AccuracyPanel, TIPS } from './AccuracyPanel';
import { ForecastChart } from './ForecastChart';
import { INITIAL, advance, nextAction, type ForecastArtifact, type ReplayState } from './model';
import './forecast.css';

/** V2 (D-063): what the view is for, in one line. */
export const FORECAST_INTRO =
  'Can the next stretch of heat flux be predicted from the last one? Each step predicts a 50-unit window of the saved stella simulation, then reveals what it really was.';

/** V7 (D-063): what each step button does, on hover. */
export const STEP_TIPS = {
  predict: 'Show both forecasts for the next window; its real value stays hidden.',
  reveal: 'Show the real (saved) value for this window.',
  update: 'Score this window and move on; persistence now forecasts from it.',
  done: 'Start again from the first window, one step at a time.',
} as const;

/** V2 (D-063): the words this view uses, in plain language. */
export const forecastGlossary = (initWindow: readonly [number, number]): readonly GlossaryEntry[] => [
  { term: 'Persistence', meaning: 'Forecast: the next window will look like the last one.' },
  { term: 'Frozen', meaning: `Forecast: every window will look like the stretch just before the replay (${formatWindow(initWindow)}). Never updated.` },
  { term: 'Window', meaning: 'A 50-unit stretch of simulation time; each point is that stretch’s average heat flux.' },
  { term: 'MAPE', meaning: 'Mean absolute percentage error: how far off a forecast is on average, in percent. Lower is better.' },
  { term: '95% CI', meaning: 'Confidence interval: the range the true average error very likely lies in. Few windows make it wide.' },
  { term: 'p (paired t-test)', meaning: TIPS.ttest },
  { term: 'PRD', meaning: 'The project’s requirements document. Its printed numbers are checked here: claimed beside recomputed.' },
  { term: 'Mismatch', meaning: TIPS.mismatch },
  // D-063 review: the step buttons' hover help, also here for keyboard and touch.
  { term: 'Predict', meaning: STEP_TIPS.predict },
  { term: 'Reveal observed', meaning: STEP_TIPS.reveal },
  { term: 'Update', meaning: STEP_TIPS.update },
  { term: 'Start replay', meaning: STEP_TIPS.done },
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
  const [state, setState] = useState<ReplayState | null>(null);
  const active = useViewActive();
  const [playing, setPlaying] = useState(false);
  const windows = artifact.steps.length;
  const action = state ? nextAction(state, windows) : 'done';

  useEffect(() => {
    if (!active || !playing || !state || action === 'done') return;
    // Let the predicted point stand on its own before revealing the observation.
    const delay = action === 'reveal' ? 420 : action === 'update' ? 280 : 100;
    const timer = window.setTimeout(() => {
      const next = advance(state, windows);
      setState(next);
      if (nextAction(next, windows) === 'done') setPlaying(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [active, action, playing, state, windows]);

  const restart = action === 'done';
  const stepLabel = { predict: 'Predict', reveal: 'Reveal observed', update: 'Update', done: 'Start replay' }[action];
  // V7 (D-063): at the end (and on opening, on every window) the run starts over, and its label says so.
  const runLabel = playing ? 'Pause' : restart ? 'Play from start' : 'Run to end';
  const step = () => setState(current => advance(!current || restart ? INITIAL : current, windows));
  const togglePlayback = () => {
    if (playing) {
      setPlaying(false);
    } else {
      // In percentage-error mode the first point appears after the first Reveal.
      if (restart) step();
      setPlaying(true);
    }
  };

  return (
    <Panel title="Mean heat flux" subtitle={FORECAST_INTRO}>
      {windows === 0 ? <p>No saved windows</p> : (
        <>
          <div className="fc-tools">
            <div className="fc-buttons">
              <button type="button" className="fc-btn fc-btn--primary" onClick={togglePlayback}>
                {runLabel}
              </button>
              <button type="button" className="fc-btn" disabled={playing} onClick={step} title={STEP_TIPS[action]}>{stepLabel}</button>
            </div>
            <span role="status" aria-label="Windows revealed" className="fc-progress">
              {state ? state.index + Number(state.phase === 'revealed') : windows} / {windows}
            </span>
          </div>
          <ForecastChart artifact={artifact} replay={state} />
          <AccuracyPanel artifact={artifact} replay={state} />
          <Glossary entries={forecastGlossary(artifact.initWindow)} />
        </>
      )}
    </Panel>
  );
}
