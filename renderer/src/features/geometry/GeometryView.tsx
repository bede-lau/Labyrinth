// Locate the tubes (replay): W7-X high-mirror geometry at rho 0.8 from artifacts/geometry.json.
import { Popover } from '@base-ui/react/popover';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Panel, formatNumber, useResolvedTheme } from '../../design';
import { useArtifact } from '../../lib/artifacts';
import { ArtifactErrorPanel, ArtifactGate } from '../../shell/ArtifactGate';
import { checkHeatfield, type Correction, type HeatfieldArtifact } from '../heatfield/types';
import { eventInputs } from '../heatfield/event';
import { EventSim } from '../heatfield/sim';
import { LogTicks } from '../heatfield/LogTicks';
import { toMK } from '../heatfield/scene';
import { diverterPlanes } from '../heatfield/slice';
import { plasmaMaterials } from '../../design/tokens';
import { DEFAULT_HEATING_SCENARIO, fiveTargetScenario, startupSimulation, heatedRanges, type HeatingScenarioId } from './heatedEdge';
import { FluxScene } from './FluxScene';
import { createTubeField } from './tubeResponse';
import { createParticleTracks } from './particleTracks';
import { ParticleReadout } from './ParticleReadout';
import { FieldChangeCard } from './FieldChangeCard';
import { CalculationLog } from './CalculationLog';
import type { LoopDecision } from '../heatfield/ControlLoop';
import { ColorBar } from './ColorBar';
import { CrossSectionInset } from './CrossSectionInset';
import { MK, PlasmaExplorer, type ResetNotice } from './PlasmaExplorer';
import { buildSceneModel, phiLabel, tubeById, tubeMarkers } from './model';
import { checkGeometry, type GeometryArtifact, type TubeId } from './types';
import { TubePlan } from './TubePlan';
import { attachTm5hLoop } from './tm5hLoopSim';
import './geometry.css';

const VIEW = 'W7-X Model';
const FILE = 'artifacts/geometry.json';
const HEAT_FILE = 'artifacts/heatfield.json';

interface GeometryViewProps {
  assignmentsAnchor?: HTMLElement | null;
}

export function GeometryView({ assignmentsAnchor }: GeometryViewProps) {
  const state = useArtifact<GeometryArtifact>('geometry');
  return (
    <ArtifactGate state={state} view={VIEW} file={FILE} validate={checkGeometry}>
      {(g) => <GeometryContent g={g} assignmentsAnchor={assignmentsAnchor ?? null} initialScenario="ecrh" />}
    </ArtifactGate>
  );
}

/** initialScenario: the view opens on the W7-X ECRH scenario with its control panel (D-065). */
export function GeometryContent({ g, assignmentsAnchor, initialScenario = DEFAULT_HEATING_SCENARIO }: { g: GeometryArtifact; assignmentsAnchor: HTMLElement | null; initialScenario?: HeatingScenarioId }) {
  const [selected, setSelected] = useState<TubeId>('bean');
  const heat = useArtifact<HeatfieldArtifact>('heatfield');
  const saved = heat.status === 'ready' ? heat.data : null;
  const art = useMemo(() => saved && !checkHeatfield(saved) ? fiveTargetScenario(saved) : null, [saved]);
  // Without the heat model there is no control panel: say why (a named error, as every artifact view), above the bare tubes.
  const heatProblem = heat.status === 'error' ? heat.message : saved && checkHeatfield(saved);
  const [run, setRun] = useState(0);
  /** Restarts of the control panel's run: the cards beside it start afresh with it. */
  const [restarts, setRestarts] = useState(0);
  // D-058: the heating choice, made before Start (a per-discharge choice). Changing it builds a new simulation from cold;
  // the error-field correction chosen for the coming discharge is carried into it (Power off still returns to Full).
  const [scenario, setScenario] = useState<HeatingScenarioId>(initialScenario);
  const carried = useRef<Correction | null>(null);
  // Version 14 (D-056): the predicted edge-tile event rides on the simulation's clock. It is computed from the artifact as
  // built (four divertors, P_heat), never from the five-target display copy or the view's heating scenario.
  const sim = useMemo(() => {
    if (!art || !saved) return null;
    const s = startupSimulation(art, scenario);
    if (carried.current) s.setCorrection(carried.current); // read only (a memo may run twice)
    // D-061: in the W7-X ECRH scenario the TM5h layer and its loop ride on the simulation; the run starts with trim coils
    // only (control coils 0 A), and the main tiles' correction follows the control-coil current from then on.
    if (scenario === 'ecrh') attachTm5hLoop(s, art);
    s.attachEvent(new EventSim(eventInputs(saved)));
    return s;
  }, [art, saved, run, scenario]);
  const ranges = useMemo(() => (art && sim ? heatedRanges(art, sim, scenario) : null), [art, sim, scenario]);
  const tracks = useMemo(() => art && sim ? createParticleTracks(art, sim) : null, [art,sim]);
  const [manualPlane, setManualPlane] = useState<number | null>(null);
  const theme = useResolvedTheme();
  const tube = tubeById(g, selected);
  const other = tubeById(g, selected === 'bean' ? 'triangular' : 'bean');
  const model = useMemo(() => buildSceneModel(g, selected, theme), [g, selected, theme]);
  const [, centre] = tubeMarkers(tube);
  const s = g.surface;
  const [followed, setFollowed] = useState<number | null>(null);
  const [feedback, setFeedback] = useState(false);
  const [decision, setDecision] = useState<LoopDecision | null>(null);
  // W12: whether the plasma is on (the particle table's Follow buttons wait for it) and which controls the last heating
  // change returned to Off (shown, so the reset is not silent).
  const [powered, setPowered] = useState(false);
  const [resetNotice, setResetNotice] = useState<ResetNotice | null>(null);
  const lanes = useMemo(() => art && sim
    ? (['bean','triangular'] as const).map(id => createTubeField(art, sim, tubeById(g,id), s.rho))
    : null, [art,sim,g,s.rho]);
  const response = lanes?.find(lane => lane.tube.id === selected);
  // Eyebrows are uppercased by CSS, which would turn φ into a capital phi; the tube name carries no angle.
  const eyebrow = selected === 'bean' ? 'Bean tube' : 'Triangular tube';
  const range = tube.bmagRange;

  const plane = manualPlane ?? (art ? Math.round((tube.zetaCenterDeg * art.grid.nPhi) / 360) % art.grid.nPhi : 0);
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
  const pickTube = (id: TubeId) => {
    setSelected(id);
    setManualPlane(null);
  };

  const renderModelControls = (toolbar?: ReactNode) => (
    <details className="geo-model-controls">
      <summary>Model controls</summary>
      {toolbar}
      <div className="geo-scene__keys">
        <ColorBar range={range} theme={theme} tubeLabel={phiLabel(tube.label)} />
        <ul className="geo-markers" aria-label="Scene key">
          <li className="geo-key">
            <span className={`geo-glyph geo-glyph--square geo-glyph--${selected}`} aria-hidden="true" /> start θ* =
            −π
          </li>
          <li className="geo-key">
            <span className={`geo-glyph geo-glyph--circle geo-glyph--${selected}`} aria-hidden="true" /> centre θ* =
            0
          </li>
          <li className="geo-key">
            <span className={`geo-glyph geo-glyph--triangle geo-glyph--${selected}`} aria-hidden="true" /> end θ* =
            π
          </li>
          <li className="geo-key">
            <span className={`geo-swatch geo-swatch--${other.id}`} aria-hidden="true" /> {phiLabel(other.label)}, muted
          </li>
          <li className="geo-key">
            <span className="geo-swatch geo-swatch--surface" aria-hidden="true" /> surface, unsampled context
          </li>
        </ul>
      </div>
    </details>
  );

  return (
    <div className="geo-layout" data-selected={selected} data-guard={art && scenario === 'ecrh' ? '' : undefined}>
      <div className="geo-primary">
      <section className="lab-panel lab-panel--regular geo-layout__scene" aria-label="3D plasma scene">
        <div className="lab-panel__body">
          {art && sim && response && tracks ? (
            <PlasmaExplorer key={run}
              onPowerOff={() => {
                carried.current = null;
                setResetNotice(null);
                setFeedback(false);
                setFollowed(null);
                setDecision(null);
                setRun(n => n + 1);
              }}
              onRestart={() => { setDecision(null); setResetNotice(null); setRestarts((n) => n + 1); }}
              scenario={scenario}
              resetNotice={resetNotice}
              onPowered={setPowered}
              onScenario={(next) => {
                if (next === scenario) return;
                // D-061: the ECRH scenario's correction belongs to its loop, so it is not carried into another discharge.
                carried.current = scenario === 'ecrh' ? null : sim.correction;
                setResetNotice({ loop: feedback, seeding: sim.seeding > sim.model.params.fRad });
                setFeedback(false);
                setFollowed(null);
                setDecision(null);
                setScenario(next);
                setRun(n => n + 1);
              }}
              tracks={tracks}
              followed={followed}
              feedback={feedback}
              onFeedback={(on) => { setFeedback(on); if (on && scenario === 'ecrh') setResetNotice(null); }}
              response={response}
              onDecision={setDecision}
              theme={theme}
              model={model}
              label={`3D view of the ${phiLabel(tube.label)} field line`}
              art={art}
              sim={sim}
              slice={plane}
              setSlice={setManualPlane}
              renderControls={renderModelControls}
            />
          ) : (
            <>
              {heat.status === 'loading' && <div className="shell-loading" role="status">Loading {HEAT_FILE}…</div>}
              {heatProblem && <ArtifactErrorPanel view={VIEW} files={[HEAT_FILE]} message={heatProblem} />}
              <FluxScene
                model={model}
                label={`3D view of the ${phiLabel(tube.label)} field line on the ρ ${formatNumber(s.rho, 1)} surface`}
              />
              {renderModelControls()}
            </>
          )}
        </div>
      </section>

      <Panel
        className="geo-layout__inset"
        eyebrow={eyebrow}
        title={`Slice at φ = ${formatNumber(angle, 0)}°`}
        density="compact"
      >
        <CrossSectionInset
          tube={tube}
          section={section}
          boundary={boundary}
          showCentre={atCentre}
          centre={{ R: centre!.sample.R, Z: centre!.sample.Z }}
          heat={art && sim && ranges ? { art, sim, plane, range: ranges.sliceT } : undefined}
          controls={
            art && (
              <div className="geo-section-tools">
                <label title="Toroidal angle φ: how far round the ring the slice is (360° is the same place as 0°)">
                  Toroidal angle φ{' '}
                  <input
                    type="range"
                    min="0"
                    max={art.grid.nPhi - 1}
                    value={plane}
                    aria-valuetext={angle + ' degrees'}
                    onChange={(e) => setManualPlane(Number(e.target.value))}
                  />
                </label>
                <div role="group" aria-label="Go to divertor">
                  {diverterPlanes(art).map((j, k) => (
                    <button
                      type="button"
                      key={j}
                      className="hf-btn"
                      aria-label={'Go to D' + (k + 1)}
                      aria-pressed={plane === j}
                      onClick={() => setManualPlane(j)}
                    >
                      D{k + 1}
                    </button>
                  ))}
                </div>
                {ranges && (
                  <div className="plasma-scale">
                    <span>{toMK(ranges.sliceT[0]).toFixed(0)}</span>
                    <span className="plasma-scale__bar">
                      <i style={{ background: 'linear-gradient(to right,' + plasmaMaterials.temperature.join(',') + ')' }} />
                      <LogTicks lo={toMK(ranges.sliceT[0])} hi={toMK(ranges.sliceT[1])} scale="linear" />
                    </span>
                    <span>{toMK(ranges.sliceT[1]).toFixed(1)} <MK /></span>
                  </div>
                )}
              </div>
            )
          }
        />

      </Panel>

      </div>
      <div className="geo-comparison" key={`${run}.${restarts}`}>
        {sim && <FieldChangeCard sim={sim} />}
        {lanes && sim && <CalculationLog tubes={lanes} decision={decision} sim={sim} enabled={feedback} />}
        {tracks && sim && <ParticleReadout tracks={tracks} sim={sim} followed={followed} onFollow={setFollowed} started={powered} />}
      </div>
      {assignmentsAnchor && createPortal(
        <Popover.Root>
          <Popover.Trigger className="geo-assignments__trigger" aria-label="GPU assignments" title="GPU assignments: which GPU computes which field-line tube">
            <svg className="geo-assignments__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="6" y="6" width="12" height="12" rx="1.5" /><rect x="9.5" y="9.5" width="5" height="5" />
              <path d="M9 2.5v3.5M15 2.5v3.5M9 18v3.5M15 18v3.5M2.5 9h3.5M2.5 15h3.5M18 9h3.5M18 15h3.5" />
            </svg>
            <span className="geo-assignments__trigger-detail">GPU assignments</span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner className="geo-assignments__positioner" align="end" sideOffset={8}>
              <Popover.Popup className="geo-assignments__popup" aria-label="GPU assignments">
                <Panel title="GPU assignments" density="compact" actions={
                  <Popover.Close className="geo-assignments__close" aria-label="Close GPU assignments">
                    <Icon name="cross" size={16} />
                  </Popover.Close>
                }>
                  <TubePlan geometry={g} selected={selected} onSelect={pickTube} />
                </Panel>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>,
        assignmentsAnchor,
      )}
    </div>
  );
}
