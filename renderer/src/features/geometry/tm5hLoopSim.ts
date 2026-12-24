// D-061, D-065: the TM5h layer and its control loop on the view's running simulation (W7-X ECRH scenario only). One state,
// GuardSim, drives the switches, the read-outs and the 3D scene; its clock is the plasma model's × TIME_ACCEL.
import type { Correction, HeatfieldArtifact } from '../heatfield/types';
import type { Simulation } from '../heatfield/sim';
import { GuardSim, type HeatChangeCue } from './guard/guardSim';
import { heatingSwitchOf } from './heatedEdge';
import { TM5H_LIMIT_C } from './middleTarget';
import { CC_ON_A, CC_PATTERN, MODULE_CENTRES_DEG, TIME_ACCEL, upperUnit, type Tm5hController } from './tm5hLoop';

/** The main tiles' correction for a control-coil current: "trim" below half of 480 A, "full" from it (stated). */
export const mainCorrectionFor = (icc: number): Correction => (icc >= CC_ON_A / 2 ? 'full' : 'trim');

/**
 * On every change of the simulation the TM5h state advances to TIME_ACCEL × the model's clock, with the model's live
 * radiated fraction (so seeding lowers the power), and the main tiles' correction follows the control-coil current.
 */
export class Tm5hLoopSim {
  readonly guard: GuardSim;
  private lastSim: number;
  private busy = false;
  private listeners = new Set<() => void>();
  /** Bumped on every change. */
  version = 0;

  constructor(readonly sim: Simulation, art: HeatfieldArtifact) {
    const p = art.model.parameters;
    this.guard = new GuardSim(p.Tcool.value, p.fRad.value);
    this.lastSim = sim.time;
    sim.setCorrection(mainCorrectionFor(this.ctl.icc));
    sim.subscribe(() => this.update());
  }

  get ctl(): Tm5hController {
    return this.guard.ctl;
  }

  get trace() {
    return this.guard.trace;
  }

  get dischargeTime(): number {
    return this.ctl.t;
  }

  get loop(): boolean {
    return this.ctl.loop;
  }

  /** The control-loop switch: the loop acts at once on the state in force, also while paused; off returns the coils to 0 A. */
  setLoop(on: boolean): void {
    if (this.loop === on) return;
    this.guard.setLoop(on);
    this.sim.refresh();
  }

  /** The heating switch: TM5h's power goes at once; the plasma model's stored energy drains or refills at its own pace. */
  setHeating(on: boolean): void {
    if (this.guard.heating === on) return;
    this.guard.setHeating(on);
    heatingSwitchOf(this.sim)?.set(on, this.sim.absoluteTime);
    this.sim.refresh();
  }

  /** A fresh start: cold, heating on, loop off, both clocks at 0. */
  restart(): void {
    this.guard.restart(true, false);
    heatingSwitchOf(this.sim)?.reset();
    this.lastSim = 0;
    this.sim.reset();
  }

  private update(): void {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = this.sim.time;
      // The simulation was reset: back to cold and 0 A, the switches as they are.
      if (now < this.lastSim || (now === 0 && this.ctl.t > 0)) this.guard.restart();
      this.lastSim = now;
      this.guard.f = this.sim.f;
      this.guard.advance(TIME_ACCEL * now - this.ctl.t);
      this.sim.setCorrection(mainCorrectionFor(this.ctl.icc));
      this.version++;
      for (const fn of this.listeners) fn();
    } finally {
      this.busy = false;
    }
  }

  /** The control-coil current (kA) on each of the five modules' drawn coils: the n = 2 pattern (CC_PATTERN, assumed mapping). */
  coilCurrentsKA(): number[] {
    return CC_PATTERN.map((c) => (this.ctl.icc * c) / 1000);
  }

  /** Each drawn divertor's TM5h (°C): module k's upper unit. */
  divertorTemps(): number[] {
    return MODULE_CENTRES_DEG.map((_, k) => this.ctl.T[upperUnit(k)]!);
  }

  /**
   * Each drawn divertor's power now, from the measured unit shares, over the largest one unit takes in the scenario (0–1):
   * what the scene's heat streams show here, so they agree with the thermometers (the model's own error field puts the
   * hottest divertor elsewhere: a stated mismatch).
   */
  drawnPowers(): number[] {
    const p = this.guard.unitPowersMW();
    return MODULE_CENTRES_DEG.map((_, k) => p[upperUnit(k)]! / this.guard.maxUnitPowerMW);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export interface Tm5hPlateReading {
  text: string;
  hot: boolean;
  /** For a few seconds after a switch: this divertor now gets more or less heat. */
  cue: HeatChangeCue;
  /** The banner's status, when it names this divertor. */
  target: string | null;
}

/**
 * The 3D scene's D1–D5 labels in the ECRH scenario: each divertor's module upper-unit TM5h, "D5 ▲ 741°C" (▲: the top
 * divertor of the pair, as on the thermometers), in the warning style at or over 650 °C.
 */
export function tm5hPlateReadings(loop: Tm5hLoopSim, ids: readonly string[], showTemperatures = true): Tm5hPlateReading[] {
  const cues = loop.guard.cues();
  const status = loop.guard.status();
  const named = loop.guard.bannerUnit(status);
  return loop.divertorTemps().map((T, k) => ({
    text: `${ids[k] ?? 'D' + (k + 1)} ▲` + (showTemperatures ? ` ${T.toFixed(0)}°C` : ''),
    hot: T >= TM5H_LIMIT_C,
    cue: cues?.[upperUnit(k)] ?? null,
    target: named === upperUnit(k) ? status : null,
  }));
}

const attached = new WeakMap<Simulation, Tm5hLoopSim>();
/** Attach the TM5h layer and loop to a simulation of the W7-X ECRH scenario (once per simulation). */
export function attachTm5hLoop(sim: Simulation, art: HeatfieldArtifact): Tm5hLoopSim {
  let l = attached.get(sim);
  if (!l) {
    l = new Tm5hLoopSim(sim, art);
    attached.set(sim, l);
  }
  return l;
}
/** The TM5h loop attached to a simulation, if any (the 3D scene reads its state). */
export const tm5hLoopOf = (sim: Simulation): Tm5hLoopSim | undefined => attached.get(sim);
