// How the heat leaves the plasma, drawn on the 3D model (D-043). Heat that crosses the LCFS is carried by plasma that
// streams ALONG the magnetic field through the scrape-off layer (SOL, the thin layer just outside the LCFS) onto the
// divertor plates. This draws that flow as a steady stream of glowing ions, physical in path, profile and amount:
//  - path: each divertor's own SOL field line, the equilibrium field line through its strike point (the model's, swept
//    by the coils), lifted just outside the LCFS. It runs both ways from the plate to the stagnation planes halfway to
//    the neighbouring divertors (the model's sectors are symmetric about each divertor), so every plate is fed from both
//    sides.
//  - speed: the 1-D isothermal SOL fluid with a uniform ionisation source. The flow is at rest at the stagnation point
//    and speeds up to the sound speed at the plate (Bohm criterion), M(x) = (1 − √(1 − x²))/x, x the parallel distance
//    from stagnation over its length. An ion born at x₀ reaches the plate after (L/c_s)·(−F(x₀)), with
//    F(x) = 2 ln x + √(1 − x²) − ln(1 + √(1 − x²)), where dF/dx = 1/M. Time runs at c_s(T_t) of that divertor, slowed
//    down for the eye (`slowdown`).
//  - births: ions are born anywhere along the leg (uniform source) at random times. They are not synchronised, so the
//    stream looks steady, as the real one is. Each ion vanishes when it reaches the plate, where it is neutralised and
//    recycled.
//  - amount: the ions that land per second on a plate follow its particle flux Γ_k, the model's (version 11, D-052:
//    Γ_k = q_∥,k/(e(γT_t,k + E_ion)) from the target closure). A leg holds Γ_k·L/c_s,k of them (its inventory), and its
//    clock runs at c_s,k, so the number of ions drawn is ∝ Γ_k/c_s,k and their arrival rate is ∝ Γ_k. Each ion glows in
//    proportion to the heat it delivers to the plate, e(γT_t,k + E_rec), so arrivals × brightness follow the plate
//    power. While attached, at a fixed upstream density, a plate that catches less power has a colder target and
//    receives MORE ions, each carrying less heat. Past the closure's fold (detached, T_t held at E_ion/γ) the flux rolls
//    over: just past the fold it is still near its peak (many dim ions), and it falls as the conducted power falls
//    further (few dim ions). The count is scaled to at most SLOTS ions per leg.
//  - catchers: every divertor plate glows brighter the more power its plate receives (P_k times the plate fraction).
//  - reference (versions 10–11): the glow, the heat per ion and the ion inventory are scaled against the SYMMETRIC,
//    UNSEEDED split at the same moment (full error-field correction, e ≡ 1, the same coils, the intrinsic fRad), not
//    against the largest plate now. So a plate that the uncorrected error field feeds more glows brighter, one that loses
//    glows dimmer, and seeding and detachment dim every plate. Unseeded with full correction this is the old scaling.
//  - W7-X ECRH scenario (D-065): the amounts (ions, their glow, the catchers) follow each drawn divertor's power from the
//    MEASURED unit shares (Tm5hLoopSim.drawnPowers), not the model's own error field, so the streams agree with the
//    thermometers; the paths and speeds stay the model's.
// Simplified for the drawing: each leg is cut at the stagnation plane, which is only a few metres along the field
// instead of the model's ~200 m connection length that winds round the island. φ is taken as linear in the parallel
// distance along the leg. Only ions are drawn, without gyration or drifts.
// Everything is drawn over the plasma (no depth test), so it is never hidden: glowing (additive) on the dark scene, painted
// with the brightness as opacity on the light one, where added light would vanish into the white.
import { plasmaMaterials, type ThemeName } from '../../design/tokens';
import { liftedPoint } from '../heatfield/scene';
import type { Simulation } from '../heatfield/sim';
import type { HeatfieldArtifact } from '../heatfield/types';
import { fieldLineAtlas, labelThrough } from './particleTracks';
import { tm5hLoopOf } from './tm5hLoopSim';

type Three = typeof import('three');

const tau = 2 * Math.PI;
const wrap = (v: number) => ((v % tau) + tau) % tau;

/** Divertors catching less than this are not fed (MW). */
const MIN_MW = 0.005;
/** How far outside the LCFS the SOL legs are drawn (m). The real SOL power width is ~1 cm; lifted for visibility. */
export const SOL_LIFT = 0.06;
/** Simulation seconds per L/c_s on a leg at the reference target temperature: the slow-motion clock (at 1× playback
 * these are also screen seconds). */
export const UNIT_SECONDS = 1.6;
/** Ion slots per leg; the active number follows the particle flux. */
export const SLOTS = 40;
/** The source is uniform in x ∈ [0, 1). At x → 0 the flow stalls (M → 0) and an ion would wait for ever, so ions born
 * below X_MIN start at X_MIN; the drawn density on [X_MIN, 1] is then exactly the fluid's, n ∝ x/M = 1 + √(1 − x²). */
const X_MIN = 0.1;
/** Tail points behind each ion and their spacing in L/c_s units. */
const TAIL = 5;
const TAIL_STEP = 0.05;
/** Reference target temperature (keV) for the slow-motion clock: a fixed display reference of 30 eV (the plates' nominal
 * temperature up to version 11; since version 12, D-053, they sit at T* ≈ 4.3 eV and their clocks run slower). */
const REF_TARGET_KEV = 0.03;
/** Fade-in at birth (L/c_s units). */
const FADE = 0.12;
const HEAD_PX = 11;
const TAIL_PX = 7;
const CATCHER_PX = 64;
/** Points of a leg's guide line. */
const GUIDE_POINTS = 48;

/** F(x) = 2 ln x + √(1 − x²) − ln(1 + √(1 − x²)): dF/dx = 1/M(x), F(1) = 0. */
export function machPotential(x: number) {
  const r = Math.sqrt(Math.max(0, 1 - x * x));
  return 2 * Math.log(x) + r - Math.log(1 + r);
}
/** Mach number of the isothermal SOL with a uniform source: M(x) = (1 − √(1 − x²))/x. */
export function mach(x: number) {
  return x > 0 ? (1 - Math.sqrt(Math.max(0, 1 - x * x))) / x : 0;
}
/** Longest life of an ion (L/c_s units): one born at X_MIN. */
const LIFE_MAX = -machPotential(X_MIN);
/** A slot's period (L/c_s units): one ion per slot per period, born at a random moment in it. */
const PERIOD = LIFE_MAX + 0.4;

// F tabulated on a grid even in ln x, for its inverse (F is increasing).
const TABLE = 512;
const tableX = Float64Array.from({ length: TABLE }, (_, i) => X_MIN ** (1 - i / (TABLE - 1)));
tableX[TABLE - 1] = 1;
const tableF = Float64Array.from(tableX, machPotential);
/** x with F(x) = f (clamped to [X_MIN, 1]). */
export function inverseMachPotential(f: number) {
  if (f >= 0) return 1;
  if (f <= tableF[0]!) return tableX[0]!;
  let lo = 0;
  let hi = TABLE - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tableF[mid]! <= f) lo = mid;
    else hi = mid;
  }
  const w = (f - tableF[lo]!) / (tableF[hi]! - tableF[lo]!);
  return tableX[lo]! + w * (tableX[hi]! - tableX[lo]!);
}

/** A deterministic uniform number in [0, 1) from integers (the births repeat exactly for the same clock). */
function hash01(a: number, b: number, c: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** One ion of a slot at clock c (L/c_s units): where it is along its leg (x), its age, and whether it exists now. */
export function ionAt(leg: number, slot: number, clock: number) {
  const shifted = clock + PERIOD * hash01(leg, slot, -1);
  const gen = Math.floor(shifted / PERIOD);
  const local = shifted - gen * PERIOD;
  const x0 = Math.max(X_MIN, hash01(leg * 977 + slot, gen, 0));
  const f0 = machPotential(x0);
  const life = -f0;
  const birth = (PERIOD - life) * hash01(leg * 977 + slot, gen, 1);
  const age = local - birth;
  const alive = age >= 0 && age < life;
  return { alive, age, x0, life, x: alive ? inverseMachPotential(f0 + age) : NaN, f0 };
}

/** A SOL leg: divertor k's field line from a stagnation plane (x = 0) to the plate (x = 1). */
export interface SolLeg {
  name: string;
  divertor: number;
  /** Toroidal angle of the stagnation plane and of the plate (unwrapped, so φ runs linearly from one to the other). */
  phiStagnation: number;
  phiPlate: number;
  /** 0–1: this plate's particle flux over the largest. */
  weight: number;
  /** 0–1: heat delivered per ion to the plate (γT_t + E_rec) over the largest of the symmetric, unseeded split at the same moment, capped at 1. */
  energy: number;
  /** 0–1: the leg's ion inventory, Γ/c_s(T_t), over the largest of the symmetric, unseeded split at the same moment, capped at 1. */
  inventory: number;
  /** Ion slots in use: SLOTS × inventory (the last one partly faded). */
  active: number;
}

/** A soft round glow (white, alpha falling off like a Gaussian), built in memory so it needs no canvas. */
function glowTexture(three: Three) {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n - 0.5;
      const dy = (y + 0.5) / n - 0.5;
      const a = Math.exp(-(dx * dx + dy * dy) * 28);
      const o = 4 * (y * n + x);
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(255 * (a < 0.02 ? 0 : a));
    }
  const tex = new three.DataTexture(data, n, n, three.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** The painted catcher spot's share of its strength (light scene): faint, so the tile's temperature colour shows through. */
const CATCHER_PAINT = 0.25;

export function buildFlowArrows(three: Three, art: HeatfieldArtifact, theme: ThemeName = 'dark') {
  const light = theme === 'light';
  const lcfs = art.surfaces[art.surfaces.length - 1]!;
  const glow = glowTexture(three);
  const warm = new three.Color(light ? plasmaMaterials.heatPaint : plasmaMaterials.heatGlow);
  const hot = new three.Color(light ? plasmaMaterials.heatPaintCore : plasmaMaterials.heatGlowCore);
  const glowing = { transparent: true, depthWrite: false, depthTest: false, blending: light ? three.NormalBlending : three.AdditiveBlending } as const;
  /** Point c of a colour buffer at `strength` 0–1: less light on the dark scene, less opacity on the light one. */
  const paint = (attr: import('three').BufferAttribute | import('three').InterleavedBufferAttribute, c: number, colour: import('three').Color, strength: number) => {
    const s = light ? 1 : strength;
    attr.setXYZW(c, colour.r * s, colour.g * s, colour.b * s, light ? strength : 1);
  };
  // Sizes in screen pixels (no attenuation), so the glow reads the same at every zoom.
  const px = { map: glow, vertexColors: true, sizeAttenuation: false, ...glowing } as const;
  const headMaterial = new three.PointsMaterial({ size: HEAD_PX, ...px });
  // The shared glow texture goes with the materials (the scene's teardown frees materials, not their maps).
  headMaterial.addEventListener('dispose', () => glow.dispose());
  const tailMaterial = new three.PointsMaterial({ size: TAIL_PX, ...px });
  const catcherMaterial = new three.PointsMaterial({ size: CATCHER_PX, ...px });
  const guideMaterial = new three.LineBasicMaterial({ color: warm, opacity: light ? 0.45 : 0.28, ...glowing });

  const group = new three.Group();
  group.name = 'Heat flow';
  group.renderOrder = 20;
  const guides = new three.Group();
  const comets = new three.Group();
  const catchers = new three.Group();
  group.add(guides, catchers, comets);

  const pointsOf = (n: number, material: import('three').PointsMaterial) => {
    const g = new three.BufferGeometry();
    g.setAttribute('position', new three.Float32BufferAttribute(new Float32Array(3 * n), 3));
    g.setAttribute('color', new three.Float32BufferAttribute(new Float32Array(4 * n), 4));
    const p = new three.Points(g, material);
    p.frustumCulled = false;
    return p;
  };

  let atlas: ((alpha: number, phi: number) => number) | undefined;
  let atlasIota = NaN;
  let legs: SolLeg[] = [];
  let labels: number[] = [];
  let built = -1; // number of divertors the buffers were built for
  let heads: import('three').Points | undefined;
  let tails: import('three').Points | undefined;
  let catcherPoints: import('three').Points | undefined;
  const lines: import('three').Line[] = [];
  /** Slow-motion clock per divertor (L/c_s(T_t) units), integrated from the model time. */
  let clocks: number[] = [];
  let lastTime = NaN;
  let slowdown = 0;

  /** Divertor k's SOL field line at fraction x of the leg (world position). */
  const pointOn = (leg: SolLeg, label: number, x: number) => {
    const phi = leg.phiStagnation + x * (leg.phiPlate - leg.phiStagnation);
    const theta = atlas!(label, phi);
    return liftedPoint(art, lcfs, theta, wrap(phi), SOL_LIFT);
  };

  const build = (n: number) => {
    for (const holder of [guides, comets, catchers])
      for (const child of [...holder.children]) {
        holder.remove(child);
        (child as import('three').Mesh).geometry.dispose();
      }
    lines.length = 0;
    for (let l = 0; l < 2 * n; l++) {
      const g = new three.BufferGeometry();
      g.setAttribute('position', new three.Float32BufferAttribute(new Float32Array(3 * GUIDE_POINTS), 3));
      const line = new three.Line(g, guideMaterial);
      line.frustumCulled = false;
      lines.push(line);
      guides.add(line);
    }
    heads = pointsOf(2 * n * SLOTS, headMaterial);
    heads.name = 'heat comets';
    tails = pointsOf(2 * n * SLOTS * TAIL, tailMaterial);
    comets.add(tails, heads);
    catcherPoints = pointsOf(n, catcherMaterial);
    catcherPoints.name = 'catchers';
    catchers.add(catcherPoints);
    clocks = new Array<number>(n).fill(0);
    built = n;
  };

  const update = (sim: Simulation) => {
    const model = sim.model;
    const n = model.nDiverters;
    const p = model.params;
    if (!atlas || atlasIota !== model.iota) {
      atlas = fieldLineAtlas(art, model.iota);
      atlasIota = model.iota;
    }
    if (built !== n) build(n);
    // The slow-motion clocks run at each plate's sound speed c_s(T_t) over the length of its leg (units of L/c_s).
    const edge = sim.edge();
    // The symmetric, unseeded split at the same moment (full correction, e ≡ 1, f = fRad): every brightness's reference.
    const ref = sim.correction === 'full' && sim.f === p.fRad ? edge : model.edge(sim.state.n, sim.coils, p.fRad, 'full');
    const time = sim.time;
    const dt = Number.isFinite(lastTime) && time >= lastTime ? time - lastTime : 0;
    if (!(time >= lastTime)) clocks.fill(0);
    lastTime = time;
    const cs = (T: number) => (T > 0 ? Math.sqrt((2 * T * p.keV) / (p.ionMass * p.amu)) : 0);
    const csRef = cs(REF_TARGET_KEV);
    for (let k = 0; k < n; k++) clocks[k] = clocks[k]! + (dt / UNIT_SECONDS) * (cs(edge.Tt[k]!) / csRef);
    // Real time of one L/c_s over the display's: the slow-motion factor (with the model's connection length).
    slowdown = UNIT_SECONDS / (p.connectionLength / csRef);

    // Legs: both sides of every fed plate, out to the stagnation planes halfway to the neighbours.
    const measured = tm5hLoopOf(sim)?.drawnPowers();
    const flux = measured ?? Array.from({ length: n }, (_, k) => (edge.shares[k]! > MIN_MW && edge.Tt[k]! > 0 ? edge.Gamma[k]! : 0));
    const most = Math.max(...flux);
    const stock = flux.map((g, k) => (g > 0 ? g / cs(edge.Tt[k]!) : 0)); // Γ·L/c_s, per unit L
    const refStock = Array.from(ref.Tt, (tt, k) => (ref.shares[k]! > MIN_MW && tt > 0 ? ref.Gamma[k]! / cs(tt) : 0));
    const fullest = Math.max(...refStock) || Math.max(...stock);
    /** Heat one ion delivers to the plate, γT_t + E_rec (keV), version 11. */
    const perIon = (tt: number) => (tt > 0 ? p.sheathGamma * tt + p.recombinationEnergy : 0);
    const hottest = Math.max(...Array.from(ref.Tt, perIon)) || Math.max(...Array.from(edge.Tt, perIon));
    const order = model.phiK.map((phi, k) => [phi, k] as const).sort((a, b) => a[0] - b[0]);
    const strike = model.strikeLines(sim.coils, sim.state.n);
    legs = [];
    labels = [];
    order.forEach(([phi, k], idx) => {
      if (!(flux[k]! > 0)) return;
      const prev = order[(idx + n - 1) % n]!;
      const next = order[(idx + 1) % n]!;
      const before = phi - wrap(phi - prev[0]) / 2; // stagnation behind the plate (−φ side)
      const after = phi + wrap(next[0] - phi) / 2; // stagnation ahead of it (+φ side)
      const w = flux[k]! / most;
      const inventory = measured ? measured[k]! : Math.min(1, stock[k]! / fullest);
      const active = SLOTS * inventory;
      const energy = measured ? 0.3 + 0.7 * measured[k]! : Math.min(1, perIon(edge.Tt[k]!) / hottest);
      const found = labelThrough(atlas!, strike[k]!, phi);
      const label = Number.isFinite(found) ? found : wrap(strike[k]! - model.iota * phi);
      legs.push({ name: `SOL to D${k + 1} (from D${prev[1] + 1} side)`, divertor: k, phiStagnation: before, phiPlate: phi, weight: w, energy, inventory, active });
      legs.push({ name: `SOL to D${k + 1} (from D${next[1] + 1} side)`, divertor: k, phiStagnation: after, phiPlate: phi, weight: w, energy, inventory, active });
      labels.push(label, label);
    });

    // Guides along every leg; unused ones hidden.
    lines.forEach((line, l) => {
      const leg = legs[l];
      line.visible = !!leg;
      if (!leg) return;
      const pos = line.geometry.getAttribute('position');
      for (let s = 0; s < GUIDE_POINTS; s++) {
        const v = pointOn(leg, labels[l]!, s / (GUIDE_POINTS - 1));
        pos.setXYZ(s, v[0], v[1], v[2]);
      }
      pos.needsUpdate = true;
      line.name = leg.name;
    });

    // Ions.
    const hp = heads!.geometry.getAttribute('position');
    const hc = heads!.geometry.getAttribute('color');
    const tp = tails!.geometry.getAttribute('position');
    const tc = tails!.geometry.getAttribute('color');
    (hc.array as Float32Array).fill(0);
    (tc.array as Float32Array).fill(0);
    legs.forEach((leg, l) => {
      const clock = clocks[leg.divertor]!;
      const bright = leg.energy;
      // Leg ids are stable per divertor and side, so its ions keep their births when other legs change.
      const id = 2 * leg.divertor + (leg.phiStagnation > leg.phiPlate ? 1 : 0);
      for (let s = 0; s < Math.min(SLOTS, Math.ceil(leg.active)); s++) {
        const ion = ionAt(id, s, clock);
        if (!ion.alive) continue;
        // The last slot is faded by its fraction, so a slowly changing inventory never pops an ion in or out.
        const part = Math.min(1, leg.active - s);
        const c = l * SLOTS + s;
        const v = pointOn(leg, labels[l]!, ion.x);
        hp.setXYZ(c, v[0], v[1], v[2]);
        const fade = bright * part * Math.min(1, ion.age / FADE);
        paint(hc, c, hot, fade);
        for (let t = 0; t < TAIL; t++) {
          const age = ion.age - (t + 1) * TAIL_STEP;
          if (age < 0) break;
          const u = pointOn(leg, labels[l]!, inverseMachPotential(ion.f0 + age));
          tp.setXYZ(c * TAIL + t, u[0], u[1], u[2]);
          const f = fade * (1 - (t + 1) / (TAIL + 1)) ** 1.5;
          paint(tc, c * TAIL + t, warm, f);
        }
      }
    });
    hp.needsUpdate = hc.needsUpdate = tp.needsUpdate = tc.needsUpdate = true;

    // Catchers: one glow per plate at its strike point, brighter the more power its plate receives (0.15 + 0.6 × plate
    // power P_k·p_k over the largest of the symmetric, unseeded split at the same moment).
    const pos = catcherPoints!.geometry.getAttribute('position');
    const col = catcherPoints!.geometry.getAttribute('color');
    const plate = (e: typeof edge, k: number) => e.shares[k]! * e.plateFraction[k]!;
    const share = Math.max(...Array.from(ref.shares, (_, k) => plate(ref, k)));
    for (let k = 0; k < n; k++) {
      const v = liftedPoint(art, lcfs, strike[k]!, wrap(model.phiK[k]!), SOL_LIFT);
      pos.setXYZ(k, v[0], v[1], v[2]);
      const b = measured ? 0.7 * measured[k]! : share > MIN_MW && edge.shares[k]! > MIN_MW ? Math.min(1, 0.15 + 0.6 * (plate(edge, k) / share)) : 0;
      paint(col, k, warm, light ? CATCHER_PAINT * b : b);
    }
    pos.needsUpdate = col.needsUpdate = true;
  };

  return {
    group,
    guides,
    comets,
    catchers,
    /** The SOL legs drawn now (for the key and the tests). */
    paths: () => legs,
    /** World position of the point a fraction x along leg l (stagnation 0, plate 1). */
    pointAlong: (l: number, x: number) => new three.Vector3(...pointOn(legs[l]!, labels[l]!, x)),
    /** The slow-motion clock (L/c_s units) of divertor k. */
    clock: (k: number) => clocks[k]!,
    /** Ion `s` of leg l now: alive, and its fraction x along the leg. */
    ion(l: number, s: number) {
      const leg = legs[l]!;
      return ionAt(2 * leg.divertor + (leg.phiStagnation > leg.phiPlate ? 1 : 0), s, clocks[leg.divertor]!);
    },
    /** Display time over real time: how much the flow is slowed down (the 30 eV display reference, the model's L_c). */
    slowdown: () => slowdown,
    /** still: hide the moving ions (reduced motion); the paths and the catchers' glow stay. */
    update(sim: Simulation, visible: boolean, still = false) {
      group.visible = visible;
      comets.visible = !still;
      if (!visible) return; // the clocks keep their phase; they catch up on the next shown frame
      update(sim);
    },
  };
}
