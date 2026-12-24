import type { HeatfieldArtifact } from '../heatfield/types';
import type { Simulation } from '../heatfield/sim';
import { sampleRZ, toXYZ } from '../heatfield/scene';
// Version 14 (D-056): the drawn control coils are lit by the event's DC current I_cc,k (Simulation.event).
import { plasmaMaterials } from '../../design/tokens';
import { EVENT_DIVERTORS } from '../heatfield/event';
import { dcCoilCurrentsKA } from './fieldChange';
import { tm5hLoopOf } from './tm5hLoopSim';
import { CC_ON_A } from './tm5hLoop';
import { tempColor } from './guard/tempColor';

// Sub-bin maximum of the parabola through the three hottest adjacent samples.
export function peakOffset(values: ArrayLike<number>, peak: number) {
  if (peak === 0 || peak === values.length - 1) return 0;
  const left = values[peak-1]!, right = values[peak+1]!;
  const curvature = left + right - 2*values[peak]!;
  return curvature < 0 ? Math.max(-0.5, Math.min(0.5, (left-right)/(2*curvature))) : 0;
}

// The level at which a tile is fully amber and the warning colour starts (fraction of the way from the coolant to
// the tile limit, both in °C).
export const WARN_LEVEL = 0.78;

// Tile colour on an absolute °C scale (display only). warm: graphite → amber, rising as the square root of the level
// so a tile at a few hundred °C is visibly warm (with W7-X's wetted area the tiles sit near 200 °C, D-053; the old
// squared ramp showed that as ~2 % colour). hot: amber → warning colour, only from WARN_LEVEL to the limit, so the
// warning colour still means "near the limit" and never marks a cool tile. Above WARN_LEVEL the base is fully amber
// (the old squared ramp was 0.61–1 there), so that band reads slightly brighter. limitC > coolC always (parameters).
export function tileWarmth(tempC: number, coolC: number, limitC: number) {
  const level = Math.max(0, (tempC - coolC) / (limitC - coolC));
  return {
    warm: Math.min(1, Math.sqrt(level / WARN_LEVEL)),
    hot: Math.max(0, Math.min(1, (level - WARN_LEVEL) / (1 - WARN_LEVEL))),
  };
}

type Three = typeof import('three');

/** kA: a coil current below this counts as off (dim). Display only. */
export const COIL_OFF_KA = 1e-3;
/** Glow of a coil carrying any current: a floor, so a coil at ~0.5 kA of the 2.5 kA cap is clearly lit. Display only. */
export const COIL_GLOW_FLOOR = 0.5;

/**
 * Version 14 (D-056): how brightly a schematic control coil is lit, in [0, 1]. 0 (dim, the coil's steel colour) when it
 * carries no current (|I_cc,k| < COIL_OFF_KA, or no event current for this divertor); otherwise COIL_GLOW_FLOOR rising
 * linearly with |I_cc,k| / I_cc,max to 1 at the 2.5 kA cap. Display only: the floor makes "on" visible, not a measure.
 */
export function coilGlow(icc: number | undefined, cap: number): number {
  if (icc === undefined || !Number.isFinite(icc) || !(cap > 0) || Math.abs(icc) < COIL_OFF_KA) return 0;
  return Math.min(1, COIL_GLOW_FLOOR + (1 - COIL_GLOW_FLOOR) * (Math.abs(icc) / cap));
}

/**
 * Version 14 (D-056): the colour levels of the drawn end tile of an event divertor from its end-tile load/rating.
 * warm rises with the ratio up to the loop margin; hot (the warning colour) from the margin to the rating, full at and
 * over it. Display only: heat flux against rating, not a temperature. Against the 5 MW/m² end-tile rating (D-057) the
 * W7-X load sits near half of it, so the tile shows dim to warm, never the warning colour unless computed near or over.
 */
export function edgeTileShade(ratio: number, margin: number) {
  const r = Number.isFinite(ratio) ? Math.max(0, ratio) : 0;
  const m = margin > 0 && margin < 1 ? margin : 0.9;
  return {
    warm: Math.min(1, r / m),
    hot: r >= 1 ? 1 : Math.max(0, (r - m) / (1 - m)),
  };
}

/** kA: the glow scale's cap when no event is attached (the event's coilCurrentMax, 2.5 kA). Display only. */
export const TM5H_COIL_CAP_KA = 2.5;

// Offset of the drawn control coil outward from the LCFS (m): behind the target bank (drawn at 0.12 m).
export const COIL_OFFSET = 0.3;

/**
 * The closed outline of a schematic saddle-loop control coil behind divertor `phi`'s target: a rectangle on the surface
 * offset COIL_OFFSET outward, φ ± σ_cφ/2 toroidally (sigmaCoilPhi ≈ 0.2 rad, ~1 m at R ≈ 5.5 m) and θ_d ± σ_cθ/2
 * poloidally (sigmaCoilTheta). Both widths are estimates from the coil size: the drawing is schematic.
 */
export function saddleLoop(T: Three, art: HeatfieldArtifact, phi: number) {
  const { nTheta, nPhi } = art.grid;
  const surface = art.surfaces[art.surfaces.length - 1]!;
  const P = art.model.parameters;
  const dPhi = P.sigmaCoilPhi.value / 2, dTheta = P.sigmaCoilTheta.value / 2;
  const t0 = art.diverters.thetaCentre;
  const at = (theta: number, ph: number) => {
    const [r, z] = sampleRZ(surface, nTheta, nPhi, theta, ph);
    const [ra, za] = sampleRZ(art.surfaces[0]!, nTheta, nPhi, 0, ph);
    const len = Math.hypot(r - ra, z - za) || 1;
    return new T.Vector3(...toXYZ(r + (COIL_OFFSET * (r - ra)) / len, z + (COIL_OFFSET * (z - za)) / len, ph));
  };
  const n = 8;
  const pts: InstanceType<Three['Vector3']>[] = [];
  const side = (a: [number, number], b: [number, number]) => {
    for (let i = 0; i < n; i++) pts.push(at(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n));
  };
  const c: [number, number][] = [[t0 - dTheta, phi - dPhi], [t0 - dTheta, phi + dPhi], [t0 + dTheta, phi + dPhi], [t0 + dTheta, phi - dPhi]];
  c.forEach((corner, i) => side(corner, c[(i + 1) % 4]!));
  return new T.CatmullRomCurve3(pts, true, 'centripetal');
}

// Schematic armoured targets, enlarged for inspection. The glowing band
// shows the calculated tile temperature. The marker follows the strike load.
export function buildTargets(T: Three, art: HeatfieldArtifact) {
  const { nTheta, nPhi } = art.grid;
  const surface = art.surfaces[art.surfaces.length - 1]!;
  const group = new T.Group();
  const segment = new T.BoxGeometry(1, 1, 1);
  const dark = new T.Color(plasmaMaterials.targetCold),
    hot = new T.Color(plasmaMaterials.targetHot);
  const warm = new T.Color(plasmaMaterials.targetWarm);
  const steel = new T.Color(plasmaMaterials.vessel);
  const halfSpan = art.diverters.halfWidthTheta + 0.35;
  const count = 15;
  const targets = art.diverters.items.map(({ id, phi }, k) => {
    const bank = new T.Group();
    const frameMat = new T.MeshMatcapMaterial({ color: steel });
    bank.name = id + ' tiled divertor';
    const point = (theta: number) => {
      const [r, z] = sampleRZ(surface, nTheta, nPhi, theta, phi);
      const [ra, za] = sampleRZ(art.surfaces[0]!, nTheta, nPhi, 0, phi);
      const len = Math.hypot(r - ra, z - za) || 1;
      return new T.Vector3(...toXYZ(r + (0.12 * (r - ra)) / len, z + (0.12 * (z - za)) / len, phi));
    };
    const tiles = Array.from({ length: count }, (_, i) => {
      const step = (2 * halfSpan) / count;
      const theta = art.diverters.thetaCentre - halfSpan + (i + 0.5) * step;
      const left = point(theta - step / 2),
        right = point(theta + step / 2);
      const tan = right.clone().sub(left).normalize();
      const along = new T.Vector3(-Math.sin(phi), Math.cos(phi), 0);
      const normal = along.clone().cross(tan).normalize();
      const basis = new T.Matrix4().makeBasis(along, tan, normal);
      const m = new T.MeshBasicMaterial({ color: dark.clone() });
      const tile = new T.Mesh(segment, m);
      tile.position.copy(point(theta));
      tile.quaternion.setFromRotationMatrix(basis);
      tile.scale.set(0.97, Math.max(0.012, left.distanceTo(right) * 0.87), 0.105);
      bank.add(tile);
      const frame = new T.Mesh(segment, frameMat);
      frame.quaternion.copy(tile.quaternion);
      frame.scale.set(1.13, left.distanceTo(right) * 1.03, 0.06);
      frame.position.copy(tile.position).addScaledVector(normal, -0.065);
      bank.add(frame);
      const u = ((theta * nTheta) / (2 * Math.PI) + nTheta) % nTheta;
      return { tile, m, idx: k * nTheta + Math.floor(u), next: k * nTheta + ((Math.floor(u) + 1) % nTheta), f: u % 1 };
    });
    // Version 14 (D-056): a schematic W7-X control coil (saddle loop) behind the target, σ_cφ wide in φ (~1 m at the
    // drawn R, an estimate from the coil size) and σ_cθ tall in θ; lit by coilGlow (dim at 0, from half brightness with any current). The event
    // models four divertors (D1–D4); a fifth drawn target has no event current and stays dim.
    // Version 14 (D-056), D-057: the event's end tile (the top surface of the last tile, zone id "edge"), drawn as one
    // extra tile beyond the bank's first end (schematic: which end of the target faces the pumping gap is not modelled),
    // coloured by its heat flux against its rating (the artifact's ratingEdge; edgeTileShade), not by temperature. Only
    // the event's four divertors have one; hidden until the plasma is started.
    let edgeTile: { mesh: InstanceType<Three['Mesh']>; m: InstanceType<Three['MeshBasicMaterial']> } | null = null;
    if (k < EVENT_DIVERTORS) {
      const first = tiles[0]!.tile, second = tiles[1]!.tile;
      const m = new T.MeshBasicMaterial({ color: dark.clone() });
      const mesh = new T.Mesh(segment, m);
      mesh.position.copy(first.position).multiplyScalar(2).sub(second.position);
      mesh.quaternion.copy(first.quaternion);
      mesh.scale.copy(first.scale);
      mesh.name = id + ' end tile (schematic position)';
      bank.add(mesh);
      edgeTile = { mesh, m };
    }
    const coilMat = new T.MeshBasicMaterial({ color: steel.clone() });
    const coil = new T.Mesh(new T.TubeGeometry(saddleLoop(T, art, phi), 96, 0.022, 6, true), coilMat);
    coil.name = id + ' control coil (schematic' + (k < 4 ? ')' : ', not in the event model)');
    coil.userData = { schematic: true, glow: 0 };
    bank.add(coil);
    group.add(bank);
    return { bank, frameMat, tiles, loadsAtTiles: new Float64Array(count), coil, coilMat, edgeTile };
  });
  const sweepMat = new T.MeshBasicMaterial({ color: plasmaMaterials.tracer });
  const beacon = new T.TorusGeometry(0.16, 0.022, 8, 28);
  const markers = targets.map(({ bank }) => {
    const marker = new T.Mesh(beacon, sweepMat);
    bank.add(marker);
    return marker;
  });
  const coilOn = new T.Color(plasmaMaterials.tracer);
  // D-065: in the ECRH scenario a lit coil shows its current's direction, in the field-change layer's two colours.
  const coilPlus = new T.Color(plasmaMaterials.fieldChange.at(-1)!), coilMinus = new T.Color(plasmaMaterials.fieldChange[0]!);
  const weakSpot = new T.Color();
  return {
    group,
    /** The schematic control coil drawn behind each target, in the targets' order. */
    coils: targets.map(({ coil }) => coil),
    /** The event's end tile drawn on each target (null for a target outside the event), in the targets' order. */
    edgeTiles: targets.map(({ edgeTile }) => edgeTile?.mesh ?? null),
    update(sim: Simulation, visible?: readonly boolean[]) {
      const loads = sim.stripLoads();
      const {tileLimit, Tcool} = sim.model.params;
      // D-061: in the W7-X ECRH scenario the TM5h loop's n = 2 pattern instead (dcCoilCurrentsKA); brightness from |I|.
      const tm5h = tm5hLoopOf(sim);
      const icc = sim.event || tm5h ? dcCoilCurrentsKA(sim) : undefined;
      const tm5hTemps = tm5h?.divertorTemps();
      // Only once the plasma is started: before it the sample is the run's coils-off starting state, not the plasma's.
      const ratio = sim.event?.started ? sim.event.sample.ratio : undefined;
      const margin = sim.event?.p.loopMargin ?? 0.9;
      const cap = tm5h ? CC_ON_A / 1000 : sim.event?.p.coilCurrentMax ?? TM5H_COIL_CAP_KA;
      targets.forEach(({ bank, frameMat, tiles, loadsAtTiles, coil, coilMat, edgeTile }, k) => {
        bank.visible = visible?.[k] !== false;
        const glow = coilGlow(icc?.[k], cap);
        coil.userData.glow = glow;
        coilMat.color.copy(steel).lerp(tm5h ? (icc![k]! > 0 ? coilPlus : coilMinus) : coilOn, glow);
        if (edgeTile) {
          const r = ratio?.[k]?.[0];
          edgeTile.mesh.visible = r !== undefined;
          const shade = edgeTileShade(r ?? 0, margin);
          edgeTile.m.color.copy(dark).lerp(warm, shade.warm).lerp(hot, shade.hot);
          edgeTile.mesh.userData.ratio = r;
        }
        const peakTile = sim.peakTileC(k);
        // The bank rim makes a narrow hot footprint visible from across the torus. D-065: in the ECRH scenario the rim and
        // the middle tiles show the module's upper-unit TM5h (the middle tile) in the thermometers' colours. A main tile
        // near or over its own limit still wins (the 1200 °C warning).
        const showTm5h = tm5hTemps !== undefined && peakTile < 0.85 * tileLimit;
        if (showTm5h) {
          weakSpot.set(tempColor(tm5hTemps[k]!));
          frameMat.color.copy(weakSpot);
        } else frameMat.color.copy(steel).lerp(hot, T.MathUtils.smoothstep(peakTile, 0.85 * tileLimit, tileLimit));
        let peak = -Infinity,
          peakIndex = 0;
        tiles.forEach(({ m, idx, next, f }, i) => {
          const load = loads[idx]! * (1 - f) + loads[next]! * f;
          loadsAtTiles[i] = load;
          const temp = sim.state.tiles[idx]! * (1 - f) + sim.state.tiles[next]! * f;
          // Graphite when at coolant temperature, amber as it warms, the warning colour only near the limit.
          const shade = tileWarmth(temp, Tcool, tileLimit);
          m.color.copy(dark).lerp(warm, shade.warm);
          m.color.lerp(hot, shade.hot);
          if (showTm5h && Math.abs(i - (count - 1) / 2) <= 1) m.color.copy(weakSpot);
          if (load > peak) {
            peak = load;
            peakIndex = i;
          }
        });
        const marker = markers[k]!;
        marker.visible = !!sim.coils[k];
        const offset = peakOffset(loadsAtTiles, peakIndex);
        const tile = tiles[peakIndex]!.tile;
        const neighbour = tiles[peakIndex + Math.sign(offset)]!.tile;
        marker.scale.setScalar(sim.coils[k]!);
        marker.position.copy(tile.position).lerp(neighbour.position, Math.abs(offset));
        marker.quaternion.copy(tile.quaternion).slerp(neighbour.quaternion, Math.abs(offset));
        marker.translateZ(0.1);
      });
    },
  };
}
