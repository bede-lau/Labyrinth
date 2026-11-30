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
const values = (i: number) => (trace(i)?.y as (number | null)[] | undefined)?.filter(v => v !== null);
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
  const run = await screen.findByRole('button', { name: 'Run to end' });
  expect(run).toBeEnabled();
  // F5 (D-048): the accuracy statistics say where they come from.
  expect(screen.getByText(/computed here from the archived window means/)).toBeInTheDocument();
  await waitFor(() => expect(values(0)).toEqual(artifact.steps.map(step => step.persistence)));
  expect(values(1)).toEqual(artifact.steps.map(step => step.observed));
  expect(trace(1)?.line).toMatchObject({ shape: 'spline', dash: 'solid' });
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
});

test('F4 manual replay reveals one observation at a time', async () => {
  const user = userEvent.setup();
  render(<ForecastView />);
  await user.click(await screen.findByRole('button', { name: 'Start replay' }));
  await waitFor(() => expect(values(0)).toEqual([artifact.steps[0]!.persistence]));
  expect(values(1)).toEqual([]);
  await user.click(button('Reveal observed'));
  await waitFor(() => expect(values(1)).toEqual([artifact.steps[0]!.observed]));
  await user.click(button('Update'));
  expect(button('Predict')).toBeEnabled();
  expect(screen.queryByRole('button', {name: 'Show all windows'})).toBeNull();
});

test('F4 Run to end plots every prediction before its observation at distinct times, and can pause and resume', async () => {
  render(<ForecastView />);
  await waitFor(() => expect(values(1)).toHaveLength(artifact.steps.length));
  vi.useFakeTimers();
  const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  button('Run to end').focus();
  fireEvent.click(button('Run to end'));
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
  expect(button('Run to end')).toBeEnabled();
  expect(button('Run to end')).toHaveFocus();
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
