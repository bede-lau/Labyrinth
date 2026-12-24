import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { bmagColor, normalizeBmag, sceneTheme, themes } from '../../design';
import { geometryFixture } from './fixture';
import { GeometryView } from './GeometryView';
import {
  buildSceneModel,
  cameraPosition,
  DEFAULT_ORBIT,
  gridIndex,
  insetLayout,
  orbitForKey,
  surfaceTriangles,
  surfaceWire,
  tubeById,
  tubeMarkers,
} from './model';
import type { SceneModel } from './model';
import { checkGeometry, type GeometryArtifact } from './types';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rec = vi.hoisted(() => ({ scene: [] as unknown[] }));
vi.mock('./FluxScene', () => ({
  FluxScene: (p: { model: SceneModel; label: string }) => {
    rec.scene.push(p);
    return <div data-testid="scene" data-selected={p.model.selected} aria-label={p.label} role="img" />;
  },
}));
function serve(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}
/** Opens a closed section by its title (its content is built then). */
const openFold = (title: string | RegExp) => act(async () => {
  fireEvent.click(screen.getByText(title, { selector: 'summary' }));
  await new Promise((done) => { setTimeout(done, 0); }); // the browser's toggle event comes after the click
});
const HEAT = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
/** Both artifacts, as the app gets them. */
function serveBoth() {
  vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => new Response(String(u).includes('heatfield') ? HEAT : JSON.stringify(geometryFixture()), { status: 200 })));
}
async function renderModel() {
  serveBoth();
  render(<GeometryView />);
  await screen.findByRole('switch', { name: 'Control loop' }, { timeout: 10_000 });
  return userEvent.setup();
}
const last = <T,>(a: unknown[]) => a[a.length - 1] as T;
const colorBarTicks = () => [...document.querySelectorAll('.geo-colorbar__ticks > span')].map((s) => s.textContent);
/** Same box as CrossSectionInset.tsx draws into. */
const INSET = { width: 320, height: 260, padLeft: 48, padBottom: 40, pad: 10 };
const pathPoints = (d: string) => [...d.matchAll(/(-?[0-9.]+),(-?[0-9.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

beforeEach(() => {
  rec.scene.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

test('G7 scene: gray closed surface (seam wrapped), selected tube coloured by |B|, other muted, start/centre/end markers', async () => {
  // Triangulation wraps both periodic indices: a closed torus with no seam.
  const nPhi = 8;
  const nTheta = 6;
  const tri = surfaceTriangles(nPhi, nTheta);
  const V = nPhi * nTheta;
  expect(tri.length).toBe(V * 6);
  expect(Math.max(...tri)).toBe(V - 1);
  expect(new Set(tri).size).toBe(V);
  const edges = new Map<string, number>();
  for (let i = 0; i < tri.length; i += 3) {
    const t = [tri[i]!, tri[i + 1]!, tri[i + 2]!];
    for (let k = 0; k < 3; k++) {
      const a = t[k]!;
      const b = t[(k + 1) % 3]!;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  // Every edge shared by exactly two triangles (no boundary), and Euler characteristic V - E + F = 0 (torus).
  expect([...edges.values()].every((c) => c === 2)).toBe(true);
  expect(V - edges.size + tri.length / 3).toBe(0);
  // The last phi row connects to row 0, and the last theta column to column 0.
  expect(edges.has(`${gridIndex(0, 0, nPhi, nTheta)}-${gridIndex(nPhi - 1, 0, nPhi, nTheta)}`)).toBe(true);
  expect(edges.has(`${gridIndex(0, 0, nPhi, nTheta)}-${gridIndex(0, nTheta - 1, nPhi, nTheta)}`)).toBe(true);
  const wire = surfaceWire(nPhi, nTheta, 1, 1);
  expect(wire.length / 2).toBe(2 * V); // every grid edge once, closed in both directions

  const g = geometryFixture(nPhi, nTheta);
  for (const theme of ['light', 'dark'] as const) {
    const st = sceneTheme(theme);
    const m = buildSceneModel(g, 'bean', theme);
    expect(m.surface.line).toBe(themes[theme].scene.surfaceLine); // gray context
    // The fill is the gray surface token too — never a tube or series colour (unsampled stays gray).
    expect(m.surface.fill).toBe(themes[theme].scene.surfaceFill);
    expect(m.surface.opacity).toBe(themes[theme].scene.surfaceOpacity);
    expect(Object.values(themes[theme].series)).not.toContain(m.surface.fill);
    expect(Object.values(themes[theme].series)).not.toContain(m.surface.line);
    expect(m.surface.positions.length).toBe(3 * V);
    const bean = m.tubes.find((t) => t.id === 'bean')!;
    const tri2 = m.tubes.find((t) => t.id === 'triangular')!;
    expect(bean.selected).toBe(true);
    expect(bean.opacity).toBe(1);
    expect(bean.radius).toBeCloseTo(tri2.radius * st.selectedWidth);
    const beanTube = tubeById(g, 'bean');
    beanTube.samples.forEach((s, i) => {
      const want = bmagColor(normalizeBmag(s.bmag, beanTube.bmagRange), theme);
      want.forEach((v, k) => expect(bean.colors![i * 3 + k]).toBeCloseTo(v, 6));
    });
    expect(tri2.colors).toBeNull();
    expect(tri2.color).toBe(st.fieldLine.triangular);
    expect(tri2.opacity).toBe(st.unselectedOpacity);
    // Markers at the first sample, the θ* = 0 sample and the last sample of the selected tube.
    expect(m.markers.map((k) => k.kind)).toEqual(['start', 'centre', 'end']);
    const S = beanTube.samples;
    expect(m.markers[0]!.position).toEqual([S[0]!.x, S[0]!.y, S[0]!.z]);
    expect(m.markers[1]!.position).toEqual([S[4]!.x, S[4]!.y, S[4]!.z]);
    expect(S[4]!.thetaStar).toBeCloseTo(0);
    expect(m.markers[2]!.position).toEqual([S[8]!.x, S[8]!.y, S[8]!.z]);
    expect(m.markers.every((k) => k.color === st.fieldLine.bean && k.outline === st.markers.outline)).toBe(true);
  }
  // The committed artifact has the same shape: 150 × 48 surface, 129 samples, centre on θ* = 0.
  const real = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/geometry.json'), 'utf8')) as GeometryArtifact;
  expect(checkGeometry(real)).toBeNull();
  const rm = buildSceneModel(real, 'bean', 'light');
  expect(rm.surface.triangles.length).toBe(real.surface.nPhi * real.surface.nTheta * 6);
  expect(Math.max(...rm.surface.triangles)).toBe(real.surface.nPhi * real.surface.nTheta - 1);
  const realBean = tubeById(real, 'bean');
  expect(tubeMarkers(realBean).map((k) => k.index)).toEqual([0, 64, 128]);
  expect(realBean.samples[64]!.thetaStar).toBe(0);
  expect(checkGeometry({ ...real, surface: { ...real.surface, positions: real.surface.positions.slice(3) } })).toMatch(/surface\.positions has/);
  // D-023: the float64 comparison is a contract field now, and the 129-sample acceptance now uses saved Modal data.
  expect(real.validation.float64Reference).toMatchObject({ samplesCompared: 25, tolerance: 1e-10, allWithinTolerance: true });
  expect(real.validation.float64Reference.maxAbsError).toBeLessThan(1e-12);
  expect(real.validation.acceptance129.outcome).toBe('passed');

  // Camera keyboard control.
  expect(orbitForKey(DEFAULT_ORBIT, 'ArrowRight')!.azimuth).toBeGreaterThan(DEFAULT_ORBIT.azimuth);
  expect(orbitForKey(DEFAULT_ORBIT, '+')!.distance).toBeLessThan(DEFAULT_ORBIT.distance);
  expect(orbitForKey(DEFAULT_ORBIT, 'x')).toBeNull();
  expect(Math.hypot(...cameraPosition(DEFAULT_ORBIT, 6))).toBeCloseTo(DEFAULT_ORBIT.distance * 6);

  // DOM: the scene gets the model and the GPU plan section holds the labelled |B| colour bar.
  serve(g);
  render(<GeometryView />);
  await waitFor(() => expect(screen.getByTestId('scene')).toBeInTheDocument());
  expect(last<{ model: SceneModel }>(rec.scene).model.selected).toBe('bean');
  await openFold(/^Details for experts/);
  await openFold(/^GPU plan/);
  const bar = screen.getByRole('img', { name: /Colour bar: .*\|B\| \/ B_ref/ });
  expect(bar).toHaveTextContent('|B| / Bref');
  expect(within(bar).getByTestId('colorbar').getAttribute('style')).toMatch(/linear-gradient/);
  // The scale is labelled with numbers: low, middle, high of the selected tube's |B| range, in that order.
  const [lo, hi] = tubeById(g, 'bean').bmagRange;
  expect(lo).toBeLessThan(hi);
  expect(colorBarTicks()).toEqual([lo.toFixed(3), ((lo + hi) / 2).toFixed(3), hi.toFixed(3)]);
  expect(bar).toHaveAccessibleName(`Colour bar: Bean (φ = 0°) coloured by |B| / B_ref from ${lo.toFixed(3)} (dark) to ${hi.toFixed(3)} (light)`);
  expect(screen.getByRole('list', { name: 'Scene key' })).toHaveTextContent(/start θ\* = −π.*centre θ\* = 0.*end θ\* = π/);
});

test('G8 the GPU plan (experts’ details, nothing running) switches the scene and the slice by keyboard', async () => {
  const g = geometryFixture();
  serve(g);
  const user = userEvent.setup();
  render(<GeometryView />);
  await screen.findByTestId('scene');
  await openFold(/^Details for experts/);
  await openFold('Slice through the plasma');
  await openFold('GPU plan (nothing is running)');
  const group = screen.getByRole('group', { name: 'W7-X GPU assignments' });
  const bean = within(group).getByRole('button', { name: /Bean/ });
  expect(bean).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('scene')).toHaveAttribute('data-selected', 'bean');
  expect(screen.getByRole('img', { name: /Slice at φ = 0°/ })).toBeInTheDocument();

  bean.focus();
  await user.keyboard('{Tab}{Enter}');
  const tri = within(group).getByRole('button', { name: /Triangular/ });
  expect(tri).toHaveAttribute('aria-pressed', 'true');
  expect(tri).toHaveFocus();
  expect(screen.getByTestId('scene')).toHaveAttribute('data-selected', 'triangular');
  expect(last<{ model: SceneModel }>(rec.scene).model.tubes.find((t) => t.selected)?.id).toBe('triangular');
  expect(screen.getByRole('img', { name: /Slice at φ = 36°/ })).toBeInTheDocument();

  // Everything that depends on the tube follows the switch, not just the headings: the colour-bar range,
  // both inset curves and the centre marker are the triangular tube's (the fixture tubes differ in all of them).
  const beanTube = tubeById(g, 'bean');
  const triTube = tubeById(g, 'triangular');
  expect(triTube.bmagRange).not.toEqual(beanTube.bmagRange);
  const [lo, hi] = triTube.bmagRange;
  expect(colorBarTicks()).toEqual([lo.toFixed(3), ((lo + hi) / 2).toFixed(3), hi.toFixed(3)]);
  expect(screen.getByRole('img', { name: /^Colour bar:/ })).toHaveAccessibleName(
    `Colour bar: Triangular (φ = 36°) coloured by |B| / B_ref from ${lo.toFixed(3)} (dark) to ${hi.toFixed(3)} (light)`,
  );
  const triCentre = tubeMarkers(triTube)[1]!.sample;
  const wantTri = insetLayout(triTube.crossSection, g.surface.boundary!.triangular, { R: triCentre.R, Z: triCentre.Z }, INSET);
  const wantBean = insetLayout(beanTube.crossSection, g.surface.boundary!.bean, { R: 6, Z: 0 }, INSET);
  expect(wantTri.boundaryPath).not.toBe(wantBean.boundaryPath);
  expect(wantTri.sampledPath).not.toBe(wantBean.sampledPath);
  const inset = screen.getByRole('img', { name: /Slice at φ = 36°/ });
  expect(within(inset).getByTestId('inset-boundary')).toHaveAttribute('d', wantTri.boundaryPath!);
  expect(within(inset).getByTestId('inset-sampled')).toHaveAttribute('d', wantTri.sampledPath);
  const dot = inset.querySelector('circle.geo-inset__centre--triangular')!;
  expect(Number(dot.getAttribute('cx'))).toBeCloseTo(wantTri.centre.x, 6);
  expect(Number(dot.getAttribute('cy'))).toBeCloseTo(wantTri.centre.y, 6);
  expect(screen.getByRole('list', { name: 'Scene key' })).toHaveTextContent('Bean (φ = 0°), muted');

  await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}');
  expect(screen.getByTestId('scene')).toHaveAttribute('data-selected', 'bean');
  const [blo, bhi] = beanTube.bmagRange;
  expect(colorBarTicks()).toEqual([blo.toFixed(3), ((blo + bhi) / 2).toFixed(3), bhi.toFixed(3)]);
  expect(within(screen.getByRole('img', { name: /Slice at φ = 0°/ })).getByTestId('inset-boundary')).toHaveAttribute('d', wantBean.boundaryPath!);
});

test('G9 cross-section inset (solid sampled surface, dashed boundary) with units', async () => {
  const g = geometryFixture();
  const tube = tubeById(g, 'bean');
  // Inset geometry: equal aspect, every point inside the plot box, centre marker placed in data coordinates.
  const L = insetLayout(tube.crossSection, g.surface.boundary!.bean, { R: 6, Z: 0 }, { width: 320, height: 260, padLeft: 48, padBottom: 40, pad: 10 });
  const nums = (d: string) => [...d.matchAll(/(-?[0-9.]+),(-?[0-9.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  for (const [x, y] of [...nums(L.sampledPath), ...nums(L.boundaryPath!)]) {
    expect(x).toBeGreaterThanOrEqual(L.plot.x0);
    expect(x).toBeLessThanOrEqual(L.plot.x1);
    expect(y).toBeGreaterThanOrEqual(L.plot.y0);
    expect(y).toBeLessThanOrEqual(L.plot.y1);
  }
  const [p0] = nums(L.sampledPath);
  const [q0] = nums(L.boundaryPath!);
  // Both rings start at theta 0 (outboard): radii 0.5 vs 0.62 m differ by 0.12 m · scale pixels.
  expect(q0![0] - p0![0]).toBeCloseTo(0.12 * L.scale, 1);
  expect(L.centre.y).toBeCloseTo(p0![1], 1); // Z = 0 on the midplane
  expect(L.sampledPath.endsWith('Z')).toBe(true);
  // Equal R and Z scale (the panel says so): a metre is the same number of pixels on both axes, for a
  // cross-section that is not a circle as well. The triangular fixture section is 0.84 m wide, 1.16 m tall.
  const tri = tubeById(g, 'triangular');
  const T = insetLayout(tri.crossSection, g.surface.boundary!.triangular, { R: 5.4, Z: 0 }, INSET);
  const pts = pathPoints(T.sampledPath);
  const { R, Z } = tri.crossSection;
  expect(pts).toHaveLength(R.length);
  for (let i = 1; i < pts.length; i++) {
    expect(pts[i]![0] - pts[0]![0]).toBeCloseTo((R[i]! - R[0]!) * T.scale, 1);
    expect(pts[0]![1] - pts[i]![1]).toBeCloseTo((Z[i]! - Z[0]!) * T.scale, 1); // screen y runs downward
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const spanR = Math.max(...R) - Math.min(...R);
  const spanZ = Math.max(...Z) - Math.min(...Z);
  expect(spanZ).toBeGreaterThan(spanR * 1.2);
  expect((Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs))).toBeCloseTo(spanZ / spanR, 2);


  serve(g);
  render(<GeometryView />);
  await screen.findByTestId('scene');
  await openFold(/^Details for experts/);
  await openFold('Slice through the plasma');
  const inset = await screen.findByRole('img', { name: /Slice at φ = 0°.*R and Z in metres/ });
  expect(within(inset).getByTestId('inset-boundary')).toHaveAttribute('stroke-dasharray', '4 3');
  expect(within(inset).getByTestId('inset-sampled')).not.toHaveAttribute('stroke-dasharray');
  // The solid curve is the sampled surface and the dashed one the plasma boundary — not the other way round.
  const beanCentre = tubeMarkers(tube)[1]!.sample;
  const drawn = insetLayout(tube.crossSection, g.surface.boundary!.bean, { R: beanCentre.R, Z: beanCentre.Z }, INSET);
  expect(drawn.sampledPath).not.toBe(drawn.boundaryPath);
  expect(within(inset).getByTestId('inset-sampled')).toHaveAttribute('d', drawn.sampledPath);
  expect(within(inset).getByTestId('inset-boundary')).toHaveAttribute('d', drawn.boundaryPath!);
  expect(inset).toHaveAccessibleDescription(/Solid line: the sampled flux surface.*Dashed line: the plasma boundary/);
  expect(inset).toHaveTextContent('Major radius R (m)');
  expect(inset).toHaveTextContent('Z (m)');
});

test('while the heat model loads the bare geometry shows, and says what is loading; with it, no status tags sit on the 3D model', async () => {
  let sendHeat = () => {};
  vi.stubGlobal('fetch', vi.fn((u: RequestInfo | URL) => String(u).includes('heatfield')
    ? new Promise<Response>((done) => { sendHeat = () => done(new Response(HEAT, { status: 200 })); })
    : Promise.resolve(new Response(JSON.stringify(geometryFixture()), { status: 200 }))));
  const { container } = render(<GeometryView />);
  await screen.findByText('Loading artifacts/heatfield.json…');
  expect(screen.getByTestId('scene')).toBeInTheDocument();
  expect(container.querySelector('.lab-pill, .lab-prov')).toBeNull();
  sendHeat();
  await screen.findByRole('switch', { name: 'Control loop' }, { timeout: 10_000 });
  expect(screen.queryByTestId('scene')).toBeNull();
  expect(container.querySelector('.guard-scene :is(.lab-pill, .lab-prov)')).toBeNull();
});

test('DS-15 the cross-section inset is capped at its drawn size, so its labels keep their type size', () => {
  const css = readFileSync(resolve(__dirname, 'geometry.css'), 'utf8');
  expect(css).toMatch(/\.geo-inset__svg\s*\{[^}]*max-width:\s*320px/);
});

test('G14 the W7-X Model tab is one dashboard: two switches and the 3D model, running from cold by itself, and one closed section of details under it (D-065, D-066)', async () => {
  const user = await renderModel();
  const loop = screen.getByRole('switch', { name: 'Control loop' });
  const heating = screen.getByRole('switch', { name: 'Heating power' });
  expect(screen.getByRole('tab', { name: 'Model' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getAllByRole('switch')).toEqual([heating, loop]);
  expect(heating).toHaveAttribute('aria-checked', 'true');
  expect(loop).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'warning');
  expect(screen.getAllByTestId(/^guard-thermo-/)).toHaveLength(10);
  // Every button in sight: nothing left of the slice, zoom, follow, speed and heating controls.
  expect(screen.getAllByRole('button').map((b) => b.textContent!.trim())).toEqual(['Pause', 'Restart', 'Expand', 'Reset view', 'More ▾', 'How it works']);
  expect(screen.queryByRole('slider')).toBeNull();
  await user.click(loop);
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'protected');
  expect(screen.getByTestId('guard-field-chip')).toHaveTextContent('evened out by the control coils');
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  expect(loop).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'warning');
  // Below the dashboard: one closed section, with nothing built inside it.
  const details = screen.getByTestId('geo-details');
  expect(details).not.toHaveAttribute('open');
  expect(details.children).toHaveLength(1);
  expect(details).toHaveTextContent(/^Details for experts 6 mismatches$/);
  // How it works shows neither the model nor the details.
  await user.click(screen.getByRole('tab', { name: 'How it works' }));
  expect(details).not.toBeVisible();
  expect(screen.getByTestId('guard-banner')).not.toBeVisible();
});

test('D-066 Heat and Field change are one choice, so the plasma never vanishes: field change and back to heat leaves exactly one on; the loop switch leaves the view as it is', async () => {
  const user = await renderModel();
  const group = screen.getByRole('radiogroup', { name: 'Colour the plasma by' });
  const on = () => within(group).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent);
  expect(on()).toEqual(['Heat']);
  expect(screen.queryByTestId('field-scale')).toBeNull();
  await user.click(within(group).getByRole('radio', { name: 'Field change' }));
  expect(on()).toEqual(['Field change']);
  expect(screen.getByTestId('field-scale')).toHaveTextContent('weaker stronger · grey: no change');
  await user.click(within(group).getByRole('radio', { name: 'Field change' })); // again: it stays, never neither
  expect(on()).toEqual(['Field change']);
  await user.click(within(group).getByRole('radio', { name: 'Heat' }));
  expect(on()).toEqual(['Heat']);
  // The extra layers are off, behind More; switching the loop turns none of them on.
  expect(screen.queryByRole('button', { name: 'Field lines' })).toBeNull();
  await user.click(screen.getByRole('switch', { name: 'Control loop' }));
  await user.click(screen.getByRole('button', { name: /^More/ }));
  expect(screen.getByRole('button', { name: /^More/ })).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Particles', 'Field lines', 'Hardware']) expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false');
  expect(on()).toEqual(['Heat']);
  expect(screen.queryByTestId('hardware-note')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Hardware' }));
  expect(screen.getByTestId('hardware-note')).toHaveTextContent('Simplified W7-X vessel and magnets.');
});

test('D-066 Details for experts: seven closed parts, each built only when opened, the mismatches counted on the closed title', async () => {
  await renderModel();
  await openFold(/^Details for experts/);
  const folds = [...document.querySelectorAll('.geo-details .geo-fold')];
  expect(folds.map((f) => f.querySelector('summary')!.textContent)).toEqual([
    'Assumptions and mismatches', 'Checked against published W7-X results 6 mismatches', 'End-tile study', 'Loop on vs off over time',
    'Slice through the plasma', 'Field change along the ring', 'GPU plan (nothing is running)']);
  folds.forEach((f) => { expect(f).not.toHaveAttribute('open'); expect(f.children).toHaveLength(1); });
  await openFold('Assumptions and mismatches');
  expect(screen.getByTestId('note-proposal')).toBeInTheDocument();
  await openFold(/^Checked against published/);
  expect(screen.getByTestId('share-fixtures')).toBeInTheDocument();
  expect(screen.getByTestId('event-fixtures')).toBeInTheDocument();
  await openFold('End-tile study');
  expect(screen.getByTestId('edge-tile-status')).toHaveTextContent('No end tile is over its heat-flux rating');
  await openFold('Loop on vs off over time');
  expect(screen.getByTestId('tm5h-chart-summary')).toBeInTheDocument();
  await openFold('Field change along the ring');
  expect(screen.getByRole('table', { name: 'Field change log' })).toBeInTheDocument();
  // Closing one takes its content away again.
  await openFold('Assumptions and mismatches');
  expect(screen.queryByTestId('note-proposal')).toBeNull();
  expect(screen.getByTestId('geo-details')).toHaveAttribute('open');
});

test('D-066 the slice: one slider and D1 to D5 move it; the last stop is 355° (360° is 0° again)', async () => {
  await renderModel();
  await openFold(/^Details for experts/);
  await openFold('Slice through the plasma');
  const slider = screen.getByRole('slider', { name: /Angle round the ring/ });
  expect(screen.getAllByRole('slider')).toEqual([slider]);
  expect(slider).toHaveAttribute('max', '71');
  fireEvent.change(slider, { target: { value: '71' } });
  expect(slider).toHaveAttribute('aria-valuetext', '355 degrees');
  expect(screen.getByRole('img', { name: /Slice at φ = 355°/ })).toBeInTheDocument();
  const divertors = within(screen.getByRole('group', { name: 'Go to divertor' })).getAllByRole('button');
  expect(divertors.map((b) => b.textContent)).toEqual(['D1', 'D2', 'D3', 'D4', 'D5']);
  fireEvent.click(divertors[1]!);
  expect(divertors[1]).toHaveAttribute('aria-pressed', 'true');
  expect(slider).not.toHaveValue('71');
});

test('H13 under reduced motion the control panel still runs by itself, and Pause stops it', async () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }));
  await renderModel();
  const chart = () => screen.getByRole('img', { name: /^Chart: hottest divertor/ }).getAttribute('aria-label')!;
  const before = chart();
  await waitFor(() => expect(chart()).not.toBe(before), { timeout: 10_000 }); // it runs
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
});

test.each([['missing', new Response('', { status: 404 })], ['invalid', new Response(JSON.stringify({ schemaVersion: 1 }), { status: 200 })]])(
  'D-065 a heat model that is %s is named in an error, not silently left out with the control panel', async (_, bad) => {
    vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => (String(u).includes('heatfield') ? bad.clone() : new Response(JSON.stringify(geometryFixture()), { status: 200 }))));
    render(<GeometryView />);
    expect(await screen.findByText('Could not load artifacts/heatfield.json')).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Control loop' })).toBeNull();
  });
