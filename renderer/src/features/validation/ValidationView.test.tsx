import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ValidationView } from './ValidationView';

const plotly = vi.hoisted(() => ({ react: vi.fn(), purge: vi.fn() }));
vi.mock('plotly.js-dist-min', () => ({ default: plotly }));

// The committed artifacts are the fixtures (read from disk, served through a stubbed fetch).
const read = (name: string) => readFileSync(resolve(__dirname, `../../../../artifacts/${name}.json`), 'utf8');
const FILES: Record<string, string> = {
  '/artifacts/geometry.json': read('geometry'),
  '/artifacts/transport.json': read('transport'),
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const body = FILES[String(input)];
    return body ? new Response(body, { status: 200 }) : new Response('down', { status: 502 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

test('the Validation route shows the tracer-vs-stella checks and the transport verdict from the committed artifacts', async () => {
  render(<ValidationView />);
  // Geometry: both tracer checks, read from geometry.json.
  expect(await screen.findByRole('heading', { name: 'Validation' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Tracer vs stella saved geometry/ })).toBeInTheDocument();
  expect(screen.getByText(/All 25 saved samples agree to their printed 4 significant figures/)).toBeInTheDocument();
  // Transport: the verdict panel and the claim gate, read from transport.json.
  expect(await screen.findByRole('heading', { name: 'Verdict: what the archived evidence supports' })).toBeInTheDocument();
  expect(screen.getAllByText('Saturated claim: not allowed').length).toBeGreaterThan(0);
});

test('a missing geometry artifact is a named error and the transport evidence still renders', async () => {
  delete FILES['/artifacts/geometry.json'];
  try {
    render(<ValidationView />);
    expect(await screen.findByRole('heading', { name: 'Verdict: what the archived evidence supports' })).toBeInTheDocument();
    expect((await screen.findAllByText(/artifacts\/geometry\.json/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: /Tracer vs stella saved geometry/ })).toBeNull();
  } finally {
    FILES['/artifacts/geometry.json'] = read('geometry');
  }
});

test('G10 validation panel: stella reference result (samples, max error, pass/fail) and the acceptance-129 status with its result and details', async () => {
  const g = JSON.parse(FILES['/artifacts/geometry.json']!);
  render(<ValidationView />);
  const ref = await screen.findByRole('region', { name: /Tracer vs stella saved geometry/ });
  // The stella reference: samples compared, max |Δ| in |B| at 6 decimals, max relative Δ (in %, 4 decimals) and the Verified pill.
  expect(ref).toHaveTextContent(`All ${g.validation.stellaReference.samplesCompared} saved samples agree`);
  expect(ref).toHaveTextContent(g.validation.stellaReference.maxAbsError.toFixed(6));
  expect(ref).toHaveTextContent((g.validation.stellaReference.maxRelError * 100).toFixed(4));
  expect(ref.querySelector('.lab-pill')).toHaveTextContent('Verified');
  // The acceptance-129 status: its outcome pill and the comparison details from validation.acceptance129.
  const acc = screen.getByTestId('acceptance129');
  expect(acc).toHaveTextContent('PRD acceptance: bean |B| vs all 129 saved stella samples');
  expect(acc.querySelector('.lab-pill')!.getAttribute('data-status')).toBe(g.validation.acceptance129.outcome);
  expect(acc).toHaveTextContent(g.validation.acceptance129.details);
});

test('G10 the acceptance verdict is read from validation.acceptance129, not the provenance record: blocked shows the reason and how to unblock', async () => {
  const original = FILES['/artifacts/geometry.json']!;
  const g = JSON.parse(original);
  g.provenance = { ...g.provenance, verification: { outcome: 'passed', details: 'synthetic record' } };
  g.validation.acceptance129 = { outcome: 'blocked', details: 'Synthetic reason: the samples are elsewhere. Unblock: fetch them from the archive.' };
  FILES['/artifacts/geometry.json'] = JSON.stringify(g);
  try {
    render(<ValidationView />);
    const acc = await screen.findByTestId('acceptance129');
    expect(acc.querySelector('.lab-pill')!.getAttribute('data-status')).toBe('blocked');
    expect(acc).toHaveTextContent('The 129-sample comparison is blocked');
    expect(acc).toHaveTextContent('Synthetic reason: the samples are elsewhere.');
    expect(acc).toHaveTextContent('To unblock: fetch them from the archive.');
  } finally {
    FILES['/artifacts/geometry.json'] = original;
  }
});

test('G10 a stella reference that is not within printed precision shows the Failed pill and never Verified', async () => {
  const original = FILES['/artifacts/geometry.json']!;
  const g = JSON.parse(original);
  g.validation.stellaReference.allWithinPrintedPrecision = false;
  FILES['/artifacts/geometry.json'] = JSON.stringify(g);
  try {
    render(<ValidationView />);
    const ref = await screen.findByRole('region', { name: /Tracer vs stella saved geometry/ });
    expect(ref.querySelector('.lab-pill')).toHaveTextContent('Failed');
    expect(ref).not.toHaveTextContent('Verified');
    expect(ref).toHaveTextContent('Not every sample agrees');
  } finally {
    FILES['/artifacts/geometry.json'] = original;
  }
});
