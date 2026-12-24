import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { useViewActive } from '../../lib/viewActive';

/** The two scenes: the measured setup, and a sketch of what a faster solver could be used for. Each plays on its own. */
const SCENES = {
  exchange: [
    { id: 'compute', label: 'Each GPU works on its own slices' },
    { id: 'exchange', label: 'The GPUs swap data where their slices meet' },
    { id: 'field', label: 'The CPU solves the shared field' },
  ],
  control: [
    { id: 'predict', label: 'Predict where heat will reach the wall' },
    { id: 'correct', label: 'Test a change to the magnetic field' },
    { id: 'update', label: 'Read the new wall heat map' },
    { id: 'repeat', label: 'Use the updated map for the next prediction' },
  ],
} as const;
type Scene = keyof typeof SCENES;
type ExchangePhase = (typeof SCENES)['exchange'][number]['id'];
type ControlPhase = (typeof SCENES)['control'][number]['id'];
const CYCLE: Record<ControlPhase, string> = { predict: 'Predict', correct: 'Correct', update: 'Update map', repeat: '↺ Repeat' };
const PHASE_MS = 2700;

const isControl = (id: ExchangePhase | ControlPhase): id is ControlPhase => id in CYCLE;

/** The wall maps are qualitative sketches. Both use the same cells so the change is visible. */
function ControlDiagram({ phase }: { phase: ControlPhase }) {
  const labelId = useId();
  const corrected = phase !== 'predict';
  const updated = phase === 'update' || phase === 'repeat';
  const original = 'M64 130 C136 181 174 30 285 73';
  const trial = 'M64 130 C139 181 187 92 285 145';
  const heat = [0.12, 0.32, 0.82, 1, 0.53, 0.19, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08];
  const nextHeat = [0.08, 0.08, 0.10, 0.13, 0.16, 0.22, 0.32, 0.44, 0.56, 0.51, 0.39, 0.22];
  return (
    <figure className="sp-control">
      <p className="sp-sketch">Sketch, not measured</p>
      <svg viewBox="0 0 370 230" role="img" aria-labelledby={labelId}>
        <title id={labelId}>{SCENES.control.find(step => step.id === phase)?.label}. Illustrative heat path and wall map.</title>
        <text x="26" y="24">Plasma</text><text x="256" y="24">Wall heat map</text>
        <g className="sp-flux-lines">
          {[-18, 0, 18].map(dy => <path key={dy} transform={`translate(0 ${dy})`} d={corrected ? trial : original} />)}
        </g>
        <ellipse className="sp-plasma" cx="57" cy="126" rx="25" ry="34" transform="rotate(-20 57 126)" />
        <ellipse className="sp-core" cx="57" cy="126" rx="11" ry="18" transform="rotate(-20 57 126)" />
        {corrected && <path className="sp-old-path" d={original} />}
        <path className="sp-heat-path" d={corrected ? trial : original} />
        <path className="sp-heat-pulse" d={corrected ? trial : original} pathLength="100" />
        <g transform="translate(296 38)">
          <rect className="sp-wall" x="-5" y="-5" width="38" height="163" rx="6" />
          {(updated ? nextHeat : heat).map((value, i) => <rect key={i} className="sp-wall-cell" y={i * 13} width="28" height="10" rx="2" opacity={value} />)}
        </g>
        {phase === 'repeat' && <g className="sp-feedback">
          <path d="M289 175v17q0 8-9 8H68q-11 0-11-11v-18" />
          <path d="m51 178 6-8 6 8" />
          <text x="151" y="218" textAnchor="middle">Next forecast</text>
        </g>}
        <text className="sp-map-label" x="310" y="213" textAnchor="middle">{updated ? 'Updated map' : 'Initial map'}</text>
      </svg>
      <figcaption className="sp-cycle">
        {SCENES.control.map(({ id }) => (
          <span key={id} aria-current={id === phase ? 'step' : undefined}>{CYCLE[id]}</span>
        ))}
      </figcaption>
    </figure>
  );
}

export function SpatialReplay({ children }: { children: (phase: ExchangePhase) => ReactNode }) {
  const active = useViewActive();
  const [scene, setScene] = useState<Scene>('exchange');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const remaining = useRef(PHASE_MS);
  const stages = SCENES[scene];
  const last = stages.length - 1;
  const stage = stages[index]!;

  useEffect(() => { remaining.current = PHASE_MS; }, [scene, index]);

  useEffect(() => {
    if (!playing || !active) return;
    const start = performance.now();
    const timer = window.setTimeout(() => {
      if (index === last) setPlaying(false);
      else setIndex(index + 1);
    }, remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - start));
    };
  }, [active, index, last, playing]);

  function go(next: number, to: Scene = scene) {
    setPlaying(false);
    setScene(to);
    setIndex(next);
  }

  function toggle() {
    // From the last stage there is nothing left to play, however it was reached: start again.
    if (!playing && index === last) setIndex(0);
    setPlaying(!playing);
  }

  return (
    <div className="sp-deck" data-playing={playing} data-stage={stage.id}>
      <div className="sp-scenes" role="group" aria-label="Scene">
        <button type="button" aria-pressed={scene === 'exchange'} onClick={() => go(0, 'exchange')}>GPU exchange <span className="sp-scene__tag">measured</span></button>
        <button type="button" aria-pressed={scene === 'control'} onClick={() => go(0, 'control')}>Proposed control loop <span className="sp-scene__tag">sketch</span></button>
      </div>
      <div className="sp-stage" key={stage.id}>{isControl(stage.id) ? <ControlDiagram phase={stage.id} /> : children(stage.id)}</div>
      <div className="sp-cue" role="status"><span>{index + 1} / {stages.length}</span>{stage.label}</div>
      <div className="sp-strip" aria-hidden="true">{stages.map((item, i) => <i key={item.id} data-lit={i <= index} />)}</div>
      <div className="sp-transport">
        <button type="button" onClick={toggle}><span aria-hidden="true">{playing ? 'Ⅱ' : '▷'}</span> {playing ? 'Pause' : index === last ? 'Play again' : 'Play'}</button>
        <button type="button" aria-label="Previous stage" disabled={!index} onClick={() => go(index - 1)}>←</button>
        <button type="button" aria-label="Next stage" disabled={index === last} onClick={() => go(index + 1)}>→</button>
      </div>
    </div>
  );
}
