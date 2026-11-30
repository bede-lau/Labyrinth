import type { Correction } from './types';

/**
 * The controls applied to the model: one coil amplitude in [0, 1] per diverter, the seeding target (the
 * radiated-fraction setpoint r, D-047; undefined: no seeding, r = fRad) and the error-field correction in force
 * (version 10, D-051; undefined: "full"). The correction is a per-discharge setting the loop reads, never commands.
 */
export interface AppliedControls {
  coils: readonly number[];
  seeding?: number;
  correction?: Correction;
}

/** A cross-fade in progress: how to rebuild its `controlRamp` (the fields are plain data, so a worker can be sent them). */
export interface RampSpec {
  start: AppliedControls;
  end: AppliedControls;
  first: number;
  steps: number;
}

// Cross-fade the coil amplitudes on one solver clock (smoothstep). An interrupted ramp starts at the levels already
// applied at the decision step. Seeding is never cross-faded: it is a step target whose response is the model's own
// lag τ_rad (W7-X's closed radiated-power loop, D-047), so the ramp returns coils only and the seeding target is
// passed to HeatModel.advance on its own.
export function controlRamp(start: AppliedControls, end: AppliedControls, first: number, duration: number) {
  return (step: number): AppliedControls => {
    if (step <= first) return { coils: start.coils };
    if (step >= first+duration) return { coils: end.coils };
    const t = (step-first)/duration;
    const w = t*t*(3-2*t);
    return { coils: start.coils.map((level,k) => level + w*(end.coils[k]!-level)) };
  };
}
