import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PlotTrace } from './chart';
import { accuracy, resultSentence } from './accuracy';
import { TIPS } from './AccuracyPanel';
import { ForecastView, REPLAYING, STEP_HELP } from './ForecastView';
import { completeState, type ForecastArtifact } from './model';

const plotly = vi.hoisted(() => ({
  react: vi.fn(async (_element: HTMLElement, _data: PlotTrace[]) => undefined),
  purge: vi.fn(),
}));
vi.mock('plotly.js-dist-min', () => ({ default: plotly }));

const artifact: ForecastArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/forecast.json'), 'utf8'));
// The main chart is the first plot on the page (the Statistics fold adds more once opened).
const trace = (i: number) => plotly.react.mock.calls.filter(c => c[0] === screen.queryAllByTestId('forecast-plot')[0]).at(-1)?.[1][i];
// One value per drawn window: the marked (centre) point of each flat window segment (D-063).
const values = (i: number) => {
  const t = trace(i);
  if (!t) return undefined;
  const size = (t.marker as { size: number[] }).size;
  return (t.y as (number | null)[]).filter((v, k) => v !== null && size[k]! > 0);
};
const button = (name: string) => screen.getByRole('button', { name });

function serve(body: unknown = artifact, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

beforeEach(() => {
  serve();
  plotly.react.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('F4 F7 D-066 opens on every saved window with the question, the result and one Play button', async () => {
  render(<ForecastView />);
  expect(await screen.findByRole('heading', { level: 2, name: 'Can we predict the next stretch?' })).toBeVisible();
  expect(screen.getByText(resultSentence(accuracy(artifact.steps, completeState(artifact.steps.length))!))).toBeVisible();
  expect(screen.getByText(/saved simulation \(stella\), not live/)).toBeVisible();
  expect(button('Play')).toBeEnabled();
  expect(screen.getByRole('status')).toHaveTextContent('8 of 8 tests shown');
  await waitFor(() => expect(values(0)).toEqual(artifact.steps.map(step => step.persistence)));
  expect(values(1)).toEqual(artifact.steps.map(step => step.observed));
  expect([trace(0)?.name, trace(1)?.name]).toEqual(['Predicted', 'Actual']);
  expect(trace(1)?.line).toMatchObject({ shape: 'linear', dash: 'solid' }); // V4: never smoothed between window means
  // V10 (D-063): no Plotly toolbar, so no extra tab stops.
  expect((plotly.react.mock.calls.at(-1) as unknown[] | undefined)?.[3]).toMatchObject({ displayModeBar: false });
  // The step button is only inside the closed Details fold; the metric switch is gone.
  const details = screen.getByTestId('details');
  expect(details).not.toHaveAttribute('open');
  expect(within(details).getByText('Next step')).not.toBeVisible();
  expect(screen.queryByRole('button', { name: /Percentage error|Heat flux/ })).toBeNull();
  // The words are explained in a closed fold.
  const glossary = screen.getByTestId('glossary');
  expect(glossary).not.toHaveAttribute('open');
  expect(within(glossary).getByText('Words used')).toBeVisible();
  for (const term of ['Same as last', 'Same as start', 'MAE', 'MAPE', '95% CI', 'p (paired t-test)', 'PRD', 'Mismatch']) expect(within(glossary).getByText(term)).toBeInTheDocument();
  expect(within(glossary).getByText('Same as start').nextSibling).toHaveTextContent('(1450–1500)');
});

test('F5 D-066 one closed Statistics fold scores both guesses; its charts mount only when it opens', async () => {
  const user = userEvent.setup();
  render(<ForecastView />);
  const fold = await screen.findByTestId('statistics');
  expect(fold).not.toHaveAttribute('open');
  // Plotly cannot size a chart in a closed fold, so only the main chart exists yet.
  expect(screen.getAllByTestId('forecast-plot')).toHaveLength(1);
  await user.click(within(fold).getByText('Statistics'));
  await waitFor(() => expect(within(fold).getAllByTestId('forecast-plot')).toHaveLength(2));
  expect(within(fold).getByText(/Computed here from the saved averages, 8 of 8 tests/)).toBeVisible();
  expect(within(fold).getByText('Same as last: MAPE')).toHaveAttribute('title', TIPS.mape);
  expect(within(fold).getByText('Difference')).toHaveAttribute('title', TIPS.ttest);
  expect(fold).toHaveTextContent(/not statistically significant/);
  const errorPlot = within(fold).getAllByTestId('forecast-plot')[0];
  await waitFor(() => expect(plotly.react.mock.calls.filter(c => c[0] === errorPlot).at(-1)?.[1][0]!.y).toEqual(
    artifact.steps.map(step => (100 * Math.abs(step.persistence - step.observed)) / step.observed)));
});

test('F5 the PRD scores are visible claimed vs recomputed, flagged as mismatches; their shared note appears once, in Details', async () => {
  render(<ForecastView />);
  const panel = await screen.findByRole('region', { name: 'Claimed vs recomputed' });
  const expected = [['Same as last', '0.0444', '0.0440'], ['Same as start', '0.0423', '0.0418']] as const;
  for (const [guess, claimed, computed] of expected) {
    const row = within(panel).getByRole('group', { name: new RegExp('^' + guess) });
    expect(row).toHaveAttribute('data-outcome', 'mismatch');
    expect(within(row).getByTestId('claimed')).toHaveTextContent(claimed);
    expect(within(row).getByTestId('computed')).toHaveTextContent(computed);
    expect(within(row).getByText('Mismatch')).toBeVisible();
  }
  const note = artifact.fixtures[0]!.note!;
  expect(panel).not.toHaveTextContent(note.slice(0, 60));
  expect(screen.getAllByText(note)).toHaveLength(1);
  expect(screen.getByTestId('details')).toContainElement(screen.getByText(note));
});

test('F4 the step button in Details reveals one observation at a time and says what comes next', async () => {
  const user = userEvent.setup();
  render(<ForecastView />);
  await user.click(await screen.findByText('Details'));
  const next = button('Next step');
  expect(next).toHaveAccessibleDescription(STEP_HELP.done);
  await user.click(next);
  expect(next).toHaveAccessibleDescription(STEP_HELP.reveal);
  await waitFor(() => expect(values(0)).toEqual([artifact.steps[0]!.persistence]));
  expect(values(1)).toEqual([]);
  // The result, which needs every window, is not given away during a replay.
  expect(screen.getByText(REPLAYING)).toBeVisible();
  expect(screen.queryByText(/pick a winner/)).toBeNull();
  await user.click(next);
  await waitFor(() => expect(values(1)).toEqual([artifact.steps[0]!.observed]));
  expect(next).toHaveAccessibleDescription(STEP_HELP.update);
  await user.click(next);
  expect(next).toHaveAccessibleDescription(STEP_HELP.predict);
  expect(screen.getByRole('status')).toHaveTextContent('1 of 8 tests shown');
});

test('F4 Play plots every guess before its actual value at distinct times, can pause and resume, and ends as Play again', async () => {
  render(<ForecastView />);
  await waitFor(() => expect(values(1)).toHaveLength(artifact.steps.length));
  vi.useFakeTimers();
  const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  button('Play').focus();
  fireEvent.click(button('Play'));
  await tick(0);
  expect(values(0)).toHaveLength(1);
  expect(values(1)).toHaveLength(0);
  expect(screen.getByText('Next step')).toBeDisabled();
  await tick(200);
  expect(values(1)).toHaveLength(0);
  fireEvent.click(button('Pause'));
  await tick(1000);
  expect(values(1)).toHaveLength(0);
  expect(screen.getByText('Next step')).toBeEnabled();
  fireEvent.click(button('Play'));

  for (const [i, step] of artifact.steps.entries()) {
    expect(values(0)).toHaveLength(i + 1);
    expect(values(1)).toHaveLength(i);
    await tick(420);
    expect(values(1)).toHaveLength(i + 1);
    expect(values(1)?.at(-1)).toBe(step.observed);
    await tick(280);
    await tick(100);
  }
  expect(values(0)).toEqual(artifact.steps.map(step => step.persistence));
  expect(screen.getByText(/pick a winner/)).toBeVisible();
  expect(button('Play again')).toHaveFocus();
  fireEvent.click(button('Play again'));
  await tick(0);
  expect(values(0)).toHaveLength(1);
});

test('an empty artifact shows a short empty state', async () => {
  serve({ ...artifact, steps: [] });
  render(<ForecastView />);
  expect(await screen.findByText('No saved windows')).toBeInTheDocument();
  expect(screen.queryByRole('figure')).toBeNull();
  expect(screen.getByRole('region', { name: 'Claimed vs recomputed' })).toBeVisible();
});

test.each([
  [{ error: 'gone' }, 404, 'HTTP 404'],
  [{ ...artifact, schemaVersion: 3 }, 200, 'unexpected schemaVersion'],
])('unavailable artifacts show an error naming the file', async (body, status, message) => {
  serve(body, status);
  render(<ForecastView />);
  expect(await screen.findByRole('note', { name: /artifacts\/forecast\.json failed to load/ })).toHaveTextContent(message);
});
