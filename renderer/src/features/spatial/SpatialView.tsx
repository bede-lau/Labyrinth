import { useEffect, useId, useState } from 'react';
import { Panel, ProvenanceBadge } from '../../design';
import { Glossary, type GlossaryEntry } from '../../design/help/Glossary';
import { SpatialReplay } from './SpatialReplay';
import { useArtifact } from '../../lib/artifacts';
import { ArtifactGate } from '../../shell/ArtifactGate';
import { planeRange, ringLayout } from './ring';
import { checkSpatial, type SpatialArtifact } from './types';
import { gpuCount, resultSentence, spatialBacking, spatialTitle, type Backing } from './model';
import './spatial.css';

const VIEW = 'Two-GPU test';
/** The timings' backing in words (D-048): recorded means are recomputed here; the rest say why they are not. */
const MEANS_WORDS: Record<Backing['status'], string> = {
  derived: 'Recorded averages',
  'prd-reported': 'Reported averages',
  mismatch: 'Averages differ from the reference',
  unverified: 'Unverified averages',
};
/** The run tally has its own backing: it is stated plainly only when it was recomputed. */
const RUNS_NOTE: Record<Backing['status'], string> = {
  derived: '',
  'prd-reported': ' (tally as reported, not recomputed)',
  mismatch: ' (tally differs from the reference)',
  unverified: ' (tally unverified)',
};

/** The words this view uses, in plain language. */
const spatialGlossary = (a: SpatialArtifact): readonly GlossaryEntry[] => [
  { term: 'GPU and CPU', meaning: 'A GPU is a chip that does many sums at once. The CPU is the computer’s main chip.' },
  { term: a.code, meaning: 'A program that simulates turbulence at the edge of a plasma.' },
  { term: `${a.geometry} geometry`, meaning: 'A simple textbook magnetic field shape used for testing. Not W7-X.' },
  { term: 'Slice (plane)', meaning: `The ring-shaped plasma is cut into ${a.nPlanes} numbered slices, shared between the GPUs.` },
  { term: 'Shared field', meaning: `The electric field that every slice feels. Here the ${a.fieldSolve.device} works it out.` },
  { term: 'Proposed control loop', meaning: 'An idea, not a measurement: a faster solver could feed a loop that steers heat away from the wall.' },
  { term: 'MMS values', meaning: 'A test with a known exact answer (method of manufactured solutions), used to check the runs.' },
  { term: 'Not like the W7-X runs', meaning: a.independenceNote },
];

export function SpatialView() {
  const state = useArtifact<SpatialArtifact>('spatial');
  return (
    <ArtifactGate state={state} view={VIEW} file="artifacts/spatial.json" validate={checkSpatial}>
      {(a) => <SpatialContent a={a} />}
    </ArtifactGate>
  );
}

/** True while the media query matches (false where matchMedia is unavailable, e.g. jsdom). */
function useMedia(query: string): boolean {
  const get = () => typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(query).matches;
  const [match, setMatch] = useState(get);
  useEffect(() => {
    if (typeof globalThis.matchMedia !== 'function') return;
    const mq = globalThis.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

export function SpatialContent({ a }: { a: SpatialArtifact }) {
  const ids = { t: useId(), d: useId() };
  // Narrow screens: a square ring without side labels (the key below names the ranks), so text stays legible.
  const compact = useMedia('(max-width: 1040px)');
  const L = ringLayout(a, compact ? { width: 400, height: 400 } : undefined);
  const boundaries = new Map<string, { x: number; y: number; planes: [number, number] }>();
  for (const ar of L.arrows) {
    const key = [ar.fromPlane, ar.toPlane].sort((p, q) => p - q).join('-');
    if (!boundaries.has(key)) boundaries.set(key, { x: ar.labelX, y: ar.labelY, planes: [ar.fromPlane, ar.toPlane] });
  }
  const device = (rank: number) => a.ranks.find((rk) => rk.rank === rank)?.device ?? `rank ${rank}`;
  const { cpuMeanS, gpuMeanS } = a.timing;
  const { timing, runs } = spatialBacking(a);
  const backing = timing.status;
  const saved = cpuMeanS - gpuMeanS;
  const longest = Math.max(cpuMeanS, gpuMeanS);
  return (
    <div className="sp-atlas">
      <Panel title={spatialTitle(a)} subtitle={<span className="sp-headline">{resultSentence(a)}</span>}>
        <p className="sp-case">{`${a.code} · ${a.geometry} geometry, not W7-X`}</p>
        <SpatialReplay>{(phase) => (
          <figure data-ring-phase={phase} className={compact ? 'sp-ring sp-ring--compact' : 'sp-ring'}>
            <svg viewBox={`0 0 ${L.width} ${L.height}`} className="sp-ring__svg" role="img" aria-labelledby={ids.t} aria-describedby={ids.d}>
              <title id={ids.t}>{`Ring of ${a.nPlanes} plasma slices on the ${a.geometry} geometry, marked by GPU, with data-swap arrows and the shared field on the ${a.fieldSolve.device}`}</title>
              <desc id={ids.d}>
                {a.ranks.map((rk) => `${rk.device} works on slices ${planeRange(rk.planes)}.`).join(' ') +
                  ' ' +
                  a.exchanges.map((e) => `${device(e.fromRank)} sends data of slice ${e.planes[0]} to ${device(e.toRank)} (slice ${e.planes[1]}).`).join(' ') +
                  ` The ${a.fieldSolve.device} works out the shared field.`}
              </desc>
              <defs>
                <marker id={`${ids.t}-head`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" className="sp-ring__head" />
                </marker>
              </defs>
              <circle cx={L.cx} cy={L.cy} r={L.r} className="sp-ring__track" />
              {L.arcs.map((arc) => (
                <path key={arc.rank} d={arc.d} className={`sp-ring__arc sp-rank--${arc.rank % 2}`} data-rank-arc={arc.rank} />
              ))}
              {phase === 'compute' && L.arcs.map(arc => (
                <path key={arc.rank} aria-hidden="true" d={arc.d} pathLength="100" className="sp-work-trail" data-sender={arc.rank} />
              ))}
              {L.spokes.map((s) => (
                <line key={s.rank} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} className="sp-ring__spoke" />
              ))}
              {L.arrows.map((ar) => (
                <path
                  key={`${ar.fromPlane}-${ar.toPlane}`}
                  d={ar.d}
                  className={`sp-ring__arrow sp-ring__arrow--${ar.track}`}
                  markerEnd={`url(#${ids.t}-head)`}
                  data-exchange={`${ar.fromPlane}->${ar.toPlane}`}
                  data-from-rank={ar.fromRank}
                  data-to-rank={ar.toRank}
                />
              ))}
              {phase === 'exchange' && L.arrows.map(ar => (
                <path key={ar.d} aria-hidden="true" d={ar.d} pathLength="100" className="sp-packet" data-sender={ar.fromRank} />
              ))}
              {[...boundaries.values()].map((b) => (
                <text key={b.planes.join('-')} x={b.x} y={b.y} textAnchor="middle" className="sp-ring__boundary">
                  <tspan x={b.x} dy="0">Swap data</tspan>
                  <tspan x={b.x} dy="14">{`slices ${b.planes[0]} ↔ ${b.planes[1]}`}</tspan>
                </text>
              ))}
              {L.nodes.map((nd) => (
                <g key={nd.plane} data-plane={nd.plane} data-rank={nd.rank} className={`sp-node sp-rank--${nd.rank % 2}`}>
                  {nd.rank % 2 === 0 ? (
                    <circle cx={nd.x} cy={nd.y} r={L.nodeR} className="sp-node__shape" />
                  ) : (
                    <rect x={nd.x - L.nodeR * 0.9} y={nd.y - L.nodeR * 0.9} width={L.nodeR * 1.8} height={L.nodeR * 1.8} rx={4} className="sp-node__shape" />
                  )}
                  <text x={nd.x} y={nd.y + 4} textAnchor="middle" className="sp-node__label">
                    {nd.plane}
                  </text>
                </g>
              ))}
              {!compact && L.arcs.map((arc) => (
                <text key={arc.rank} x={arc.labelX} y={arc.labelY - 6} textAnchor={arc.anchor} className="sp-ring__rank">
                  <tspan x={arc.labelX} dy="0" className="sp-ring__rank-name">{arc.device}</tspan>
                  <tspan x={arc.labelX} dy="15">{`slices ${planeRange(arc.planes)}`}</tspan>
                </text>
              ))}
              <g data-testid="cpu-node" className="sp-cpu">
                <rect x={L.cx - 56} y={L.cy - 22} width={112} height={44} rx={6} className="sp-cpu__box" />
                <text x={L.cx} y={L.cy - 3} textAnchor="middle" className="sp-cpu__title">
                  Shared field
                </text>
                <text x={L.cx} y={L.cy + 13} textAnchor="middle" className="sp-cpu__device">
                  {a.fieldSolve.device}
                </text>
              </g>
            </svg>
            {compact && <figcaption className="sp-mobile-key">{[...L.arcs].sort((left, right) => left.labelX - right.labelX).map(r =>
              <span key={r.rank}>{r.device} · slices {planeRange(r.planes)}</span>)}</figcaption>}
          </figure>
        )}</SpatialReplay>
        <Glossary entries={spatialGlossary(a)} summary="Words used" />
      </Panel>
      <section className="sp-race" aria-label="Runtime comparison">
        <p className="sp-race__from">GPU exchange · measured</p>
        <h2>Time to finish</h2>
        <div className="sp-result"><strong>{(cpuMeanS / gpuMeanS).toFixed(2)}×</strong> speedup</div>
        <div className="sp-lanes">
          {([['CPU only', cpuMeanS], [`CPU + ${gpuCount(a)} GPUs`, gpuMeanS]] as const).map(([label, seconds], i) =>
            <div className="sp-lane" key={label}>
              <div><b>{label}</b><span>{seconds.toFixed(2)} s</span></div>
              <div className="sp-track" aria-hidden="true"><i className={i ? 'sp-twin' : ''} style={{ width: `${100 * seconds / longest}%` }} /></div>
            </div>)}
        </div>
        <p className="sp-delta"><strong>{Math.abs(saved).toFixed(2)} s</strong> {saved >= 0 ? 'saved' : 'longer'} per run</p>
        {/* D-048: where the timings come from (honesty rules: recorded or reported, and how many runs matched). */}
        <p className="sp-foot">{MEANS_WORDS[backing]} · {a.runs.passedReference}/{a.runs.controlled} runs matched the reference{RUNS_NOTE[runs.status]}</p>
        <ProvenanceBadge provenance={a.provenance} subject="Dommaschk benchmark timings" align="start" className="sp-foot" />
      </section>
    </div>
  );
}
