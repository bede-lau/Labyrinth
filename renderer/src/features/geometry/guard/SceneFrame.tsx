// The frame round the 3D W7-X model in the control panel (D-065): the magnetic-field chip above it, a small legend below,
// and a visually hidden summary of where the heat moved after a switch. The scene itself (HeatScene) draws the plasma, the
// five top divertors coloured by temperature, the heat streams and the control coils from the same state.
import type { CSSProperties, ReactNode } from 'react';
import { formatNumber, plasmaMaterials, useResolvedTheme } from '../../../design';
import { UNIT_IDS, unitName, type GuardSim } from './guardSim';

/** The change-cue colours: warm for a divertor now getting more heat, cool for one getting less. */
export const HALO_COLOR = { more: plasmaMaterials.targetHot, less: plasmaMaterials.temperature[3]! } as const;
/** The cue ring's line, so it reads without colour: solid for more heat, dashed for less. */
export const HALO_BORDER = { more: 'solid', less: 'dashed' } as const;
/** The control coils' colours in the scene: a current one way, the other way, and off. */
const COIL_COLOR = { plus: plasmaMaterials.fieldChange.at(-1)!, minus: plasmaMaterials.fieldChange[0]!, off: plasmaMaterials.vessel } as const;

/** "Heat moved: less now reaches divertor 5 top; more now reaches …" for a few seconds after a switch, else empty. */
export function heatSummary(sim: GuardSim): string {
  const cues = sim.cues();
  const said = (dir: 'less' | 'more') => UNIT_IDS.flatMap((_, u) => (cues?.[u] === dir ? [unitName(u).replace(/[()]/g, '').toLowerCase()] : [])).join(', ');
  const parts = (['less', 'more'] as const).flatMap((d) => (said(d) ? [`${d} now reaches ${said(d)}`] : []));
  return parts.length ? `Heat moved: ${parts.join('; ')}.` : '';
}

export function SceneFrame({ sim, children }: { sim: GuardSim; children: ReactNode }) {
  const corrected = sim.icc > 0;
  const [glow, core] = useResolvedTheme() === 'light' ? [plasmaMaterials.heatPaint, plasmaMaterials.heatPaintCore] : [plasmaMaterials.heatGlow, plasmaMaterials.heatGlowCore];
  return (
    <section className="guard-scene" aria-labelledby="guard-scene-title"
      style={{ '--cue-more': HALO_COLOR.more, '--cue-less': HALO_COLOR.less } as CSSProperties}>
      <div className="guard-scene__head">
        <h2 id="guard-scene-title" className="guard-card-title">W7-X model</h2>
        <span className={`guard-field-chip${corrected ? ' is-on' : ''}`} data-testid="guard-field-chip">
          <svg viewBox="0 0 16 16" aria-hidden="true" className="guard-field-chip__icon"><circle cx="8" cy="8" r="5.5" /><path d="M2 8h12" /></svg>
          {corrected
            ? <span>Magnetic field: <b>corrected</b> — control coils {formatNumber(sim.icc, 0)}{'\u00a0'}A</span>
            : <span>Magnetic field: <b>partly corrected</b> — control coils off</span>}
        </span>
      </div>
      {children}
      <p className="lab-visually-hidden" role="status" aria-live="polite" data-testid="guard-heat-summary">{heatSummary(sim)}</p>
      <p className="guard-scene__legend" data-testid="guard-legend">
        <span className="guard-legend-heat">less heat <span className="guard-legend-ramp" aria-hidden="true"
          style={{ background: `linear-gradient(to right, transparent, ${glow}, ${core})` }} /> more heat (measured shares)</span>
        <span>{(['more', 'less'] as const).map((k) => <span key={k}><span className="guard-halo-key" data-testid={`guard-halo-key-${k}`} aria-hidden="true"
          style={{ borderColor: HALO_COLOR[k], borderStyle: HALO_BORDER[k] }} />getting {k}</span>)}</span>
        <span className="guard-legend-coil" data-testid="guard-legend-coil">
          coil:{([['off', 'off'], ['plus', 'on +'], ['minus', 'on −']] as const).map(([k, words]) => <span key={k} className="guard-legend-coil">
            <span className="guard-coil-key" style={{ borderColor: COIL_COLOR[k] }} aria-hidden="true" />{words}</span>)}</span>
        {corrected && <span data-testid="guard-coil-signs">coils now: {sim.coilCurrentsA().map((a, k) => `D${k + 1} ${Math.abs(a) < 1 ? 'off' : a > 0 ? '+' : '−'}`).join(' · ')}</span>}
        <span>▲ the top divertor of each pair is drawn</span>
      </p>
    </section>
  );
}
