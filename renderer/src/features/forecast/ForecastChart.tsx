import { useMemo } from 'react';
import { useResolvedTheme } from '../../design';
import { forecastChartSpec } from './chart';
import type { ForecastArtifact, ReplayState } from './model';
import { PlotlyChart } from './PlotlyChart';

/** The main chart: the "same as last" guess beside the actual heat flux, for the windows shown so far. */
export function ForecastChart({ artifact, state }: { artifact: ForecastArtifact; state: ReplayState }) {
  const theme = useResolvedTheme();
  // Memoised so Plotly redraws only when what it shows changes.
  const spec = useMemo(() => forecastChartSpec(artifact, state, theme), [artifact, state, theme]);
  return <PlotlyChart data={spec.data} layout={spec.layout} label={spec.label} caption={spec.caption} />;
}
