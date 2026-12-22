import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PlotTrace } from './chart';
import { ForecastView } from './ForecastView';
import type { ForecastArtifact } from './model';

const plotly = vi.hoisted(() => ({
  react: vi.fn(async (_element: HTMLElement, _data: PlotTrace[]) => undefined),
  purge: vi.fn(),
}));
vi.mock('plotly.js-dist-min', () => ({ default: plotly }));

const artifact: ForecastArtifact = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/forecast.json'), 'utf8'));
// The main chart is the first plot on the page (the accuracy summary below it is a second one).
const trace = (i: number) => plotly.react.mock.calls.filter(c => c[0] === screen.queryAllByTestId('forecast-plot')[0]).at(-1)?.[1][i];
// One value per drawn window: the marked (centre) point of each flat window segment (D-063).
const values = (i: number) => {
  const t = trace(i);
  if (!t) return undefined;
  const size = (t.marker as { size?: number[] } | undefined)?.size; // bars (percentage error) have one value per window
  return (t.y as (number | null)[]).filter((v, k) => v !== null && (!Array.isArray(size) || size[k]! > 0));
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

test('F4 F5 F7 the replay opens on the saved heat flux chart with controls, and the percentage-error view scores both forecasters', async () => {
  const user = userEvent.setup();
  render(<ForecastView />);
  // V7 (D-063): the view opens on every window, so the run button says it starts over.
  const run = await screen.findByRole('button', { name: 'Play from start' });
  expect(run).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Run to end' })).toBeNull();
  // V2 (D-063): one line says what the view is for; a closed glossary explains its words.
  expect(screen.getByText(/Can the next stretch of heat flux be predicted from the last one\?/)).toBeVisible();
  const glossary = screen.getByTestId('glossary');
  expect(glossary).not.toHaveAttribute('open');
  for (const term of ['Persistence', 'Frozen', 'MAPE', '95% CI', 'p (paired t-test)', 'PRD', 'Mismatch']) expect(within(glossary).getByText(term)).toBeInTheDocument();
  expect(screen.getByText('Persistence MAPE')).toHaveAttribute('title', expect.stringMatching(/Mean absolute percentage error/));
  expect(screen.getByText('Difference')).toHaveAttribute('title', 'If the two forecasters were equally good, how often a gap this large would appear by chance. Below 0.05 is the usual threshold.');
  expect(within(glossary).getByText('Frozen').nextSibling).toHaveTextContent('Forecast: every window will look like the stretch just before the replay (1450–1500). Never updated.');
  for (const step of ['Predict', 'Reveal observed', 'Update', 'Start replay']) expect(within(glossary).getByText(step)).toBeInTheDocument(); // keyboard / touch
  // F5 (D-048): the accuracy statistics say where they come from.
  expect(screen.getByText(/computed here from the archived window means/)).toBeInTheDocument();
  await waitFor(() => expect(values(0)).toEqual(artifact.steps.map(step => step.persistence)));
  expect(values(1)).toEqual(artifact.steps.map(step => step.observed));
  expect(trace(1)?.line).toMatchObject({ shape: 'linear', dash: 'solid' }); // V4: never smoothed between window means
  // V10 (D-063): no Plotly toolbar, so no extra tab stops.
  expect((plotly.react.mock.calls.at(-1) as unknown[] | undefined)?.[3]).toMatchObject({ displayModeBar: false });
  const figure = screen.getAllByRole('figure')[0]!;
  expect(figure).toHaveAccessibleDescription(/archived observed window mean/);
  expect(figure.querySelector('figcaption')).toHaveClass('lab-visually-hidden');
  expect(screen.queryByRole('table', { hidden: true })).toBeNull();
  expect(screen.queryByText(/Show the steps table|Method \(from the artifact\)|MAE ·|RMSE ·|Range of errors/)).toBeNull();

  expect(screen.queryByRole('radio', {name: 'Frozen'})).toBeNull();
  expect(screen.getByRole('heading', {name: 'Mean heat flux'})).toBeVisible();
  await user.click(button('Percentage error'));
  await waitFor(() => expect(values(0)).toEqual(artifact.steps.map(step => (100 * Math.abs(step.persistence - step.observed)) / step.observed)));
  expect(screen.getByRole('region', { name: 'Forecast accuracy' })).toHaveTextContent(/statistically significant/);
});

test('F5 the PRD mean absolute errors are shown claimed vs recomputed at printed precision, flagged as mismatches', async () => {
  render(<ForecastView />);
  const panel = await screen.findByRole('group', { name: /PRD mean absolute errors: claimed versus recomputed/ });
  const expected = [['mae-persistence', '0.0444', '0.0440'], ['mae-frozen', '0.0423', '0.0418']] as const;
  for (const [id, claimed, computed] of expected) {
    const fixture = artifact.fixtures.find(x => x.id === id)!;
    const row = within(panel).getByRole('group', { name: new RegExp('^' + fixture.label) });
    expect(row).toHaveAttribute('data-outcome', 'mismatch');
    expect(within(row).getByTestId('claimed')).toHaveTextContent(claimed);
    expect(within(row).getByTestId('computed')).toHaveTextContent(computed);
    expect(row).toHaveTextContent('Mismatch');
  }
  // V2 (D-063): a red Mismatch is said to be a disclosed difference, not an app error.
  expect(within(panel).getByTestId('mismatch-meaning')).toHaveTextContent('“Mismatch”: A disclosed difference: the PRD’s printed number was not reproduced at its precision. Each note gives the known cause.');
  expect(panel).not.toHaveTextContent(/app error/);
});

test('F4 manual replay reveals one observation at a time', async () => {
  const user = userEvent.setup();
  render(<ForecastView />);
  const start = await screen.findByRole('button', { name: 'Start replay' });
  // V7 (D-063): each step says what it does, on hover.
  expect(start).toHaveAttribute('title', 'Start again from the first window, one step at a time.');
  await user.click(start);
  expect(button('Reveal observed')).toHaveAttribute('title', 'Show the real (saved) value for this window.');
  await waitFor(() => expect(values(0)).toEqual([artifact.steps[0]!.persistence]));
  expect(values(1)).toEqual([]);
  await user.click(button('Reveal observed'));
  await waitFor(() => expect(values(1)).toEqual([artifact.steps[0]!.observed]));
  expect(button('Update')).toHaveAttribute('title', expect.stringMatching(/^Score this window and move on/));
  await user.click(button('Update'));
  expect(button('Predict')).toBeEnabled();
  expect(button('Predict')).toHaveAttribute('title', expect.stringMatching(/^Show both forecasts for the next window/));
  expect(screen.queryByRole('button', {name: 'Show all windows'})).toBeNull();
});

test('F4 Run to end plots every prediction before its observation at distinct times, and can pause and resume', async () => {
  render(<ForecastView />);
  await waitFor(() => expect(values(1)).toHaveLength(artifact.steps.length));
  vi.useFakeTimers();
  const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  button('Play from start').focus();
  fireEvent.click(button('Play from start'));
  await tick(0);
  expect(values(0)).toHaveLength(1);
  expect(values(1)).toHaveLength(0);
  expect(button('Reveal observed')).toBeDisabled();
  await tick(200);
  expect(values(1)).toHaveLength(0);
  fireEvent.click(button('Pause'));
  await tick(1000);
  expect(values(1)).toHaveLength(0);
  expect(button('Reveal observed')).toBeEnabled();
  fireEvent.click(button('Run to end'));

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
  // At the end the same button starts over, and says so (V7).
  expect(button('Play from start')).toBeEnabled();
  expect(button('Play from start')).toHaveFocus();
});

test('an empty artifact shows a short empty state', async () => {
  serve({ ...artifact, steps: [] });
  render(<ForecastView />);
  expect(await screen.findByText('No saved windows')).toBeInTheDocument();
  expect(screen.queryByRole('figure')).toBeNull();
});

test.each([
  [{ error: 'gone' }, 404, 'HTTP 404'],
  [{ ...artifact, schemaVersion: 3 }, 200, 'unexpected schemaVersion'],
])('unavailable artifacts show an error naming the file', async (body, status, message) => {
  serve(body, status);
  render(<ForecastView />);
  expect(await screen.findByRole('note', { name: /artifacts\/forecast\.json failed to load/ })).toHaveTextContent(message);
});
