// Plotly adapter for Plasma simulations: a role="img" chart with an aria-label and a text summary for screen readers
// (visible only if the chart cannot be drawn), without Plotly's toolbar (V10, D-063): its eight buttons were tab stops between the replay
// controls and the rest of the page. jsdom has no WebGL/canvas: tests mock 'plotly.js-dist-min'.
import { useEffect, useId, useRef, useState } from 'react';
import { Callout, plotConfig, type PlotLayout } from '../../design';

export type PlotTrace = Record<string, unknown>;

interface PlotlyApi {
  react: (el: HTMLElement, data: PlotTrace[], layout: unknown, config: unknown) => Promise<unknown> | unknown;
  purge?: (el: HTMLElement) => void;
}

let plotlyPromise: Promise<PlotlyApi> | null = null;
function loadPlotly(): Promise<PlotlyApi> {
  // @ts-ignore — plotly.js-dist-min ships no type declarations.
  plotlyPromise ??= import('plotly.js-dist-min').then((mod: { default?: unknown }) => (mod.default ?? mod) as PlotlyApi);
  const p = plotlyPromise;
  p.catch(() => {
    plotlyPromise = null;
  });
  return p;
}

/** The design system's chart config with the toolbar hidden (hover still works; the summary carries the numbers). */
export const chartConfig = () => ({ ...plotConfig(), displayModeBar: false });

export interface PlotlyChartProps {
  data: PlotTrace[];
  layout: PlotLayout;
  /** Accessible name of the chart image. */
  ariaLabel: string;
  /** Text equivalent of the chart. */
  summary: string;
}

export function PlotlyChart({ data, layout, ariaLabel, summary }: PlotlyChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  useEffect(() => {
    let cancelled = false;
    loadPlotly()
      .then((Plotly) => {
        if (cancelled || !ref.current) return;
        return Plotly.react(ref.current, data, layout, chartConfig());
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [data, layout]);

  useEffect(() => {
    const el = ref.current;
    return () => {
      if (el) loadPlotly().then((P) => P.purge?.(el), () => undefined);
    };
  }, []);

  return (
    <figure className="lg-figure">
      <div ref={ref} className="lg-chart" role="img" aria-label={ariaLabel} aria-describedby={`${id}-summary`} />
      <figcaption id={`${id}-summary`} className={error ? 'lg-figure__summary' : 'lab-visually-hidden'}>
        {summary}
      </figcaption>
      {error && (
        <Callout tone="warn" title="Chart could not be drawn">
          {error} The text above carries the latest numbers.
        </Callout>
      )}
    </figure>
  );
}
