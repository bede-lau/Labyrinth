# Edge heat model, version 10: two-point scrape-off layer with an edge-dependent footprint width, a radiative edge actuator and the error field's power sharing between divertors, energy conserved, conducting CFC tiles (D-027, D-031–D-036, D-041, D-047, D-051; coil parameters D-044–D-046)

**What this is.** A reduced model of the owner's loop (heat map → predicted heat load → change the magnetic field →
new heat map) on the **real** W7-X geometry and |B| of `wout_w7x_kjm.nc`. Version 3 (D-032) replaces version 2's 2D
diffusion of the edge temperature with the textbook **two-point model** of the scrape-off layer at each divertor, fed by
a fixed heating power, so that **energy is conserved**: the power on the targets is the heating power less the radiated
part. The edge is **quasi-steady** (its time scales are microseconds, far below Δt); only the tiles evolve in time.
Version 4 (D-033) replaces the lumped tile (gain K, time constant τ_tile) with **heat conduction through the CFC
armour** of the W7-X target elements: 6 mm of NB31 with temperature-dependent conductivity and heat capacity, cooled at
its back through the copper heat sink by 30 °C water. Version 9 (D-047) makes the radiated fraction a **state** that
follows a **seeding target** (impurity seeding, W7-X's power-exhaust control at high power) with a first-order lag; the
actuator is radiative and **attached** only (detachment is not modelled). Version 10 (D-051) adds W7-X's intrinsic
**error field** (n = 1 and n = 2) and its **correction** (trim coils and an n = 2 control-coil pattern): uncorrected, it
shares the power unevenly between the divertors; heat never passes plate to plate, it moves through the plasma edge.
The correction defaults to full, so every version-9 golden is unchanged bit for bit. The heating, transport, sheath and tile inputs are W7-X orders
of magnitude (the material fits are approximate); the strip width is illustrative and the coil sweep follows W7-X's AC sweep experiment (D-046); nothing
is fitted to measurements. The operating point is a **high-power case** (below). It is
**not** a simulation of W7-X, its diverter positions are schematic (the owner's four; W7-X has ten divertor units, so
each one here carries about 2.5 times the power of a real one) and its "control coils" are not a validated coil
response (PRD: that remains a later milestone). Every number it produces is labelled `model`.

**Where it runs.** `main/labyrinth_main/features/heatfield/model.py` is the reference implementation; it writes
the parameters, the grids it reads and golden checkpoints into `artifacts/heatfield.json`.
`renderer/src/features/heatfield/model.ts` is a port that reads **everything** (grids, parameters, probes) from the
artifact and must reproduce every golden checkpoint to `model.golden.relativeTolerance`. The two must follow this
document exactly; a change here changes both implementations and the golden values together.

## Grid and inputs

- `nTheta = 48`, `nPhi = 72`. θ_i = 2πi/48 (VMEC θ; θ = π/2 is the top), φ_j = 2πj/72 (geometric toroidal angle).
  dθ = 2π/nTheta, dφ = 2π/nPhi. Every index is periodic: `i mod nTheta`, `j mod nPhi`. Flat index c = j·nTheta + i.
- Surfaces ρ_m = m/8, m = 0…8 (s = ρ²), R, Z (m) and |B| (T) on the grid from the existing VMEC reader
  (`geometry/vmec.py`, stella's radial interpolation; ρ = 0 is the axis, ρ = 1 the LCFS; |B| at both ends uses the
  reader's half-grid extrapolation, as stella does).
- The model lives on the LCFS (m = 8). **B_s[c]** is its |B| (and **ι** its iota, used only for the heat-flow arrows) **exactly as written to the artifact**
  (7 significant figures, `common/io.py`); the reference model must consume those rounded values, so both
  implementations start from identical inputs. Parameters are likewise used as written.
- Diverters k = 0…3 (D1…D4) at φ_k = kπ/2, i.e. on grid planes j_k = k·nPhi/4.

## Parameters (artifact `model.parameters`; the artifact writes every value to 7 significant figures, e.g. keV 1.602177e-16)

| Name | Symbol | Value | Unit | Meaning |
|---|---|---|---|---|
| Tcore0 | T_0 | 3.38133 | keV | core temperature on axis (cross-sections only), from energy confinement: the ISS04 stellarator scaling at P_heat gives the stored energy, hence the mean and axis temperature |
| majorRadius | R | 5.5 | m | W7-X major radius |
| minorRadius | a | 0.53 | m | W7-X effective minor radius |
| coreDensity | n̄ | 6e+19 | m⁻³ | line-averaged density (flat profile assumed; W7-X high-performance range) |
| densityUnit | n_unit | 1e+19 | m⁻³ | density unit of the ISS04 scaling (unit conversion) |
| iss04C | C | 0.134 | s | ISS04 coefficient: τ_E = C a^α_a R^α_R P^α_P (n̄/n_unit)^α_n B^α_B ι_2/3^α_ι |
| iss04A | α_a | 2.28 | – | ISS04 exponent of the minor radius (m) |
| iss04R | α_R | 0.64 | – | ISS04 exponent of the major radius (m) |
| iss04P | α_P | -0.61 | – | ISS04 exponent of the heating power (MW) |
| iss04N | α_n | 0.54 | – | ISS04 exponent of the line-averaged density (10¹⁹ m⁻³) |
| iss04B | α_B | 0.84 | – | ISS04 exponent of the field (T) |
| iss04Iota | α_ι | 0.41 | – | ISS04 exponent of the rotational transform at two-thirds of the minor radius |
| rhoBlend | ρ_b | 0.7 | – | inside ρ_b the cross-section shows the core profile only |
| B0 | B_0 | 2.5 | T | reference field |
| sigmaTheta | σ_θ | 0.12 | rad | width in θ of the target strip at B_0 and T_λ (illustrative) |
| widthExponent | e_λ | -1.25 | – | footprint width ∝ T_u^e_λ: λ_q = (χ_⊥ τ_∥)^½ with the conduction-limited parallel loss time τ_∥ ∝ L_c² n/(κ_0 T_u^(5/2)), χ_⊥ and n fixed (a modelling choice: the sheath-limited estimate gives −1/4, measured widths depend mainly on the poloidal field) |
| widthRefTu | T_λ | 0.216125 | keV | upstream temperature at which σ_θ and A_wet are given (the mean coils-off nominal T_u) |
| sweepAmplitude | A_s | 0.0283019 | rad | strike-line excursion (amplitude, half of peak to peak) of a sweeping coil, as θ on the LCFS: 1.5 cm/a. On W7-X a 600 A AC current at 5 Hz swept the strike line and caused its movement by a few centimetres (Śleczka et al., EPS 2018 P2.1020); taken as ~3 cm peak to peak, mapped one to one from target to LCFS (D-046) |
| sweepFrequency | f | 5 | Hz | coil sweep frequency: 5 Hz, as in the W7-X sweep experiment (Śleczka et al., EPS 2018 P2.1020) |
| epsilon | ε | 0.00072 | – | relative |B| change of one control coil at its centre on the LCFS at the 600 A sweep current: 600 A × 8 turns (the turn count is assumed, not sourced) on a loop of ~0.35 m radius gives μ_0NI/2r ≈ 9 mT in its plane, ~4 mT at the edge ~0.3 m away, of which part is along B, so ΔB/B ≈ 7.2·10⁻⁴ at 2.5 T (order-of-magnitude estimate, D-044, D-046) |
| sigmaCoilPhi | σ_cφ | 0.2 | rad | coil envelope width in φ: a control coil ~1 m wide behind the baffle at R ≈ 5.5 m spans ~0.2 rad (estimate from the coil size) |
| sigmaCoilTheta | σ_cθ | 0.6 | rad | coil envelope width in θ: its field spreads over ~0.3 m of the LCFS poloidally, ~0.6 rad at a = 0.53 m (estimate from the coil size) |
| shareShift | η | 0 | – | a coil fully on lowers its divertor's power weight by 1 − η, renormalised so the total is unchanged. 0: the coils sweep with zero-mean AC, which moves the strike line back and forth but no power between divertors on average (a DC offset that shifts the island phase would; not modelled, D-045) |
| Pheat | P_heat | 7.5 | MW | heating power crossing the LCFS (W7-X: ECRH up to ~8 MW, more with NBI) |
| fRad | f_rad,0 | 0.3 | – | intrinsic radiated fraction with no seeding: the fraction of the heating power radiated before it reaches the targets when no impurity is seeded; the initial value of the state f and the lower bound of the seeding target |
| fRadMax | f_rad,max | 0.6 | – | ceiling of the seeding target: an attached-validity limit, not tuned. At 0.6 the two-point target temperature stays at ~9 eV or more; below ~10 eV the attached two-point model fails (it neglects the volume power and momentum losses of detachment, so its particle flux rises where W7-X measures a fall), and W7-X's detached regime (f_rad ≈ 0.85) is not modelled (D-047) |
| tauRad | τ_rad | 0.0909 | s | time constant of the radiated fraction following its seeding target (first-order lag), set so the 10–90 % rise 2.2·τ_rad is 200 ms: the reported upper bound of the closed-loop rise time of W7-X's radiated-power feedback, taken as 10–90 % (piezo valves, bolometer proxy, N2 and Ne: "a rise time of less than 200 ms", IAEA Technical Meeting on Divertor Concepts 2025, contribution 37601; its ~10 % overshoot is not modelled, D-047) |
| wettedArea | A_wet | 0.1 | m² | effective wetted target area per divertor at B_0 and T_λ |
| connectionLength | L_c | 200 | m | parallel connection length, upstream to target (island divertor) |
| kappa0 | κ_0 | 6.32456e+13 | W m⁻¹ keV⁻⁷ᐟ² | Spitzer parallel conductivity coefficient (2000 W m⁻¹ eV⁻⁷ᐟ²) |
| conductionExponent | ν | 3.5 | – | Spitzer exponent: q_∥ L_c = (κ_0/ν)(T_u^ν − T_t^ν), ν = 7/2 |
| twoPointIterations | N_2pt | 20 | – | fixed iteration count of the two-point solve |
| sheathGamma | γ | 7 | – | sheath heat-transmission coefficient |
| nSep | n_u | 4e+19 | m⁻³ | upstream (separatrix) density |
| ionMass | m_i | 1 | u | ion mass (hydrogen plasma) |
| incidence | α | 0.0349066 | rad | field-line incidence angle on the target (2°) |
| keV | keV | 1.60218e-16 | J | one keV in joules (unit conversion) |
| amu | u | 1.66054e-27 | kg | atomic mass unit (unit conversion) |
| MW | MW | 1e+06 | W | one megawatt in watts (unit conversion) |
| tileThickness | d | 0.006 | m | CFC armour thickness (W7-X target elements: NB31 tiles, ~6 mm machined) |
| tileCells | N_z | 6 | – | conduction cells through the tile thickness |
| tileDensity | ρ | 1900 | kg m⁻³ | CFC NB31 density |
| kRef | k_ref | 350 | W m⁻¹ K⁻¹ | CFC conductivity through the thickness at T_ref (approximate NB31 fit) |
| kScale | T_k | 700 | °C | k(T) = k_ref/(1 + (T − T_ref)/T_k): ~170 W m⁻¹ K⁻¹ at 800 °C (approximate fit) |
| cpRef | c_ref | 710 | J kg⁻¹ K⁻¹ | graphite specific heat at T_ref |
| cpHigh | c_∞ | 2000 | J kg⁻¹ K⁻¹ | high-temperature limit of the graphite specific heat |
| cpScale | T_c | 670 | °C | c(T) = c_∞ − (c_∞ − c_ref)·exp(−(T − T_ref)/T_c): ~1600 at 800 °C (approximate fit) |
| Tref | T_ref | 20 | °C | reference temperature of the material fits |
| sinkResistance | R_sink | 4.5e-05 | m² K W⁻¹ | effective lumped resistance of the Cu interlayer, CuCrZr heat sink and water film per unit area (not calibrated; it puts the CFC/Cu interface at ~1000 °C at 22 MW m⁻², consistent with element tests in which the interlayer approached its ~1100 °C melting point above 22 MW m⁻²) |
| Tcool | T_cool | 30 | °C | cooling-water temperature (W7-X design inlet 30 °C) |
| tileLimit | T_lim | 1200 | °C | tile surface temperature limit (operational, illustrative) |
| dt | Δt | 0.001 | s | time step |
| spinup | t_spin | 3 | s | the view starts from the state after this time with every coil off |
| errorFieldB1 | b₁₁ | 5e-05 | – | intrinsic |b11| at the LCFS, ≈ 0.5·10⁻⁴ (GAO26; an earlier estimate of (0.8 ± 0.1)·10⁻⁴ is cited there) (version 10) |
| errorFieldB2 | b₂₂ | 5e-05 | – | intrinsic |b22| at the LCFS, ≈ 0.5·10⁻⁴ (GAO26) (version 10) |
| shareKappa1 | κ₁ | 0.72 | per 1e-4 | n = 1 power modulation per 10⁻⁴ of |b11|: A1/a0 = 29/80 ≈ 0.36 at 0.5·10⁻⁴ in GAO26's EMC3-Lite example (800 kW, χ⊥ = 1 m²/s), linear; valid up to |b| ≈ 10⁻⁴ (GAO26: the cosine fit fails above) |
| shareKappa2 | κ₂ | 0.7 | per 1e-4 | n = 2 power modulation per 10⁻⁴ of |b22|: A2/a0 = 28/80 ≈ 0.35 at 0.5·10⁻⁴, same example |
| errorFieldPhase1 | ψ₁ | 2.042035 | rad | 117°: GAO26's simulated example peaks at −45° for a b11 phase of 0; the intrinsic b11 phase is 162°. ASSUMPTION: the power pattern turns with the field phase (sign convention not stated). Check, conditional on δ = +15° (an inference; with δ = −15° the n = 1 term alone peaks at module 3) and on the illustrative ψ₂: at GAO26's worst trim phase the model's upper ring gives 1u 1.06, 2u 1.62, 3u 1.33, 4u 1.04, 5u 0.00 of the mean. It agrees that 2u is hottest (LAZ18; GAO26: heat "concentrated on … 2u and 4l"), but GAO26 lists 4u among the units that "receive significantly less heat" (the model has it near the mean), and the model's coldest unit 5u (clipped at 0) is not among those listed low. GAO26's own EMC3-Lite runs show the trend "although the asymmetry level is rather reduced", consistent with computed Rstd below claimed (κ not tuned) |
| errorFieldPhase2 | ψ₂ | 1.466077 | rad | 84°: intrinsic b22 phase −126° (GAO26, forward field) plus the example's −150° offset, −276° ≡ 84°; ILLUSTRATIVE (no measured unit pattern for n = 2 alone) |
| unitPhaseOffset | δ | 0.2617994 | rad | 15°: each modelled divertor stands for the upper unit of a module, centred 15° from the module centre (control coils at ±15°, GAO26); which half-module holds the upper unit is an inference |
| trimCurrent | I_trim | 109 | A | trim-coil amplitude for b11 = 0.5·10⁻⁴ (GAO26); display only |
| controlCurrent | I_cc,2 | 480 | A | control-coil n = 2 amplitude for b22 = 0.5·10⁻⁴ (GAO26); display only |
| tTargetMin | T_t,min | 0.008 | keV | attached two-point validity floor: below it volume losses and detachment dominate, and the model's numbers are outside its validity (D-047, D-051); the build refuses an fRadMax that takes the operating point below it, and a divertor below it is marked outside the attached model |

`diverters.thetaCentre` = θ_d = π/2 (the strike line's unswept θ; the top), `diverters.halfWidthTheta` = 0.35 rad
(drawing only). The θ_d used by the model is the artifact value.

## State and initial condition

- Tile cells: for each diverter k and θ index i (the target strip along θ at φ_k), N_z cells S_k,i[z] (°C) through the
  tile thickness, z = 0 at the plasma-facing surface; initially T_cool.
- Tile surface temperatures Tt_k[i] (°C), from step 11; initially T_cool.
- Radiated fraction f_n (version 9, D-047): initially f_0 = fRad; updated by step 13. The loads of step n use f_n.
- T[c] (keV) on the LCFS grid: not evolved, but the quasi-steady map of step 12 at the state's own time, with the coils
  that drove the step into it and the state's own f_n (every coil off and f_0 for the initial state).
- Coil switches c_k ∈ {0, 1} (amplitudes in [0, 1] while a ramp runs); t_n = n·Δt, n counted from the initial
  condition. The coils of step n are those of the coil-schedule entry with the largest `fromStep` ≤ n; they drive step
  n → n+1 and the heat-flux diagnostics of the state after n steps.
- Seeding target r_n (version 9): the optional `seeding` of **that same** schedule entry, clamped,
  r_n = min(max(seeding, fRad), fRadMax); an entry without `seeding` means no seeding, r_n = fRad (it is **not**
  inherited from an earlier entry). It drives step n → n+1 (step 13).
- Error-field correction (version 10, D-051): the optional `errorFieldCorrection` of **that same** schedule entry,
  "full", "trim" or "none"; an entry without it means "full" (it is **not** inherited from an earlier entry; any other
  value is an error). It drives step n → n+1 (steps 6a, 11, 12) and the heat-flux diagnostics of the state after n steps.

## The edge at time t_n for coils c and radiated fraction f (steps 1–10, quasi-steady)

Let `wrap(x) = x − 2π·floor(x/(2π) + 0.5)` and `g(x, σ) = exp(−x²/(2σ²))`.

1. Coil drive: a_k = c_k·cos(2π f t_n).
2. Coil envelope: h_k[c] = g(wrap(φ_j − φ_k), σ_cφ)·g(wrap(θ_i − θ_d), σ_cθ).
3. Field: B[c] = B_s[c]·(1 + ε Σ_k a_k h_k[c]).
4. Strike line: θ_s,k = θ_d + A_s·a_k.
5. (Removed in version 7: the LCFS no longer carries the footprints.)
6a. Error-field weights (version 10, D-051), with the correction setting of step n: (x_1, x_2) = (1, 1) for "full"
   (trim coils at 109 A and the n = 2 control-coil pattern at 480 A, GAO26's optimum), (1, 0) for "trim", (0, 0) for
   "none"; β_n = b_n·(1 − x_n) (b_1 = errorFieldB1, b_2 = errorFieldB2), the field left after the correction;
   t_n = κ_n·(β_n/10⁻⁴)·cos(n·(φ_k + δ) − ψ_n); e_k = max(0, (1 + t_1) + t_2) (in that order). With "full" every
   e_k is exactly 1. The AC coil sweep keeps η = 0 (D-045): the sweep moves no average power; the error field does.
6. Power (energy conservation): sectors s_k[j] = G_k[j]/Σ_m G_m[j], G_k[j] = g(wrap(φ_j − φ_k), π/N_div);
   u_k = mean_c(w[c]·s_k[j]), with w ≡ 1 (a renderer scenario may supply a relative heating density w[c](t); the
   golden runs use none). Coils redistribute (version 6, D-035): f_k = 1 − η·c_k, and
   P_k = P_heat·(1 − f)·u_k·e_k·f_k·(Σ_m u_m)/(Σ_m u_m·e_m·f_m) (MW; sums in order m = 0…3; e_k from step 6a, version
   10: with e ≡ 1 this is exactly version 9's formula), with f the radiated fraction
   the edge is solved for (version 9: the state's f, not the parameter fRad). A coil that is on moves its
   island and lowers its divertor's weight by 1 − η; the renormalisation hands the difference to the others in
   proportion to their shares (D1 alone keeps (1 − η)·4/(4 − η) ≈ 0.757 of its share, so sheds ~24 %); with every coil
   off or every coil on nothing moves. Σ_k P_k = P_heat·(1 − f) for any coils and any correction; the rest, P_heat·f, is radiated (and
   deposited nowhere in this model).
7. Field compression at the strike line: j_k = round(φ_k/dφ) mod nPhi; x = θ_s,k/dθ, i₀ = floor(x), w = x − i₀;
   b_k = ((1 − w)·B[j_k, i₀] + w·B[j_k, i₀+1])/B_0 (indices mod nTheta).
8. Peak target load: q_t,k = P_k·b_k/(A_wet·w_k) (MW/m²): a flux tube's cross-section shrinks as 1/B.
8b. Footprint width (version 8, D-041): w_k = (T_u,k/T_λ)^e_λ (1 if T_u,k = 0). The width is λ_q = (χ_⊥ τ_∥)^½, the
   distance heat diffuses across the field while it drains along it. This scrape-off layer is conduction-limited
   (T_t ≪ T_u), so the drain time is Spitzer conduction, τ_∥ ∝ L_c² n/(κ_0 T_u^(5/2)), and with χ_⊥ and n fixed the
   width goes as T_u^(−5/4): a hotter edge drains faster along the field and the heat spreads less across it. (The
   sheath-limited estimate τ_∥ = L_c/c_s gives −1/4 instead, and measured widths depend mainly on the poloidal field:
   the exponent is a modelling choice, not a fit.) Steps 8, 8b and 10 depend on each other, so they are
   solved together in one loop: from w_k = 1 and step 10's start (T_u = X^(1/ν)), N_2pt passes, each updating T_t and
   T_u (step 10), then w_k (8b) and q_t,k and X with the new w_k (8). The width part contracts by |e_λ|·2/7 = 5/14 per
   pass (20 passes: converged to ~1e-9).
9. Strip load: Q_k[i] = q_t,k·g(wrap(θ_i − θ_s,k), σ_θ·w_k/b_k) (MW/m²). The flux tube narrows as 1/B and widens with
   w_k, and A_wet scales the same way, so with each radian of strip A_wet/(√(2π)·σ_θ) of target area the strip deposits
   exactly P_k (version 5, D-034).
10. Two-point model (T in keV): q_∥ = q_t,k·MW/sin α (W/m²; if q_∥ ≤ 0 then T_u = T_t = 0); X = ν·q_∥·L_c/κ_0;
    T_u = X^(1/ν); then N_2pt times: c = 2q_∥/(γ·n_u·keV·T_u), T_t = m_i·amu·c²/(2·keV), T_u = (T_t^ν + X)^(1/ν).
    This solves Spitzer conduction T_u^ν = T_t^ν + ν q_∥ L_c/κ_0 (ν = 7/2), the sheath q_∥ = γ n_t e T_t c_s(T_t),
    c_s = √(2eT_t/m_i) (T_e = T_i), and pressure balance 2 n_t T_t = n_u T_u. In version 8 this loop runs inside the
    joint loop of step 8b (each pass also updates w_k, q_t,k and X).

## One step, n → n+1

Order of operations (version 9; version 10 adds the correction; the port follows it exactly). With the coils c, the
error-field correction (version 10) and the seeding target r_n of step n:
(a) the edge at t_n with c, the correction and **f_n** (steps 1–10), and its strip loads Q_k; (b) the tiles from those loads (step 11);
(c) the radiated fraction **f_(n+1)** (step 13); (d) the new state's LCFS temperature at t_(n+1) with c, the
same correction and **f_(n+1)** (step 12). The new state is (n+1, T, tiles, slab, f_(n+1)). So the loads of step n never see f_(n+1); (d)
is computed with step n's coils, and the loads of step n+1 use step n+1's coils with f_(n+1). r_n is the setpoint of
W7-X's radiated-power feedback, so τ_rad already stands for that closed loop: a supervisory loop that sets r adds no
second lag. The reference
signatures are `Model.solve(n, coils, f=None)`, `Model.power_shares(coils, f=None)`,
`Model.lcfs_temperature(n, coils, f=None)` (f None: fRad), `Model.seeding_target(seeding)`,
`Model.radiation_step(f, seeding)` and `Model.step(st, coils, seeding=None)` (seeding None: no seeding, r = fRad); the
state is `State(n, T, tiles, slab, f)`; `seeding_at(schedule, n)` sits beside `coils_at(schedule, n)`. Version 10
adds a last argument `correction="full"` to `solve`, `power_shares`, `lcfs_temperature`, `step`, `heat_flux_loads` and
`diagnostics` (step n's correction, used wherever its coils are), `Model.error_weights(correction)` (step 6a) and
`correction_at(schedule, n)`.

11. Tiles, from the loads at t_n with the coils and correction of step n and f_n. For every strip cell k, i with S = S_k,i and q = Q_k[i]·MW
    (W/m²): dz = d/N_z, k(T) = k_ref/(1 + (T − T_ref)/T_k), c(T) = c_∞ − (c_∞ − c_ref)·exp(−(T − T_ref)/T_c), all from
    the old S. net[0] = q, every other net[z] = 0; for z = 0…N_z−2: G = 2k(S[z])k(S[z+1])/(dz(k(S[z]) + k(S[z+1]))),
    F = G·(S[z] − S[z+1]), net[z] −= F, net[z+1] += F; then net[N_z−1] −= (S[N_z−1] − T_cool)/(dz/(2k(S[N_z−1])) + R_sink).
    S[z] ← S[z] + Δt·net[z]/(ρ·c(S[z])·dz). The surface temperature is Tt_k[i] = S[0] + q·dz/(2k(S[0])) with the new
    S[0]. This is the finite-volume form of ρc(T)∂T/∂t = ∂_z(k(T)∂_zT) with the load entering the surface and the heat
    sink plus water film a thermal resistance R_sink at the back; energy is conserved cell by cell.
12. The new state's LCFS temperature at t_(n+1) with the same coils and correction and f_(n+1) (version 7, D-036): T[c] = T_u[j] =
    Σ_k s_k[j]·T_u,k, the upstream temperature of the plane. The island divertor's targets lie outside the LCFS, so the
    two-point drop to T_t is in the scrape-off layer; the renderer colours each diverter plate by its T_t,k. No 2D
    transport across the surface and no poloidal variation.
13. Radiated fraction (version 9, D-047), after step 11: f_(n+1) = f_n + (r_n − f_n)·(1 − exp(−Δt/τ_rad)), the exact
    update of df/dt = (r − f)/τ_rad for a target held over the step (so with r_n = f_n, f stays exactly). Impurity
    seeding raises the radiated fraction towards its target; τ_rad = 0.0909 s gives the 10–90 % rise ln 9·τ_rad ≈
    2.2·τ_rad ≈ 200 ms of W7-X's closed-loop radiated-power feedback (IAEA Technical Meeting on Divertor Concepts 2025,
    contribution 37601: "a rise time of less than 200 ms", ~10 % overshoot, which a first-order lag does not have). The
    actuator is **attached** only: the target is capped at fRadMax = 0.6, where the two-point T_t stays ≥ ~9 eV.
    Below ~10 eV the attached model fails (it neglects the volume power and momentum losses of detachment, its Γ_t rises
    where W7-X measures a fall, and it over-predicts the load cut: 86 % at f 0.8 against the measured 2/3 at ≥ 80 %,
    Effenberg et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab32c4). Not modelled: detachment (f_rad ≈ 0.85 on
    W7-X), the stored-energy cost of seeding (≥ 15 %, Effenberg et al.; the core keeps ISS04 at P_heat), the radiation
    load on the wall, and any change of n_u with seeding.

Stability: the only explicit update is step 11, monotone when Δt·G_max/(ρ·c_ref·dz) ≤ 1 with G_max the larger of an
inner cell's outflow conductance 2k_ref/dz and the back cell's k_ref/dz + 1/(dz/(2k_ref) + R_sink) (here the inner
cells bind: 0.5189; with R_sink = 0 the back cell would bind at 1.5 times that). Above T_ref k falls and c rises, so the
number at T_ref bounds every cell (the build requires T_cool ≥ T_ref and a whole number N_z ≥ 2). The surface
temperature extrapolates with k at the first cell's centre, a few °C below the Kirchhoff form at 16 MW/m².
The fixed N_2pt iterations of step 10 converge while the layer is conduction-limited; the build checks the sheath
balance to 1e-6 at the operating loads, every coil off and every coil on, at f = fRad and at f = fRadMax (loads beyond
~50 MW/m² would not converge). Validity (version 9): the build refuses an fRadMax at which T_t, every coil off, falls
below 8 eV (the attached model fails below ~10 eV; at 0.6 it is ~9 eV, at 0.8 ~2 eV), and it requires 0 ≤ fRad ≤ fRadMax < 1 and τ_rad > 0.

## Diagnostics (functions of a state and its time t)

- `meanT` = arithmetic mean of T over all cells.
- `peakTileC[k]` = max_i Tt_k[i] (the surface temperature).
- `fRad` = f_n, the state's radiated fraction.
- `peakHeatFlux[k]` = max_i Q_k[i] at t_n with the coils and correction of step n and f_n (steps 1–9). The narrowed strip (σ_θ/b_k ≈ 0.1 rad)
  is finer than dθ ≈ 0.13 rad, so while a strike line sits between nodes this grid-sampled peak reads up to ~20–25 % below
  q_t,k; the deposited power is unaffected.
- Heat-flow vector (renderer only, not golden): conduction along the field lines, F_φ = −T^(ν−1)·(T₊ − T₋)/(2dφ) with
  T± the field-line neighbours (pitch ι), F_θ = ι·F_φ, in angle space; mapped to 3D with the grid tangents.

## Cross-section fields (renderer; from the same state)

At plane j, surface m (ρ_m), with T_e = T_u[j] the plane's upstream temperature: T_xs = T_core(ρ_m) + w(ρ_m)·(T[i,j] − T_e),
T_core(ρ) = T_e + (T_0 − T_e)(1 − ρ²)², w(ρ) = (max(0, (ρ − ρ_b)/(1 − ρ_b)))². |B|_xs = B_m[c]·(1 + ρ_m² ε Σ_k a_k h_k[c]).
At ρ = 1 both equal the LCFS values.

T_0 (`Tcore0`) follows from energy confinement (version 7, D-036; the build checks the written value to 1e-6): the
ISS04 stellarator scaling τ_E = C·a^α_a·R^α_R·P_heat^α_P·(n̄/n_unit)^α_n·B_0^α_B·ι_2/3^α_ι (ι_2/3 linear between the
written surfaces at ρ = 2/3), stored energy W = τ_E·P_heat·MW, volume V = 2π²Ra², flat density and T_e = T_i so
W = 3·n̄·⟨T⟩·keV·V, and with the profile above (volume mean T_e + (T_0 − T_e)/3, T_e the mean upstream temperature with
every coil off) T_0 = T_e + 3(⟨T⟩ − T_e). At 7.5 MW: τ_E 0.149 s, W 1.12 MJ, ⟨T⟩ 1.27 keV, T_0 3.38 keV.

## Golden checkpoints (artifact `model.golden`)

Probes [i, j]: [12, 0], [12, 18], [12, 36], [12, 54], [0, 0], [24, 9], [36, 27], [6, 45].
Scenarios (all from the initial condition, step 0):
- `coils-off`: coils [0,0,0,0]; checkpoints at steps 250, 1000, 3000.
- `coils-D1-D3`: coils [1,0,1,0]; checkpoints at steps 250, 1000, 3000.
- `switch-at-1s`: [0,0,0,0] from step 0, [1,1,1,1] from step 1000; checkpoints at steps 1000, 1500, 3000.
- `seeding-at-1s` (version 9): [0,0,0,0] from step 0; [0,0,0,0] with `seeding` = fRadMax (0.6) from step 1000;
  checkpoints at steps 1000, 1500, 3000. Its state 1000 is coils-off's in every field (f_1000 = fRad: the target of step
  1000 first acts on f_1001).
- `uncorrected-at-1s` (version 10): [0,0,0,0] from step 0 (full correction); [0,0,0,0] with `errorFieldCorrection` =
  "none" from step 1000; checkpoints at steps 1000, 1500, 3000. Its state 1000 is coils-off's in probesT, meanT and
  peakTileC, but its peakHeatFlux is evaluated with step 1000's correction ("none"), as switch-at-1s does for the coils.
  Every other golden is unchanged by version 10 (e ≡ 1).
Each checkpoint records `step`, `t`, `probesT`, `meanT`, `peakTileC`, `peakHeatFlux`, `fRad` of the state after `step`
steps; a schedule entry with seeding writes it as `seeding`, one with a correction as `errorFieldCorrection`.
`relativeTolerance` = 2e-6 (the artifact rounds to 7 significant figures); a renderer test reproduces all of them.

## Operating point (backend, once; then frozen)

The view must show both regimes, so `Pheat` (2–8 MW) and `wettedArea` (0.1–0.2 m²) set the operating point, each only
within its stated range. Requirements, checked by tests and recorded in `model.limitations`:
- `coils-off` at step 3000 (= the view's starting state): at least one diverter's peak tile temperature is above
  `tileLimit` and at least one is below it.
- all coils on from step 0 (a test scenario, not necessarily golden): every peak tile temperature is lower than with
  every coil off at step 3000 (D-046; before D-046: below `tileLimit`, which the physical sweep does not achieve at
  this power).
- all coils on with the seeding target at fRadMax from step 0 (version 9, D-047; a test scenario): every peak tile
  temperature at step 3000 is below `tileLimit`. fRadMax is the attached-validity ceiling, not tuned for this.
- The stability condition above holds.

Outcome (D-033/D-034, version 8 D-041): `Pheat` 7.5 MW, `fRad` 0.3, `wettedArea` 0.1 m². The field compression at the
strike lines is ~1.23 at D1 and D4 and ~1.02 at D2 and D3, so with every coil off at 3 s the edge-dependent widths are
w ≈ 0.95, 1.05, 1.06, 0.95 (the hotter edge narrower), the peak loads 17.0, 12.9, 12.6, 16.9 MW/m² (above the 10 MW/m²
design load of the W7-X targets) and the tile surfaces D1 1434, D2 1029, D3 1007, D4 1419 °C; all coils on from 0 s,
with the physical AC sweep of D-046 (±1.5 cm at 5 Hz, η 0, ε 7.2·10⁻⁴): D1 1392, D2 1012, D3 991, D4 1378 °C. The
sweep lowers each peak by 16–42 °C but cannot hold D1 and D4 under the limit; W7-X makes the edge radiate. Version 9
(D-047): every coil on with the seeding target at fRadMax 0.6 from 0 s gives D1 530, D2 399, D3 392, D4 525 °C at 3 s,
every tile below the limit (f 0.60, peak loads 6.9–7.0 MW/m² on D1/D4 and 5.2–5.3 on D2/D3). Seeding alone from 1 s
(golden `seeding-at-1s`, coils off) gives 818/609/597/810 °C at 1.5 s (f 0.599) and 605/441/432/599 °C at 3 s. At f 0.6
the edge is T_u ≈ 0.16–0.18 keV, T_t ≈ 9.1–13.9 eV every coil off (9.05 eV at the coldest point of the sweep, every coil
on), and the footprint widens (w ≈ 1.30, 1.43, 1.44, 1.30), so the peak load falls 58 % (17.0 → 7.1 MW/m²) while the
power on the targets falls 43 % (0.7 → 0.4 of P_heat). Every v8 golden is unchanged by version 9 (f stays exactly fRad
with no seeding). (D-045's ±5 cm reading gave 1058/867/853/1052; before D-045, with the
0.30 rad sweep and η 0.3:
526/436/409/522; version 5: 1346/1089/1074/1337 and 499/443/425/497; version 4 all on: 549/451/427/545). The two-point model gives T_u ≈ 0.21–0.23 keV upstream and T_t ≈ 0.03–0.05 keV at the targets. At
6 MW (D1 951 °C) or with a larger wetted area no diverter reaches the limit,
so this is a high-power case, and the model says so. The tile values follow the W7-X target elements: NB31 CFC ~6 mm
thick on a CuCrZr heat sink, 30 °C inlet water, designed for 10 MW/m². R_sink is an effective lumped value, not
calibrated: it puts the CFC/Cu interface at ~1000 °C at 22 MW/m², consistent with element tests in which the interlayer
approached its ~1100 °C melting point above 22 MW/m². The CFC fits k(T) and c(T) are approximate.
Version 10 (D-051), measured, not tuned (four divertors at φ = 0, 90°, 180°, 270°): every coil off, every v9 golden
is unchanged (diffed against the version-9 artifact: identical checkpoints). The weights with no correction are
e = 1.131, 1.146, 1.281, 0.442 (D1…D4; trim only 1.206, 0.794, 1.206, 0.794). The n = 1 term alone peaks at D2, the
divertor nearest ψ₁ − δ = 102°, but with the n = 2 term the most power goes to D3 (e 1.28), and D4 gets 0.44 of the
mean. On the five-unit ring (φ = 72°·m) no correction puts the most power on the module-2 upper unit (m = 1, 87°) and
the coldest unit (m = 4) gets 0.31 of the mean. Every coil off at 3 s the peak tile temperatures are D1 1434, D2 1029,
D3 1007, D4 1419 °C with full correction and D1 1823, D2 1322, D3 1598, D4 353 °C with none from 0 s (from 1 s, golden
`uncorrected-at-1s`: 1778/1293/1534/410 °C); peak loads none 20.7, 15.9, 18.6, 4.7 MW/m² against full 17.0, 12.9,
12.6, 16.9. The two-point target temperature with no correction is 63.7, 44.0, 54.8, **7.78** eV every coil off and
no seeding, and 18.2, 12.6, 15.7, **2.23** eV at the coldest point of the sweep with every coil on and the seeding
target at fRadMax: D4 falls below T_T_MIN (8 eV) in both, outside the attached model. It is not clamped; the build
labels it in `model.limitations` (the attached-validity guard runs at the operating point, full correction).
Fixtures (`model.shareFixtures`, GAO26 forward field, 1.8 MW; GAO26's Rstd is the mean of the upper and lower halves'
population std/mean; the model evaluates the upper half only, its five unit weights, equivalent while no weight clips;
2 significant figures): rstd-trim-best claimed 0.27, computed 0.247; rstd-trim-worst claimed 0.75, computed 0.543
(b11 ≈ doubled at the worst scanned phase, 144° from the optimum: 2·sin72° ≈ 1.90·b11, Rstd 0.537–0.544; β₁ = 10⁻⁴ is
used, at the edge of the linear range: the m = 4 weight clips at 0, so it is below the unclipped closed form 0.566,
which δ = −15° would give); rstd-full claimed 0.067, computed 0 (no residual field in the model). None matches; κ is not tuned to hit them.
No forward-field uncorrected measurement exists (GAO26's reference discharge was lost), so "none" has no fixture.
Sources: GAO26 = Y. Gao et al., Nucl. Fusion 66 (2026) 076015, doi:10.1088/1741-4326/ae738e; LAZ18 = S.A. Lazerson et
al., Plasma Phys. Control. Fusion 60 (2018) 124002, doi:10.1088/1361-6587/aae96b.
Version 3 (D-032): lumped tile, `tileGain` 100 °C per MW m⁻², `tauTile` 1 s, `Pheat` 6 MW.
Version 2 (D-031): sheath-law deposition from a 2D diffusion edge, `nSep` 6e19, `incidence` 4°, not energy-conserving.
Version 1 (D-028): `tileGain` 165, `heatFluxScale` 0.2, T_ped 1 keV, T_t 0.01 keV.
