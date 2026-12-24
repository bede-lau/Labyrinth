// "Slice through the plasma": a flat cut at any angle round the ring, on the sampled surface, coloured by the running model's
// temperature. The 3D model's own cut stays where it is.
import { useMemo, useState } from 'react';
import { plasmaMaterials } from '../../design/tokens';
import { LogTicks } from '../heatfield/LogTicks';
import { toMK, type ColourRanges } from '../heatfield/scene';
import type { Simulation } from '../heatfield/sim';
import { diverterPlanes } from '../heatfield/slice';
import type { HeatfieldArtifact } from '../heatfield/types';
import { CrossSectionInset } from './CrossSectionInset';
import { tubeMarkers } from './model';
import type { GeometryArtifact, Tube } from './types';

/** The grid plane of the 3D model's cut: the one nearest the tube's centre. */
export const tubePlane = (art: HeatfieldArtifact, tube: Tube) => Math.round((tube.zetaCenterDeg * art.grid.nPhi) / 360) % art.grid.nPhi;

export interface SliceHeat { art: HeatfieldArtifact; sim: Simulation; ranges: ColourRanges }

export function SliceFold({ g, tube, heat }: { g: GeometryArtifact; tube: Tube; heat?: SliceHeat }) {
  const [manualPlane, setManualPlane] = useState<number | null>(null);
  const s = g.surface;
  const art = heat?.art;
  const [, centre] = tubeMarkers(tube);
  const plane = manualPlane ?? (art ? tubePlane(art, tube) : 0);
  const angle = art ? (360 * plane) / art.grid.nPhi : tube.crossSection.zetaDeg;
  const atCentre = Math.abs(angle - tube.crossSection.zetaDeg) < 0.0001;
  const section = useMemo(() => {
    if (!art || atCentre) return tube.crossSection;
    const phi = (angle * s.nPhi) / 360;
    const j = Math.floor(phi),
      f = phi - j;
    const R: number[] = [],
      Z: number[] = [];
    for (let i = 0; i < s.nTheta; i++) {
      const a = (j * s.nTheta + i) * 3,
        b = (((j + 1) % s.nPhi) * s.nTheta + i) * 3;
      const radius = (k: number) => Math.hypot(s.positions[k]!, s.positions[k + 1]!);
      R.push((1 - f) * radius(a) + f * radius(b));
      Z.push((1 - f) * s.positions[a + 2]! + f * s.positions[b + 2]!);
    }
    return { R, Z, zetaDeg: angle };
  }, [s, art, atCentre, angle, tube]);
  const lastSurface = art?.surfaces.at(-1);
  const boundary = atCentre
    ? s.boundary?.[tube.id]
    : art && lastSurface
      ? {
          R: lastSurface.R.slice(plane * art.grid.nTheta, (plane + 1) * art.grid.nTheta),
          Z: lastSurface.Z.slice(plane * art.grid.nTheta, (plane + 1) * art.grid.nTheta),
        }
      : undefined;
  return <CrossSectionInset tube={tube} section={section} boundary={boundary} showCentre={atCentre}
    centre={{ R: centre!.sample.R, Z: centre!.sample.Z }}
    heat={heat ? { art: heat.art, sim: heat.sim, plane, range: heat.ranges.sliceT } : undefined}
    controls={heat && <div className="geo-section-tools">
      <label title="Toroidal angle φ: how far round the ring the slice is (360° is the same place as 0°)">
        Angle round the ring <b className="lab-num">{Math.round(angle)}°</b>
        <input type="range" min="0" max={heat.art.grid.nPhi - 1} value={plane} aria-valuetext={`${Math.round(angle)} degrees`}
          onChange={(e) => setManualPlane(Number(e.target.value))} />
      </label>
      <div role="group" aria-label="Go to divertor">
        {diverterPlanes(heat.art).map((j, k) => <button type="button" key={j} className="hf-btn" aria-label={`Go to D${k + 1}`}
          aria-pressed={plane === j} onClick={() => setManualPlane(j)}>D{k + 1}</button>)}
      </div>
      <div className="plasma-scale">
        <span>{toMK(heat.ranges.sliceT[0]).toFixed(0)}</span>
        <span className="plasma-scale__bar">
          <i style={{ background: `linear-gradient(to right,${plasmaMaterials.temperature.join(',')})` }} />
          <LogTicks lo={toMK(heat.ranges.sliceT[0])} hi={toMK(heat.ranges.sliceT[1])} scale="linear" />
        </span>
        <span>{toMK(heat.ranges.sliceT[1]).toFixed(1)} <abbr title="megakelvin: a million kelvin (1 MK = 1 000 000 K)">MK</abbr></span>
      </div>
    </div>} />;
}
