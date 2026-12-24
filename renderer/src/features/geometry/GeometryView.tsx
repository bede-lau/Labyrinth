// W7-X Model: the running model in its control panel (D-065, D-066), on the W7-X high-mirror geometry of artifacts/geometry.json
// and the heat model of artifacts/heatfield.json. If the heat model's file fails, the bare geometry and an error that names it.
import { useMemo, useState } from 'react';
import { formatNumber, useResolvedTheme } from '../../design';
import { useArtifact } from '../../lib/artifacts';
import { ArtifactErrorPanel, ArtifactGate } from '../../shell/ArtifactGate';
import { eventInputs } from '../heatfield/event';
import { EventSim } from '../heatfield/sim';
import { checkHeatfield, type HeatfieldArtifact } from '../heatfield/types';
import { Details } from './Details';
import { FluxScene } from './FluxScene';
import { fiveTargetScenario, heatedRanges, startupSimulation } from './heatedEdge';
import { buildSceneModel, phiLabel, tubeById } from './model';
import { createParticleTracks } from './particleTracks';
import { PlasmaExplorer } from './PlasmaExplorer';
import { tubePlane } from './SliceFold';
import { attachTm5hLoop } from './tm5hLoopSim';
import { createTubeField } from './tubeResponse';
import { checkGeometry, type GeometryArtifact, type TubeId } from './types';
import './geometry.css';

const VIEW = 'W7-X Model';
const FILE = 'artifacts/geometry.json';
const HEAT_FILE = 'artifacts/heatfield.json';

export function GeometryView() {
  const state = useArtifact<GeometryArtifact>('geometry');
  return (
    <ArtifactGate state={state} view={VIEW} file={FILE} validate={checkGeometry}>
      {(g) => <GeometryContent g={g} />}
    </ArtifactGate>
  );
}

export function GeometryContent({ g }: { g: GeometryArtifact }) {
  const [selected, setSelected] = useState<TubeId>('bean');
  const heat = useArtifact<HeatfieldArtifact>('heatfield');
  const saved = heat.status === 'ready' ? heat.data : null;
  // Without the heat model there is no control panel: say why (a named error, as every artifact view), above the bare tubes.
  const heatProblem = heat.status === 'error' ? heat.message : saved && checkHeatfield(saved);
  const run = useMemo(() => {
    if (!saved || checkHeatfield(saved)) return null;
    const art = fiveTargetScenario(saved);
    const sim = startupSimulation(art, 'ecrh');
    // D-061: the weakest tiles' temperatures and the control loop ride on the simulation; it starts with trim coils only.
    const loop = attachTm5hLoop(sim, art);
    // D-056: so does the predicted end-tile event, computed from the artifact as built (four divertors, its own heating).
    sim.attachEvent(new EventSim(eventInputs(saved)));
    return { art, sim, loop, ranges: heatedRanges(art, sim, 'ecrh'), tracks: createParticleTracks(art, sim) };
  }, [saved]);
  const [restarts, setRestarts] = useState(0);
  const theme = useResolvedTheme();
  const tube = tubeById(g, selected);
  const model = useMemo(() => buildSceneModel(g, selected, theme), [g, selected, theme]);
  const response = useMemo(() => run && createTubeField(run.art, run.sim, tube, g.surface.rho), [run, tube, g]);
  const label = `3D view of the ${phiLabel(tube.label)} field line`;
  const details = <Details g={g} selected={selected} onSelect={setSelected} heat={run ?? undefined} run={restarts} />;

  return run && response
    ? <PlasmaExplorer {...run} response={response} model={model} theme={theme} label={label} slice={tubePlane(run.art, tube)}
      onRestart={() => setRestarts((n) => n + 1)} details={details} />
    : <div className="geo-fallback">
      {heat.status === 'loading' && <div className="shell-loading" role="status">Loading {HEAT_FILE}…</div>}
      {heatProblem && <ArtifactErrorPanel view={VIEW} files={[HEAT_FILE]} message={heatProblem} />}
      <FluxScene model={model} label={`${label} on the ρ ${formatNumber(g.surface.rho, 1)} surface`} />
      {details}
    </div>;
}
