import { fiveTargetScenario, FULL_HEATING_PEAKS_C, HEATING_CAPABILITY_MW, OVERLOAD_PHEAT_MW, SCENARIO_PEAKS_C, scenarioHeating } from './heatedEdge';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { bmagColor, normalizeBmag, sceneTheme, themes } from '../../design';
import { App } from '../../shell/App';
import { geometryFixture } from './fixture';
import { GeometryView, GeometryContent } from './GeometryView';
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
import type { HeatfieldArtifact } from '../heatfield/types';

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

  // DOM: the scene gets the model and the disclosure reveals the labelled |B| colour bar.
  serve(g);
  render(<GeometryView />);
  await waitFor(() => expect(screen.getByTestId('scene')).toBeInTheDocument());
  expect(last<{ model: SceneModel }>(rec.scene).model.selected).toBe('bean');
  const controls = screen.getByText('Model controls', { selector: 'summary' });
  expect(controls.parentElement).not.toHaveAttribute('open');
  await userEvent.click(controls);
  expect(controls.parentElement).toHaveAttribute('open');
  const bar = screen.getByRole('img', { name: /Colour bar: .*\|B\| \/ B_ref/ });
  expect(bar).toHaveTextContent('|B| / Bref');
  expect(within(bar).getByTestId('colorbar').getAttribute('style')).toMatch(/linear-gradient/);
  // The scale is labelled with numbers: low, middle, high of the selected tube's |B| range, in that order.
  const [lo, hi] = tubeById(g, 'bean').bmagRange;
  expect(lo).toBeLessThan(hi);
  expect(colorBarTicks()).toEqual([lo.toFixed(3), ((lo + hi) / 2).toFixed(3), hi.toFixed(3)]);
  expect(bar).toHaveAccessibleName(`Colour bar: Bean (φ = 0°) coloured by |B| / B_ref from ${lo.toFixed(3)} (dark) to ${hi.toFixed(3)} (light)`);
  expect(screen.getByRole('list', { name: 'Scene key' })).toHaveTextContent(/start θ\* = −π.*centre θ\* = 0.*end θ\* = π/);
  await userEvent.click(controls);
  expect(controls.parentElement).not.toHaveAttribute('open');
});

test('G8 the header GPU assignments popup switches the scene and the inset by keyboard', async () => {
  const g = geometryFixture();
  serve(g);
  const user = userEvent.setup();
  history.replaceState(null, '', '#/locate'); // the W7-X Model view
  render(<App />);
  const header = within(screen.getByRole('banner'));
  const trigger = await header.findByRole('button', { name: 'GPU assignments' });
  await user.click(screen.getByText('Model controls', { selector: 'summary' }));
  expect(trigger.parentElement?.nextElementSibling).toBe(header.getByRole('radiogroup', { name: 'Colour theme' }));
  expect(screen.queryByRole('group', { name: 'W7-X GPU assignments' })).not.toBeInTheDocument();
  trigger.focus();
  await user.keyboard('{Enter}');
  const popup = await screen.findByRole('dialog', { name: 'GPU assignments' });
  const group = within(popup).getByRole('group', { name: 'W7-X GPU assignments' });
  const bean = within(group).getByRole('button', { name: /Bean/ });
  expect(bean).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('scene')).toHaveAttribute('data-selected', 'bean');
  expect(screen.getByRole('heading', { name: 'Slice at φ = 0°' })).toBeInTheDocument();

  bean.focus();
  await user.keyboard('{Tab}{Enter}');
  const tri = within(group).getByRole('button', { name: /Triangular/ });
  expect(tri).toHaveAttribute('aria-pressed', 'true');
  expect(tri).toHaveFocus();
  expect(screen.getByTestId('scene')).toHaveAttribute('data-selected', 'triangular');
  expect(last<{ model: SceneModel }>(rec.scene).model.tubes.find((t) => t.selected)?.id).toBe('triangular');
  expect(screen.getByRole('heading', { name: 'Slice at φ = 36°' })).toBeInTheDocument();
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

  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'GPU assignments' })).not.toBeInTheDocument();
  await waitFor(() => expect(trigger).toHaveFocus());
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

test('Locate shows the scene and cross-section without the field-strength card or status tags', async () => {
  const heat = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
  let sendHeat = () => {};
  vi.stubGlobal('fetch', vi.fn((u: RequestInfo | URL) => String(u).includes('heatfield')
    ? new Promise<Response>((done) => { sendHeat = () => done(new Response(heat, { status: 200 })); })
    : Promise.resolve(new Response(JSON.stringify(geometryFixture()), { status: 200 }))));
  const { container } = render(<GeometryView />);
  // Before the heat model is in: the bare tubes, with nothing else over them.
  await screen.findByText('Loading artifacts/heatfield.json…');
  expect(screen.getByRole('region', { name: '3D plasma scene' })).toBeInTheDocument();
  expect(container.querySelector('.lab-pill, .lab-prov, .geo-layout__scene header')).toBeNull();
  // With it: no tags on the 3D model or the cross-section (the read-outs under Model detail keep theirs).
  sendHeat();
  await screen.findByRole('switch', { name: 'Control loop' }, { timeout: 10_000 });
  expect(container.querySelector('.guard-scene :is(.lab-pill, .lab-prov), .geo-layout__inset :is(.lab-pill, .lab-prov)')).toBeNull();
  expect(screen.queryByRole('heading', { name: /Field strength along the line/i })).toBeNull();
  expect(screen.queryByText(/equal R and Z scale/)).toBeNull();
  expect(screen.queryByTestId('acceptance129')).toBeNull();
  expect(container.querySelector('.geo-layout__scene footer')).toBeNull();
});

test('DS-15 the cross-section inset is capped at its drawn size, so its labels keep their type size', () => {
  const css = readFileSync(resolve(__dirname, 'geometry.css'), 'utf8');
  expect(css).toMatch(/\.geo-inset__svg\s*\{[^}]*max-width:\s*320px/);
});

test('each power cycle leaves exactly one fresh field graph and calculation log', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  for (let cycle = 0; cycle < 2; cycle++) {
    const graph = await screen.findByRole('region', { name: 'Magnetic field change' });
    await user.click(await screen.findByRole('button', { name: 'Start the plasma' }));
    await user.click(screen.getByRole('button', { name: 'Power off' }));
    expect(graph).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Magnetic field change' })).toHaveTextContent('0.00 s');
    expect(screen.getByRole('table', { name: 'Field change log' })).toHaveTextContent('—');
    expect(screen.getByRole('region', { name: 'Calculation log' })).toHaveTextContent('Control loop off');
  }
});

/** A hand-driven requestAnimationFrame: `run(now)` calls every queued frame once at time `now` (ms). */
function installRaf() {
  let next = 1;
  const queue = new Map<number, (now: number) => void>();
  vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => { queue.set(next, cb); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id));
  return (now: number) => {
    const cbs = [...queue.values()];
    queue.clear();
    act(() => cbs.forEach((cb) => cb(now)));
  };
}
const modelClock = () => document.querySelector<HTMLOutputElement>('.plasma-transport output')!.value;

test('H13 Pause flow freezes the running model and Play flow resumes it', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  const run = installRaf();
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Start the plasma' }));
  const t0 = modelClock();
  run(1000);
  run(1040);
  const t1 = modelClock();
  expect(t1).not.toBe(t0);
  await user.click(screen.getByRole('button', { name: 'Pause flow' }));
  run(1080);
  run(1120);
  expect(modelClock()).toBe(t1);
  await user.click(screen.getByRole('button', { name: 'Play flow' }));
  run(1160);
  run(1200);
  expect(modelClock()).not.toBe(t1);
});

test('H13 turning on reduced motion stops the running flow; it can still be played by hand', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  installRaf();
  const listeners = new Set<() => void>();
  let reduce = false;
  vi.stubGlobal('matchMedia', (q: string) => ({
    media: q,
    get matches() { return reduce && q.includes('reduced-motion'); },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Start the plasma' }));
  expect(screen.getByRole('button', { name: 'Pause flow' })).toBeInTheDocument();
  reduce = true;
  act(() => listeners.forEach((fn) => fn()));
  await user.click(screen.getByRole('button', { name: 'Play flow' }));
  expect(screen.getByRole('button', { name: 'Pause flow' })).toBeInTheDocument();
});

test('the plasma explorer states its heating scenario: power, range, factor over the model, the measured peaks and that the loop stays idle (D-032, D-053)', async () => {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  serve(saved);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const line = await screen.findByTestId('heating-scenario');
  const h = scenarioHeating(fiveTargetScenario(saved));
  expect(h.factor).toBe(1.1);
  const text = line.textContent!.replace(/\s+/g, ' ');
  // The peaks are SCENARIO_PEAKS_C, which scenarioRegime.test.ts recomputes from the simulation (claimed vs computed).
  expect(SCENARIO_PEAKS_C).toEqual({ full: [179, 190], noneHottest: 284 });
  expect(text).toContain(`Heating scenario (model): ${h.mean.toFixed(1)} MW mean, ${h.lo.toFixed(1)}–${h.hi.toFixed(1)} MW to the edge, 1.1× the model's Pheat of 7 MW, over 5 schematic divertors. With the coils off, between 4 and 12 s each divertor's hottest main-target tile peaks at 179–190 °C with the error field fully corrected (at most 284 °C uncorrected): with W7-X's measured wetted area (version 12, D-053) no main-target tile nears the 1200 °C limit at this power, so the control loop, which watches those tiles, is a safety net that stays idle.`);
  // Overload: the artifact's power envelope (limitations), rounded in the view; W7-X's capability is a sum, not a total.
  expect(text).toContain("In the model's power envelope (its four divertors, every coil off, the hottest tile after 10 s) overload needs a heating power of about 16 MW with the error field uncorrected, about W7-X's full heating capability (~16 MW, a sum of system figures, not a published total). In this view too, uncorrected, the hottest of the five schematic targets passes the limit at a mean heating of about that power; with full correction the five share it more evenly and stay below. These are the main targets only: W7-X's own weak spot, the middle target TM5h (650 °C limit), is a separate layer in the TM5h section, where at this power its steady value without seeding is over that limit with every correction setting.");
  const lim = saved.model.limitations;
  expect(lim).toContain(`≈ ${OVERLOAD_PHEAT_MW.full.toFixed(1)} MW with full correction and ≈ ${OVERLOAD_PHEAT_MW.none.toFixed(1)} MW with none`);
  expect(lim).toContain(`about ${HEATING_CAPABILITY_MW} MW`);
  // Version 14 (D-056): the AC sweep is illustrative, not the measurement and not the protection.
  expect(text).toContain("The coils' AC sweep of the θ-strip model (±1.5 cm, D-046) is illustrative only: it is not the measurement (Śleczka et al. 2018: 14 cm peak to peak on the vertical target at 600 A) and not the protection");
  expect(text).toContain("lowers the peaks by only a few percent. Impurity seeding (D-047) lowers them further: the model's radiated fraction f (without the ionisation loss at the targets) follows its target from 0.3 up to 0.6 with a lag τrad = 0.0909 s.");
  // D-053: detached already at the intrinsic fraction and still at f = 0; compared with W7-X as a total radiated fraction
  // (m2 review: the model's f leaves out the ionisation loss a bolometer counts), with the anchor from the artifact.
  expect(text).toContain("Every divertor is already detached at the intrinsic fraction (a reduced closure holds the target at Eion/γ and lets the upstream density fall), and still detached at f = 0, i.e. at a total radiated fraction of about 0.27 (the model's f leaves out the ionisation loss at the targets, which a bolometer counts), below W7-X's 0.5, up to which W7-X stays attached: a stated mismatch (the anchor discharge 20180814.024, attached on W7-X, is detached in the model).");
  expect(text).not.toMatch(/intrinsic fraction[^.]*where W7-X stays attached up to frad ≈ 0\.5/);
  expect(text).toContain("W7-X's deep detachment at frad ≈ 0.8–0.9, its momentum loss and the stored-energy cost of seeding are not modelled.");
  // Nothing of the old overheating story survives, and no measured W7-X target temperature is quoted.
  expect(text).not.toMatch(/reach the tile limit|cannot hold|four of the five|20–40/);
  expect(text).not.toContain('does not include');
  expect(text).toContain(`τE = ${h.tauE.toFixed(2)} s (ISS04).`);
});

test('the heat story says the loop stays idle at this power, and that the catchers are already detached at normal power where W7-X stays attached (D-047, D-053)', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Start the plasma' }));
  const story = screen.getByRole('list', { name: 'How the heat moves' });
  // Version 14 (D-056): the protection is the DC control-coil current against the edge-tile overload; the AC swing is
  // illustrative and the tile-temperature check stays idle.
  expect(story).toHaveTextContent(/a predicted W7-X scenario, never measured as an event/);
  // D-057: the end tile is within its rating at W7-X power, so the loop's coil current stays at zero; what it would do is
  // stated as conditional, and nothing says the tile is built for less heat.
  expect(story).toHaveTextContent(/At W7-X's power that tile stays within its rating in this model, so the loop's coil current stays at zero\./);
  expect(story).toHaveTextContent(/Were the tile's load to near its rating, the loop would answer with a steady \(DC\) current in that catcher's magnet: negative current pulls the stripe back from the gap, off the end tile/);
  expect(story).not.toHaveTextContent(/weak tile|built for less heat/);
  expect(story).toHaveTextContent(/kept only as an illustration: it is not what W7-X measured \(14 cm peak to peak at 600 A\) and it is not the protection\. The tile-temperature check behind it \(on the 1200 °C main tiles; it does not watch TM5h\) stays idle at this power\./);
  expect(story).not.toHaveTextContent(/as on W7-X\. The same heat lands/);
  expect(story).not.toHaveTextContent(/stay too hot/);
  const item = screen.getByTestId('seeding-story');
  // The text stays inside the grid item's one <span> (the icon is the other cell).
  expect(item.children).toHaveLength(2);
  expect(item.children[1]!.tagName).toBe('SPAN');
  const text = item.textContent!.replace(/\s+/g, ' ');
  expect(story).toContainElement(item);
  expect(text).toContain('When the magnets are not enough, the loop puffs a little gas (nitrogen or neon) into the edge, as W7-X does.');
  expect(text).toContain('radiates part of the heat away as light before it reaches the catchers');
  expect(text).toContain('In this model the catchers are already detached at normal power, before any gas is puffed (model, a reduced closure)');
  expect(text).toContain('the plasma at the catchers cools to about 4.3 eV');
  expect(text).toContain('the stream of ions dwindles further to a trickle');
  expect(text).toContain("The model is still detached with no gas at all (f = 0), when only about 27 % of the heat is radiated (counting the energy spent ionising at the catchers, which W7-X's bolometers also count); W7-X stays attached until about half the heat is radiated (frad ≈ 0.5)");
  expect(text).toContain('the model detaches where W7-X does not, a stated mismatch (the likely cause is the cross-field transport in the islands');
  expect(text).toContain('whereas the model lets the edge density fall instead');
  expect(text).not.toMatch(/At the loop's ceiling|20–40/);
  await user.click(screen.getByRole('button', { name: 'Power off' }));
});

test('D-051 the error-field correction and the power panel are reachable before Start the plasma, default Full; the heat story names the error field', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  const group = await screen.findByRole('radiogroup', { name: 'Error-field correction (model)' });
  expect(screen.getByRole('button', { name: 'Start the plasma' })).toBeInTheDocument();
  expect(group.closest('details')).toBeNull(); // not inside a collapsed section
  // Scoped to the correction group: D-058 added a heating choice whose "Full heating (17 MW)" also starts with "Full".
  expect(within(group).getByRole('radio', { name: /^Full/ })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('figure', { name: /Power between divertors/ })).toBeInTheDocument();
  expect(screen.getByTestId('flow-preview')).toBeInTheDocument();
  await user.click(screen.getByRole('radio', { name: 'None' }));
  expect(screen.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('img', { name: /Top view of the torus/ })).toHaveAccessibleName(/Arrows round the plasma edge: D\d to D\d/);
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  // Start keeps the chosen correction (only Power off, which builds a new simulation, returns to Full).
  expect(screen.getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('error-field-story')).toHaveTextContent(/never from one plate to another/);
});

test('D-057 the error-field correction sits beside Start the plasma and the Control loop switch, with its note and the divertor balance; not in the power panel', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  const group = await screen.findByRole('radiogroup', { name: 'Error-field correction (model)' });
  expect(screen.getAllByRole('radiogroup', { name: 'Error-field correction (model)' })).toHaveLength(1);
  const controls = group.closest('.reactor-controls');
  expect(controls).not.toBeNull();
  expect(controls).toContainElement(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(controls).toContainElement(screen.getByRole('switch', { name: 'Control loop' }));
  // Its note comes with it; the power panel no longer holds it.
  expect(controls).toContainElement(screen.getByTestId('error-field-correction'));
  expect(screen.getByTestId('error-field-correction')).toHaveTextContent(/not part of the control loop/);
  expect(screen.getByRole('figure', { name: /Power between divertors/ })).not.toContainElement(group);
  // The balance line sits beside the control: idle before Start, then the hottest and coolest divertor.
  const balance = screen.getByTestId('divertor-balance-status');
  expect(screen.getByTestId('correction-controls')).toContainElement(balance);
  expect(balance).toHaveAttribute('data-state', 'idle');
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  // Just after Start no heating has reached the edge yet (the scenario's heaters switch on at 0.2 s): it says so.
  await waitFor(() => expect(screen.getByTestId('divertor-balance-status')).not.toHaveAttribute('data-state', 'idle'));
  const after = screen.getByTestId('divertor-balance-status');
  expect(['waiting', 'within']).toContain(after.dataset.state); // playback may already have carried heat to the edge
  if (after.dataset.state === 'waiting') expect(after).not.toHaveTextContent(/hottest|coolest/);
  else expect(after).toHaveTextContent(/hottest D\d .* coolest D\d /);
  await user.click(screen.getByRole('button', { name: 'Power off' }));
});

test('D-057 the Control loop on at Start with the artifact as built: the end tiles are within rating, so the loop sets no coil current and the view says so', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('switch', { name: 'Control loop' }));
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(await screen.findByTestId('event-preramp-idle')).toHaveTextContent('set no coil current');
  expect(screen.queryByTestId('event-preramped')).toBeNull();
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('0.000 / ±2.5');
  expect(screen.getByTestId('edge-tile-status')).toHaveAttribute('data-over', 'false');
  await user.click(screen.getByRole('button', { name: 'Power off' }));
});

test('D-056 the Control loop switch can be set before Start the plasma (default off); on at the start (STRESS copy at the D-056 2 MW/m² rating), the coils are pre-set and the view says so', async () => {
  const stress = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  stress.model.parameters.ratingEdge.value = 2; // test-only copy (D-057: the view's artifact is rated 5 MW/m²)
  serve(stress);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  const loop = await screen.findByRole('switch', { name: 'Control loop' });
  expect(loop).toBeEnabled();
  expect(loop).not.toBeChecked();
  await user.click(loop);
  expect(loop).toBeChecked();
  // Not started by the switch: the clock is still at t_0 and nothing pre-set yet.
  expect(screen.getByTestId('event-clock')).toHaveTextContent('t = 28.7 s in the pulse');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('0.000 / ±2.5');
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(await screen.findByTestId('event-preramped')).toHaveTextContent(
    'The loop has pre-set the coils during the limited phase before 22 kA, which the model does not cover (D-056).');
  expect(screen.getByTestId('event-row-0')).toHaveTextContent('−0.532 / ±2.5');
  expect(screen.getByTestId('event-row-0')).toHaveAttribute('data-over', 'false');
  await user.click(screen.getByRole('button', { name: 'Power off' }));
});

test('G11 the heating choice sits beside Start the plasma: default W7-X today, disabled while the plasma runs, and a change before Start rebuilds the run at 17 MW (correction carried)', async () => {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  serve(saved);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  const heating = await screen.findByRole('radiogroup', { name: 'Heating (model)' });
  expect(heating.closest('.reactor-controls')).toContainElement(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(within(heating).getByRole('radio', { name: 'W7-X today' })).toHaveAttribute('aria-checked', 'true');
  expect(within(heating).getByRole('radio', { name: 'Full heating (17 MW)' })).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByTestId('heating-scenario')).toHaveAttribute('data-scenario', 'today');
  const todayText = screen.getByTestId('heating-scenario').textContent;
  expect(screen.getByTestId('heating-choice-note')).toHaveTextContent('the error-field correction is kept; the control loop switch resets to off');
  expect(screen.getByTestId('flow-preview')).toHaveTextContent(`(${scenarioHeating(fiveTargetScenario(saved)).mean.toFixed(1)} MW)`);
  // Pick an uncorrected discharge, then Full heating: a new simulation from cold, the correction carried.
  const correction = screen.getByRole('radiogroup', { name: 'Error-field correction (model)' });
  await user.click(within(correction).getByRole('radio', { name: 'None' }));
  await user.click(within(heating).getByRole('radio', { name: 'Full heating (17 MW)' }));
  const after = screen.getByRole('radiogroup', { name: 'Heating (model)' });
  expect(within(after).getByRole('radio', { name: 'Full heating (17 MW)' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('heating-scenario')).toHaveAttribute('data-scenario', 'full');
  expect(screen.getByTestId('flow-preview')).toHaveTextContent('(17.0 MW)');
  expect(within(screen.getByRole('radiogroup', { name: 'Error-field correction (model)' })).getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('divertor-balance-status')).toHaveAttribute('data-state', 'idle');
  // Running: the choice is locked (per discharge).
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getAllByRole('radio').forEach((r) => expect(r).toBeDisabled());
  expect(screen.getByTestId('heating-choice-note')).toHaveTextContent('power off to change it');
  // Power off: the choice stays Full heating and is free again.
  await user.click(screen.getByRole('button', { name: 'Power off' }));
  const free = screen.getByRole('radiogroup', { name: 'Heating (model)' });
  within(free).getAllByRole('radio').forEach((r) => expect(r).toBeEnabled());
  expect(within(free).getByRole('radio', { name: 'Full heating (17 MW)' })).toHaveAttribute('aria-checked', 'true');
  // And back to W7-X today: today's paragraph, byte for byte the default one.
  await user.click(within(free).getByRole('radio', { name: 'W7-X today' }));
  expect(screen.getByTestId('heating-scenario')).toHaveAttribute('data-scenario', 'today');
  expect(screen.queryByTestId('full-heating-intro')).toBeNull();
  expect(screen.getByTestId('heating-scenario').textContent).toBe(todayText);
});

test('G11 under Full heating the paragraph states 17 MW steady, the capability and NBI limits, and the model result recomputed by scenarioRegime.test.ts; the end-tile event is labelled as computed at 7 MW', async () => {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  serve(saved);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  await user.click(within(await screen.findByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'Full heating (17 MW)' }));
  const text = screen.getByTestId('heating-scenario').textContent!.replace(/\s+/g, ' ');
  expect(FULL_HEATING_PEAKS_C).toEqual({ none: { divertor: 'D2', crossS: 3.7, steadyC: 1278 }, trim: { divertor: 'D4', crossS: 3.7, steadyC: 1276 }, full: [592, 665], capabilityNoneHottest: 1112 });
  expect(text).toContain("Heating scenario (model): Full heating, 17.0 MW steady (no modulation), 2.43× the model's Pheat of 7 MW, over 5 schematic divertors; every other parameter as written.");
  expect(text).toContain("17 MW is above W7-X's heating capability (~16 MW, a sum of system figures, not a published total), and W7-X's NBI hydrogen pulses are limited to about 5 s while this scenario holds 17 MW steady: a what-if at and slightly beyond full heating, not a W7-X discharge.");
  expect(text).toContain('The error-field correction is a per-discharge DC setting on W7-X, switched here for illustration.');
  expect(text).toContain('Model result (headless, every coil off, control loop off, steady by about 8 s): with the error field uncorrected, D2 crosses the 1200 °C tile limit at about 3.7 s and settles at 1278 °C; trim coils only (109 A) move the hot spot to D4, which still crosses (about 3.7 s, 1276 °C); full correction (trim coils 109 A + control coils 480 A) holds every divertor at 592–665 °C, about half the limit.');
  expect(text).toContain('At 16 MW steady, uncorrected, the hottest tile reaches 1112 °C, under the limit: in this view the threshold lies between 16 and 17 MW');
  expect(text).toContain('At this heating the model\'s divertors are attached (uncorrected all but D5, which the error field starves; with full correction all five)');
  expect(text).toContain("The end-tile event below stays computed at the artifact's 7 MW on four divertors.");
  // The mismatch with W7-X's measured overloads (Naujoks et al. 2026, read in full 2026-12-14) is stated, not fitted.
  const mismatch = screen.getByTestId('full-heating-mismatch').textContent!.replace(/\s+/g, ' ');
  expect(mismatch).toBe('Mismatch with W7-X (stated, not fitted): on W7-X components already reach their limits at about 4–5 MW of ECRH, above all the middle target TM5h (limit 650 °C, under 1 MW/m²) and, at times, hot spots above 1200 °C on the first element of TM7h; they stayed near or above their limits despite considerable efforts with the control coils, the trim coils and ECCD, and only heavy impurity seeding considerably reduced them (Naujoks et al., Contrib. Plasma Phys. 2026). This model\'s main targets have none of those weak spots (one target per divertor, one 1200 °C limit; its end tiles are not recomputed at this heating), so on them its route to overheating is the error field\'s imbalance between divertors, at 16–17 MW; W7-X\'s own weak spot, TM5h, is added as a layer in the TM5h section. That imbalance is what W7-X\'s correction coils do even out (Gao et al., Nucl. Fusion 66 (2026) 076015: the relative spread of power between divertor units, Rstd, about 0.75 at the worst trim-coil phase, 0.067 with trim and control coils, the claimed values of the power panel\'s fixtures).');
  // D-059 (G12): the TM5h section is mounted and follows the heating choice (the table at 17 MW, pinned in middleTarget.ts).
  expect(screen.getByTestId('middle-target')).toBeInTheDocument();
  expect(screen.getByTestId('tm5h-none-base').textContent).toBe('2977 over 650 °C');
  expect(screen.getByTestId('tm5h-status')).toHaveAttribute('data-state', 'idle');
  // Today's numbers and the "loop stays idle" claim are not shown under Full heating.
  expect(text).not.toMatch(/7\.7 MW|179–190|284 °C|stays idle|Every divertor is already detached/);
  expect(text).toContain("(version 14, D-056) shown below; at W7-X today's heating it lowers the peaks by only a few percent; at this run's heating its effect is shown live, as computed, not claimed. Impurity seeding");
  expect(text).toContain("At W7-X today's heating every divertor is already detached at the intrinsic fraction");
  // The end-tile status line says it is computed at 7 MW, not at this run's 17 MW.
  expect(screen.getByTestId('edge-tile-heating-note')).toHaveTextContent("Computed at the artifact's 7 MW on four divertors, not at this run's 17 MW:");
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(screen.getByTestId('edge-tile-heating-note')).toHaveTextContent("not at this run's 17 MW");
  const story = screen.getByRole('list', { name: 'How the heat moves' });
  expect(screen.getByTestId('story-event-heating')).toHaveTextContent("That event is computed at the artifact's 7 MW on four divertors, not at this run's 17 MW.");
  expect(story).toHaveTextContent(/At the event's 7 MW that tile stays within its rating in this model/);
  expect(story).not.toHaveTextContent(/At W7-X's power that tile|stays idle at this power/);
  expect(story).toHaveTextContent("At this run's heating the tile-temperature check behind it may act (coils, then gas): what it does is shown live, as computed.");
  expect(screen.getByTestId('seeding-story')).toHaveTextContent("At this run's full heating (17 MW), once steady, with every coil off and no seeding (model), the catchers are attached (uncorrected, D5, which the error field starves, stays detached).");
  await user.click(screen.getByRole('button', { name: 'Power off' }));
});

test('G11 at W7-X today the end-tile status carries no 7 MW note (it is the scenario the event belongs to)', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  await screen.findByTestId('edge-tile-status');
  expect(screen.queryByTestId('edge-tile-heating-note')).toBeNull();
  expect(screen.queryByTestId('story-event-heating')).toBeNull();
});

test('G12 at W7-X today the TM5h section is mounted in the view with today\'s lever table, idle before Start and live after it', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const section = await screen.findByTestId('middle-target');
  expect(screen.getByTestId('heating-scenario')).toHaveAttribute('data-scenario', 'today');
  expect(within(section).getByRole('table', { name: /Hottest TM5h \(°C, steady\) at this scenario's 7\.7 MW mean/ })).toBeInTheDocument();
  expect(screen.getByTestId('tm5h-none-base').textContent).toBe('1365 over 650 °C');
  expect(screen.getByTestId('tm5h-full-seeded').textContent).toBe('608');
  expect(screen.getByTestId('tm5h-status')).toHaveAttribute('data-state', 'idle');
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  expect(screen.getByTestId('tm5h-status')).not.toHaveAttribute('data-state', 'idle');
  await user.click(screen.getByRole('button', { name: 'Power off' }));
});

test('G13 the Seeding (model) lever sits beside the error-field correction: enabled with the loop off, disabled with the loop on, and a restart from cold (heating change, Power off) resets it to Off', async () => {
  const saved = JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')) as HeatfieldArtifact;
  serve(saved);
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} />);
  const user = userEvent.setup();
  const seeding = () => screen.getByRole('radiogroup', { name: 'Seeding (model)' });
  const radio = (name: string | RegExp) => within(seeding()).getByRole('radio', { name });
  await screen.findByRole('radiogroup', { name: 'Seeding (model)' });
  const box = screen.getByTestId('correction-controls');
  expect(box).toContainElement(screen.getByRole('radiogroup', { name: 'Error-field correction (model)' }));
  expect(box).toContainElement(seeding());
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
  within(seeding()).getAllByRole('radio').forEach((r) => expect(r).toBeEnabled());
  expect(screen.getByTestId('heating-choice-note')).toHaveTextContent('the control loop switch resets to off; seeding resets to Off');
  // The control loop on: the loop owns seeding.
  const loop = screen.getByRole('switch', { name: 'Control loop' });
  await user.click(loop);
  within(seeding()).getAllByRole('radio').forEach((r) => expect(r).toBeDisabled());
  expect(screen.getByTestId('seeding-loop-note')).toHaveTextContent('The control loop sets seeding while it is on');
  await user.click(loop);
  within(seeding()).getAllByRole('radio').forEach((r) => expect(r).toBeEnabled());
  expect(screen.queryByTestId('seeding-loop-note')).toBeNull();
  // At the ceiling, then the real loop switch on and off: switching the loop off returns seeding to Off
  // (heatfield/ControlLoop, as the loop-on note says).
  await user.click(radio(/At the ceiling/));
  expect(radio(/At the ceiling/)).toHaveAttribute('aria-checked', 'true');
  await user.click(loop);
  await user.click(loop);
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
  // At the ceiling, then a new heating choice (a new simulation from cold): Off again.
  await user.click(radio(/At the ceiling/));
  expect(radio(/At the ceiling/)).toHaveAttribute('aria-checked', 'true');
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'Full heating (17 MW)' }));
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
  // Mid-run it can be switched; Power off restarts from cold: Off again.
  await user.click(screen.getByRole('button', { name: 'Start the plasma' }));
  await user.click(radio(/At the ceiling/));
  expect(radio(/At the ceiling/)).toHaveAttribute('aria-checked', 'true');
  await user.click(screen.getByRole('button', { name: 'Power off' }));
  expect(radio('Off')).toHaveAttribute('aria-checked', 'true');
});

test('G14 W7-X ECRH 3.6 MW: the control panel round the 3D model, running from cold by itself; its two switches drive the TM5h loop and the heating; everything else is under Model detail', async () => {
  serve(JSON.parse(readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8')));
  render(<GeometryContent g={geometryFixture()} assignmentsAnchor={null} initialScenario="ecrh" />);
  const user = userEvent.setup();
  const loop = await screen.findByRole('switch', { name: 'Control loop' });
  const heating = screen.getByRole('switch', { name: 'Heating power' });
  // One of each: the panel's switches are the view's only ones, and it needs no Start.
  expect(screen.getAllByRole('switch', { name: /Control loop|Heating/ })).toEqual([heating, loop]);
  expect(heating).toHaveAttribute('aria-checked', 'true');
  expect(loop).toHaveAttribute('aria-checked', 'false');
  expect(screen.queryByRole('button', { name: 'Start the plasma' })).toBeNull();
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'warning');
  expect(screen.getAllByTestId(/^guard-thermo-/)).toHaveLength(10);
  // The 3D model and its layer buttons are in the panel; the rest is collapsed under it.
  const detail = document.querySelector<HTMLDetailsElement>('details.guard-detail')!;
  expect(detail.open).toBe(false);
  expect(screen.getByRole('tabpanel', { name: 'W7-X model' })).toContainElement(screen.getByRole('group', { name: 'Scene layers' }));
  for (const id of ['ecrh-intro', 'tm5h-loop', 'heating-scenario', 'correction-locked-note']) expect(detail).toContainElement(screen.getByTestId(id));
  const intro = screen.getByTestId('ecrh-intro').textContent!.replace(/\s+/g, ' ');
  expect(intro).toContain("Heating scenario (model): W7-X ECRH, 3.6 MW steady (no modulation), 0.51× the model's Pheat of 7 MW, over 5 schematic divertors");
  expect(intro).toContain('the part at risk is the middle target TM5h (650 °C)');
  expect(screen.queryByTestId('full-heating-intro')).toBeNull();
  expect(screen.queryByTestId('middle-target')).toBeNull();
  const correction = screen.getByRole('radiogroup', { name: 'Error-field correction (model)' });
  expect(within(correction).getByRole('radio', { name: 'Trim only' })).toHaveAttribute('aria-checked', 'true');
  within(correction).getAllByRole('radio').forEach((r) => expect(r).toBeDisabled());
  expect(screen.getByRole('button', { name: 'D5' }).querySelector('output')).toHaveAccessibleName('D5 TM5h temperature (upper unit)');
  await waitFor(() => expect(screen.getByRole('button', { name: 'D5' }).querySelector('output')!.value).toMatch(/^TM5h \d+ °C$/));
  // The loop: one switch for the panel, the TM5h section, the main tiles' correction and the end-tile event.
  await user.click(loop);
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'protected');
  expect(screen.getByTestId('guard-field-chip')).toHaveTextContent('corrected — control coils 480 A');
  expect(screen.getByTestId('tm5h-loop-state')).toHaveTextContent(/control loop on/);
  expect(within(correction).getByRole('radio', { name: /^Full/ })).toHaveAttribute('aria-checked', 'true');
  // The end-tile event stays the artifact's 7 MW case, said in the story and the status line; its current is named as the
  // event's, never as "control coils off"; the balance note says the loop switches the coils.
  expect(screen.getByTestId('story-event-heating')).toHaveTextContent("That event is computed at the artifact's 7 MW on four divertors, not at this run's 3.6 MW.");
  expect(screen.getByTestId('edge-tile-heating-note')).toHaveTextContent("not at this run's 3.6 MW");
  expect(screen.getByTestId('edge-tile-status')).toHaveTextContent(/end-tile event's correction current 0 kA \(idle in the event\) · end-tile loop on/);
  expect(screen.getByTestId('edge-tile-status')).not.toHaveTextContent(/control coils off/);
  expect(screen.getByTestId('balance-setting')).toHaveTextContent('In this scenario the control loop switches the control coils on from its TM5h forecast');
  expect(screen.getByTestId('balance-setting')).not.toHaveTextContent('not by the control loop');
  expect(screen.getByTestId('loop-status')).toHaveTextContent(/^Watching the forecast settled TM5h temperature \(TM5h loop\) and the forecast end-tile, top-end and main-area heat flux against rating · I_cc in force D1 \d\.\d\d · D2/);
  expect(screen.queryByRole('radiogroup', { name: 'Simulation speed' })).toBeNull(); // one clock, ×20
  // Restart with the loop on: a fresh run with it off everywhere, the end-tile event included.
  await user.click(screen.getByRole('button', { name: 'Restart' }));
  expect(loop).toHaveAttribute('aria-checked', 'false');
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'warning');
  expect(screen.getByTestId('edge-tile-status')).toHaveTextContent(/end-tile loop off/);
  expect(detail).not.toHaveTextContent('The loop ran from the pulse start');
  await user.click(loop);
  await user.click(loop);
  expect(screen.getByTestId('tm5h-loop-state')).toHaveTextContent(/control loop off/);
  expect(within(correction).getByRole('radio', { name: 'Trim only' })).toHaveAttribute('aria-checked', 'true');
  // The other heating levels: locked while the heating is on, free once it is off. Back to W7-X today: the old controls and
  // the lever table return and the correction is free, at the default Full (the loop's setting is not carried over).
  const today = () => within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'W7-X today' });
  expect(today()).toBeDisabled();
  await user.click(heating);
  expect(screen.getByTestId('guard-banner')).toHaveAttribute('data-status', 'cooling');
  expect(document.querySelector('.geo-flow')).toHaveAttribute('data-preview', 'false'); // never a full split with the heating off
  await user.click(today());
  expect(document.querySelector('.guard')).toBeNull();
  expect(screen.getByRole('button', { name: 'Start the plasma' })).toBeInTheDocument();
  expect(screen.getByTestId('middle-target')).toBeInTheDocument();
  const free = screen.getByRole('radiogroup', { name: 'Error-field correction (model)' });
  within(free).getAllByRole('radio').forEach((r) => expect(r).toBeEnabled());
  expect(within(free).getByRole('radio', { name: /^Full/ })).toHaveAttribute('aria-checked', 'true');
  // And back again: a fresh run of the panel.
  await user.click(within(screen.getByRole('radiogroup', { name: 'Heating (model)' })).getByRole('radio', { name: 'W7-X ECRH 3.6 MW' }));
  expect(await screen.findByTestId('guard-banner')).toHaveAttribute('data-status', 'warning');
});

test('G14 the W7-X Model tab opens on the control panel (D-065)', async () => {
  const heat = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
  vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => new Response(String(u).includes('heatfield') ? heat : JSON.stringify(geometryFixture()), { status: 200 })));
  render(<GeometryView />);
  expect(await screen.findByRole('switch', { name: 'Control loop' }, { timeout: 10_000 })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'W7-X model' })).toHaveAttribute('aria-selected', 'true');
});

test('H13 under reduced motion the control panel still runs by itself, without moving ions, and Pause stops it', async () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }));
  const heat = readFileSync(resolve(__dirname, '../../../../artifacts/heatfield.json'), 'utf8');
  vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => new Response(String(u).includes('heatfield') ? heat : JSON.stringify(geometryFixture()), { status: 200 })));
  render(<GeometryView />);
  const pause = await screen.findByRole('button', { name: 'Pause' }, { timeout: 10_000 });
  expect(screen.getByRole('button', { name: 'Plasma particles' })).toHaveAttribute('aria-pressed', 'false');
  await waitFor(() => expect(screen.getByTestId('guard-clock')).not.toHaveTextContent('0:00'), { timeout: 10_000 }); // it runs
  fireEvent.click(pause);
  expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
});

test.each([['missing', new Response('', { status: 404 })], ['invalid', new Response(JSON.stringify({ schemaVersion: 1 }), { status: 200 })]])(
  'D-065 a heat model that is %s is named in an error, not silently left out with the control panel', async (_, bad) => {
    vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => (String(u).includes('heatfield') ? bad.clone() : new Response(JSON.stringify(geometryFixture()), { status: 200 }))));
    render(<GeometryView />);
    expect(await screen.findByText('Could not load artifacts/heatfield.json')).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Control loop' })).toBeNull();
  });
