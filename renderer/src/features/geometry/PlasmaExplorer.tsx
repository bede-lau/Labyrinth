// The W7-X Model view's running discharge: W7-X ECRH, from cold, in the control panel (guard/GuardPanel.tsx) round the 3D scene.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatNumber, type ThemeName } from '../../design';
import { HeatScene, type HeatSceneProps, type HoverPoint } from '../heatfield/HeatScene';
import { usePlayback, usePrefersReducedMotion } from '../heatfield/playback';
import { ARROWS, buildSceneGeometry, toMK, type ColourRanges } from '../heatfield/scene';
import type { Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import '../heatfield/heatfield.css';
import type { TubeField } from './tubeResponse';
import type { ParticleTracks } from './particleTracks';
import { sceneLabels } from './guard/cues';
import { GuardPanel } from './guard/GuardPanel';
import type { SceneModel } from './model';
import { mountPlasmaLayers, type Layers } from './plasmaLayers';
import { SceneViews } from './SceneViews';
import type { Tm5hLoopSim } from './tm5hLoopSim';

interface Props {
  art: HeatfieldArtifact;
  sim: Simulation;
  /** The temperatures and the control loop riding on the simulation. */
  loop: Tm5hLoopSim;
  ranges: ColourRanges;
  tracks: ParticleTracks;
  response: TubeField;
  model: SceneModel;
  theme: ThemeName;
  label: string;
  /** The grid plane of the 3D model's cut. */
  slice: number;
  /** Restart, after the simulation went back to 0. */
  onRestart: () => void;
  /** The experts' details, under the dashboard. */
  details: ReactNode;
}

const INITIAL: Layers = { heat: true, field: false, particles: false, lines: false, hardware: false };
const ORBIT = { azimuth: -1.08, elevation: 0.58, distance: 3.05 };

/** The plasma's temperature under the pointer, in plain units, followed while the model runs. */
function PlasmaReading({ hit, sim, plane }: { hit: HoverPoint; sim: Simulation; plane: number }) {
  const output = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const draw = () => {
      const T = (hit.section ? sim.crossSection(plane) : sim.state).T;
      const keV = hit.interpolation
        ? hit.interpolation.cells.reduce((sum, cell, k) => sum + T[cell]! * hit.interpolation!.weights[k]!, 0)
        : T[hit.cell]!;
      if (output.current) output.current.value = `plasma ${formatNumber(toMK(keV), 1)} million °C`;
    };
    draw();
    return sim.subscribe(draw);
  }, [sim, hit, plane]);
  return <output ref={output} className="geo-probe" aria-label="Plasma temperature here"
    style={{ left: `clamp(5rem, ${hit.x}px, calc(100% - 5rem))`, top: Math.max(0, hit.y - 38) }} />;
}

export function PlasmaExplorer({ art, sim, loop, ranges, tracks, response, model: tubes, theme, label, slice, onRestart, details }: Props) {
  const model = sim.model;
  const geom = useMemo(() => buildSceneGeometry(art, model, model.heatFlow(sim.start, sim.coils), { ...ARROWS, strideTheta: 8, stridePhi: 5 }), [art, model, sim]);
  const store = useMemo(() => ({ subscribe: (fn: () => void) => loop.subscribe(fn), version: () => loop.version }), [loop]);
  const plateIds = useMemo(() => art.diverters.items.map((d) => d.id), [art]);
  // D-065: under reduced motion the discharge still runs (its read-outs change slowly), with the heat streams standing still.
  const still = useRef(false);
  still.current = usePrefersReducedMotion();
  const [layers, setLayers] = useState(INITIAL);
  const latest = useRef(layers);
  latest.current = layers;
  const [hit, setHit] = useState<HoverPoint | null>(null);
  useEffect(() => { setHit(null); }, [layers, slice, tubes]);
  const extend = useCallback<NonNullable<HeatSceneProps['extend']>>(
    (three, content) => mountPlasmaLayers(three, content, art, tubes, response, theme, tracks, () => latest.current, 'ecrh', () => still.current),
    [art, tubes, response, theme, tracks],
  );
  // It starts by itself, from cold with the heating on and the loop off. The end-tile event runs on the same clock.
  const playback = usePlayback(sim, true, () => {});
  useEffect(() => { sim.event?.start(); }, [sim]);

  return <div className="plasma-explorer">
    <GuardPanel sim={loop.guard} {...store} running={playback.playing} setRunning={playback.setPlaying}
      mainLimitC={model.params.tileLimit} onCues={() => sim.refresh()}
      onHeating={(on) => loop.setHeating(on)}
      onLoop={(on) => { loop.setLoop(on); sim.event?.setLoop(on); }}
      onRestart={() => { loop.restart(); sim.event?.setLoop(false); sim.event?.start(); onRestart(); }}
      details={details}>
      <HeatScene inspection initialOrbit={ORBIT} geom={geom} model={model} sim={sim} theme={theme} ranges={ranges}
        colorBy="temperature" showArrows={false} showLines={layers.lines} sliceJ={slice} extend={extend} displayRevision={layers}
        plateReadings={() => sceneLabels(loop, plateIds)}
        onHover={setHit} overlay={hit && <PlasmaReading hit={hit} plane={slice} sim={sim} />}
        label={`${layers.lines ? `${label}, with the plasma` : '3D view of the plasma'}, divertors and control coils`} />
      <SceneViews layers={layers} onChange={setLayers} />
    </GuardPanel>
  </div>;
}
