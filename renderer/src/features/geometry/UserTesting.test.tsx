// User-testing fixes that outlived the W7-X Model view's rework (D-066): the CSS of the published-claims cards and the pill, and
// Escape on the expanded view. The rest of the view is tested in GeometryView.test.tsx and guard/GuardPanel.test.tsx.
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import userEvent from '@testing-library/user-event';
import { compareSpecificity, parseCss, rulesFor } from '../../design/cssRules';
import { geometryFixture } from './fixture';
import { GeometryContent } from './GeometryView';

const SAVED = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
const CSS = parseCss(readFileSync(resolve(__dirname, 'geometry.css'), 'utf8'));
const DESIGN = parseCss(readFileSync(resolve(__dirname, '../../design/components/components.css'), 'utf8'));
const decl = (selector: string, prop: string) => rulesFor(CSS, selector).map((r) => r.decl[prop]).filter(Boolean).at(-1);

afterEach(() => vi.unstubAllGlobals());

test('W4 the published-claims cards always use the stacked layout (name on its own row, long claimed ranges wrap)', () => {
  const label = '.geo-checks__list .lab-fixture__label';
  expect(decl(label, 'grid-column')).toBe('1 / -1');
  expect(decl('.geo-checks__list .lab-fixture__outcome', 'grid-column')).toBe('1 / -1');
  expect(decl('.geo-checks__list .lab-fixture', 'grid-template-columns')).toBe('repeat(3, minmax(0, 1fr))');
  expect(decl('.geo-checks__list .lab-fixture__range', 'white-space')).toBe('normal');
  // They outrank the design system's container-query table row (label in column 1, max-content value columns).
  expect(compareSpecificity(label, '.lab-fixture__label')).toBeGreaterThan(0);
  expect(compareSpecificity('.geo-checks__list .lab-fixture', '.lab-fixture')).toBeGreaterThan(0);
});

test('S5 the end-tile heading pill wraps inside the view instead of widening the page', () => {
  const pill = CSS.flatMap((r) => r.selectors).find((x) => x.endsWith('h3 .lab-pill'))!;
  expect(decl(pill, 'white-space')).toBe('normal');
  expect(decl(pill, 'height')).toBe('auto');
  expect(decl(pill, 'max-width')).toBe('100%');
  // It outranks the design system's nowrap, fixed-height pill.
  expect(compareSpecificity(pill, '.lab-pill')).toBeGreaterThan(0);
  expect(rulesFor(DESIGN, '.lab-pill').some((r) => r.decl['white-space'] === 'nowrap')).toBe(true);
});

test('D-066 the closed More layers row is really hidden (its flex display would otherwise beat the browser\'s [hidden])', () => {
  expect(decl('.geo-views__row', 'display')).toBe('flex');
  expect(decl('.geo-views__row[hidden]', 'display')).toBe('none');
});

test('W8 Escape leaves the expanded 3D view, on the real page', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(SAVED, { status: 200 })));
  render(<GeometryContent g={geometryFixture()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Expand' }, { timeout: 10_000 }));
  expect(document.querySelector('.hf-scene')).toHaveAttribute('data-expanded', 'true');
  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'Expand' })).toBeInTheDocument();
  expect(document.querySelector('.hf-scene')).toHaveAttribute('data-expanded', 'false');
});
