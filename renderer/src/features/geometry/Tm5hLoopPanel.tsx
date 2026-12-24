// D-061: "Loop on vs off over time": the hottest middle tile (W7-X's TM5h) with the control loop off, with it on from the
// start, and in this run, computed in the browser with the live layer's own functions; and the scenario's numbers, which the
// view's texts print and the protected tests recompute.
import { useEffect, useId, useMemo, useState } from 'react';
import { useResolvedTheme } from '../../design';
import type { HeatfieldArtifact } from '../heatfield/types';
import { ECRH_HEATING_MW, meanPowerModel } from './heatedEdge';
import { TM5H_EMC3_PEAK_RANGE_MW_M2 } from './middleTarget';
import { PlotlyChart } from './PlotlyChart';
import { tm5hChartSpec, tm5hChartSummary } from './tm5hChart';
import { SHARES_TRIM, SHARES_TRIM_CC, gaoRstd, tm5hOnsetMW, tm5hRun, tm5hSteady, type Tm5hSample } from './tm5hLoop';
import type { Tm5hLoopSim } from './tm5hLoopSim';

/**
 * D-061's numbers as the view states them (whole °C, onsets to 0.01 MW, crossing to whole s): claimed here and recomputed
 * by tm5hLoop.test.ts (G14), which fails if they differ at this precision. Computed 2026-12-18: settled 740.59 / 575.73 °C
 * at 3.6 MW, f 0.3; the 2.5–3.5 MW/m² reading 622.16–859.03 (trim) and 484.78–666.69 °C (trim + cc; D-061 printed 513 for
 * the lower end, a slip: the formula gives 485); onsets 3.141 / 4.090 MW; a step from 30 °C crosses 650 °C at 123.58 s.
 */
export const TM5H_ECRH_C = {
  settled: { off: 741, on: 576 },
  band: { off: [622, 859], on: [485, 667] },
  onsetMW: { trim: 3.14, cc: 4.09 },
  crossS: 124,
} as const;

/**
 * The divertor the model's own error field sends the most power to at the scenario's mean power, every AC coil off, f =
 * fRad, with trim coils only and with full correction (the main tiles use it; the TM5h layer uses the measured
 * shares instead).
 */
export function modelHottestDivertor(art: HeatfieldArtifact): { trim: number; full: number } {
  const m = meanPowerModel(art, 'ecrh');
  const off = art.diverters.items.map(() => 0);
  const f = m.params.fRad;
  const at = (c: 'trim' | 'full') => {
    const s = m.edge(0, off, f, c).shares;
    let k = 0;
    for (let i = 1; i < s.length; i++) if (s[i]! > s[k]!) k = i;
    return k;
  };
  return { trim: at('trim'), full: at('full') };
}

/** The scenario's numbers, computed from the measured shares (memoised: pure functions of constants and parameters). */
export function ecrhNumbers(Tcool: number, fRad: number, meanMW: number = ECRH_HEATING_MW) {
  const pSol = meanMW * (1 - fRad);
  const hot = (shares: ArrayLike<number>, peak?: number) => Math.max(...tm5hSteady(pSol, shares, Tcool, peak));
  const band = (shares: ArrayLike<number>) => TM5H_EMC3_PEAK_RANGE_MW_M2.map((pk) => hot(shares, pk)) as [number, number];
  return {
    settled: { off: hot(SHARES_TRIM), on: hot(SHARES_TRIM_CC) },
    band: { off: band(SHARES_TRIM), on: band(SHARES_TRIM_CC) },
    onsetMW: { trim: tm5hOnsetMW(SHARES_TRIM, fRad, Tcool), cc: tm5hOnsetMW(SHARES_TRIM_CC, fRad, Tcool) },
    rstd: { trim: gaoRstd('20240918.036'), cc: gaoRstd('20240918.051') },
  };
}

/** This run's trace so far, at most once a second of wall time (Plotly redraws the whole chart). */
function useTrace(loop: Tm5hLoopSim): Tm5hSample[] {
  const [trace, setTrace] = useState<Tm5hSample[]>(() => loop.trace.slice());
  useEffect(() => {
    let last = -Infinity;
    return loop.subscribe(() => {
      const wall = performance.now();
      if (wall - last < 1000) return;
      last = wall;
      setTrace(loop.trace.slice());
    });
  }, [loop]);
  return trace;
}

export function Tm5hLoopChart({ loop, art }: { loop: Tm5hLoopSim; art: HeatfieldArtifact }) {
  const theme = useResolvedTheme();
  const summaryId = useId();
  const trace = useTrace(loop);
  const runs = useMemo(() => ({ off: tm5hRun(art, 'ecrh', null), on: tm5hRun(art, 'ecrh', 0) }), [art]);
  const spec = useMemo(() => tm5hChartSpec(runs.off, runs.on, trace, theme), [runs, trace, theme]);
  const summary = useMemo(() => tm5hChartSummary(runs.off, runs.on), [runs]);
  return <div>
    <PlotlyChart data={spec.data} layout={spec.layout} ariaLabel={spec.ariaLabel} describedBy={summaryId} />
    <p className="geo-notes__line" id={summaryId} data-testid="tm5h-chart-summary">{summary}</p>
  </div>;
}
