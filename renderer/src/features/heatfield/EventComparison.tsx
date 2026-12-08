// Version 14 (D-056): the event comparison. Two runs of the TS port of event.py, computed in the browser on request (not
// replayed): every coil off, and the reference loop. The build's event report (artifacts/heatfield.json) is shown beside
// it, compared at its printed precision; a difference is displayed, never hidden.
import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusPill, formatNumber, type ThemeName } from '../../design';
import { PlotlyChart } from './PlotlyChart';
import { comparisonRows, comparisonSpec, computeComparison, type ComparisonRow, type ComparisonRuns } from './eventRuns';
import { eventGrid, type EventInputs } from './event';
import type { EventReport } from './types';

export const COMPUTED_WORDS = 'computed in your browser from the model';

export function ComparisonTable({ rows }: { rows: ComparisonRow[] }) {
  return (
    <div className="hf-table-wrap" role="region" aria-label="Event comparison: build vs browser" tabIndex={0}>
      <table className="hf-table lab-num">
        <thead>
          <tr>
            <th scope="col">Quantity</th>
            <th scope="col">Build (event report): build result · not this run</th>
            <th scope="col">This browser (model)</th>
            <th scope="col">At printed precision</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const match = r.build === r.browser;
            return (
              <tr key={r.id} data-testid={'comparison-' + r.id} data-outcome={match ? 'match' : 'mismatch'}>
                <th scope="row">{r.quantity}</th>
                <td>{r.build}</td>
                <td>{r.browser}</td>
                <td>{match ? 'match' : `mismatch: browser ${r.browser} vs build ${r.build}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface Props {
  event: EventReport;
  inputs: EventInputs;
  theme: ThemeName;
}

export function EventComparison({ event, inputs, theme }: Props) {
  const p = inputs.p;
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [runs, setRuns] = useState<ComparisonRuns | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const g = eventGrid(p);

  const start = () => {
    clearTimeout(timer.current);
    setRuns(null);
    setPhase('running');
    // Yield once so "Computing…" is shown; both runs take a fraction of a second.
    timer.current = setTimeout(() => {
      setRuns(computeComparison(inputs));
      setPhase('done');
    }, 0);
  };

  const spec = useMemo(() => runs && comparisonSpec(runs, p, theme), [runs, p, theme]);
  const rows = useMemo(() => runs && comparisonRows(event, inputs, runs), [runs, event, inputs]);
  const mismatches = rows?.filter((r) => r.build !== r.browser).length ?? 0;

  return (
    <section className="hf-details hf-details--note" aria-labelledby="event-comparison-title" data-testid="event-comparison">
      <h3 id="event-comparison-title">
        Edge tiles: coils off vs the loop <StatusPill status="model">Model · {COMPUTED_WORDS}</StatusPill>
      </h3>
      <p>
        The predicted W7-X scenario (never measured as an event) from the window start, t₀ = {formatNumber(g.t0, 1)} s in the pulse
        (I<sub>tor</sub> = {formatNumber(p.currentWindowStart, 0)} kA), to {formatNumber(g.t0 + g.nEnd * g.dt, 0)} s: once with every control
        coil off, once with the loop. The loop runs from the pulse start, so it sets I<sub>cc</sub> before t₀, in the limited phase the
        model does not cover. Both runs are {COMPUTED_WORDS} (not replayed); the build's event report is shown beside them.
      </p>
      <button type="button" className="hf-btn" onClick={start} disabled={phase === 'running'}>
        {phase === 'done' ? 'Compute again' : 'Compute the comparison'}
      </button>
      <output aria-live="polite" data-testid="event-comparison-status">
        {phase === 'idle' && ` Not computed yet (two runs of ${formatNumber(g.nEnd + 1, 0)} steps of ${formatNumber(g.dt, 1)} s).`}
        {phase === 'running' && ' Computing…'}
        {phase === 'done' && ` Done: ${mismatches === 0 ? 'every build number matched at its printed precision' : `${mismatches} mismatch${mismatches > 1 ? 'es' : ''} with the build (shown below)`}.`}
      </output>
      {spec && rows && (
        <>
          <PlotlyChart data={spec.data} layout={spec.layout} ariaLabel={spec.ariaLabel} summary={spec.summary} />
          <ComparisonTable rows={rows} />
        </>
      )}
    </section>
  );
}
