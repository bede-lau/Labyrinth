// Forecast accuracy in percent, computed here from the archived window means of the revealed windows (never
// from PRD numbers). Small, plain statistics: mean absolute percentage error with a 95% confidence interval,
// bias, a paired t-test between the two forecasters, and the flux's own window-to-window variability.
import { FORECASTERS, FORECASTER_LABEL, visibility, type ForecastStep, type Forecaster, type ReplayState } from './model';

export interface PercentWindow {
  window: [number, number];
  /** 100·|forecast − observed| / observed */
  abs: number;
  /** 100·(forecast − observed) / observed: positive = over-forecast */
  signed: number;
}

export function percentErrors(steps: readonly ForecastStep[], s: ReplayState): Record<Forecaster, PercentWindow[]> {
  const out: Record<Forecaster, PercentWindow[]> = { persistence: [], frozen: [] };
  steps.forEach((st, i) => {
    if (!visibility(s, i).observed) return;
    for (const f of FORECASTERS) {
      const signed = (100 * (st[f] - st.observed)) / st.observed;
      out[f].push({ window: st.window, abs: Math.abs(signed), signed });
    }
  });
  return out;
}

const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const sd = (v: readonly number[]) => {
  const m = mean(v);
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
};

// Regularised incomplete beta I_x(a, b) (continued fraction, Numerical Recipes), for the Student t CDF.
function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const k of c) ser += k / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}
function betacf(a: number, b: number, x: number): number {
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d);
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    for (const aa of [(m * (b - m) * x) / ((a + m2 - 1) * (a + m2)), (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1))]) {
      d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d);
      c = 1 + aa / c; c = Math.abs(c) < 1e-30 ? 1e-30 : c;
      h *= d * c;
    }
    if (Math.abs(d * c - 1) < 1e-12) break;
  }
  return h;
}
function incBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (front * betacf(a, b, x)) / a : 1 - (front * betacf(b, a, 1 - x)) / b;
}

/** Two-sided p-value of a t statistic with `df` degrees of freedom. */
export function tPValue(t: number, df: number): number {
  return incBeta(df / (df + t * t), df / 2, 0.5);
}

/** t such that P(|T| > t) = 1 − level, by bisection. */
export function tCritical(df: number, level = 0.95): number {
  let lo = 0, hi = 100;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (tPValue(mid, df) > 1 - level) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface ForecasterAccuracy {
  /** Mean absolute percentage error (%) */
  mape: number;
  /** 95% confidence interval of the MAPE (%), null with fewer than 2 windows */
  ci: [number, number] | null;
  /** Mean signed error (%) and its two-sided p-value against zero */
  bias: number;
  biasP: number | null;
}

export interface Accuracy {
  n: number;
  forecasters: Record<Forecaster, ForecasterAccuracy>;
  /** Paired test of |%| errors, persistence − frozen */
  paired: { diff: number; p: number | null };
  /** Coefficient of variation of the observed window means (%): the flux's own window-to-window wiggle */
  variability: number | null;
}

export function accuracy(steps: readonly ForecastStep[], s: ReplayState): Accuracy | null {
  const pct = percentErrors(steps, s);
  const n = pct.persistence.length;
  if (n === 0) return null;
  const stat = (f: Forecaster): ForecasterAccuracy => {
    const abs = pct[f].map((w) => w.abs);
    const signed = pct[f].map((w) => w.signed);
    const mape = mean(abs);
    if (n < 2) return { mape, ci: null, bias: mean(signed), biasP: null };
    const half = (tCritical(n - 1) * sd(abs)) / Math.sqrt(n);
    const sdSigned = sd(signed);
    const biasP = sdSigned > 0 ? tPValue(mean(signed) / (sdSigned / Math.sqrt(n)), n - 1) : null;
    return { mape, ci: [Math.max(0, mape - half), mape + half], bias: mean(signed), biasP };
  };
  const d = pct.persistence.map((w, k) => w.abs - pct.frozen[k]!.abs);
  const sdD = n > 1 ? sd(d) : 0;
  const observed = steps.filter((_, i) => visibility(s, i).observed).map((st) => st.observed);
  return {
    n,
    forecasters: { persistence: stat('persistence'), frozen: stat('frozen') },
    paired: { diff: mean(d), p: n > 1 && sdD > 0 ? tPValue(mean(d) / (sdD / Math.sqrt(n)), n - 1) : null },
    variability: n > 1 ? (100 * sd(observed)) / mean(observed) : null,
  };
}

const pct = (v: number) => v.toFixed(2) + '%';
const pText = (p: number) => (p < 0.001 ? 'p < 0.001' : 'p = ' + p.toFixed(2));
const about = (v: number) => (v < 0.1 ? 'under 0.1%' : `about ${v.toFixed(v < 1 ? 1 : 0)}%`);
const SIGNIFICANT = 0.05;

/** How the misses compare with the signal's own window-to-window variability; null with fewer than 2 windows. */
export function againstWobble(a: Accuracy): 'within' | 'larger' | 'one-larger' | null {
  if (a.variability === null) return null;
  const misses = FORECASTERS.map((f) => a.forecasters[f].mape);
  if (Math.max(...misses) <= a.variability) return 'within';
  return Math.min(...misses) > a.variability ? 'larger' : 'one-larger';
}

/** The forecaster that is ahead by more than chance would explain, or null. */
function winner(a: Accuracy): Forecaster | null {
  if (a.paired.p === null || a.paired.p >= SIGNIFICANT) return null;
  return a.paired.diff > 0 ? 'frozen' : 'persistence';
}

/** The result in plain words (D-066). Every claim is read from the statistics the Statistics fold shows. */
export function resultSentence(a: Accuracy): string {
  const { persistence: P, frozen: F } = a.forecasters;
  const [p, f] = [about(P.mape), about(F.mape)];
  const misses =
    p === f
      ? `Two simple guesses both miss by ${p}`
      : `Guessing “same as last” misses by ${p}, “same as start” by ${f}`;
  const wobble = againstWobble(a);
  const compared =
    wobble === 'within' ? ', no more than the signal’s own wobble.'
    : wobble === 'larger' ? ', more than the signal’s own wobble.'
    : wobble === 'one-larger' ? '. The larger miss is more than the signal’s own wobble.'
    : '.';
  const best = winner(a);
  const tests = `${a.n} ${a.n === 1 ? 'test' : 'tests'}`;
  const verdict =
    best ? `“${FORECASTER_LABEL[best]}” did better over these ${tests}.`
    : a.paired.p === null ? `No winner can be named from ${tests}.`
    : `${tests} are too few to pick a winner.`;
  return `${misses}${compared} ${verdict}`;
}

/** What the numbers mean, in plain sentences. */
export function significance(a: Accuracy): string[] {
  const { persistence: P, frozen: F } = a.forecasters;
  const last = `“${FORECASTER_LABEL.persistence}”`;
  const start = `“${FORECASTER_LABEL.frozen}”`;
  const out = [
    `${last} misses by ${pct(P.mape)} on average and ${start} by ${pct(F.mape)}.`,
  ];
  const wobble = againstWobble(a);
  if (a.variability !== null && wobble) {
    out.push(
      `The signal itself varies by ${pct(a.variability)} from window to window, ` +
        { within: 'at least as much as either guess misses.', larger: 'less than either guess misses.', 'one-larger': 'less than the larger miss.' }[wobble],
    );
  }
  if (a.paired.p !== null) {
    out.push(
      `${a.paired.diff > 0 ? start : last} is ahead by ${Math.abs(a.paired.diff).toFixed(2)} percentage points. That is ` +
        (winner(a) ? `statistically significant (${pText(a.paired.p)}).` : `not statistically significant (${pText(a.paired.p)}): it could be chance.`),
    );
  }
  if (P.biasP !== null) {
    out.push(
      P.biasP < SIGNIFICANT
        ? `${last} guesses too ${P.bias > 0 ? 'high' : 'low'} by ${pct(Math.abs(P.bias))} on average (${pText(P.biasP)}).`
        : `${last} shows no clear lean towards high or low guesses (${pText(P.biasP)}).`,
    );
  }
  return out;
}
