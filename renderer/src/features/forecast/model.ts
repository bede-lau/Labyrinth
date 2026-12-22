// Forecast replay state machine and derived numbers (pure; tested without the DOM).
import { type FixtureCheckData, type Provenance } from '../../design';

export type Window = [number, number];

/** Units as the design system writes them (`_{..}` is a subscript). */
export const FLUX_UNIT = 'Q_{gB,i}';
export const TIME_UNIT = 'a/v_{th,i}';

export interface ForecastStep {
  window: Window;
  observed: number;
  persistence: number;
  frozen: number;
  absErrPersistence: number;
  absErrFrozen: number;
}

/**
 * D-026 statistics of e_k = forecast_k − observed_k (predicted minus actual) over n windows. TS mirror of
 * contracts/forecast.schema.json#/$defs/errorStat: with n = 0 every value is null.
 */
export interface ErrorStat {
  n: number;
  /** Mean of e_k² (Q_gB,i²). */
  mse: number | null;
  /** √MSE (Q_gB,i). */
  rmse: number | null;
  /** "Range of MSE": [min, max] of the per-window squared errors e_k² (Q_gB,i²). */
  squaredErrorRange: Window | null;
  /** "Range of errors": [min, max] of the signed e_k (Q_gB,i). */
  errorRange: Window | null;
}

export interface ErrorStats {
  definition: string;
  persistence: ErrorStat;
  frozen: ErrorStat;
}

/** TS mirror of contracts/forecast.schema.json. */
export interface ForecastArtifact {
  schemaVersion: 1;
  traceId: string;
  initWindow: Window;
  windowWidth: number;
  method: string;
  steps: ForecastStep[];
  mae: { persistence: number; frozen: number };
  errorStats: ErrorStats;
  fixtures: FixtureCheckData[];
  provenance: Provenance;
}

/** The two forecasters; the chart draws the selected one as its Predicted line (D-026). */
export const FORECASTERS = ['persistence', 'frozen'] as const;
export type Forecaster = (typeof FORECASTERS)[number];
export const FORECASTER_LABEL: Record<Forecaster, string> = { persistence: 'Persistence', frozen: 'Frozen' };

/**
 * `index` = the step being worked on; `phase` = what has been shown for it.
 *   ready     -> nothing for this step yet (next: Predict)
 *   predicted -> both forecasts shown, observed hidden (next: Reveal)
 *   revealed  -> observed + absolute errors shown (next: Update, which scores the step and moves on)
 * `index === steps.length` means the replay is complete.
 */
export type Phase = 'ready' | 'predicted' | 'revealed';
export interface ReplayState {
  index: number;
  phase: Phase;
}

export const INITIAL: ReplayState = { index: 0, phase: 'ready' };

/**
 * The state with every window predicted, revealed and scored: what the step button reaches at the end, and what
 * the overview (every saved window, before or after a step-through replay) shows.
 */
export function completeState(nSteps: number): ReplayState {
  return { index: Math.max(0, nSteps), phase: 'ready' };
}

export function advance(s: ReplayState, nSteps: number): ReplayState {
  if (s.index >= nSteps) return s;
  if (s.phase === 'ready') return { index: s.index, phase: 'predicted' };
  if (s.phase === 'predicted') return { index: s.index, phase: 'revealed' };
  return { index: s.index + 1, phase: 'ready' };
}

export type NextAction = 'predict' | 'reveal' | 'update' | 'done';
export function nextAction(s: ReplayState, nSteps: number): NextAction {
  if (s.index >= nSteps) return 'done';
  return s.phase === 'ready' ? 'predict' : s.phase === 'predicted' ? 'reveal' : 'update';
}

export interface StepVisibility {
  forecasts: boolean;
  observed: boolean;
}
export function visibility(s: ReplayState, i: number): StepVisibility {
  if (i < s.index) return { forecasts: true, observed: true };
  if (i > s.index) return { forecasts: false, observed: false };
  return { forecasts: s.phase !== 'ready', observed: s.phase === 'revealed' };
}

/* ---- D-026: predicted vs actual -------------------------------------------------------------------- */

/* ---- printing the statistics ------------------------------------------------------------------------ */


/* ---- comparing with errorStats ---------------------------------------------------------------------- */

/** One window's value as the chart draws it. */
export interface PlottedWindow {
  window: Window;
  value: number;
}

/**
 * What the chart may draw in replay state `s` (F7): Predicted = forecaster `f`'s forecast of every window
 * already predicted, Actual = the archived observed mean of every window already revealed. A window that
 * is not yet predicted or revealed is absent: hidden values are never handed to the chart at all.
 */
export function plottedWindows(
  steps: readonly ForecastStep[],
  s: ReplayState,
  f: Forecaster,
): { predicted: PlottedWindow[]; actual: PlottedWindow[] } {
  const predicted: PlottedWindow[] = [];
  const actual: PlottedWindow[] = [];
  steps.forEach((st, i) => {
    const v = visibility(s, i);
    if (v.forecasts) predicted.push({ window: st.window, value: st[f] });
    if (v.observed) actual.push({ window: st.window, value: st.observed });
  });
  return { predicted, actual };
}

