// User-testing fixes in the W7-X Model view (W1–W12 of the newcomer walkthrough): one test per outcome.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compareSpecificity, parseCss, rulesFor } from '../../design/cssRules';
import { geometryFixture } from './fixture';
import { GeometryContent } from './GeometryView';

vi.mock('./FluxScene', () => ({
  FluxScene: (p: { label: string }) => <div data-testid="scene" aria-label={p.label} role="img" />,
}));

const SAVED = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
const CSS = parseCss(readFileSync(resolve(__dirname, 'geometry.css'), 'utf8'));
const DESIGN = parseCss(readFileSync(resolve(__dirname, '../../design/components/components.css'), 'utf8'));

function serve() {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(SAVED, { status: 200 })));
}
async function renderView() {
  serve();
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  await screen.findByRole('radiogroup', { name: 'Heating (model)' });
  return userEvent.setup();
}
const decl = (selector: string, prop: string, at?: RegExp | null) => rulesFor(CSS, selector, at).map((r) => r.decl[prop]).filter(Boolean).at(-1);

afterEach(() => vi.unstubAllGlobals());

test('W1 the Field change legend is one icon and one text span, so the grid never splits the sentence', async () => {
  const user = await renderView();
  await user.click(screen.getByRole('button', { name: 'Field change' }));
  const story = screen.getByTestId('field-story');
  expect(story.children).toHaveLength(2);
  expect(story.children[0]).toHaveClass('heat-story__icon');
  // No bare text node of its own: every word and <sub> sits in the second span.
  expect([...story.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '')).toHaveLength(0);
  expect(story.children[1]!.querySelector('sub')).not.toBeNull();
  expect(story.children[1]).toHaveTextContent(/^Field change \(model; coil field estimated/);
});

test('W2 once started the heating options stay readable: no strike-through, and the running one keeps its fill and is named', async () => {
  const user = await renderView();
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  const heating = screen.getByRole('radiogroup', { name: 'Heating (model)' });
  expect(within(heating).getByRole('radio', { name: 'W7-X today' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('heating-running')).toHaveTextContent('W7-X today');
  // The look comes from the design system's SegmentedControl (no strike-through; the running option keeps the accent
  // fill with a ● marker); this view adds no override of its own.
  expect(decl('.lab-seg__opt:disabled', 'text-decoration')).toBeUndefined();
  expect(CSS.some((r) => r.selectors.some((sel) => sel.includes('.lab-seg__opt')))).toBe(false);
  const design = (sel: string, prop: string) => rulesFor(DESIGN, sel).map((r) => r.decl[prop]).filter(Boolean).at(-1);
  expect(design('.lab-seg__opt:disabled', 'text-decoration')).toBeUndefined();
  expect(design(".lab-seg__opt[aria-checked='true']:disabled", 'background')).toBe('var(--lab-color-accent)');
  expect(design(".lab-seg__opt[aria-checked='true']:disabled", 'color')).toBe('var(--lab-color-accent-fg)');
});

test('W2 each locked choice is described by its lock note (the group carries it, so it is announced once)', async () => {
  const user = await renderView();
  const note = (id: string) => screen.getByTestId(id).textContent!.replace(/\s+/g, ' ').trim();
  // Heating, locked while the plasma runs.
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(screen.getByRole('radiogroup', { name: 'Heating (model)' })).toHaveAccessibleDescription(note('heating-choice-note'));
  expect(note('heating-choice-note')).toMatch(/^Running: W7-X today\. Chosen per discharge: power off to change it\.$/);
  expect(screen.getByTestId('heating-choice')).not.toHaveAttribute('aria-describedby');
  // Seeding, locked while the control loop is on.
  await user.click(screen.getByRole('switch', { name: 'Control loop' }));
  expect(screen.getByRole('radiogroup', { name: 'Seeding (model)' })).toHaveAccessibleDescription(note('seeding-note'));
  expect(note('seeding-note')).toMatch(/^The control loop sets seeding while it is on/);
  expect(screen.getByTestId('seeding-control')).not.toHaveAttribute('aria-describedby');
  // The error-field correction, locked to the TM5h loop in the W7-X ECRH scenario.
  await user.click(screen.getByRole('button', { name: 'Power off' }));
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'W7-X ECRH 3.6 MW' }));
  expect(screen.getByRole('radiogroup', { name: 'Error-field correction (model)' })).toHaveAccessibleDescription(note('correction-locked-note'));
  expect(screen.getByTestId('error-field-correction')).not.toHaveAttribute('aria-describedby');
});

test('W3 the two status cards name their part: main targets (tile limit) and the middle tile TM5h', async () => {
  const user = await renderView();
  expect(screen.getByTestId('divertor-balance-status')).toHaveTextContent(/^Main targets, divertor balance \(model\)/);
  expect(screen.getByTestId('tm5h-status')).toHaveTextContent(/^Middle tile TM5h: W7-X's weak spot, a separate, less-cooled tile than the main targets/);
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(screen.getByTestId('tm5h-status')).toHaveTextContent(/^Middle tile TM5h/);
});

test('W4 event fixtures always use the stacked layout (name on its own row, long claimed ranges wrap)', () => {
  const label = '.geo-flow__fixture-list .lab-fixture__label';
  expect(decl(label, 'grid-column')).toBe('1 / -1');
  expect(decl('.geo-flow__fixture-list .lab-fixture__outcome', 'grid-column')).toBe('1 / -1');
  expect(decl('.geo-flow__fixture-list .lab-fixture', 'grid-template-columns')).toBe('repeat(3, minmax(0, 1fr))');
  expect(decl('.geo-flow__fixture-list .lab-fixture__range', 'white-space')).toBe('normal');
  // They outrank the design system's container-query table row (label in column 1, max-content value columns).
  expect(compareSpecificity(label, '.lab-fixture__label')).toBeGreaterThan(0);
  expect(compareSpecificity('.geo-flow__fixture-list .lab-fixture', '.lab-fixture')).toBeGreaterThan(0);
});

test('S5 the end-tile heading pill wraps inside the explorer instead of widening the page', () => {
  const pill = '.plasma-explorer .hf-details h3 .lab-pill';
  expect(decl(pill, 'white-space')).toBe('normal');
  expect(decl(pill, 'height')).toBe('auto');
  expect(decl(pill, 'max-width')).toBe('100%');
  // It outranks the design system's nowrap, fixed-height pill.
  expect(compareSpecificity(pill, '.lab-pill')).toBeGreaterThan(0);
  expect(rulesFor(DESIGN, '.lab-pill').some((r) => r.decl['white-space'] === 'nowrap')).toBe(true);
});

test('W5 a plain intro line sits above the layer buttons, with short glosses behind an expander and on MK', async () => {
  await renderView();
  const intro = screen.getByTestId('geo-intro');
  const layers = screen.getByRole('group', { name: 'Scene layers' });
  expect(intro.compareDocumentPosition(layers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Honest about the count (schematic, W7-X has ten units) and about which numbers are the model's.
  expect(intro).toHaveTextContent(/with 5 schematic divertors \(D1–D5; W7-X itself has 10 divertor units\)/);
  // Choose the heating first (it locks while the plasma runs), then start.
  expect(intro).toHaveTextContent(/Choose a heating level, start the plasma, and watch/);
  expect(intro).toHaveTextContent(/Numbers are the model's own \(its inputs are cited where they are used\) unless marked Claimed: those are published W7-X results/);
  expect(intro).not.toHaveTextContent(/not measured/);
  const terms = screen.getByTestId('geo-terms');
  expect(terms.tagName).toBe('DETAILS');
  for (const term of ['Divertor (D1–D5), catcher', 'Main targets', 'TM5h', 'Detached', 'Tracer (P1–P5)', 'frad', 'MK', 'φ (toroidal angle)']) {
    expect([...terms.querySelectorAll('dt')].map((d) => d.textContent)).toContain(term);
  }
  // The limits in the glosses come from the model and the TM5h layer, not literals.
  expect(terms).toHaveTextContent('tile limit 1200 °C in this model');
  expect(terms).toHaveTextContent('lower limit (650 °C)');
  expect(terms).toHaveTextContent('In this model, and on W7-X, it is usually the first part to reach its limit (Naujoks et al., Contrib. Plasma Phys. 2026)');
  expect(terms).toHaveTextContent('megakelvin, a million kelvin');
  const mk = [...document.querySelectorAll('abbr')].filter((a) => a.textContent === 'MK');
  expect(mk.length).toBeGreaterThan(0);
  mk.forEach((a) => expect(a).toHaveAttribute('title', expect.stringMatching(/million/)));
});

test('W6 one name for the angle (φ) and the slice; both sliders move the same plane; the last stop is 355° (360° = 0°)', async () => {
  await renderView();
  expect(screen.getByRole('heading', { name: /^Slice at φ = \d+°$/ })).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/Cross-section at ζ|Core slice/);
  const [inset, toolbar] = [screen.getByRole('slider', { name: /Toroidal angle φ/ }), screen.getByRole('slider', { name: /Slice at φ/ })];
  // A periodic 72-plane grid: index 71 is 355°, and 360° is plane 0 again.
  expect(inset).toHaveAttribute('max', '71');
  fireEvent.change(inset, { target: { value: '71' } });
  expect(inset).toHaveAttribute('aria-valuetext', '355 degrees');
  expect(toolbar).toHaveValue('71');
  expect(screen.getByRole('heading', { name: 'Slice at φ = 355°' })).toBeInTheDocument();
});

test('W7 wide tables scroll inside their own region; the particle table headers wrap', async () => {
  const user = await renderView();
  const levers = screen.getByTestId('tm5h-levers');
  expect(levers.parentElement).toHaveClass('hf-table-wrap');
  expect(levers.parentElement).toHaveAttribute('role', 'region');
  expect(levers.parentElement).toHaveAttribute('tabindex', '0');
  expect(decl('.particle-readout thead th', 'white-space')).toBe('normal');
  // The ECRH scenario's unit table too.
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'W7-X ECRH 3.6 MW' }));
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  const units = screen.getByTestId('tm5h-units');
  expect(units.parentElement).toHaveClass('hf-table-wrap');
  expect(units.parentElement).toHaveAttribute('role', 'region');
});

test('W8 Escape leaves the expanded 3D view', async () => {
  const user = await renderView();
  await user.click(screen.getByRole('button', { name: 'Expand' }));
  expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute('aria-pressed', 'true');
  expect(document.querySelector('.hf-scene')).toHaveAttribute('data-expanded', 'true');
  await user.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute('aria-pressed', 'false');
  expect(document.querySelector('.hf-scene')).toHaveAttribute('data-expanded', 'false');
});

test('W9 the mouse wheel over the 3D view zooms it (the page does not scroll); at a zoom limit, and elsewhere, the wheel is left to the page', async () => {
  await renderView();
  const label = document.querySelector<HTMLElement>('.hf-scene__label')!;
  // jsdom draws nothing: a zoom step "moves" the view only while this stub moves a label, as a real draw does.
  let room = { in: 1, out: 1 };
  const step = (dir: 'in' | 'out') => () => { if (room[dir] > 0) { room[dir]--; label.style.transform = `translate(${Math.random()}px, 0px)`; } };
  const zoomIn = vi.fn(step('in')), zoomOut = vi.fn(step('out'));
  screen.getByRole('button', { name: 'Zoom in' }).addEventListener('click', zoomIn);
  screen.getByRole('button', { name: 'Zoom out' }).addEventListener('click', zoomOut);
  const canvas = document.querySelector<HTMLElement>('.hf-scene__canvas')!;
  const wheel = (deltaY: number, target: Element = canvas) => {
    const e = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
    act(() => { target.dispatchEvent(e); });
    return e.defaultPrevented;
  };
  expect(wheel(-100)).toBe(true);
  expect(zoomIn).toHaveBeenCalledTimes(1);
  expect(wheel(100)).toBe(true);
  expect(zoomOut).toHaveBeenCalledTimes(1);
  // A small trackpad delta accumulates instead of zooming at once.
  expect(wheel(-10)).toBe(true);
  expect(zoomIn).toHaveBeenCalledTimes(1);
  // At the zoom-in limit a step changes nothing: from then on the wheel in that direction scrolls the page.
  room = { in: 0, out: 1 };
  expect(wheel(-100)).toBe(true); // the step that finds the limit
  expect(zoomIn).toHaveBeenCalledTimes(2);
  expect(wheel(-100)).toBe(false);
  expect(zoomIn).toHaveBeenCalledTimes(2);
  // Zooming out moves the view again, which frees the other direction.
  expect(wheel(100)).toBe(true);
  expect(wheel(-100)).toBe(true);
  // Elsewhere on the page the wheel is never taken.
  expect(wheel(100, screen.getByTestId('geo-intro'))).toBe(false);
});

test('W10 Simulation speed is a two-option choice showing its value (0.5× / 1×)', async () => {
  const user = await renderView();
  const speed = screen.getByRole('radiogroup', { name: 'Simulation speed' });
  expect(within(speed).getAllByRole('radio').map((r) => r.textContent)).toEqual(['0.5×', '1×']);
  expect(within(speed).getByRole('radio', { name: '1×' })).toHaveAttribute('aria-checked', 'true');
  await user.click(within(speed).getByRole('radio', { name: '0.5×' }));
  expect(within(screen.getByRole('radiogroup', { name: 'Simulation speed' })).getByRole('radio', { name: '0.5×' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.queryByRole('slider', { name: 'Simulation speed' })).toBeNull();
});

test('W12 a heating change that resets the loop and seeding says so and outlines them; Follow waits for the plasma', async () => {
  const user = await renderView();
  // Before Start: Follow is unavailable, with a tooltip saying why, and a click does nothing.
  const follow = screen.getByRole('button', { name: 'Follow particle P1' });
  expect(follow).toHaveAttribute('aria-disabled', 'true');
  expect(follow).toHaveAttribute('title', 'Start the plasma to follow a particle');
  await user.click(follow);
  expect(follow).toHaveAttribute('aria-pressed', 'false');
  // No notice when nothing was reset.
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'Full heating (17 MW)' }));
  expect(screen.queryByTestId('reset-notice')).toBeNull();
  // Loop on, seeding at the ceiling is the loop's; switch the loop on, then change heating.
  await user.click(screen.getByRole('switch', { name: 'Control loop' }));
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'W7-X today' }));
  expect(screen.getByRole('switch', { name: 'Control loop' })).not.toBeChecked();
  expect(screen.getByTestId('reset-notice')).toHaveTextContent('New heating: the control loop was set back to Off.');
  expect(document.querySelector('.reactor-controls')).toHaveAttribute('data-reset-loop', 'true');
  // Starting clears the notice; Follow now works.
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(screen.queryByTestId('reset-notice')).toBeNull();
  const live = screen.getByRole('button', { name: 'Follow particle P1' });
  expect(live).not.toHaveAttribute('aria-disabled');
  await user.click(live);
  expect(screen.getByRole('button', { name: 'Follow particle P1' })).toHaveAttribute('aria-pressed', 'true');
});

test('W12 a reset seeding lever is named and outlined', async () => {
  const user = await renderView();
  const seeding = () => screen.getByRole('radiogroup', { name: 'Seeding (model)' });
  await user.click(within(seeding()).getByRole('radio', { name: /At the ceiling/ }));
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'Full heating (17 MW)' }));
  expect(within(seeding()).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('reset-notice')).toHaveTextContent('New heating: seeding was set back to Off.');
  expect(screen.getByTestId('correction-controls')).toHaveAttribute('data-reset-seeding', 'true');
  expect(decl('.reactor-controls__correction[data-reset-seeding=true] .geo-seeding .lab-seg', 'outline')).toBe('2px solid var(--lab-color-accent)');
});

test('GPU assignments header button: an icon with a name and tooltip; the words hide (not truncate) on narrower headers and it never shrinks', async () => {
  serve();
  const anchor = document.createElement('div');
  document.body.append(anchor);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={anchor} />);
  const trigger = within(anchor).getByRole('button', { name: 'GPU assignments' });
  expect(trigger).toHaveClass('geo-assignments__trigger');
  expect(trigger).toHaveAttribute('title', expect.stringMatching(/^GPU assignments/));
  expect(trigger.querySelector('svg.geo-assignments__icon')).toHaveAttribute('aria-hidden', 'true');
  expect(trigger.querySelector('.geo-assignments__trigger-detail')).toHaveTextContent('GPU assignments');
  expect(trigger.textContent).toBe('GPU assignments');
  expect(decl('.geo-assignments__trigger', 'flex', null)).toBe('none');
  expect(decl('.geo-assignments__trigger-detail', 'display', /max-width: 1179px/)).toBe('none');
  anchor.remove();
});

test('W8 with the GPU assignments popover open while expanded, Escape closes the popover and the view stays expanded', async () => {
  serve();
  const anchor = document.createElement('div');
  document.body.append(anchor);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={anchor} />);
  await screen.findByRole('radiogroup', { name: 'Heating (model)' });
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Expand' }));
  await user.click(within(anchor).getByRole('button', { name: 'GPU assignments' }));
  expect(await screen.findByRole('dialog', { name: 'GPU assignments' })).toBeInTheDocument();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'GPU assignments' })).toBeNull());
  expect(document.querySelector('.hf-scene')).toHaveAttribute('data-expanded', 'true');
  // A second Escape, with no dialog left, collapses the view.
  await user.keyboard('{Escape}');
  expect(document.querySelector('.hf-scene')).toHaveAttribute('data-expanded', 'false');
  anchor.remove();
});
