// "Details for experts" (D-066): the only thing below the dashboard. One closed section; each part inside is closed too and is
// built only when opened, so the charts and live tables cost nothing until someone asks for them.
import { formatNumber, useResolvedTheme } from '../../design';
import { EventComparison } from '../heatfield/EventComparison';
import { Assumptions } from './Assumptions';
import { ColorBar } from './ColorBar';
import { ControlCoilsNote, EdgeTileEvent, EdgeTileStatus, EventNotes } from './EdgeTileEvent';
import { FieldChangeCard } from './FieldChangeCard';
import { FixtureChecks, mismatchCount } from './FixtureChecks';
import { Fold } from './Fold';
import { ECRH_HEATING_MW } from './heatedEdge';
import { phiLabel, tubeById } from './model';
import { SliceFold, type SliceHeat } from './SliceFold';
import { Tm5hLoopChart } from './Tm5hLoopPanel';
import { tm5hLoopOf } from './tm5hLoopSim';
import { TubePlan } from './TubePlan';
import type { GeometryArtifact, TubeId } from './types';

/** What the bare tubes in the 3D view stand for. */
function TubeKey({ g, selected }: { g: GeometryArtifact; selected: TubeId }) {
  const theme = useResolvedTheme();
  const tube = tubeById(g, selected);
  const other = tubeById(g, selected === 'bean' ? 'triangular' : 'bean');
  return <div className="geo-tube-key">
    <ColorBar range={tube.bmagRange} theme={theme} tubeLabel={phiLabel(tube.label)} />
    <ul className="geo-markers" aria-label="Scene key">
      {([['square', 'start θ* = −π'], ['circle', 'centre θ* = 0'], ['triangle', 'end θ* = π']] as const).map(([shape, words]) =>
        <li key={shape} className="geo-key"><span className={`geo-glyph geo-glyph--${shape} geo-glyph--${selected}`} aria-hidden="true" /> {words}</li>)}
      <li className="geo-key"><span className={`geo-swatch geo-swatch--${other.id}`} aria-hidden="true" /> {phiLabel(other.label)}, muted</li>
      <li className="geo-key"><span className="geo-swatch geo-swatch--surface" aria-hidden="true" /> surface, unsampled context</li>
    </ul>
  </div>;
}

/** `heat`: the running model; without it (its artifact failed) only the geometry's own parts are offered. `run`: restarts so far. */
export function Details({ g, selected, onSelect, heat, run = 0 }: { g: GeometryArtifact; selected: TubeId; onSelect: (id: TubeId) => void; heat?: SliceHeat; run?: number }) {
  const theme = useResolvedTheme();
  const loop = heat && tm5hLoopOf(heat.sim);
  const bad = heat ? mismatchCount(heat.art) : 0;
  const count = bad > 0 && <span className="geo-fold__count"> {formatNumber(bad, 0)} {bad === 1 ? 'mismatch' : 'mismatches'}</span>;
  return <Fold title={<>Details for experts{count}</>} className="geo-details" testId="geo-details">
    {heat && <>
      <Fold title="Assumptions and mismatches"><Assumptions sim={heat.sim} art={heat.art} /></Fold>
      <Fold title={<>Checked against published W7-X results{count}</>}>
        <FixtureChecks art={heat.art} />
      </Fold>
      <Fold title="End-tile study">
        <EdgeTileStatus sim={heat.sim} runHeatingMW={ECRH_HEATING_MW} />
        {heat.sim.event && <EventComparison event={heat.art.model.event} inputs={heat.sim.event.inputs} theme={theme} />}
        <EdgeTileEvent sim={heat.sim} art={heat.art} />
        <ControlCoilsNote art={heat.art} />
        <EventNotes art={heat.art} />
      </Fold>
      {loop && <Fold title="Loop on vs off over time"><Tm5hLoopChart loop={loop} art={heat.art} /></Fold>}
    </>}
    <Fold title="Slice through the plasma"><SliceFold key={selected} g={g} tube={tubeById(g, selected)} heat={heat} /></Fold>
    {/* A restart puts the clock back to 0: the log starts afresh with it. */}
    {heat && <Fold title="Field change along the ring"><FieldChangeCard key={run} sim={heat.sim} /></Fold>}
    <Fold title="GPU plan">
      <p className="geo-notes__line">A plan, not a live run: which GPU would compute which field-line tube. Pick one, then turn on More, Field lines to see it in the 3D model.</p>
      <TubePlan geometry={g} selected={selected} onSelect={onSelect} />
      <TubeKey g={g} selected={selected} />
    </Fold>
  </Fold>;
}
