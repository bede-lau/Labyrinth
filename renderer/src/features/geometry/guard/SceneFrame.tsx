// The frame round the 3D W7-X model in the control panel (D-065, D-066): the magnetic-field chip above it, a picture key below
// that names the parts, and a visually hidden summary of where the heat moved after the coils switched. The scene itself
// (HeatScene) draws the parts from the same state.
import type { CSSProperties, ReactNode } from 'react';
import { formatNumber, plasmaMaterials, useResolvedTheme } from '../../../design';
import { shownCues } from './cues';
import { UNIT_IDS, unitName, type GuardSim } from './guardSim';

/** The change-cue colours: warm for a divertor now getting more heat, cool for one getting less. */
export const HALO_COLOR = { more: plasmaMaterials.targetHot, less: plasmaMaterials.temperature[3]! } as const;
/** The cue ring's line, so it reads without colour: solid for more heat, dashed for less. */
export const HALO_BORDER = { more: 'solid', less: 'dashed' } as const;

/** "Heat moved: less now reaches divertor 5 top; more now reaches …" for a few seconds after the coils switched, else empty. */
export function heatSummary(sim: GuardSim): string {
  const cues = shownCues(sim.cues());
  if (!cues) return '';
  const said = (dir: 'less' | 'more') => UNIT_IDS.flatMap((_, u) => (cues[u] === dir ? [unitName(u).replace(/[()]/g, '').toLowerCase()] : [])).join(', ');
  return `Heat moved: less now reaches ${said('less')}; more now reaches ${said('more')}.`;
}

export function SceneFrame({ sim, children }: { sim: GuardSim; children: ReactNode }) {
  const coilsOn = sim.icc > 0;
  const [glow, core] = useResolvedTheme() === 'light' ? [plasmaMaterials.heatPaint, plasmaMaterials.heatPaintCore] : [plasmaMaterials.heatGlow, plasmaMaterials.heatGlowCore];
  const T = plasmaMaterials.temperature;
  const coil = coilsOn ? plasmaMaterials.fieldChange.at(-1)! : plasmaMaterials.vessel;
  return (
    <section className="guard-scene" aria-label="3D model"
      style={{ '--cue-more': HALO_COLOR.more, '--cue-less': HALO_COLOR.less } as CSSProperties}>
      <p className={`guard-field-chip${coilsOn ? ' is-on' : ''}`} data-testid="guard-field-chip">
        <svg viewBox="0 0 16 16" aria-hidden="true" className="guard-field-chip__icon"><circle cx="8" cy="8" r="5.5" /><path d="M2 8h12" /></svg>
        <span>Magnetic field: <b>{coilsOn ? 'evened out by the control coils' : 'uneven'}</b>{coilsOn && ` (${formatNumber(sim.icc, 0)} A)`}</span>
      </p>
      {children}
      <p className="lab-visually-hidden" role="status" aria-live="polite" data-testid="guard-heat-summary">{heatSummary(sim)}</p>
      <ul className="guard-key" aria-label="What the picture shows" data-testid="guard-legend">
        <li><span className="guard-key__plasma" aria-hidden="true" style={{ background: `linear-gradient(to right, ${T[1]} 60%, ${T[7]}, ${T.at(-2)})` }} />plasma ring (hot inside)</li>
        <li><span className="guard-key__heat" aria-hidden="true" style={{ background: `linear-gradient(to right, transparent, ${glow}, ${core})` }} />heat streaming out</li>
        <li><span className="guard-key__plate" aria-hidden="true" style={{ background: `linear-gradient(to right, ${T[1]}, ${T[11]}, ${T[15]})` }} />divertor (plate that catches the heat), top five shown</li>
        <li data-testid="guard-key-coil"><span className="guard-key__coil" aria-hidden="true" style={{ borderColor: coil }} />control coil (lights up when on)</li>
      </ul>
    </section>
  );
}
