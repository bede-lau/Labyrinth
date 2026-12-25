// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { buildContent, type HeatSceneProps } from '../heatfield/HeatScene';
import { createParticleTracks } from './particleTracks';
import { fiveTargetScenario } from './heatedEdge';
import { createModel } from '../heatfield/model';
import { buildSceneGeometry, colourRanges } from '../heatfield/scene';
import { Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import { buildSceneModel } from './model';
import { RING_DRAWN, RING_DRAWN_LINES, RING_SHADE_MIN, mountPlasmaLayers } from './plasmaLayers';
import { createTubeField } from './tubeResponse';
import type { GeometryArtifact } from './types';

const load = (name: string) => JSON.parse(readFileSync(resolve(__dirname,'../../../../artifacts/'+name+'.json'),'utf8'));

test('five tracers follow the live readout, and the hardware (W7-X parts only) follows its switch', () => {
  const art: HeatfieldArtifact = fiveTargetScenario(load('heatfield'));
  const geometry: GeometryArtifact = load('geometry');
  const model = createModel(art);
  const sim = new Simulation(model,model.initialState());
  const geom = buildSceneGeometry(art,model,model.heatFlow(sim.state,sim.coils));
  const content = buildContent(THREE,geom,'light');
  const tube = geometry.tubes.find(t=>t.id==='bean')!;
  const response = createTubeField(art,sim,tube,geometry.surface.rho);
  const layers = {heat:true,field:false,hardware:true,particles:true,lines:false};
  const tracks = createParticleTracks(art,sim);
  const update = mountPlasmaLayers(THREE,content,art,buildSceneModel(geometry,'bean','light'),response,'light',tracks,()=>layers);
  const frame:HeatSceneProps = {model,sim,geom,ranges:colourRanges(art,model,sim.state.T),theme:'light',
    colorBy:'temperature',showArrows:false,showLines:false,sliceJ:0,label:'test'};
  update(frame);
  const hardware = content.group.getObjectByName('W7-X vessel and superconducting coils')!;
  expect(hardware.visible).toBe(true);
  expect(content.group.getObjectByName('Tokamak central solenoid · comparison model')).toBeUndefined(); // W7-X has none (D-066)
  const particles = content.group.getObjectByName('Plasma tracers')!;
  expect(particles.children.filter(mark => mark.name.startsWith('P'))).toHaveLength(5);
  sim.advance(30);
  update(frame);
  for (const row of tracks.read()) {
    const head = particles.getObjectByName('P'+row.id) as THREE.Points;
    const pos = head.geometry.getAttribute('position');
    expect([pos.getX(0),pos.getY(0),pos.getZ(0)]).toEqual(Array.from(Float32Array.from(row.position)));
    expect(row.field).toBeGreaterThan(0);
  }
  // No heat-transfer routes are drawn: nothing pipes heat between targets (D-031); the coils change the shares (D-035).
  expect(content.group.getObjectByName('Heat transfer routes')).toBeUndefined();
  // A target behind the plasma is faded: targets mark the stencil, the veil covers marked pixels behind the plasma.
  const veil = content.group.getObjectByName('Veil over targets behind the plasma') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
  expect(veil.geometry).toBe(content.surface.geometry);
  expect(veil.material).toMatchObject({depthTest:true,depthWrite:false,stencilWrite:true,stencilRef:1,stencilFunc:THREE.EqualStencilFunc});
  const tile = content.group.getObjectByName('D1 end tile (schematic position)') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
  expect(tile.material).toMatchObject({stencilWrite:true,stencilRef:1,stencilZPass:THREE.ReplaceStencilOp});
  expect(veil.visible).toBe(true);
  // D-066: the ring is nearly closed (a small bite shows the core), and the two sampled lines come only with Field lines.
  const shell = content.surface.geometry;
  expect(RING_DRAWN).toBeGreaterThan(0.9);
  expect(shell.drawRange.count / (shell.index!.count / 2)).toBeCloseTo(RING_DRAWN, 1);
  const sampled = content.group.getObjectByName('tube-bean')!.parent!;
  const shown = (o: THREE.Object3D | null): boolean => o === null || (o.visible && shown(o.parent));
  expect(shown(sampled)).toBe(false);
  layers.lines=true;update(frame);
  expect(shown(content.group.getObjectByName('tube-bean')!)).toBe(true);
  expect(shell.drawRange.count / (shell.index!.count / 2)).toBeCloseTo(RING_DRAWN_LINES, 1); // the cut opens with them, without moving the slice
  layers.lines=false;update(frame);
  expect(shell.drawRange.count / (shell.index!.count / 2)).toBeCloseTo(RING_DRAWN, 1);
  layers.particles=false;layers.hardware=false;layers.heat=false;update(frame);
  expect(veil.visible).toBe(false);
  expect(particles.visible).toBe(false);
  expect(hardware.visible).toBe(false);
});

test('the ring is shaded by one factor for all three channels, so its hue still reads as temperature; the field map is not (D-067)', () => {
  const art: HeatfieldArtifact = fiveTargetScenario(load('heatfield'));
  const geometry: GeometryArtifact = load('geometry');
  const model = createModel(art);
  const sim = new Simulation(model,model.initialState());
  const content = buildContent(THREE,buildSceneGeometry(art,model,model.heatFlow(sim.state,sim.coils)),'light');
  const tube = geometry.tubes.find(t=>t.id==='bean')!;
  mountPlasmaLayers(THREE,content,art,buildSceneModel(geometry,'bean','light'),createTubeField(art,sim,tube,geometry.surface.rho),'light',
    createParticleTracks(art,sim),()=>({heat:true,field:false,hardware:false,particles:false,lines:false}));
  // Every normal is a unit vector: a missing or zero one would draw a dark patch that no temperature explains.
  const normal = content.surface.geometry.getAttribute('normal');
  expect(normal.count).toBe(content.surface.geometry.getAttribute('position').count);
  for (let i = 0; i < normal.count; i++) expect(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))).toBeCloseTo(1, 3);
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
  (content.surface.material as THREE.MeshBasicMaterial).onBeforeCompile(shader as never, null as never);
  const [heatPart, fieldPart] = shader.fragmentShader.split('if (showFieldChange)');
  expect(heatPart).toContain(`diffuseColor.rgb *= mix(${RING_SHADE_MIN.toFixed(2)}, 1.0,`);
  expect(fieldPart).not.toContain('*=');
  expect(RING_SHADE_MIN).toBeGreaterThanOrEqual(0.4);
});
