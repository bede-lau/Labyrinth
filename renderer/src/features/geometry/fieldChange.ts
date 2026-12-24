// The change in the edge field the coils make, per LCFS cell: ΔB/B_VMEC = (B − B_VMEC)/B_VMEC (the same quantity the
// "Magnetic field change" card plots along the strike line). Drawn on the 3D surface by the field-change layer.
// Version 14 (D-056): plus the DC control-coil current of the edge-tile event, I_cc,k, on the same coil-field estimate.
import type { Simulation } from '../heatfield/sim';
import { tm5hLoopOf } from './tm5hLoopSim';

/**
 * kA: the coil current at which the model's ε (relative |B| change of one control coil at its centre on the LCFS) is
 * stated: "at the 600 A sweep current" (parameter ε, D-044/D-046). The coil field is linear in its current (Biot–Savart),
 * so I_cc,k gives ε·(I_cc,k / 0.6 kA)·h_k: the same order-of-magnitude estimate, not a new parameter. The sign is a
 * convention (positive I_cc strengthens |B| at the coil centre), not sourced; the view states so.
 */
export const EPSILON_CURRENT_KA = 0.6;

/**
 * The DC control-coil current I_cc,k (kA) drawn on each divertor of the view's model. In the W7-X ECRH scenario (D-061)
 * it is the TM5h loop's n = 2 pattern (CC_PATTERN: 480 A amplitude, per-coil sign by an assumed phase convention); the
 * end-tile event, computed at the artifact's 7 MW, belongs to another heating and is not added to it. Elsewhere it is the
 * event's I_cc,k.
 */
export function dcCoilCurrentsKA(sim: Simulation): number[] {
  const loop = tm5hLoopOf(sim);
  const icc = loop ? loop.coilCurrentsKA() : (sim.event?.sample.icc ?? []);
  return Array.from({ length: sim.model.nDiverters }, (_, k) => icc[k] ?? 0);
}

/** The DC I_cc,k (dcCoilCurrentsKA) in units of the ε current (0 without any), per divertor of the view's model. */
export function eventCoilUnits(sim: Simulation): number[] {
  return dcCoilCurrentsKA(sim).map((v) => v / EPSILON_CURRENT_KA);
}

/** ΔB/B_VMEC on every LCFS cell (flat c = j·nTheta + i) at the simulation's current time and coils, with the event's I_cc. */
export function fieldChangeCells(sim: Simulation, out: Float32Array<ArrayBufferLike> = new Float32Array(sim.model.nCells)): Float32Array<ArrayBufferLike> {
  const field = sim.field();
  const m = sim.model;
  const base = m.Bs;
  const units = eventCoilUnits(sim);
  const eps = m.params.epsilon;
  for (let c = 0; c < out.length; c++) {
    let dc = 0;
    for (let k = 0; k < units.length; k++) if (units[k]) dc += units[k]! * m.h[k]![c]!;
    out[c] = (field[c]! - base[c]!) / base[c]! + eps * dc;
  }
  return out;
}

/** Tidy colour-bar bounds for |ΔB/B_VMEC|: 0.1 %, 0.2 %, 0.5 %, 1 %, 2 %, 5 %, 10 %. */
export const FIELD_STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1];

/**
 * The symmetric colour range of the field-change map, fitted to the coils that are ON, not to the instantaneous drive:
 * ΔB/B = ε·Σ_k a_k·h_k with |a_k| ≤ c_k, so the largest change the applied coils can make is ε·max_c Σ_k c_k·h_k[c]
 * (plus the event's |I_cc,k| / 0.6 kA). The bound is the smallest tidy step at or above that (0.1 % with the coils off).
 * It holds steady while the coils hold, so the patches visibly pulse as the drive swings.
 */
export function fieldChangeRange(sim: Simulation): [number, number] {
  const m = sim.model;
  const coils = sim.coils;
  const units = eventCoilUnits(sim);
  let most = 0;
  for (let c = 0; c < m.nCells; c++) {
    let s = 0;
    for (let k = 0; k < m.nDiverters; k++) s += (Math.abs(coils[k] ?? 0) + Math.abs(units[k] ?? 0)) * m.h[k]![c]!;
    most = Math.max(most, s);
  }
  most *= m.params.epsilon;
  const bound = FIELD_STEPS.find((step) => step >= most * (1 - 1e-9)) ?? FIELD_STEPS[FIELD_STEPS.length - 1]!;
  return [-bound, bound];
}
