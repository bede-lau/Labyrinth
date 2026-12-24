import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FixtureCheckData } from '../../design';
import { backing, resultSentence, spatialBacking, spatialTitle } from './model';
import { planeAngle, planeRange, ringLayout, shortestDelta } from './ring';
import { SpatialReplay } from './SpatialReplay';
import { SpatialView } from './SpatialView';
import { checkSpatial, type SpatialArtifact } from './types';

const recorded = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/spatial.json'), 'utf8')) as SpatialArtifact;
// Preserve coverage of the earlier PRD-reported artifact. The primary fixture uses the recorded evidence.
const artifact: SpatialArtifact = {
  ...recorded,
  timing: { cpuMeanS: 184.69, gpuMeanS: 145.44, speedup: 1.27, speedupRecomputed: 184.69 / 145.44 },
  fixtures: recorded.fixtures.map((f) => {
    if (f.id === 'speedup') return { ...f, computed: 1.269871, basis: 'arithmetic',
      note: '184.69 s / 145.44 s = 1.26987; only the division is redone, both means are PRD-reported.' };
    return { ...f, computed: null, matches: null, basis: undefined };
  }),
  provenance: { ...recorded.provenance, kind: 'prd-reported',
    verification: { outcome: 'blocked', details: 'Saved GENE-X checkpoints and timing logs are not in this repo.' } },
};
function serve(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}
afterEach(() => vi.unstubAllGlobals());

test('S5 ring of 6 toroidal planes coloured by rank, exchange arrows both ways, CPU field-solve node, "Dommaschk geometry, not W7-X"', async () => {
  expect(checkSpatial(artifact)).toBeNull();
  // Layout logic: plane ownership, one rank per half, arrows take the short way round.
  const L = ringLayout(artifact);
  expect(L.nodes.map((n) => `${n.plane}:${n.rank}`)).toEqual(['1:0', '2:0', '3:0', '4:1', '5:1', '6:1']);
  expect(L.nodes.filter((n) => n.rank === 0).every((n) => n.x > L.cx)).toBe(true);
  expect(L.nodes.filter((n) => n.rank === 1).every((n) => n.x < L.cx)).toBe(true);
  expect(shortestDelta(planeAngle(6, 6), planeAngle(1, 6))).toBeCloseTo(Math.PI / 3); // 6 -> 1 wraps clockwise
  expect(shortestDelta(planeAngle(4, 6), planeAngle(3, 6))).toBeCloseTo(-Math.PI / 3);
  expect(L.arrows.map((a) => `${a.fromPlane}->${a.toPlane}:${a.track}`)).toEqual(['3->4:outer', '4->3:inner', '6->1:inner', '1->6:outer']);
  // Sweep flag follows the direction: 3->4 and 6->1 clockwise (1), the reverse anticlockwise (0).
  const sweep = (d: string) => d.split(' ')[4];
  expect(L.arrows.map((a) => sweep(a.d))).toEqual(['1', '0', '1', '0']);
  expect(planeRange([1, 2, 3])).toBe('1–3');

  serve(artifact);
  render(<SpatialView />);
  // D-066: opens on the measured exchange; the sketch is the second choice and always says so.
  const exchange = await screen.findByRole('button', { name: 'GPU exchange measured' });
  expect(exchange).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Proposed control loop sketch' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('status')).toHaveTextContent('1 / 3Each GPU works on its own slices');
  expect(screen.getByRole('region', { name: 'Runtime comparison' })).toHaveTextContent(/^GPU exchange · measured/);
  expect(screen.getByRole('heading', { name: 'Two GPUs, one simulation' })).toBeVisible();
  const glossary = screen.getByTestId('glossary');
  expect(glossary).not.toHaveAttribute('open');
  expect(within(glossary).getByText('Words used')).toBeVisible();
  for (const term of ['GENE-X', 'Dommaschk geometry', 'Slice (plane)', 'MMS values']) expect(within(glossary).getByText(term)).toBeInTheDocument();
  expect(glossary).toHaveTextContent(artifact.independenceNote); // S4
  const ring = screen.getByRole('img', { name: /Ring of 6 plasma slices on the Dommaschk geometry, marked by GPU/ });
  expect(ring).toHaveAccessibleDescription(/GPU 0 works on slices 1–3\..*GPU 0 sends data of slice 3 to GPU 1 \(slice 4\)/);
  // D-048: the Dommaschk ring sits in a W7-X app, so it says on screen that it is not W7-X.
  expect(screen.getByText('GENE-X · Dommaschk geometry, not W7-X')).toBeVisible();
  expect(screen.getByRole('button', { name: /Provenance of Dommaschk benchmark timings/ })).toBeInTheDocument(); // D-048
  const planes = ring.querySelectorAll('[data-plane]');
  expect(planes).toHaveLength(6);
  expect([...planes].map((p) => `${p.getAttribute('data-plane')}:${p.getAttribute('class')}`)).toEqual([
    '1:sp-node sp-rank--0',
    '2:sp-node sp-rank--0',
    '3:sp-node sp-rank--0',
    '4:sp-node sp-rank--1',
    '5:sp-node sp-rank--1',
    '6:sp-node sp-rank--1',
  ]);
  // Rank is also encoded by shape, not colour alone.
  expect(ring.querySelectorAll('[data-rank="0"] circle')).toHaveLength(3);
  expect(ring.querySelectorAll('[data-rank="1"] rect')).toHaveLength(3);
  const arrows = [...ring.querySelectorAll('[data-exchange]')];
  expect(arrows.map((a) => a.getAttribute('data-exchange'))).toEqual(['3->4', '4->3', '6->1', '1->6']);
  expect(arrows.every((a) => a.getAttribute('marker-end')?.startsWith('url(#'))).toBe(true);
  expect(ring).toHaveTextContent('slices 3 ↔ 4');
  expect(ring).toHaveTextContent('slices 6 ↔ 1');
  expect(within(ring).getByTestId('cpu-node')).toHaveTextContent('Shared fieldCPU');
});

test('FB-4 backing(): most cautious first, from fixtureOutcome and basis', () => {
  const f = (o: Partial<FixtureCheckData>): FixtureCheckData => ({ id: 'x', label: 'x', claimed: 1, computed: 1, printedDecimals: 0, matches: true, ...o });
  expect(backing([])).toEqual({ status: 'unverified', reported: false });
  expect(backing([f({}), null])).toEqual({ status: 'unverified', reported: false });
  expect(backing([f({}), f({})])).toEqual({ status: 'derived', reported: false });
  expect(backing([f({ basis: 'data' })])).toEqual({ status: 'derived', reported: false });
  expect(backing([f({}), f({ basis: 'arithmetic' })])).toEqual({ status: 'prd-reported', reported: true });
  expect(backing([f({}), f({ computed: null, matches: null })])).toEqual({ status: 'prd-reported', reported: true });
  expect(backing([f({ computed: null, matches: null }), f({ matches: false })])).toEqual({ status: 'mismatch', reported: false });
  expect(backing([f({ computed: 2 })])).toEqual({ status: 'mismatch', reported: false }); // flag true, values differ
  expect(spatialBacking(artifact)).toEqual({ timing: { status: 'prd-reported', reported: true }, runs: { status: 'prd-reported', reported: true } });
});

test('S6 recorded checkpoints and timings, with their source, a run tally and a provenance badge', async () => {
  serve(recorded);
  render(<SpatialView />);
  const section = await screen.findByRole('region', {name: 'Runtime comparison'});
  for (const value of ['1.27×','184.69 s','145.44 s','39.25 s']) expect(section).toHaveTextContent(value);
  // D-048: the timings say where they come from: recorded (derived) means, the runs that matched, and a provenance badge.
  expect(section).toHaveTextContent(/Recorded averages · \d+\/\d+ runs matched the reference/);
  expect(within(section).getByRole('button', { name: /Provenance/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Proposed control loop/ })).toBeInTheDocument();
  // The recorded outcome is on the badge (its accessible name), not only that a badge exists.
  const badge = within(section).getByRole('button', { name: /Provenance/ });
  expect(recorded.provenance.verification.outcome).toBe('passed');
  expect(badge).toHaveAccessibleName(/Verified/);
  await userEvent.click(badge);
  expect(section).toHaveTextContent(recorded.provenance.verification.details);
});

test('S6 the PRD-reported artifact says Reported averages, its tally as reported, and the blocked verification on the badge', async () => {
  serve(artifact);
  render(<SpatialView />);
  const section = await screen.findByRole('region', {name: 'Runtime comparison'});
  expect(section).toHaveTextContent(/Reported averages · \d+\/\d+ runs matched the reference \(tally as reported, not recomputed\)/);
  expect(section).not.toHaveTextContent('Recorded averages');
  const badge = within(section).getByRole('button', { name: /Provenance/ });
  expect(badge).toHaveAccessibleName(/blocked/i);
  await userEvent.click(badge);
  expect(section).toHaveTextContent('Saved GENE-X checkpoints and timing logs are not in this repo.');
});

test('D-066 the result sentence follows the timings and their backing', () => {
  const timed = (cpuMeanS: number, gpuMeanS: number): SpatialArtifact => ({ ...recorded, timing: { ...recorded.timing, cpuMeanS, gpuMeanS } });
  expect(spatialTitle(recorded)).toBe('Two GPUs, one simulation');
  expect(resultSentence(recorded)).toBe('A recorded test (not W7-X): adding two GPUs made this simulation 1.27× faster.');
  expect(resultSentence(artifact)).toBe('A reported test (not W7-X): adding two GPUs made this simulation 1.27× faster.');
  expect(resultSentence(timed(100, 125))).toContain('made this simulation 1.25× slower.');
  expect(resultSentence(timed(100, 100.1))).toContain('made no clear difference');
  expect(resultSentence({ ...recorded, fixtures: [] })).toMatch(/^An unverified test/);
});

test('D-066 the GPU rental comparison is gone', async () => {
  serve(recorded);
  render(<SpatialView />);
  expect(await screen.findByText(resultSentence(recorded))).toBeVisible();
  expect(screen.queryByText(/How much compute|\$/)).toBeNull();
});

test('the measured scene pauses within a stage, stops at its last stage, and Play starts it again from the first', () => {
  vi.useFakeTimers();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  try {
    render(<SpatialReplay>{phase => <span>{phase}</span>}</SpatialReplay>);
    const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

    click('Play');
    advance(1000);
    click('Pause');
    advance(9000);
    expect(screen.getByText('compute')).toBeInTheDocument();
    click('Play');
    advance(1710);
    expect(screen.getByText('exchange')).toBeInTheDocument();
    advance(2700);
    expect(screen.getByText('field')).toBeInTheDocument();
    // It stops there and never runs on into the sketch.
    advance(2700);
    advance(2700);
    expect(screen.getByText('field')).toBeInTheDocument();
    click('Play again');
    expect(screen.getByText('compute')).toBeInTheDocument();
    advance(2700);
    expect(screen.getByText('exchange')).toBeInTheDocument();

    // Fixed bug: reaching the last stage with the arrow must also restart from the first, with a full first stage.
    click('Next stage');
    expect(screen.getByText('field')).toBeInTheDocument();
    click('Play again');
    expect(screen.getByText('compute')).toBeInTheDocument();
    advance(2600);
    expect(screen.getByText('compute')).toBeInTheDocument();
    advance(200);
    expect(screen.getByText('exchange')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

test('the proposed control loop says it is a sketch at every stage and restarts from its own first stage', () => {
  render(<SpatialReplay>{phase => <span>{phase}</span>}</SpatialReplay>);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Proposed control loop sketch');
  for (const cue of ['Predict where heat', 'Test a change', 'Read the new wall', 'next prediction']) {
    expect(screen.getByRole('status')).toHaveTextContent(cue);
    expect(screen.getByText('Sketch, not measured')).toBeVisible();
    if (cue !== 'next prediction') click('Next stage');
  }
  click('Play again');
  expect(screen.getByRole('status')).toHaveTextContent('1 / 4Predict where heat');
  click('GPU exchange measured');
  expect(screen.queryByText('Sketch, not measured')).toBeNull();
  expect(screen.getByText('compute')).toBeInTheDocument();
});
