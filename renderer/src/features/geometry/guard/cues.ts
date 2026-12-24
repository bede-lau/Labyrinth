// The change cues after a switch, as the scene, the thermometers and the spoken summary show them. They compare divertors with
// each other, so a switch that moves all of them the same way (heating on or off) shows none.
import type { PlateReading } from '../../heatfield/HeatScene';
import { tm5hPlateReadings, type Tm5hLoopSim } from '../tm5hLoopSim';
import { upperUnit } from '../tm5hLoop';
import type { HeatChangeCue } from './guardSim';

/** How a cue is written: an arrow and a word, so it needs neither its colour nor a legend. */
export const CUE_ARROW = { more: '↑', less: '↓' } as const;

/** The cues worth showing: only when some divertors now get more heat and others less. */
export function shownCues(cues: readonly HeatChangeCue[] | undefined): readonly HeatChangeCue[] | undefined {
  return cues?.includes('more') && cues.includes('less') ? cues : undefined;
}

/** The 3D scene's labels: "5 · 702 °C", and for a few seconds after the control loop switched the coils "5 · 702 °C ↓ less". */
export function sceneLabels(loop: Tm5hLoopSim, ids: readonly string[]): PlateReading[] {
  const cues = shownCues(loop.guard.cues());
  const temps = loop.divertorTemps();
  return tm5hPlateReadings(loop, ids).map((reading, k) => {
    const cue = cues?.[upperUnit(k)] ?? null;
    const base = `${k + 1} · ${temps[k]!.toFixed(0)}\u00a0°C`;
    return { ...reading, cue, text: cue ? `${base} ${CUE_ARROW[cue]} ${cue}` : base, short: cue ? `${base} ${CUE_ARROW[cue]}` : base };
  });
}
