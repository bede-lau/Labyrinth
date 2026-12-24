import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, SegmentedControl, formatNumber, type ThemeName } from '../../design';
import { ControlLoop, type LoopDecision } from '../heatfield/ControlLoop';
import { HeatScene, type HeatSceneProps, type HoverPoint } from '../heatfield/HeatScene';
import { totalRadiatedFraction } from '../heatfield/model';
import { usePlayback, usePrefersReducedMotion } from '../heatfield/playback';
import { plasmaMaterials } from '../../design/tokens';
import { LogTicks } from '../heatfield/LogTicks';
import { PowerFlow } from './PowerFlow';
import { dcCoilCurrentsKA, fieldChangeRange } from './fieldChange';
import { ARROWS, buildSceneGeometry, toMK } from '../heatfield/scene';
import { Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import '../heatfield/heatfield.css';
import type { TubeField } from './tubeResponse';
import { StrikeMonitor } from './StrikeMonitor';
import { FULL_HEATING_PEAKS_C, FULL_HEATING_REGIMES, HEATING_CAPABILITY_MW, OVERLOAD_PHEAT_MW, SCENARIO_PEAKS_C, heatedRanges, meanPowerModel, scenarioHeating, type HeatingScenarioId } from './heatedEdge';
import { HeatingChoiceControl } from './HeatingChoiceControl';
import type { ParticleTracks } from './particleTracks';
import { CoreSlice } from './CoreSlice';
import { ControlCoilsNote, EdgeTileEvent, EdgeTileStatus, EventNotes } from './EdgeTileEvent';
import { ErrorFieldControl } from './ErrorFieldControl';
import { SeedingControl } from './SeedingControl';
import { DivertorBalanceStatus } from './DivertorBalanceStatus';
import { MiddleTargetStatus } from './MiddleTargetStatus';
import { CORRECTIONS, TM5H_LIMIT_C, W7X_DIVERTOR_UNITS, middleTargetLevers, tm5hOverLimit } from './middleTarget';
import { EventComparison } from '../heatfield/EventComparison';
import { Tm5hLoopPanel } from './Tm5hLoopPanel';
import { CC_ON_A, CC_PATTERN_WORDS, TIME_ACCEL, TRIM_A } from './tm5hLoop';
import { tm5hLoopOf, tm5hPlateReadings } from './tm5hLoopSim';
import { GuardPanel } from './guard/GuardPanel';
import type { SceneModel } from './model';
import { HEAT_STOPS, mountPlasmaLayers, toggleLayer, type Layers } from './plasmaLayers';

interface Props {
  onPowerOff: () => void;
  tracks: ParticleTracks;
  followed: number | null;
  feedback: boolean;
  onFeedback: (enabled: boolean) => void;
  onDecision: (decision: LoopDecision) => void;
  response: TubeField;
  model: SceneModel;
  theme: ThemeName;
  label: string;
  art: HeatfieldArtifact;
  sim: Simulation;
  slice: number;
  setSlice: (v: number) => void;
  renderControls: (toolbar: ReactNode) => ReactNode;
  /** D-058: the heating choice of this discharge (default W7-X today) and how to change it (rebuilds from cold). */
  scenario?: HeatingScenarioId;
  /** D-065: the control panel's Restart (the same discharge from cold), after the simulation went back to 0. */
  onRestart?: () => void;
  onScenario?: (next: HeatingScenarioId) => void;
  /** W12: which controls the last heating change returned to Off (briefly highlighted after the rebuild). */
  resetNotice?: ResetNotice | null;
  /** Whether the plasma is on (so views outside the explorer, e.g. the particle table, can follow it). */
  onPowered?: (on: boolean) => void;
}

/** W12: the controls a new heating choice returned to Off, shown so the change is not silent. */
export interface ResetNotice {
  loop: boolean;
  seeding: boolean;
}

/** W10: the two playback speeds the W7-X view offers (model time per real second). */
const SPEED_OPTIONS = [{ value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }] as const;
type SpeedChoice = (typeof SPEED_OPTIONS)[number]['value'];

/** "MK" with its gloss: a megakelvin is a million kelvin. */
export const MK = () => <abbr title="megakelvin: a million kelvin (1 MK = 1 000 000 K)">MK</abbr>;

/** W5: short plain glosses for the words the view uses, behind an expander. */
export function TermsGloss({ tileLimit }: { tileLimit: number }) {
  return <details className="geo-terms" data-testid="geo-terms">
    <summary>Words used here</summary>
    <dl>
      <div><dt>Divertor (D1–D5), catcher</dt><dd>a plate built to catch the heat that leaks out of the plasma edge. This model draws five schematic ones; W7-X has ten divertor units.</dd></div>
      <div><dt>Main targets</dt><dd>the divertor plates that take most of the heat (tile limit {formatNumber(tileLimit, 0)} °C in this model).</dd></div>
      <div><dt>TM5h</dt><dd>W7-X's middle target tile: weaker cooling, so a lower limit ({TM5H_LIMIT_C} °C). In this model, and on W7-X, it is usually the first part to reach its limit (Naujoks et al., Contrib. Plasma Phys. 2026).</dd></div>
      <div><dt>Detached</dt><dd>the plasma cools before it touches the plate, so the plate gets less heat.</dd></div>
      <div><dt>Tracer (P1–P5)</dt><dd>a marked particle drawn so you can follow its path round the ring.</dd></div>
      <div><dt>f<sub>rad</sub></dt><dd>radiated fraction: the share of the heat given off as light before it reaches the plates.</dd></div>
      <div><dt>MK</dt><dd>megakelvin, a million kelvin: the unit of the plasma colour bars.</dd></div>
      <div><dt>φ (toroidal angle)</dt><dd>how far round the ring, 0–360°; 360° is the same place as 0°.</dd></div>
      <div><dt>ΔB/B</dt><dd>how much the coils change the magnetic field, as a fraction of the field.</dd></div>
    </dl>
  </details>;
}

const sceneLayers: { id: keyof Layers; label: string; icon: string }[] = [
  { id: 'heat', label: 'Heat map', icon: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 3-6 0 3 1 4 2 4 2-3 2-6 1-9Z M12 15c-1 1-2 2-2 3a2 2 0 0 0 4 0c0-1-1-2-2-3Z' },
  { id: 'particles', label: 'Plasma particles', icon: 'M6 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M14 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M13 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0' },
  { id: 'field', label: 'Field change', icon: 'M4 12h3l2-6 3 12 3-9 2 3h3 M12 3v2 M12 19v2' },
  { id: 'lines', label: 'Magnetic field lines', icon: 'M3 10c3 0 3-5 8-5s5 5 10 5 M3 14c3 0 3-5 8-5s5 5 10 5 M3 18c3 0 3-5 8-5s5 5 10 5' },
  { id: 'hardware', label: 'W7-X hardware', icon: 'M3 12c0-4 4-7 9-7s9 3 9 7-4 7-9 7-9-3-9-7Z M8 12c0-2 2-3 4-3s4 1 4 3-2 3-4 3-4-1-4-3Z M6 7l3 3m6 4 3 3m0-10-3 3m-6 4-3 3' },
];
/** W8: whether a dialog is actually shown (not hidden, not display:none or visibility:hidden on it or an ancestor). */
function visible(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.hidden) return false;
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

/** W9: where the 3D view's labels and leader lines sit now; a zoom step that changes nothing leaves this unchanged. */
function viewFingerprint(root: HTMLElement | null): string {
  if (!root) return '';
  return [...root.querySelectorAll<HTMLElement>('.hf-scene__label')].map((l) => l.style.transform).join('|')
    + '#' + [...root.querySelectorAll('.hf-scene__leader line')].map((l) => `${l.getAttribute('x1')},${l.getAttribute('y1')}`).join('|');
}

/** W9: wheel travel (px) per zoom step: one mouse notch is about 100 px. */
const WHEEL_STEP = 50;
const initial: Layers = { heat: true, field: false, particles: true, lines: false, hardware: false };

/** A temperature scale: the model's range (keV) read in megakelvin, linear (D-038), with ticks under the bar. */
function Scale({ label, range, gradient }: { label: string; range: readonly number[]; gradient: string }) {
  const lo = toMK(range[0]!), hi = toMK(range[1]!);
  return <div className="plasma-scale"><span>{label}</span>
    <span className="plasma-scale__bar"><i style={{ background: gradient }} /><LogTicks lo={lo} hi={hi} scale="linear" /></span>
    <span>{lo.toFixed(0)}–{hi.toFixed(1)} <MK /></span></div>;
}

/** The heat story's icons, drawn in the scene's own colours (tokens): the ramp's ends, and the heat comets' glow. */
const T = plasmaMaterials.temperature;
const storyIconsFor = (theme: ThemeName) => {
  const [glow, core] = theme === 'light' ? [plasmaMaterials.heatPaint, plasmaMaterials.heatPaintCore] : [plasmaMaterials.heatGlow, plasmaMaterials.heatGlowCore];
  return {
  core: { background: `radial-gradient(circle, ${T[T.length - 2]} 30%, ${T[Math.round(0.6 * (T.length - 1))]} 60%, ${T[1]} 100%)` },
  comet: { background: `linear-gradient(to right, transparent, ${glow} 70%, ${core})` },
  catcher: { background: `radial-gradient(circle, ${core} 0%, ${glow} 35%, transparent 70%)` },
  push: { background: glow },
  /** Seeding: the edge glows (radiates) before the heat reaches a catcher. */
  glow: { background: `radial-gradient(circle, ${core} 0%, ${glow} 45%, transparent 75%)` },
  field: { background: `linear-gradient(to right, ${plasmaMaterials.fieldChange.join(', ')})` },
  };
};

/** The field-change colour bar: ΔB/B_VMEC from −ε (weaker, purple) through 0 (grey) to +ε (stronger, orange), in percent. */
function FieldScale({ sim }: { sim: Simulation }) {
  const [bound, setBound] = useState(() => fieldChangeRange(sim)[1]);
  useEffect(() => {
    const update = () => setBound(fieldChangeRange(sim)[1]);
    update();
    return sim.subscribe(update);
  }, [sim]);
  const hi = bound;
  const gradient = 'linear-gradient(to right,' + plasmaMaterials.fieldChange.join(',') + ')';
  return <div className="plasma-scale" data-testid="field-scale"><span>Field change</span>
    <span className="plasma-scale__bar"><i style={{ background: gradient }} />
      <span className="lab-logticks lab-num" aria-hidden="true"><span style={{ left: '0%', transform: 'none' }}>weaker</span><span style={{ left: '50%' }}>0</span><span style={{ left: '100%', transform: 'translateX(-100%)' }}>stronger</span></span></span>
    <span>−{(100 * hi).toFixed(1)}% to +{(100 * hi).toFixed(1)}% ΔB/B<sub>VMEC</sub> (model)</span></div>;
}

function SurfaceReading({hit, sim, plane}: {hit: HoverPoint; sim: Simulation; plane: number}) {
  const output = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const draw = () => {
      const section = hit.section ? sim.crossSection(plane) : null;
      const sample = (grid: Float64Array) => hit.interpolation
        ? hit.interpolation.cells.reduce((sum, cell, k) => sum + grid[cell]! * hit.interpolation!.weights[k]!, 0)
        : grid[hit.cell]!;
      const t = sample(section?.T ?? sim.state.T);
      const b = sample(section?.B ?? sim.field());
      if (output.current) output.current.value = toMK(t).toFixed(2) + ' MK (' + t.toFixed(3) + ' keV)  ·  ' + b.toFixed(3) + ' T';
    };
    draw();
    return sim.subscribe(draw);
  }, [sim,hit,plane]);
  return <output ref={output} className="geo-probe" aria-label="Plasma temperature and magnetic field strength"
    style={{left: `clamp(5rem, ${hit.x}px, calc(100% - 5rem))`, top: Math.max(0,hit.y-38)}} />;
}

/** The divertors still detached under Full heating, uncorrected (FULL_HEATING_REGIMES, recomputed by a test). */
const fullHeatingDetached = () => FULL_HEATING_REGIMES.none.flatMap((g, k) => (g === 'detached' ? ['D' + (k + 1)] : [])).join(', ');

/**
 * D-058: the heating paragraph under Full heating: the scenario, why it is a what-if and not a W7-X discharge, and the
 * model result (FULL_HEATING_PEAKS_C and FULL_HEATING_REGIMES, recomputed by scenarioRegime.test.ts).
 */
function FullHeatingIntro({ heating, art, model, eventMW }: { heating: ReturnType<typeof scenarioHeating>; art: HeatfieldArtifact; model: Simulation['model']; eventMW: string | null }) {
  const p = model.params;
  const r = FULL_HEATING_PEAKS_C;
  const mw = formatNumber(heating.mean, 0);
  const detached = fullHeatingDetached();
  return <span data-testid="full-heating-intro">
    Heating scenario (model): <b>Full heating, {heating.mean.toFixed(1)} MW steady</b> (no modulation), {formatNumber(heating.factor, 2)}× the
    model's P<sub>heat</sub> of {p.Pheat} MW, over {art.diverters.items.length} schematic divertors; every other parameter as written. {mw} MW is
    above W7-X's heating capability (~{HEATING_CAPABILITY_MW} MW, a sum of system figures, not a published total), and W7-X's NBI hydrogen
    pulses are limited to about 5 s while this scenario holds {mw} MW steady: a what-if at and slightly beyond full heating, not a W7-X
    discharge. The error-field correction is a per-discharge DC setting on W7-X, switched here for illustration.{' '}
    <span data-testid="full-heating-result">Model result (headless, every coil off, control loop off, steady by about 8 s): with the error
    field uncorrected, {r.none.divertor} crosses the {formatNumber(p.tileLimit, 0)} °C tile limit at about {formatNumber(r.none.crossS, 1)} s and
    settles at {r.none.steadyC} °C; trim coils only ({formatNumber(p.trimCurrent, 0)} A) move the hot spot to {r.trim.divertor}, which still
    crosses (about {formatNumber(r.trim.crossS, 1)} s, {r.trim.steadyC} °C); full correction (trim coils {formatNumber(p.trimCurrent, 0)} A +
    control coils {formatNumber(p.controlCurrent, 0)} A) holds every divertor at {r.full[0]}–{r.full[1]} °C, about half the limit. At{' '}
    {HEATING_CAPABILITY_MW} MW steady, uncorrected, the hottest tile reaches {r.capabilityNoneHottest} °C, under the limit: in this view the
    threshold lies between {HEATING_CAPABILITY_MW} and {mw} MW (the build's four-divertor envelope puts it at about{' '}
    {formatNumber(OVERLOAD_PHEAT_MW.none, 1)} MW: five schematic targets share the error field differently). At this heating the model's
    divertors are attached (uncorrected all but {detached}, which the error field starves; with full correction{' '}
    {FULL_HEATING_REGIMES.full.every((g) => g === 'attached') ? 'all five' : 'not all'}), so the control loop and the seeding may
    act: what they do is shown live, as computed, not claimed.{eventMW && <> The end-tile event below stays computed at the artifact's{' '}
    {eventMW} MW on four divertors.</>}</span>{' '}
    <span data-testid="full-heating-mismatch"><b>Mismatch with W7-X</b> (stated, not fitted): on W7-X components already reach their
    limits at about 4–5 MW of ECRH, above all the middle target TM5h (limit 650 °C, under 1 MW/m²) and, at times, hot spots above
    1200 °C on the first element of TM7h; they stayed near or above their limits despite considerable efforts with the control
    coils, the trim coils and ECCD, and only heavy impurity seeding considerably reduced them (Naujoks et al., Contrib. Plasma Phys.
    2026). This model's main targets have none of those weak spots (one target per divertor, one{' '}
    {formatNumber(p.tileLimit, 0)} °C limit; its end tiles are not recomputed at this heating), so on them its route to
    overheating is the error field's imbalance between divertors, at{' '}
    {HEATING_CAPABILITY_MW}–{mw} MW; W7-X's own weak spot, TM5h, is added as a layer in the TM5h section. That imbalance is what W7-X's correction coils do even out (Gao et al., Nucl. Fusion 66 (2026)
    076015: the relative spread of power between divertor units, Rstd, about 0.75 at the worst trim-coil phase, 0.067 with trim and
    control coils, the claimed values of the power panel's fixtures).</span>
  </span>;
}

/** D-061: the heating paragraph of the W7-X ECRH scenario. */
function EcrhIntro({ heating, art, model }: { heating: ReturnType<typeof scenarioHeating>; art: HeatfieldArtifact; model: Simulation['model'] }) {
  const p = model.params;
  return <span data-testid="ecrh-intro">
    Heating scenario (model): <b>W7-X ECRH, {formatNumber(heating.mean, 1)} MW steady</b> (no modulation), {formatNumber(heating.factor, 2)}× the
    model's P<sub>heat</sub> of {p.Pheat} MW, over {art.diverters.items.length} schematic divertors; every other parameter as written. A power W7-X's
    ECRH runs, below the about 4–5 MW at which Naujoks et al. (2026) report components at their limits. At it the main targets stay far
    below their {formatNumber(p.tileLimit, 0)} °C limit; the part at risk is the middle target TM5h ({TM5H_LIMIT_C} °C). With the trim coils
    only ({TRIM_A} A, set per discharge) the error field left over sends more heat to some divertor units than others, and the hottest TM5h
    settles over its limit. The <b>Control loop</b> switch here also runs the TM5h loop: from its forecast it switches the control coils
    on ({CC_ON_A} A), which evens the heat out between the divertors (the coils glow, the field-change card and layer show the change,
    the TM5h section shows the temperatures).
  </span>;
}

export function PlasmaExplorer({ onPowerOff, tracks, followed, feedback, onFeedback, art, model: tubes, theme, label, sim, slice, setSlice, response, onDecision, renderControls, scenario = 'today', onScenario, onRestart, resetNotice = null, onPowered }: Props) {
  const model = sim.model;
  const heating = scenarioHeating(art, scenario);
  const fullHeating = scenario === 'full';
  // Any heating other than W7-X today, the scenario the end-tile event belongs to (D-058, D-061).
  const otherHeating = scenario !== 'today';
  const runMW = formatNumber(heating.mean, 1).endsWith('.0') ? formatNumber(heating.mean, 0) : formatNumber(heating.mean, 1);
  // D-061: the TM5h layer and loop of the W7-X ECRH scenario (attached by GeometryView).
  const tm5h = scenario === 'ecrh' ? tm5hLoopOf(sim) : undefined;
  // The end-tile event's own heating (its inputs: the artifact as built), never the view's scenario or display copy.
  const eventMW = sim.event ? formatNumber(sim.event.p.Pheat, 0) : null;
  const anchorMismatch = art.model.detachmentFixtures.find((f) => f.id === 'anchor-attached' && f.status === 'computed' && f.matches === false);
  const idle = useMemo(() => meanPowerModel(art, scenario), [art, scenario]);
  // D-059: whether every unseeded TM5h cell of the scenario's lever table is over its limit (computed, middleTarget.ts).
  const tm5hAllOver = useMemo(() => { const l = middleTargetLevers(art, scenario); return CORRECTIONS.every((c) => tm5hOverLimit(l.hottest[c][0])); }, [art, scenario]);
  const openPredictor = useCallback(() => {
    const worker = new Worker(new URL('./thermalForecast.worker.ts', import.meta.url), {type: 'module'});
    worker.postMessage({art, scenario});
    return worker;
  }, [art, scenario]);
  const geom = useMemo(() => buildSceneGeometry(art, model, model.heatFlow(sim.start, sim.coils), { ...ARROWS, strideTheta: 8, stridePhi: 5 }), [art, model, sim]);
  const ranges = useMemo(() => heatedRanges(art, sim, scenario), [art, sim, scenario]);
  const store = useMemo(() => tm5h && { subscribe: (fn: () => void) => tm5h.subscribe(fn), version: () => tm5h.version }, [tm5h]);
  const reduced = usePrefersReducedMotion();
  const storyIcons = storyIconsFor(theme);
  // D-065: under reduced motion the control-panel scenario still runs (its read-outs change slowly) without the moving ions.
  const stillRef = useRef(false);
  stillRef.current = reduced && tm5h !== undefined;
  const [layers, setLayers] = useState<Layers>(() => (tm5h ? { ...initial, particles: false } : initial));
  useEffect(() => {
    if (followed != null) setLayers(current => current.particles ? current : {...current, particles: true});
  }, [followed]);
  const manualLines = useRef(false);
  const [plates, setPlates] = useState(() => art.diverters.items.map(() => true));
  const [hit, setHit] = useState<HoverPoint | null>(null);
  const temperatures = useRef<(HTMLOutputElement | null)[]>([]);
  useEffect(() => { setHit(null); }, [layers, slice, tubes]);
  const [temperaturesVisible, setTemperaturesVisible] = useState(true);
  const id = useId();
  const latest = useRef(layers);
  latest.current = layers;
  const extend = useCallback<NonNullable<HeatSceneProps['extend']>>(
    (three, content) => mountPlasmaLayers(three, content, art, tubes, response, theme, tracks, () => latest.current, scenario, () => stillRef.current),
    [art, tubes, response, theme, tracks, scenario],
  );
  const clock = useRef<HTMLOutputElement>(null);
  const [powered, setPowered] = useState(tm5h !== undefined);
  const [loopOn, setLoopOn] = useState(false);
  const [heatingOn, setHeatingOn] = useState(true);
  // The control-panel scenario starts by itself, from cold with the heating on; the others wait for Start.
  const playback = usePlayback(sim, tm5h !== undefined, () => {});
  useEffect(() => { if (tm5h) sim.event?.start(); }, [tm5h, sim]);
  useEffect(() => { onPowered?.(powered); }, [powered, onPowered]);
  const root = useRef<HTMLDivElement>(null);
  // W8: Escape leaves the expanded 3D view, unless a visible dialog (the photo, the GPU assignments popover) is open
  // (then Escape is that dialog's) or something else already took the key. Capture phase: the dialog is checked before
  // its own handler closes it.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if ([...document.querySelectorAll<HTMLElement>('[role="dialog"], dialog[open]')].some(visible)) return;
      const collapse = root.current?.querySelector<HTMLButtonElement>('.hf-scene[data-expanded="true"] .geo-inspect-tools button[aria-pressed="true"]');
      if (!collapse) return;
      e.preventDefault();
      collapse.click();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  // W9: the mouse wheel over the 3D view zooms it (the page scrolls everywhere else). One zoom step per notch; small
  // trackpad deltas are accumulated so a light swipe does not zoom all the way. Once a step in that direction changes
  // nothing (the zoom is at its limit), the wheel is left to the page, so scrolling past the view never gets stuck.
  useEffect(() => {
    const canvas = root.current?.querySelector<HTMLElement>('.hf-scene__canvas');
    if (!canvas) return;
    let acc = 0;
    const atLimit = { in: false, out: false };
    const onWheel = (e: WheelEvent) => {
      const delta = e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
      if (delta === 0) return;
      const dir = delta < 0 ? 'in' : 'out';
      if (atLimit[dir]) { acc = 0; return; }
      e.preventDefault();
      if (Math.sign(acc) !== Math.sign(delta)) acc = 0;
      acc += delta;
      if (Math.abs(acc) < WHEEL_STEP) return;
      acc = 0;
      const before = viewFingerprint(root.current);
      root.current?.querySelector<HTMLButtonElement>(`.geo-inspect-tools button[aria-label="${dir === 'in' ? 'Zoom in' : 'Zoom out'}"]`)?.click();
      const moved = viewFingerprint(root.current) !== before;
      atLimit[dir] = !moved;
      if (moved) atLimit[dir === 'in' ? 'out' : 'in'] = false;
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);
  useEffect(() => {
    const syncClock = () => {
      const tm5hTemps = tm5h?.divertorTemps();
      temperatures.current.forEach((el,k) => {
        if (!el) return;
        // D-061: in the ECRH scenario each divertor shows its module's upper-unit TM5h (its 650 °C limit), not the main tiles.
        const peak = tm5hTemps ? tm5hTemps[k]! : sim.peakTileC(k);
        const hot = tm5hTemps ? tm5hOverLimit(peak) : peak >= model.params.tileLimit;
        el.value = tm5hTemps ? 'TM5h ' + peak.toFixed(0) + ' °C' : peak.toFixed(1) + ' °C';
        const button = el.parentElement!;
        button.dataset.hot = String(hot);
        button.setAttribute('aria-description', [hot ? 'Overheating' : '', temperaturesVisible ? el.value : ''].filter(Boolean).join('. '));
      });
      if (clock.current) clock.current.value = sim.time.toFixed(3) + ' s' + (tm5h ? ' · TM5h clock ×' + TIME_ACCEL + ': ' + tm5h.dischargeTime.toFixed(0) + ' s' : '');
    };
    syncClock();
    return sim.subscribe(syncClock);
  }, [sim, model, temperaturesVisible, tm5h]);
  useEffect(() => { if (reduced && !tm5h) playback.setPlaying(false); }, [reduced, playback.setPlaying, tm5h]);
  const deg = Math.round(360 * slice / model.nPhi);
  const plateIds = useMemo(() => art.diverters.items.map((d) => d.id), [art]);
  // Whether the build's loop (midpoint band) ever sets a coil current: the heat story's wording follows it (D-057).
  const loopIdle = art.model.event.midpoint.loop.perDivertor.every((d) => d.iccMin === 0);
  const heatGradient = 'linear-gradient(to right,' + HEAT_STOPS.join(',') + ')';
  const layerButtons = <div className="plasma-layers" role="group" aria-label="Scene layers">
      {sceneLayers.map(({ id, label, icon }) => (
        <button type="button" key={id} title={id === 'hardware' ? 'Vessel and coils with a tokamak solenoid comparison' : id === 'lines' ? "The equilibrium's own field lines; a coil changes their colour (|B|), not their path" : id === 'field' ? 'Where the coils make the edge field weaker (purple) or stronger (orange)' : undefined} aria-pressed={layers[id]}
          onClick={() => {
            if (id === 'lines') manualLines.current = !layers.lines;
            setLayers(current => toggleLayer(current, id));
          }}>
          <svg className="plasma-layers__icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
          <span>{label}</span>
          {layers[id] && <span className="plasma-layers__check"><Icon name="check" size={14} /></span>}
        </button>
      ))}
    </div>;
  const scene = <HeatScene inspection initialOrbit={{ azimuth: -1.08, elevation: 0.52, distance: 3.4 }} geom={geom} model={model} sim={sim} theme={theme} ranges={ranges}
      colorBy="temperature" showArrows={false} showLines={layers.lines}
      showTemperatures={temperaturesVisible} followed={followed}
      sliceJ={slice} visiblePlates={plates} extend={extend} displayRevision={layers}
      plateReadings={tm5h ? () => tm5hPlateReadings(tm5h, plateIds, temperaturesVisible) : undefined}
      onHover={setHit}
      overlay={<>{hit && <SurfaceReading hit={hit} plane={slice} sim={sim}/>}{powered && layers.heat && <CoreSlice art={art} sim={sim} plane={slice} range={ranges.sliceT} />}</>}
      label={label + '. Illustrative plasma heat and optional W7-X hardware'} />;
  const controlLoop = <ControlLoop openPredictor={tm5h ? undefined : openPredictor} value={tm5h ? loopOn : undefined}
    coilCurrentsOf={tm5h ? dcCoilCurrentsKA : undefined}
    watchingWords={tm5h ? 'Watching the forecast settled TM5h temperature (TM5h loop) and the forecast end-tile, top-end and main-area heat flux against rating' : undefined} onDecision={onDecision} onToggle={enabled => {
    // Version 14 (D-056): the same switch runs the DC control-coil loop of the edge-tile event, and (D-061) in the ECRH
    // scenario the TM5h loop, which the control panel has already switched.
    sim.event?.setLoop(enabled);
    onFeedback(enabled);
    setLayers(current => ({...current, lines: enabled || manualLines.current}));
  }} sim={sim} horizonS={0.25} playing={playback.playing}
    // The switch may be set before the start (D-056 pre-ramp); it starts the run only once the plasma is on.
    play={() => { if (powered && !tm5h) playback.setPlaying(true); }} showRadiation={false} />;
  const intro = <>
    <p className="geo-intro" data-testid="geo-intro">
      A model of W7-X: a twisted ring of hot plasma held by magnets, with {art.diverters.items.length} schematic <b>divertors</b>{' '}
      ({art.diverters.items[0]!.id}–{art.diverters.items.at(-1)!.id}; W7-X itself has {W7X_DIVERTOR_UNITS} divertor units) that catch the heat
      leaking out of its edge. {tm5h ? <>The switches above run it; to choose another heating level, switch the heating off first.</>
        : <>Choose a heating level, <b>start the plasma</b>, and watch where the heat lands.</>} Numbers are the model's
      own (its inputs are cited where they are used) unless marked <i>Claimed</i>: those are published W7-X results, shown beside the
      model's value.
    </p>
    <TermsGloss tileLimit={model.params.tileLimit} />
  </>;
  const detail = <>
    {layers.field && (
      <p className="heat-story" data-testid="field-story">
        <span className="heat-story__icon" style={storyIcons.field} aria-hidden="true" />
        <span>Field change (model; coil field estimated from its current, D-046): where a divertor's magnet (control coil) carries current, the
        edge field gets a little weaker (purple) or stronger (orange) than the equilibrium's, typically by under a tenth of a percent (up to
        about 0.3 % at the 2.5 kA cap); grey means no change. It shows the DC control-coil current of the end-tile event (version 14: the
        loop's I<sub>cc</sub>, on the same estimate, ε stated at 600 A and scaled linearly with the current; the sign is a convention,
        positive I<sub>cc</sub> strengthening |B| at the coil, not sourced; the event runs on the artifact's four divertors and is drawn at the
        view's D1–D4) and the version-12 illustrative AC sweep, whose patches pulse.{tm5h && <> In this scenario it shows the TM5h loop's
        control-coil current instead of the event's (D-061; the event is computed at another heating, so the two are not added):{' '}
        {CC_PATTERN_WORDS}.</>}</span>
      </p>
    )}
    {powered && layers.heat && (
      <ol className="heat-story" aria-label="How the heat moves">
        <li><span className="heat-story__icon" style={storyIcons.core} aria-hidden="true" />The middle of the plasma is the hottest part (red). The edge is the coolest (blue).</li>
        <li><span className="heat-story__icon heat-story__icon--comet" style={storyIcons.comet} aria-hidden="true" />Glowing dots are plasma ions carrying heat. Heat that leaks out of the hot middle reaches the thin layer just outside the edge. There the plasma streams along the magnetic field lines (the faint lines), from both sides, into the nearest of the {art.diverters.items.length} catchers, {art.diverters.items[0]!.id} to {art.diverters.items.at(-1)!.id} (the divertors). It starts at rest halfway between two catchers and speeds up to the speed of sound at the plate, so the dots crowd in the slow middle and race into the plate. Each dot glows with the heat it brings. Shown in slow motion: along the model's ~200 m connection length the trip takes a few milliseconds.</li>
        <li><span className="heat-story__icon" style={storyIcons.catcher} aria-hidden="true" />A catcher glows brighter when it catches more heat.</li>
        <li><span className="heat-story__icon heat-story__icon--push" style={storyIcons.push} aria-hidden="true" /><span>As the plasma's own toroidal current grows during the pulse, the heat stripe creeps toward the gap at the end of each catcher's plate, onto its end tile (a predicted W7-X scenario, never measured as an event). {otherHeating && eventMW && <span data-testid="story-event-heating">That event is computed at the artifact's {eventMW} MW on four divertors, not at this run's {runMW} MW. </span>}{loopIdle
          ? <>At {otherHeating && eventMW ? `the event's ${eventMW} MW` : "W7-X's power"} that tile stays within its rating in this model, so the loop's coil current stays at zero. Were the tile's load to near its rating, the loop would answer with a steady (DC) current in that catcher's magnet: </>
          : <>The control loop answers with a steady (DC) current in that catcher's magnet: </>}negative current pulls the stripe back from the gap, off the end tile (its magnet lights up), on the vertical target (Śleczka 2018); assumed for the horizontal target, see limitations. The old back-and-forth swing of the stripe (±1.5 cm, five times a second) is kept only as an illustration: it is not what W7-X measured (14 cm peak to peak at 600 A) and it is not the protection. {fullHeating
          ? <>At this run's heating the tile-temperature check behind it may act (coils, then gas): what it does is shown live, as computed.</>
          : <>The tile-temperature check behind it (on the {model.params.tileLimit} °C main tiles; it does not watch TM5h) stays idle at this power.</>}{tm5h && <> In this scenario the same switch also runs the TM5h loop, which does watch TM5h and switches the control coils (TM5h section).</>}</span></li>
        <li data-testid="error-field-story"><span className="heat-story__icon" style={storyIcons.catcher} aria-hidden="true" />What does move heat from one catcher to another is a tiny error in W7-X's own magnetic field, about {Math.round(1 / model.params.errorFieldB1).toLocaleString('en-GB')} times weaker than the field itself. Left uncorrected (Error-field correction: None or Trim only), it makes the plasma edge deliver more heat to some catchers and less to others: those catchers glow brighter or dimmer, and the power panel shows how much moved. The heat travels through the plasma edge, never from one plate to another. W7-X cancels the error with extra coils, set once per discharge; the model's default is that full correction.</li>
        <li data-testid="seeding-story"><span className="heat-story__icon" style={storyIcons.glow} aria-hidden="true" /><span>When the magnets are not enough, the loop puffs a little gas (nitrogen or neon) into the edge, as W7-X does. The gas glows: it radiates part of the heat away as light before it reaches the catchers, and their hottest spots cool. The light takes about a fifth of a second to build up. In this model the catchers are already <b>detached</b> at normal power, before any gas is puffed (model, a reduced closure): the heat is spread over the wetted area W7-X measured, so the plasma at the catchers cools to about {formatNumber((1000 * model.params.ionisationCost) / model.params.sheathGamma, 1)} eV, where knocking loose and ionising the gas costs about half the energy each ion brings (some of it comes back as the ions recombine on the plate). {tm5h ? 'Here the glowing dots follow the measured share of the heat instead; with the gas' : 'Their glowing dots are faint, and with the gas'} the stream of ions dwindles further to a trickle. The model is still detached with no gas at all (f = 0), when only about {Math.round(100 * totalRadiatedFraction(0, model.params))} % of the heat is radiated (counting the energy spent ionising at the catchers, which W7-X's bolometers also count); W7-X stays attached until about half the heat is radiated (f<sub>rad</sub> ≈ 0.5) and detaches fully at about 80–90 %: the model detaches where W7-X does not, a stated mismatch (the likely cause is the cross-field transport in the islands, which the model leaves out). Detached, W7-X's edge cools while the edge density stays about the same, whereas the model lets the edge density fall instead.{fullHeating && <> At this run's full heating ({formatNumber(heating.mean, 0)} MW), once steady, with every coil off and no seeding (model), the catchers are attached (uncorrected, {fullHeatingDetached()}, which the error field starves, stays detached).</>}</span></li>
      </ol>
    )}
    <div className="reactor-controls" data-reset-loop={!powered && Boolean(resetNotice?.loop)}>
      {!tm5h && <button type="button" className="reactor-power" data-on={powered} onClick={() => {
        if (powered) { onPowerOff(); return; }
        // Version 14 (D-056): a loop switched on before the start has pre-set the coils during the limited phase before
        // 22 kA (the build's policy, run in the browser), which the model does not cover.
        sim.event?.start();
        setPowered(true);
        playback.setPlaying(true);
      }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v10M7 5a8 8 0 1 0 10 0"/></svg>
        {powered ? 'Power off' : 'Start the plasma'}
      </button>}
      {onScenario && <HeatingChoiceControl value={scenario} running={tm5h ? heatingOn : powered} panel={Boolean(tm5h)} onChange={onScenario} />}
      {(!powered || (tm5h && !loopOn)) && resetNotice && (resetNotice.loop || resetNotice.seeding) && <p className="geo-reset-notice" role="status" data-testid="reset-notice">
        <Icon name="info" size={14} /> New heating: {[resetNotice.loop && 'the control loop', resetNotice.seeding && 'seeding'].filter(Boolean).join(' and ')}{' '}
        {resetNotice.loop && resetNotice.seeding ? 'were' : 'was'} set back to Off.
      </p>}
      {controlLoop}
      {/* D-057: the error-field correction (a per-discharge DC setting on W7-X, switched here for illustration, not by
          the loop) beside Start and the Control loop switch, with the divertor balance it produces. */}
      <div className="reactor-controls__correction" data-testid="correction-controls" data-reset-seeding={!powered && Boolean(resetNotice?.seeding)}>
        <ErrorFieldControl sim={sim} locked={tm5h ? <>In this scenario the control coils are the control loop's lever: trim coils{' '}
          {TRIM_A} A throughout (set per discharge), control coils 0 A until the loop switches them on ({CC_ON_A} A); the main tiles' correction
          follows them.</> : undefined} />
        {/* D-060: the manual seeding lever (the loop owns it while on). */}
        <SeedingControl sim={sim} loopOn={feedback} />
        <DivertorBalanceStatus sim={sim} started={powered} ids={plateIds} loopOwned={Boolean(tm5h)} />
      </div>
    </div>
    {/* D-059: W7-X's weak spot, the middle target TM5h (650 °C, < 1 MW/m²), as a layer on the model's convective power. */}
    {tm5h
      ? <Tm5hLoopPanel loop={tm5h} art={art} started={powered} ids={plateIds} />
      : <MiddleTargetStatus sim={sim} started={powered} ids={plateIds} art={art} scenario={scenario} />}
    <EdgeTileStatus sim={sim} runHeatingMW={otherHeating ? heating.mean : undefined} otherCoils={Boolean(tm5h)} />
    <p className="plasma-scenario" data-testid="heating-scenario" data-scenario={scenario}>
      {tm5h ? <EcrhIntro heating={heating} art={art} model={model} /> : fullHeating ? <FullHeatingIntro heating={heating} art={art} model={model} eventMW={eventMW} /> : <>
      Heating scenario (model): {heating.mean.toFixed(1)} MW mean, {heating.lo.toFixed(1)}–{heating.hi.toFixed(1)} MW to the edge,
      {' '}{heating.factor}× the model's P<sub>heat</sub> of {model.params.Pheat} MW, over {art.diverters.items.length} schematic
      divertors. With the coils off, between 4 and 12 s each divertor's hottest main-target tile peaks at {SCENARIO_PEAKS_C.full[0]}–{SCENARIO_PEAKS_C.full[1]} °C with the error
      field fully corrected (at most {SCENARIO_PEAKS_C.noneHottest} °C uncorrected): with W7-X's measured wetted area (version 12, D-053) no main-target tile nears
      the {model.params.tileLimit} °C limit at this power, so the control loop, which watches those tiles, is a safety net that stays idle. In the model's power envelope (its
      four divertors, every coil off, the hottest tile after 10 s) overload needs a heating power of about {Math.round(OVERLOAD_PHEAT_MW.none)} MW with
      the error field uncorrected, about W7-X's full heating capability (~{HEATING_CAPABILITY_MW} MW, a sum of system figures, not a published
      total). In this view too, uncorrected, the hottest of the five schematic targets passes the limit at a mean heating of about that power;
      with full correction the five share it more evenly and stay below. These are the main targets only: W7-X's own weak spot, the middle
      target TM5h ({TM5H_LIMIT_C} °C limit), is a separate layer in the TM5h section{tm5hAllOver
        ? ', where at this power its steady value without seeding is over that limit with every correction setting.'
        : '.'}</>} The coils' AC sweep of the θ-strip model (±1.5 cm, D-046) is illustrative only: it is not the measurement (Śleczka et al. 2018:
      14 cm peak to peak on the vertical target at 600 A) and not the protection, which is the DC control-coil current of the end-tile event
      (version 14, D-056) shown below; {otherHeating
        ? <span data-testid="sweep-full-heating">at W7-X today's heating it lowers the peaks by only a few percent; at this run's heating its effect is shown live, as computed, not claimed.</span>
        : 'it lowers the peaks by only a few percent.'} Impurity seeding (D-047) lowers them further: the model's radiated fraction
      f (without the ionisation loss at the targets) follows its target from {model.params.fRad} up to {model.params.fRadMax} with a lag τ<sub>rad</sub> = {model.params.tauRad} s.
      {' '}{otherHeating ? 'At W7-X today\'s heating every' : 'Every'} divertor is already detached at the intrinsic fraction (a reduced closure holds the target at E<sub>ion</sub>/γ and lets the
      upstream density fall), and still detached at f = 0, i.e. at a total radiated fraction of about {formatNumber(totalRadiatedFraction(0, model.params), 2)} (the
      model's f leaves out the ionisation loss at the targets, which a bolometer counts), below W7-X's 0.5, up to which W7-X stays
      attached: a stated mismatch{anchorMismatch && ` (the anchor discharge 20180814.024, ${String(anchorMismatch.claimed)} on W7-X, is ${String(anchorMismatch.computed)} in the model)`}. W7-X's deep detachment at
      f<sub>rad</sub> ≈ 0.8–0.9, its momentum loss and the stored-energy cost of seeding are not modelled.
      The edge receives what leaks from the core: dW/dt = P − W/τ<sub>E</sub>,
      τ<sub>E</sub> = {heating.tauE.toFixed(2)} s (ISS04).
    </p>
    <div className="plasma-transport">
      <button type="button" className="hf-btn" disabled={!powered} onClick={() => playback.setPlaying(!playback.playing)}>
        {playback.playing ? 'Pause flow' : 'Play flow'}
      </button><output aria-live="off" ref={clock}>0.0 s</output>
      {/* The control panel states one clock (×20), so its speed is fixed. */}
      {!tm5h && <div className="plasma-speed" title="Simulation speed: model seconds per real second">
        <SegmentedControl<SpeedChoice> label="Simulation speed" size="sm" options={SPEED_OPTIONS}
          value={playback.speed === 0.5 ? '0.5' : '1'} onChange={(v) => playback.setSpeed(Number(v))} />
      </div>}
    </div>
    <EdgeTileEvent sim={sim} art={art} />
    {feedback && <StrikeMonitor sim={sim}/>}
    <PowerFlow sim={sim} art={art} idle={tm5h ? undefined : idle} idleHeating={heating.mean} />
    {sim.event && <EventComparison event={art.model.event} inputs={sim.event.inputs} theme={theme} />}
    <ControlCoilsNote art={art} />
    <EventNotes art={art} />
    {renderControls(
      <div className="plasma-toolbar">
        <div className="plasma-slice">
          <label htmlFor={id} title="Toroidal angle φ: how far round the ring the slice is (360° is the same place as 0°)">Slice at φ <b>{deg}°</b></label>
          <input id={id} type="range" min={0} max={model.nPhi - 1} step={1} value={slice} aria-valuetext={deg + ' degrees'}
            onChange={e => setSlice(Number(e.target.value))} />
        </div>
        <label className="temperature-switch"><input type="checkbox" role="switch" checked={temperaturesVisible}
          onChange={e => setTemperaturesVisible(e.currentTarget.checked)} /> Temperature labels</label>
        <div className="plasma-plates" role="group" aria-label="Schematic divertors">
          <span>Divertors <small>(schematic)</small></span>
          {art.diverters.items.map(({ id }, k) => <button type="button" key={id} aria-label={id} aria-pressed={plates[k]}
            onClick={() => setPlates(v => v.map((on, i) => i === k ? !on : on))}><span>{id} <svg className="plate-warning" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 10 18H2Z"/><path d="M12 8v5m0 3v1"/></svg></span> <output hidden={!temperaturesVisible} ref={el => { temperatures.current[k] = el; }} aria-label={id + (tm5h ? ' TM5h temperature (upper unit)' : ' peak tile temperature')} aria-live="off" /></button>)}
        </div>
        <div className="plasma-scales">
          {layers.field && <FieldScale sim={sim} />}
          {layers.heat && <Scale label="Edge heat" range={ranges.lcfsT} gradient={heatGradient} />}
          {layers.heat && <Scale label="Slice" range={ranges.sliceT} gradient={heatGradient} />}
        </div>
      </div>
    )}
  </>;
  if (!tm5h) {
    return <div className="plasma-explorer" data-feedback={feedback} ref={root}>
      {intro}
      {layerButtons}
      {scene}
      {detail}
    </div>;
  }
  return <div className="plasma-explorer" data-guard="" data-feedback={feedback} ref={root}>
    <GuardPanel sim={tm5h.guard} {...store!} running={playback.playing} setRunning={playback.setPlaying}
      mainLimitC={model.params.tileLimit} onCues={() => sim.refresh()}
      onHeating={(on) => { tm5h.setHeating(on); setHeatingOn(on); }}
      onLoop={(on) => { tm5h.setLoop(on); setLoopOn(on); }}
      onRestart={() => { tm5h.restart(); sim.event?.setLoop(false); sim.event?.start(); setLoopOn(false); setHeatingOn(true); onRestart?.(); }}>
      {scene}
      {layerButtons}
    </GuardPanel>
    <details className="guard-detail" data-testid="guard-detail">
      <summary>Model detail: other heating levels, error field, seeding, sources</summary>
      <div className="guard-detail__body">
        {intro}
        {detail}
      </div>
    </details>
  </div>;
}
