// Replay player for saved evidence (archived stella/GENE traces or a saved GX rehearsal run).
// Never styled as live: the page carries a Replay or Rehearsal pill.
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useViewActive } from '../../lib/viewActive';
import { formatNumber, useResolvedTheme } from '../../design';
import { PlotlyChart } from './PlotlyChart';
import { playFigure } from './chart';
import type { PlaySeries } from './model';

const STEPS = 60;
const TICK_MS = 500;

function prefersReducedMotion(): boolean {
  return typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface PlaybackProps {
  kind: 'replay' | 'rehearsal';
  /** What is playing, for screen readers ("archived stella/GENE evidence", "saved GX rehearsal run …"). */
  label: string;
  series: PlaySeries[];
  autoPlay?: boolean;
  children?: ReactNode;
}

export function Playback({ kind, label, series, autoPlay, children }: PlaybackProps) {
  const theme = useResolvedTheme();
  const id = useId();
  const tEnd = Math.max(0, ...series.map((s) => s.t[s.t.length - 1] ?? 0));
  const startPlaying = autoPlay ?? !prefersReducedMotion();
  const [cursor, setCursor] = useState(startPlaying ? 0 : tEnd);
  const [playing, setPlaying] = useState(startPlaying);
  // A visited view stays mounted while hidden (D-049): the replay clock holds while its tab is not shown.
  const active = useViewActive();

  useEffect(() => {
    if (!playing || !active) return;
    const h = setInterval(() => {
      setCursor((c) => {
        const next = Math.min(tEnd, c + tEnd / STEPS);
        if (next >= tEnd) setPlaying(false);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(h);
  }, [playing, active, tEnd]);

  const fig = useMemo(() => playFigure(series, cursor, theme), [series, cursor, theme]);
  const atEnd = cursor >= tEnd;

  return (
    <div className="lg-play" data-kind={kind}>
      <p className="lab-visually-hidden" data-testid="playback-label">
        Playing: {label}
      </p>
      <PlotlyChart
        data={fig.data}
        layout={fig.layout}
        ariaLabel={`Replay chart (${kind === 'rehearsal' ? 'saved rehearsal' : 'archived evidence'}, not live): ion heat flux versus time up to the replay clock`}
        summary={fig.summary}
      />
      <div className="lg-play__controls">
        <button
          type="button"
          className="lg-btn"
          onClick={() => {
            if (atEnd) setCursor(0);
            setPlaying((p) => (atEnd ? true : !p));
          }}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <label className="lg-scrub" htmlFor={`${id}-scrub`}>
          <span>Time</span>
          <input
            id={`${id}-scrub`}
            type="range"
            min={0}
            max={tEnd}
            step={tEnd / STEPS || 1}
            value={cursor}
            onChange={(e) => {
              setPlaying(false);
              setCursor(Number(e.target.value));
            }}
            aria-valuetext={`t = ${formatNumber(cursor, 0)} of ${formatNumber(tEnd, 0)}`}
          />
        </label>
        <button
          type="button"
          className="lg-btn"
          disabled={atEnd}
          onClick={() => {
            setPlaying(false);
            setCursor(tEnd);
          }}
        >
          Show all
        </button>
      </div>
      {children}
    </div>
  );
}
