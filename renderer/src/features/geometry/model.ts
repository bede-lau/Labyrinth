// Pure data -> props logic for the geometry view. No Three.js or Plotly here, so jsdom can test it.
import {
  bmagColor,
  normalizeBmag, sceneTheme, type ThemeName
} from '../../design';
import type { GeometryArtifact, Tube, TubeId, TubeSample } from './types';

// ---------------------------------------------------------------------------------------------
// Surface mesh
// ---------------------------------------------------------------------------------------------

/** Vertex index of grid point (iPhi, iTheta), wrapping both indices (row-major over phi, theta). */
export function gridIndex(iPhi: number, iTheta: number, nPhi: number, nTheta: number): number {
  const p = ((iPhi % nPhi) + nPhi) % nPhi;
  const t = ((iTheta % nTheta) + nTheta) % nTheta;
  return p * nTheta + t;
}

/**
 * Two triangles per grid cell, nPhi × nTheta cells: the positions have NO duplicated seam row or
 * column, so the last row/column connects back to index 0. The result is a closed torus.
 */
export function surfaceTriangles(nPhi: number, nTheta: number): Uint32Array {
  const out = new Uint32Array(nPhi * nTheta * 6);
  let k = 0;
  for (let p = 0; p < nPhi; p++) {
    for (let t = 0; t < nTheta; t++) {
      const a = gridIndex(p, t, nPhi, nTheta);
      const b = gridIndex(p + 1, t, nPhi, nTheta);
      const c = gridIndex(p + 1, t + 1, nPhi, nTheta);
      const d = gridIndex(p, t + 1, nPhi, nTheta);
      out[k++] = a;
      out[k++] = b;
      out[k++] = c;
      out[k++] = a;
      out[k++] = c;
      out[k++] = d;
    }
  }
  return out;
}

/**
 * Wireframe as index pairs: poloidal circles every `phiStride` toroidal steps and toroidal curves
 * every `thetaStride` poloidal steps, each closed across the seam.
 */
export function surfaceWire(nPhi: number, nTheta: number, phiStride = 3, thetaStride = 2): Uint32Array {
  const pairs: number[] = [];
  for (let p = 0; p < nPhi; p += phiStride)
    for (let t = 0; t < nTheta; t++) pairs.push(gridIndex(p, t, nPhi, nTheta), gridIndex(p, t + 1, nPhi, nTheta));
  for (let t = 0; t < nTheta; t += thetaStride)
    for (let p = 0; p < nPhi; p++) pairs.push(gridIndex(p, t, nPhi, nTheta), gridIndex(p + 1, t, nPhi, nTheta));
  return Uint32Array.from(pairs);
}

// ---------------------------------------------------------------------------------------------
// Tubes, colours and markers
// ---------------------------------------------------------------------------------------------

export function tubeById(g: GeometryArtifact, id: TubeId): Tube {
  const t = g.tubes.find((x) => x.id === id);
  if (!t) throw new Error(`artifacts/geometry.json has no "${id}" tube`);
  return t;
}

/** Per-sample sRGB (0–1) through the |B| colormap, normalised by the tube's bmagRange. */
export function sampleColors(tube: Tube, theme: ThemeName): Float32Array {
  const out = new Float32Array(tube.samples.length * 3);
  tube.samples.forEach((s, i) => {
    const [r, g, b] = bmagColor(normalizeBmag(s.bmag, tube.bmagRange), theme);
    out[i * 3] = r;
    out[i * 3 + 1] = g;
    out[i * 3 + 2] = b;
  });
  return out;
}

export type MarkerKind = 'start' | 'centre' | 'end';

export interface MarkerSpec {
  kind: MarkerKind;
  sample: TubeSample;
  index: number;
}

/** Index of the sample nearest θ* = 0 (the tube is centred on the outboard midplane, D-010). */
export function centreIndex(tube: Tube): number {
  let best = 0;
  tube.samples.forEach((s, i) => {
    if (Math.abs(s.thetaStar) < Math.abs(tube.samples[best]!.thetaStar)) best = i;
  });
  return best;
}

export function tubeMarkers(tube: Tube): MarkerSpec[] {
  const last = tube.samples.length - 1;
  const c = centreIndex(tube);
  return [
    { kind: 'start', sample: tube.samples[0]!, index: 0 },
    { kind: 'centre', sample: tube.samples[c]!, index: c },
    { kind: 'end', sample: tube.samples[last]!, index: last },
  ];
}

export interface SceneTubeModel {
  id: TubeId;
  selected: boolean;
  /** xyz per sample (m). */
  points: Float32Array;
  /** sRGB per sample by |B| for the selected tube; null for the muted tube (identity colour). */
  colors: Float32Array | null;
  color: string;
  opacity: number;
  radius: number;
}

export interface SceneModel {
  selected: TubeId;
  background: string;
  surface: { positions: Float32Array; triangles: Uint32Array; wire: Uint32Array; line: string; fill: string; opacity: number };
  tubes: SceneTubeModel[];
  markers: { kind: MarkerKind; position: [number, number, number]; color: string; outline: string }[];
  /** Largest distance of the surface from the z axis (m), for framing the camera. */
  extent: number;
}

/** Base tube radius in metres (the surface minor radius is ~0.4 m at rho 0.8). */
export const TUBE_RADIUS = 0.028;

export function buildSceneModel(g: GeometryArtifact, selected: TubeId, theme: ThemeName): SceneModel {
  const st = sceneTheme(theme);
  const { nPhi, nTheta, positions } = g.surface;
  let extent = 0;
  for (let i = 0; i < positions.length; i += 3) extent = Math.max(extent, Math.hypot(positions[i]!, positions[i + 1]!));
  const tubes = (['bean', 'triangular'] as const).map((id): SceneTubeModel => {
    const tube = tubeById(g, id);
    const isSel = id === selected;
    const pts = new Float32Array(tube.samples.length * 3);
    tube.samples.forEach((s, i) => pts.set([s.x, s.y, s.z], i * 3));
    return {
      id,
      selected: isSel,
      points: pts,
      colors: isSel ? sampleColors(tube, theme) : null,
      color: st.fieldLine[id],
      opacity: isSel ? 1 : st.unselectedOpacity,
      radius: isSel ? TUBE_RADIUS * st.selectedWidth : TUBE_RADIUS,
    };
  });
  const sel = tubeById(g, selected);
  return {
    selected,
    background: st.background,
    surface: {
      positions: Float32Array.from(positions),
      triangles: surfaceTriangles(nPhi, nTheta),
      wire: surfaceWire(nPhi, nTheta),
      line: st.surface.line,
      fill: st.surface.fill,
      opacity: st.surface.opacity,
    },
    tubes,
    markers: tubeMarkers(sel).map((m) => ({
      kind: m.kind,
      position: [m.sample.x, m.sample.y, m.sample.z],
      color: st.fieldLine[selected],
      outline: st.markers.outline,
    })),
    extent,
  };
}

// ---------------------------------------------------------------------------------------------
// Camera (simple orbit about the z axis; keyboard + pointer drive it)
// ---------------------------------------------------------------------------------------------

export interface Orbit {
  /** Radians about +z, measured from +x. */
  azimuth: number;
  /** Radians above the z = 0 plane. */
  elevation: number;
  /** Distance from the origin as a multiple of the surface extent. */
  distance: number;
}

/** Default: looking from between the two tube centres (ζ 0° and 36°), from above. */
export const DEFAULT_ORBIT: Orbit = { azimuth: (-72 * Math.PI) / 180, elevation: (40 * Math.PI) / 180, distance: 3.3 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const STEP = (10 * Math.PI) / 180;

export function clampOrbit(o: Orbit): Orbit {
  return { azimuth: o.azimuth, elevation: clamp(o.elevation, -1.45, 1.45), distance: clamp(o.distance, 1.3, 6) };
}

/** Keyboard control. Returns null for keys the scene does not handle. */
export function orbitForKey(o: Orbit, key: string): Orbit | null {
  switch (key) {
    case 'ArrowLeft':
      return clampOrbit({ ...o, azimuth: o.azimuth - STEP });
    case 'ArrowRight':
      return clampOrbit({ ...o, azimuth: o.azimuth + STEP });
    case 'ArrowUp':
      return clampOrbit({ ...o, elevation: o.elevation + STEP });
    case 'ArrowDown':
      return clampOrbit({ ...o, elevation: o.elevation - STEP });
    case '+':
    case '=':
      return clampOrbit({ ...o, distance: o.distance / 1.15 });
    case '-':
    case '_':
      return clampOrbit({ ...o, distance: o.distance * 1.15 });
    case '0':
    case 'Home':
      return DEFAULT_ORBIT;
    default:
      return null;
  }
}

/**
 * Camera position for an orbit. The framing assumes a landscape canvas (aspect ≥ 1.7); narrower
 * canvases move the camera back so the whole torus still fits horizontally.
 */
export function cameraPosition(o: Orbit, extent: number, aspect = 2): [number, number, number] {
  const d = o.distance * extent * Math.max(1, 1.5 / Math.max(aspect, 0.3));
  return [d * Math.cos(o.elevation) * Math.cos(o.azimuth), d * Math.cos(o.elevation) * Math.sin(o.azimuth), d * Math.sin(o.elevation)];
}

// ---------------------------------------------------------------------------------------------
// |B|(θ*) chart
// ---------------------------------------------------------------------------------------------


// ---------------------------------------------------------------------------------------------
// Cross-section inset (SVG)
// ---------------------------------------------------------------------------------------------

export interface Tick {
  value: number;
  pos: number;
}

export interface InsetLayout {
  width: number;
  height: number;
  plot: { x0: number; y0: number; x1: number; y1: number };
  sampledPath: string;
  boundaryPath: string | null;
  centre: { x: number; y: number };
  xTicks: Tick[];
  yTicks: Tick[];
  /** Pixels per metre (identical on both axes: equal aspect). */
  scale: number;
}

/** "Nice" tick step (1, 2, 2.5 or 5 × 10^k) for roughly `target` ticks. */
export function niceStep(span: number, target = 4): number {
  const raw = span / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * mag;
}

function ticks(lo: number, hi: number, step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.abs(v) < 1e-12 ? 0 : v);
  return out;
}

export function insetLayout(
  cs: { R: number[]; Z: number[] },
  boundary: { R: number[]; Z: number[] } | undefined,
  centre: { R: number; Z: number },
  size: { width: number; height: number; padLeft: number; padBottom: number; pad: number },
): InsetLayout {
  const all = { R: [...cs.R, ...(boundary?.R ?? [])], Z: [...cs.Z, ...(boundary?.Z ?? [])] };
  const rMin = Math.min(...all.R);
  const rMax = Math.max(...all.R);
  const zMin = Math.min(...all.Z);
  const zMax = Math.max(...all.Z);
  const plot = { x0: size.padLeft, y0: size.pad, x1: size.width - size.pad, y1: size.height - size.padBottom };
  const w = plot.x1 - plot.x0;
  const h = plot.y1 - plot.y0;
  const margin = 0.06;
  const spanR = (rMax - rMin) * (1 + 2 * margin);
  const spanZ = (zMax - zMin) * (1 + 2 * margin);
  const scale = Math.min(w / spanR, h / spanZ);
  const rMid = (rMin + rMax) / 2;
  const zMid = (zMin + zMax) / 2;
  const cx = plot.x0 + w / 2;
  const cy = plot.y0 + h / 2;
  const X = (R: number) => cx + (R - rMid) * scale;
  const Y = (Z: number) => cy - (Z - zMid) * scale;
  const path = (p: { R: number[]; Z: number[] }) =>
    p.R.map((R, i) => `${i === 0 ? 'M' : 'L'}${X(R).toFixed(2)},${Y(p.Z[i]!).toFixed(2)}`).join(' ') + ' Z';
  const rLo = rMid - w / 2 / scale;
  const rHi = rMid + w / 2 / scale;
  const zLo = zMid - h / 2 / scale;
  const zHi = zMid + h / 2 / scale;
  const step = niceStep(Math.min(rHi - rLo, zHi - zLo), 4);
  return {
    width: size.width,
    height: size.height,
    plot,
    sampledPath: path(cs),
    boundaryPath: boundary ? path(boundary) : null,
    centre: { x: X(centre.R), y: Y(centre.Z) },
    xTicks: ticks(rLo, rHi, step).map((value) => ({ value, pos: X(value) })),
    yTicks: ticks(zLo, zHi, step).map((value) => ({ value, pos: Y(value) })),
    scale,
  };
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

/** W6: one name for the toroidal angle in this view. The artifact's tube labels write it ζ (VMEC's toroidal angle, the
 * same geometric angle the 3D slice calls φ); the view prints φ. The artifact itself is unchanged. */
export const phiLabel = (label: string) => label.replace(/ζ/g, 'φ');
