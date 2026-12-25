import { bmagColor, type ThemeName } from '../../design';
import { particleMarks } from './particleMarks';
import type { ParticleTracks } from './particleTracks';
import type { TubeField } from './tubeResponse';
import { rampColor, sceneTheme } from '../../design/sceneTheme';
import { plasmaMaterials } from '../../design/tokens';
import type { Group, MeshBasicMaterial } from 'three';
import { buildContent as buildTubes } from './FluxScene';
import { buildTargets } from './divertorTargets';
import { buildFlowArrows } from './flowArrows';
import { coreEnergyOf, type HeatingScenarioId } from './heatedEdge';
import { fieldChangeCells, fieldChangeRange } from './fieldChange';
import { buildReactorHardware } from './reactorHardware';
import type { SceneModel } from './model';
import type { HeatSceneProps, SceneContent } from '../heatfield/HeatScene';
import { LUT_SIZE, writeColors } from '../heatfield/scene';
import type { HeatfieldArtifact } from '../heatfield/types';

type Three = typeof import('three');
/** How far a target behind the plasma fades towards the background (display only). */
const VEIL_OPACITY = 0.6;
export const HEAT_STOPS = plasmaMaterials.temperature;
export interface Layers {
  heat: boolean;
  /** The coils' change in the edge field, ΔB/B₀, on the surface (replaces the temperature colours while on). */
  field: boolean;
  hardware: boolean;
  particles: boolean;
  lines: boolean;
}

/** Colour the plasma by its heat or by the field change: both use its surface, so exactly one is always on. */
export function showSurface(current: Layers, surface: 'heat' | 'field'): Layers {
  return { ...current, heat: surface === 'heat', field: surface === 'field' };
}

function heatPalette(three: Three) {
  const out = new Float32Array(LUT_SIZE * 3);
  const color = new three.Color();
  for (let i = 0; i < LUT_SIZE; i++) {
    const [r, g, b] = rampColor(HEAT_STOPS, i / (LUT_SIZE - 1));
    color.setRGB(r, g, b, three.SRGBColorSpace).toArray(out, i * 3);
  }
  return out;
}

/** How much of the ring's surface is drawn: a small bite shows the hot core, and the ring still reads as a ring (D-066). */
export const RING_DRAWN = 0.92;
/** With Field lines on, the cut is wider: the two sampled lines run inside the plasma and show through it. */
export const RING_DRAWN_LINES = 0.72;
/**
 * The ring's shading (display only, D-067): its brightness where it turns away from the viewer and from a light above, as a
 * share of the unshaded colour (linear light). It scales all three channels alike, so hue, which carries the temperature,
 * stays; the field-change map is not shaded, since its lightness carries the size of the change.
 */
export const RING_SHADE_MIN = 0.42;

export function mountPlasmaLayers(three: Three, content: SceneContent, art: HeatfieldArtifact, tubes: SceneModel,
  response: TubeField, theme: ThemeName, tracks: ParticleTracks, getLayers: () => Layers, scenario?: HeatingScenarioId, still: () => boolean = () => false) {
  const sample = buildTubes(three, tubes);
  content.group.add(sample);
  const trace = sample.getObjectByName('tube-'+response.tube.id) as import('three').Mesh<import('three').TubeGeometry>;
  const {path, tubularSegments, radialSegments} = trace.geometry.parameters;
  const rings = Array.from({length:tubularSegments+1}, (_, i) =>
    path.getUtoTmapping(i/tubularSegments, 0)*(response.tube.samples.length-1));
  const colors = trace.geometry.getAttribute('color');
  const [bMin, bMax] = response.tube.bmagRange;
  const palette = Array.from({length:256},(_,i)=>{
    const [r,g,b] = bmagColor(i/255,theme);
    return new three.Color().setRGB(r,g,b,three.SRGBColorSpace);
  });
  let lastDrive = '';

  const targets = buildTargets(three, art);
  content.group.add(targets.group);
  content.plates.visible = false; // The tiled target banks occupy these footprints.
  const heat = heatPalette(three);
  const { nPhi, nTheta } = art.grid;
  // Repeat the index buffer so a moving cutaway can cross 0 degrees without moving its vertices.
  const shell = content.surface.geometry;
  const index = shell.index!;
  const repeated = new Uint32Array(2 * index.count);
  repeated.set(index.array);
  repeated.set(index.array, index.count);
  shell.computeVertexNormals(); // before the index is doubled; the shading below reads them
  shell.setIndex(new three.BufferAttribute(repeated, 1));
  const material = content.surface.material as MeshBasicMaterial;
  // Interpolate the scalar first, then evaluate its colour at each rendered
  // pixel. Zoom retains the palette's isotherms between solver samples.
  const temperature = new three.Float32BufferAttribute(new Float32Array(nTheta*nPhi),1);
  temperature.setUsage(three.DynamicDrawUsage);
  shell.setAttribute('edgeTemperature', temperature);
  // The coils' change in the edge field, ΔB/B₀ per cell, for the field-change layer (a diverging map, ±ε).
  const fieldChange = new three.Float32BufferAttribute(new Float32Array(nTheta*nPhi),1);
  fieldChange.setUsage(three.DynamicDrawUsage);
  shell.setAttribute('edgeFieldChange', fieldChange);
  const FIELD_STOPS = plasmaMaterials.fieldChange;
  const fieldMode = {value: false};
  const fieldRange = {value: art.model.parameters.epsilon.value};
  const heatMode = {value: false};
  const heatRange = {value: new three.Vector2()};
  material.onBeforeCompile = shader => {
    shader.uniforms.showEdgeHeat = heatMode;
    shader.uniforms.edgeRange = heatRange;
    shader.uniforms.edgePalette = {value: HEAT_STOPS.map(stop => new three.Color(stop))};
    shader.uniforms.showFieldChange = fieldMode;
    shader.uniforms.fieldRange = fieldRange;
    shader.uniforms.fieldPalette = {value: FIELD_STOPS.map(stop => new three.Color(stop))};
    shader.vertexShader = 'attribute float edgeTemperature; attribute float edgeFieldChange; varying float vEdgeT; varying float vEdgeDB; varying vec3 vEdgeN; varying vec3 vEdgeP;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvEdgeT = edgeTemperature;\nvEdgeDB = edgeFieldChange;\nvEdgeN = normalMatrix * normal;\nvEdgeP = (modelViewMatrix * vec4(position, 1.0)).xyz;');
    // The palettes' sizes come from the token lists, so a ramp can change length (D-038).
    const last = HEAT_STOPS.length - 1;
    const lastF = FIELD_STOPS.length - 1;
    shader.fragmentShader = `varying float vEdgeT; varying float vEdgeDB; varying vec3 vEdgeN; varying vec3 vEdgeP; uniform bool showEdgeHeat; uniform bool showFieldChange; uniform float fieldRange; uniform vec2 edgeRange; uniform vec3 edgePalette[${last + 1}]; uniform vec3 fieldPalette[${lastF + 1}];\n` +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (showEdgeHeat) {
        float t = ${last}.0 * clamp((vEdgeT - edgeRange.x)/(edgeRange.y - edgeRange.x),0.0,1.0);
        int i = min(${last - 1},int(floor(t)));
        diffuseColor.rgb = mix(edgePalette[i],edgePalette[i+1],t-float(i));
        // Both faces are drawn: turn the normal towards the viewer, then light it from the viewer and from above.
        vec3 toEye = normalize(-vEdgeP);
        vec3 n = normalize(vEdgeN);
        if (dot(n, toEye) < 0.0) n = -n;
        float lit = 0.5 * dot(n, toEye) + 0.5 * max(0.0, dot(n, normalize(vec3(-0.35, 0.85, 0.4))));
        diffuseColor.rgb *= mix(${RING_SHADE_MIN.toFixed(2)}, 1.0, smoothstep(0.1, 0.9, lit));
      }
      if (showFieldChange) {
        float u = ${lastF}.0 * clamp(0.5 + 0.5 * vEdgeDB / fieldRange, 0.0, 1.0);
        int f = min(${lastF - 1},int(floor(u)));
        diffuseColor.rgb = mix(fieldPalette[f],fieldPalette[f+1],u-float(f));
      }`);
  };
  material.transparent = true;
  material.opacity = 0.94;
  material.depthWrite = false;
  content.surface.renderOrder = 1;
  content.outline.visible = false;
  // Depth cue: the plasma starts almost clear, so a target behind it would look as near as one in front. The targets
  // mark the stencil; the veil (the plasma's own shape, first in the see-through pass) fades marked pixels that lie
  // behind the plasma towards the background, once per pixel.
  targets.group.traverse(o => {
    const m = (o as import('three').Mesh).material as MeshBasicMaterial | undefined;
    if (m) Object.assign(m, {stencilWrite: true, stencilRef: 1, stencilZPass: three.ReplaceStencilOp});
  });
  const veil = new three.Mesh(shell, new three.MeshBasicMaterial({
    color: sceneTheme(theme).background, side: three.DoubleSide, transparent: true, opacity: VEIL_OPACITY, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: three.EqualStencilFunc, stencilZPass: three.ZeroStencilOp,
  }));
  veil.name = 'Veil over targets behind the plasma';
  veil.renderOrder = -1;
  content.group.add(veil);
  const N = art.surfaces.length * nTheta;
  const section = new three.BufferGeometry();
  const position = new three.Float32BufferAttribute(new Float32Array(N * 3), 3);
  const color = new three.Float32BufferAttribute(new Float32Array(N * 3), 3);
  section.setAttribute('position', position);
  section.setAttribute('color', color);
  const faces: number[] = [];
  for (let m = 1; m < art.surfaces.length; m++) {
    for (let i = 0; i < nTheta; i++) {
      const a = (m - 1) * nTheta + i;
      const b = (m - 1) * nTheta + (i + 1) % nTheta;
      faces.push(a, a + nTheta, b + nTheta, a, b + nTheta, b);
    }
  }
  section.setIndex(faces);
  const cap = new three.Mesh(section, new three.MeshBasicMaterial({ vertexColors: true, side: three.DoubleSide }));
  cap.name = 'Thermal cross-section';
  cap.frustumCulled = false;
  content.group.add(cap);

  // Follow the innermost VMEC surface through the torus. A translucent
  // cutaway reveals the heating core until the edge fills in around it.
  const axis = art.surfaces[0]!;
  const spine = Array.from({length: nPhi}, (_, j) => {
    const phi = 2 * Math.PI * j / nPhi;
    const r = axis.R[j * nTheta]!;
    return new three.Vector3(r * Math.cos(phi), r * Math.sin(phi), axis.Z[j * nTheta]!);
  });
  const corePath = new three.CatmullRomCurve3(spine, true);
  const core = new three.Group();
  core.name = 'Toroidal heating core';
  const glow = [0.075, 0.16, 0.28].map(radius => {
    const material = new three.MeshBasicMaterial({color: plasmaMaterials.tracer, transparent: true, depthWrite: false});
    const tube = new three.Mesh(new three.TubeGeometry(corePath, 144, radius, 10, true), material);
    core.add(tube);
    return material;
  });
  content.group.add(core);
  const particles = particleMarks(three, tracks);
  content.group.add(particles.group);
  const flow = buildFlowArrows(three, art, theme);
  content.group.add(flow.group);
  // How far the core has filled: its stored energy over the steady value (0-D energy balance, τ_E ≈ 0.13 s), so the
  // surface fills in at the plasma's own pace (it was a 0.45–3.6 s ramp in time). FILLED is a display threshold: above
  // it the core counts as full, since the power modulation moves W by a few percent round its steady value.
  const FILLED = 0.9;

  let lastPlane = -1;
  let hardware: Group | undefined;
  return (frame: HeatSceneProps) => {
    const layers = getLayers();
    targets.update(frame.sim);
    const drive = frame.model.drive(frame.sim.coils,frame.sim.absoluteTime).join(',');
    if (drive !== lastDrive) {
      const {field} = response.read();
      rings.forEach((u, index)=>{
        const a = Math.min(field.length-2,Math.floor(u)), f = u-a;
        const strength = field[a]!*(1-f)+field[a+1]!*f;
        const bin = Math.round(255*Math.max(0,Math.min(1,(strength-bMin)/(bMax-bMin))));
        const color = palette[bin]!;
        for(let k=0;k<=radialSegments;k++) colors.setXYZ(index*(radialSegments+1)+k,color.r,color.g,color.b);
      });
      colors.needsUpdate = true;
      lastDrive = drive;
    }
    const time = frame.sim.time;
    const coreEnergy = coreEnergyOf(frame.sim, art, scenario);
    const fill = Math.min(1, coreEnergy.energyAt(frame.sim.absoluteTime) / (FILLED * coreEnergy.steadyEnergy));
    material.opacity = layers.field ? 0.94 : 0.12 + 0.82 * fill;
    content.surface.visible = veil.visible = layers.heat || layers.field;
    cap.visible = layers.heat && time > 0;
    core.visible = layers.heat && time > 0 && fill < 1;
    // The two sampled field lines belong to the field-line layer: without it nothing on the screen explains them.
    sample.visible = layers.lines;
    sample.children[0]!.visible = !layers.heat;
    sample.children[1]!.visible = !layers.heat;
    if (layers.hardware && !hardware) {
      hardware = buildReactorHardware(three);
      content.group.add(hardware);
    }
    if (hardware) hardware.visible = layers.hardware;
    const j = frame.sliceJ;
    if (j !== lastPlane) {
      const phi = 2 * Math.PI * j / nPhi;
      for (const [m, surface] of art.surfaces.entries()) {
        for (let i = 0; i < nTheta; i++) {
          const k = j * nTheta + i;
          position.setXYZ(m * nTheta + i, surface.R[k]! * Math.cos(phi), surface.R[k]! * Math.sin(phi), surface.Z[k]!);
        }
      }
      position.needsUpdate = true;
      lastPlane = j;
    }
    shell.setDrawRange(j * nTheta * 6, Math.round(nPhi * (layers.lines ? RING_DRAWN_LINES : RING_DRAWN)) * nTheta * 6);
    heatMode.value = layers.heat && !layers.field; // exclusive in the UI; field wins if both are ever set
    fieldMode.value = layers.field;
    if (layers.field) {
      fieldChangeCells(frame.sim, fieldChange.array as Float32Array);
      fieldChange.needsUpdate = true;
      fieldRange.value = fieldChangeRange(frame.sim)[1];
    }
    if (layers.heat) {
      temperature.array.set(frame.sim.state.T);
      temperature.needsUpdate = true;
      heatRange.value.set(...frame.ranges.lcfsT);
      const xs = frame.sim.crossSection(j);
      if (core.visible) {
        const energy = three.MathUtils.clamp(xs.T[0]! / frame.ranges.sliceT[1], 0, 1);
        const gain = energy * (1 - fill);
        glow[0]!.opacity = gain;
        glow[1]!.opacity = 0.45 * gain;
        glow[2]!.opacity = 0.2 * gain;
        // Warm stops by their place on the ramp (60 % and 80 %: yellow and orange), whatever its length (D-038).
        glow[1]!.color.set(HEAT_STOPS[Math.round(0.6 * (HEAT_STOPS.length - 1))]!);
        glow[2]!.color.set(HEAT_STOPS[Math.round(0.8 * (HEAT_STOPS.length - 1))]!);
      }
      writeColors(xs.T, frame.ranges.sliceT, heat, color.array as Float32Array);
      color.needsUpdate = true;
    }
    flow.update(frame.sim, layers.heat && time > 0, still());
    particles.group.visible = layers.particles && time > 0;
    if (layers.particles) particles.update();
  };
}
