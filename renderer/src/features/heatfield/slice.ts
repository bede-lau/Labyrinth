// Pure layout of the magnified cross-section: the poloidal slice at grid plane j, drawn from the artifact's
// surfaces in true R–Z proportions, one path per (surface ring m, θ index i).
import type { HeatfieldArtifact } from './types';

export interface SliceCell {
  /** Ring between surfaces m and m + 1. */
  m: number;
  i: number;
  d: string;
}

/** Grid plane of every diverter (nearest plane to φ_k). */
export function diverterPlanes(art: HeatfieldArtifact): number[] {
  const nPhi = art.grid.nPhi;
  const dPhi = (2 * Math.PI) / nPhi;
  return art.diverters.items.map((d) => ((Math.round(d.phi / dPhi) % nPhi) + nPhi) % nPhi);
}

/** The largest R and Z extent of any plane's LCFS: one scale for every slice. */
function maxSpans(art: HeatfieldArtifact): { R: number; Z: number } {
  const { nTheta, nPhi } = art.grid;
  const s = art.surfaces[art.surfaces.length - 1]!;
  let spanR = 0;
  let spanZ = 0;
  for (let j = 0; j < nPhi; j++) {
    const R = s.R.slice(j * nTheta, (j + 1) * nTheta);
    const Z = s.Z.slice(j * nTheta, (j + 1) * nTheta);
    spanR = Math.max(spanR, Math.max(...R) - Math.min(...R));
    spanZ = Math.max(spanZ, Math.max(...Z) - Math.min(...Z));
  }
  return { R: spanR, Z: spanZ };
}

const spanCache = new WeakMap<HeatfieldArtifact, { R: number; Z: number }>();

export function sliceLayout(
  art: HeatfieldArtifact, j: number, box: { width: number; height: number; padLeft: number; padBottom: number; pad: number },
): { cells: SliceCell[] } {
  const { nTheta } = art.grid;
  const surfaces = art.surfaces;
  const lcfs = surfaces[surfaces.length - 1]!;
  let spans = spanCache.get(art);
  if (!spans) {
    spans = maxSpans(art);
    spanCache.set(art, spans);
  }
  const plot = { x0: box.padLeft, y0: box.pad, x1: box.width - box.pad, y1: box.height - box.padBottom };
  const w = plot.x1 - plot.x0;
  const h = plot.y1 - plot.y0;
  const margin = 0.1;
  const scale = Math.min(w / (spans.R * (1 + 2 * margin)), h / (spans.Z * (1 + 2 * margin)));
  const at = (m: number, i: number) => {
    const c = j * nTheta + (((i % nTheta) + nTheta) % nTheta);
    return [surfaces[m]!.R[c]!, surfaces[m]!.Z[c]!] as const;
  };
  const Rs = lcfs.R.slice(j * nTheta, (j + 1) * nTheta);
  const Zs = lcfs.Z.slice(j * nTheta, (j + 1) * nTheta);
  const rMid = (Math.min(...Rs) + Math.max(...Rs)) / 2;
  const zMid = (Math.min(...Zs) + Math.max(...Zs)) / 2;
  const cx = plot.x0 + w / 2;
  const cy = plot.y0 + h / 2;
  const X = (R: number) => cx + (R - rMid) * scale;
  const Y = (Z: number) => cy - (Z - zMid) * scale;
  const pt = (R: number, Z: number) => `${X(R).toFixed(2)},${Y(Z).toFixed(2)}`;

  const cells: SliceCell[] = [];
  for (let m = 0; m < surfaces.length - 1; m++) {
    for (let i = 0; i < nTheta; i++) {
      const a = at(m, i);
      const b = at(m, i + 1);
      const c = at(m + 1, i + 1);
      const d = at(m + 1, i);
      cells.push({ m, i, d: `M${pt(...a)} L${pt(...b)} L${pt(...c)} L${pt(...d)} Z` });
    }
  }
  return { cells };
}

/** Mean of a cell's four corner values (surfaces m, m+1 × θ indices i, i+1); values at m·nTheta + i. */
export function cellMean(values: Float64Array, m: number, i: number, nTheta: number): number {
  const i1 = (i + 1) % nTheta;
  return (values[m * nTheta + i]! + values[m * nTheta + i1]! + values[(m + 1) * nTheta + i]! + values[(m + 1) * nTheta + i1]!) / 4;
}

