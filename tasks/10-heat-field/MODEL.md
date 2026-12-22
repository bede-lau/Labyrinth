# Edge heat model, version 14: two-point scrape-off layer with an ionisation-cost target closure and detachment, an edge-dependent footprint width, a radiative edge actuator and the error field's power sharing between divertors, energy conserved, conducting CFC tiles, and W7-X's predicted toroidal-current strike-line shift towards the pumping gap with DC control coils to move it back (no overload at the corrected 5 MW/m² end-tile rating, D-057) (D-027, D-031–D-036, D-041, D-047, D-051, D-052, D-053, D-056, D-057; coil parameters D-044–D-046)

**What this is.** A reduced model of the owner's loop (heat map → predicted heat load → change the magnetic field →
new heat map) on the **real** W7-X geometry and |B| of `wout_w7x_kjm.nc`. Version 3 (D-032) replaces version 2's 2D
diffusion of the edge temperature with the textbook **two-point model** of the scrape-off layer at each divertor, fed by
a fixed heating power, so that **energy is conserved**: the power conducted to the targets is the heating power less
the radiated part (since version 11 the plates receive it less the part of the ionisation cost that stays in the
divertor volume). The edge is **quasi-steady** (its time scales are microseconds, far below Δt); only the tiles evolve in time.
Version 4 (D-033) replaces the lumped tile (gain K, time constant τ_tile) with **heat conduction through the CFC
armour** of the W7-X target elements: 6 mm of NB31 with temperature-dependent conductivity and heat capacity, cooled at
its back through the copper heat sink by 30 °C water. Version 9 (D-047) makes the radiated fraction a **state** that
follows a **seeding target** (impurity seeding, W7-X's power-exhaust control at high power) with a first-order lag; the
actuator is radiative (version 9 was attached only; version 11 adds detachment). Version 10 (D-051) adds W7-X's intrinsic
**error field** (n = 1 and n = 2) and its **correction** (trim coils and an n = 2 control-coil pattern): uncorrected, it
shares the power unevenly between the divertors; heat never passes plate to plate, it moves through the plasma edge.
The correction defaults to full, so every version-9 golden was unchanged bit for bit. Version 11 (D-052) closes the two-point
model at the target with a **power balance that includes the ionisation cost** of each recycled atom (Krasheninnikov &
Kukushkin, J. Plasma Phys. 83 (2017) 155830501, eq. 4.7; Feng et al., Nucl. Fusion 61 (2021) 086012, eq. 1). Below the
power at which that balance folds (T_t = T* = E_ion/γ ≈ 4.29 eV) the divertor is **detached**: a reduced closure holds
T_t at T* and lets the upstream density be the output, so the ion flux rolls over and falls. The plates receive the sheath
heat plus the surface recombination energy; the rest of the ionisation cost stays in the divertor volume. E_ion acts on
the attached branch too, so **every golden changes** in version 11. The heating, transport, sheath and tile inputs are W7-X orders
of magnitude (the material fits are approximate); the strip width is illustrative and the coil sweep follows W7-X's AC sweep experiment (D-046); nothing
is fitted to measurements. Version 12 (D-053, the owner's decision "Use W7-X's real area") changes no equation: the
wetted area is the one W7-X measured (machine-wide 1.5 m²), so at the operating point every divertor is detached and no
tile nears the limit (below; until version 11 the operating point was a high-power case). It is
**not** a simulation of W7-X, its diverter positions are schematic (the owner's four; W7-X has ten divertor units, so
each one here carries about 2.5 times the power of a real one) and its "control coils" are not a validated coil
response (PRD: that remains a later milestone). Every number it produces is labelled `model`. Version 14 (D-056,
"Version 14" at the end) sets P_heat to 7 MW (re-deriving T_λ and Tcore0) and adds, on a 1-D target coordinate, W7-X's
predicted toroidal-current strike-line shift towards the pumping gap and a control loop of DC control-coil current that would move it back (since D-057 no zone is over its rating, so the loop does not act);
nothing else in steps 1–13 changes.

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
| Tcore0 | T_0 | 3.44288 | keV | core temperature on axis (cross-sections only), from energy confinement: the ISS04 stellarator scaling at P_heat gives the stored energy, hence the mean and axis temperature |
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
| widthRefTu | T_λ | 0.1347278 | keV | upstream temperature at which σ_θ and A_wet are given: the self-consistent mean coils-off T_u (D-041), a damped fixed point, re-derived for version 14 at 7 MW (version 12: 0.1374099 at 7.5 MW) and written to 7 significant figures; the build checks it to 1e-6 (0.2160215 in version 11, 0.216125 in versions 8–10) |
| sweepAmplitude | A_s | 0.0283019 | rad | amplitude of the ILLUSTRATIVE AC θ-strip sweep, 1.5 cm/a: the version-12 value, kept for the θ-strip display only. It is NOT the measurement and NOT the protection (version 14, D-056). Corrected record: Śleczka et al., EPS 2018 P2.1020 (full paper) measured 7 cm towards the pumping gap at +600 A, 14 cm peak to peak on the vertical target and up to 20 cm on the horizontal at ±600 A, 5 Hz; version 12's "~3 cm peak to peak" reading (D-046) was wrong |
| sweepFrequency | f | 5 | Hz | coil sweep frequency: 5 Hz, as in the W7-X sweep experiment (Śleczka et al., EPS 2018 P2.1020) |
| epsilon | ε | 0.00072 | – | relative |B| change of one control coil at its centre on the LCFS at the 600 A sweep current: 600 A × 8 turns (8 turns, ±2.5 kA: Füllenbach et al., SOFE 2017) on a loop of ~0.35 m radius gives μ_0NI/2r ≈ 9 mT in its plane, ~4 mT at the edge ~0.3 m away, of which part is along B, so ΔB/B ≈ 7.2·10⁻⁴ at 2.5 T (order-of-magnitude estimate, D-044, D-046) |
| sigmaCoilPhi | σ_cφ | 0.2 | rad | coil envelope width in φ: a control coil ~1 m wide behind the baffle at R ≈ 5.5 m spans ~0.2 rad (estimate from the coil size) |
| sigmaCoilTheta | σ_cθ | 0.6 | rad | coil envelope width in θ: its field spreads over ~0.3 m of the LCFS poloidally, ~0.6 rad at a = 0.53 m (estimate from the coil size) |
| shareShift | η | 0 | – | a coil fully on lowers its divertor's power weight by 1 − η, renormalised so the total is unchanged. 0: the coils sweep with zero-mean AC, which moves the strike line back and forth but no power between divertors on average (a DC offset that shifts the island phase would; not modelled, D-045) |
| Pheat | P_heat | 7 | MW | heating power crossing the LCFS, the only operating-point choice: the 7 MW of the toroidal-current scenario of Geiger et al., IAEA FEC 2010 THC/P2-02 (version 14, D-056; version 12: 7.5 MW, W7-X's ECRH in the torus) |
| fRad | f_rad,0 | 0.3 | – | intrinsic radiated fraction with no seeding: the fraction of the heating power radiated before it reaches the targets when no impurity is seeded; the initial value of the state f and the lower bound of the seeding target |
| fRadMax | f_rad,max | 0.6 | – | ceiling of the seeding target, kept at D-047's value (not tuned). Since version 11 (D-052) it is no longer an attached-validity limit: at 0.6 every divertor is past the fold (detached reduced closure, T_t held at E_ion/γ), and W7-X's deep detachment (f_rad ≈ 0.8–0.9, Schmitz et al. 2021) lies above it. Since version 12 (D-053) every divertor is detached already at fRad, so 0.6 has no physical basis (an open owner decision; unchanged) |
| tauRad | τ_rad | 0.0909 | s | time constant of the radiated fraction following its seeding target (first-order lag), set so the 10–90 % rise 2.2·τ_rad is 200 ms: the reported upper bound of the closed-loop rise time of W7-X's radiated-power feedback, taken as 10–90 % (piezo valves, bolometer proxy, N2 and Ne: "a rise time of less than 200 ms", IAEA Technical Meeting on Divertor Concepts 2025, contribution 37601; its ~10 % overshoot is not modelled, D-047) |
| wettedArea | A_wet | 0.4865108 | m² | effective wetted target area per modelled divertor at B_0 and T_λ, W7-X's measured area (version 12, D-053; sourced, not tuned): the machine-wide A_wet = P_div/q_peak = Σ_k P_k / max_k q_t,k (every coil off, full correction, f = fRad) is 1.5 m², Jakubowski et al., Nucl. Fusion 61 (2021) 106003, §2.3 and Table 1, standard configuration, "up to 1.5 m²" (Niemann et al. 2020: 0.6 m² at P_SOL = 1 MW to 1.5 m² at 4 MW; P_div = 4.9 MW at version 14's 7 MW, 5.25 MW at version 12's 7.5 MW, so the saturated value applies; re-derived at 7 MW: 0.4865108, version 12 0.4865109). Bisected with T_λ re-derived at each step, 7 significant figures; the build checks it to 1e-6. This sets q_peak by construction (an input, not a validation). The anchor #20180814.024 (4.5 MW, ≈ 3.5 MW/m²) would give ≈ 1.3 m²; not used. Version 11: 0.1 (tuned) |
| connectionLength | L_c | 200 | m | parallel connection length, upstream to target (island divertor): about half of the published target-to-target length, 283–350+ m |
| kappa0 | κ_0 | 6.32456e+13 | W m⁻¹ keV⁻⁷ᐟ² | Spitzer parallel conductivity coefficient (2000 W m⁻¹ eV⁻⁷ᐟ²) |
| conductionExponent | ν | 3.5 | – | Spitzer exponent: q_∥ L_c = (κ_0/ν)(T_u^ν − T_t^ν), ν = 7/2 |
| twoPointIterations | N_2pt | 20 | – | fixed iteration count of the two-point solve |
| sheathGamma | γ | 7 | – | sheath heat-transmission coefficient |
| ionisationCost | E_ion | 0.03 | keV | energy lost per recycled hydrogen atom up to its ionisation (ionisation, excitation, dissociation radiation): "E_ion ≈ 30/40 eV" (Krasheninnikov & Kukushkin, J. Plasma Phys. 83 (2017) 155830501, eq. 4.7, doi:10.1017/S0022377817000654); the target balance q_∥ = Γ_t·e·(γT_t + E_ion) is Feng et al., Nucl. Fusion 61 (2021) 086012, eq. 1 (doi:10.1088/1741-4326/ac0772), whose threshold ε_i/γ ≈ 4 eV at γ = 7 implies ε_i ≈ 28 eV. Fixes the fold T* = E_ion/γ (version 11) |
| recombinationEnergy | E_rec | 0.0136 | keV | energy each ion deposits on the plate when it recombines at the surface: 13.6 eV (Leonard, Plasma Phys. Control. Fusion 60 (2018) 044001, doi:10.1088/1361-6587/aaa7a9, gives 13.6 + 2.2 eV for atomic plus molecular recombination of deuterium; the molecular part is left out). The plate receives Γ_t·e·(γT_t + E_rec) (version 11) |
| nSep | n_u | 4e+19 | m⁻³ | upstream (separatrix) density: Jakubowski et al., arXiv:2001.02067, the anchor discharge #20180814.024 (attached), n_sep 4–6·10¹⁹ m⁻³ |
| ionMass | m_i | 1 | u | ion mass (hydrogen plasma) |
| incidence | α | 0.0349066 | rad | field-line incidence angle on the target (2°): Endler et al. (preprint) give 1–3°, 2.5° in the design |
| keV | keV | 1.60218e-16 | J | one keV in joules (unit conversion) |
| amu | u | 1.66054e-27 | kg | atomic mass unit (unit conversion) |
| MW | MW | 1e+06 | W | one megawatt in watts (unit conversion) |
| tileThickness | d | 0.006 | m | CFC armour thickness (W7-X target elements: NB31 tiles, ~6 mm machined) |
| tileCells | N_z | 6 | – | conduction cells through the tile thickness |
| tileDensity | ρ | 1900 | kg m⁻³ | CFC NB31 density |
| kRef | k_ref | 300 | W m⁻¹ K⁻¹ | NB31 CFC conductivity through the thickness at room temperature (Hildebrandt et al., EPS 2005; version 12, D-053); T_ref = 20 °C, so it enters k(T) directly (version 11: 350) |
| kScale | T_k | 700 | °C | k(T) = k_ref/(1 + (T − T_ref)/T_k): the shape of version 4's approximate fit, kept (not re-fitted); with k_ref = 300 it gives ~142 W m⁻¹ K⁻¹ at 800 °C (with version 11's 350: ~166) |
| cpRef | c_ref | 710 | J kg⁻¹ K⁻¹ | graphite specific heat at T_ref |
| cpHigh | c_∞ | 2000 | J kg⁻¹ K⁻¹ | high-temperature limit of the graphite specific heat |
| cpScale | T_c | 670 | °C | c(T) = c_∞ − (c_∞ − c_ref)·exp(−(T − T_ref)/T_c): ~1600 at 800 °C (approximate fit) |
| Tref | T_ref | 20 | °C | reference temperature of the material fits |
| sinkResistance | R_sink | 4.5e-05 | m² K W⁻¹ | effective lumped resistance of the Cu interlayer, CuCrZr heat sink and water film per unit area (not calibrated; it puts the CFC/Cu interface at ~1000 °C at 22 MW m⁻², consistent with element tests in which the interlayer approached its ~1100 °C melting point above 22 MW m⁻²) |
| Tcool | T_cool | 30 | °C | cooling-water temperature (W7-X design inlet 30 °C) |
| tileLimit | T_lim | 1200 | °C | tile surface temperature limit: the CFC surface limit (Puig Sitjes et al. 2021) |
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
| tTargetMin | T_t,min | 0.008 | keV | since version 11 (D-052) a labelling threshold, not a build guard: below it the momentum (pressure) and volume losses the reduced closure omits become important (pressure loss starts below ~10 eV, strong by 1 eV, Stangeby, Plasma Phys. Control. Fusion 60 (2018) 044022, doi:10.1088/1361-6587/aaacf6, abstract; C-Mod ~5 eV, Leonard 2018), so an attached divertor between T* and T_t,min is computed but marked. T_t below T* is not computed (the detached closure holds it at T* and lets the upstream density fall; W7-X measured n_sep roughly constant with T falling, Schmitz et al., Nucl. Fusion 61 (2021) 016026: a stated mismatch). At the version-12 operating point every divertor is detached: it sits on the reduced detached closure, which holds T_t at T* = 4.29 eV by design, so the label "outside the attached model" (which applies only to an attached divertor below T_t,min) is not used there (D-053) |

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
   solved together in one loop: from w_k = 1 and step 10's start (T_u = X^(1/ν)), N_2pt passes (no tolerance exit),
   each updating T_t and T_u (step 10), then w_k (8b) and q_t,k and X with the new w_k (8). The width part contracts by
   |e_λ|·2/7 = 5/14 per pass (20 passes: converged to ~1e-9). q_t,k is the **conducted** load: it alone sets T_u and w_k.
9. Strip load: Q_k[i] = q_plate,k·g(wrap(θ_i − θ_s,k), σ_θ·w_k/b_k) (MW/m²), with q_plate,k the plate load of step 10
   (version 11; q_t,k before). The flux tube narrows as 1/B and widens with w_k, and A_wet scales the same way, so with
   each radian of strip A_wet/(√(2π)·σ_θ) of target area the strip deposits exactly P_k·p_k, the divertor's plate power
   (version 5, D-034; p_k from step 10).
10. Two-point model with the ionisation-cost target closure (version 11, D-052; T in keV): q_∥ = q_t,k·MW/sin α (W/m²;
    if q_∥ ≤ 0 then T_u = T_t = 0, not detached, Γ_t = n_u,out = 0, p_k = 1); X = ν·q_∥·L_c/κ_0; T_u = X^(1/ν);
    c_0 = √(2·keV/(m_i·amu)); then N_2pt times (inside the joint loop of step 8b, no tolerance exit):
    q_∥ = q_t,k·MW/sin α; R = 2·q_∥/(n_u·keV·T_u·c_0); D = R·R − 4·γ·E_ion (products left to right);
    if D ≥ 0: s = (R + √D)/(2·γ), T_t = s·s (attached); else T_t = E_ion/γ (detached);
    T_u = (T_t^ν + X)^(1/ν); then w_k, q_t,k and X (8b, 8). detached_k is the branch of the last pass.
    After the loop, from the final q_t,k, T_u and T_t: q_∥ = q_t,k·MW/sin α, Γ_t = q_∥/(keV·(γ·T_t + E_ion))
    (m⁻² s⁻¹), n_t = Γ_t/(c_0·√T_t), n_u,out = 2·n_t·T_t/T_u, plate fraction p_k = (γ·T_t + E_rec)/(γ·T_t + E_ion),
    q_plate,k = q_t,k·p_k.
    This solves Spitzer conduction T_u^ν = T_t^ν + ν q_∥ L_c/κ_0 (ν = 7/2), the target power balance
    q_∥ = Γ_t·e·(γ·T_t + E_ion) with Γ_t = n_t·c_s(T_t), c_s = √(2eT_t/m_i) (T_e = T_i), and pressure balance
    2 n_t T_t = n_u T_u (no momentum loss): with s = √T_t, γs² − Rs + E_ion = 0, and the attached solution is the hot
    root. F(T_t) = (γT_t + E_ion)/√T_t has its minimum 2√(γE_ion) at **T* = E_ion/γ** (30/7 = 4.29 eV; KK17 eq. 4.9,
    Feng et al.'s ε_i/γ), so at fixed n_u there is no solution once R < 2√(γE_ion) (D < 0). There the **detached,
    reduced closure** holds T_t = T*, Γ_t = q_∥/(2·e·E_ion) and lets the upstream density be the output, n_u,out < n_u.
    It is continuous with the attached branch: at D = 0 the hot root is s = R/(2γ), T_t = E_ion/γ; just above the fold
    T_t − T* grows as √D (a kink, no jump), so a branch that two implementations decide differently at D ≈ 0 changes T_t
    only as √D. With E_ion = 0 the closure is version 10's sheath relation (c = 2q_∥/(γ·n_u·keV·T_u),
    T_t = m_i·amu·c²/(2·keV)). Energy: the plate receives q_plate = Γ_t·e·(γT_t + E_rec), the volume keeps
    Γ_t·e·(E_ion − E_rec) (deposited nowhere, like the radiated power), and plate + ionisation − recombination = q_t.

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
`correction_at(schedule, n)`. Version 11 adds `Model.target_closure(q_par, T_u)` → (T_t, detached),
`Model.target_fluxes(q_t, T_u, T_t)` → (Γ_t, n_u,out, p_k), `Model.fold_temperature()` (T*), and the steady scan
`rollover(model, k)`, `detachment_scan(model)` and `detachment_fixtures(model)`.

11. Tiles, from the plate loads at t_n with the coils and correction of step n and f_n. For every strip cell k, i with S = S_k,i and q = Q_k[i]·MW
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
    target is capped at fRadMax = 0.6 (D-047's value, kept): in version 9 that was the attached-validity ceiling (T_t
    ≥ ~9 eV); in version 11 every divertor is detached there (T_t = T*). Not modelled: the stored-energy cost of seeding
    (≥ 15 %, Effenberg et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab32c4; the core keeps ISS04 at P_heat),
    the radiation load on the wall, the momentum loss and volume recombination of deep detachment, and a fall of the
    upstream temperature with the density held (W7-X's measured route, Schmitz et al. 2021); the closure's upstream drop
    lands in n_u instead (stated mismatch).

Stability: the only explicit update is step 11, monotone when Δt·G_max/(ρ·c_ref·dz) ≤ 1 with G_max the larger of an
inner cell's outflow conductance 2k_ref/dz and the back cell's k_ref/dz + 1/(dz/(2k_ref) + R_sink) (here the inner
cells bind: 0.5189; with R_sink = 0 the back cell would bind at 1.5 times that). Above T_ref k falls and c rises, so the
number at T_ref bounds every cell (the build requires T_cool ≥ T_ref and a whole number N_z ≥ 2). The surface
temperature extrapolates with k at the first cell's centre, a few °C below the Kirchhoff form at 16 MW/m².
The fixed N_2pt iterations of step 10 converge while the layer is conduction-limited; the build checks, every coil off
and every coil on, at f = fRad and at f = fRadMax, that the edge solution is finite, that every attached divertor
satisfies the target power balance q_∥ = Γ_t·e·(γT_t + E_ion) (Γ_t = n_t c_s, 2n_tT_t = n_uT_u) to 1e-6 and that every
detached one sits exactly at T* with n_u,out < n_u. Version 11 replaces version 9's refusal of an fRadMax at which T_t,
every coil off, falls below 8 eV (the closure now detaches there instead of failing) with: γ > 0, 0 ≤ E_rec ≤ E_ion (the
plate cannot receive more than was conducted) and the closure across its fold on a real solve: the hottest divertor,
every coil off, scanned in f across its fold (60-step bisection on its detached flag) must reach T* from the attached
side to 1e-3 and have its largest ion flux there (not below its value 0.01 to either side). It also checks that
widthRefTu returns as the mean coils-off T_u at t = 0 to 1e-6 (as for Tcore0), and still requires
0 ≤ fRad ≤ fRadMax < 1 and τ_rad > 0.

## Diagnostics (functions of a state and its time t)

- `meanT` = arithmetic mean of T over all cells.
- `peakTileC[k]` = max_i Tt_k[i] (the surface temperature).
- `fRad` = f_n, the state's radiated fraction.
- `peakHeatFlux[k]` = max_i Q_k[i] (the plate load) at t_n with the coils and correction of step n and f_n (steps 1–10). The narrowed strip (σ_θ/b_k ≈ 0.1 rad)
  is finer than dθ ≈ 0.13 rad, so while a strike line sits between nodes this grid-sampled peak reads up to ~20–25 % below
  q_plate,k; the deposited power is unaffected.
- `detached[k]` (version 11) = detached_k of step 10 at t_n with the coils and correction of step n and f_n.
- Reference only (not golden): Γ_t, n_u,out and p_k of each divertor (`Model.solve` returns `Gamma`, `nUpOut`,
  `plateFraction`, `q_plate`, `detached`).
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
Each checkpoint records `step`, `t`, `probesT`, `meanT`, `peakTileC`, `peakHeatFlux`, `fRad` and (version 11)
`detached` of the state after `step` steps; a schedule entry with seeding writes it as `seeding`, one with a correction as
`errorFieldCorrection`. Version 11 changes every golden value (the ionisation cost acts on the attached branch too), and
so does version 12 (D-053: wetted area, kRef, T_λ, Tcore0); every checkpoint of version 12 is detached in every divertor.
The detachment scan below is a test, not a golden scenario.
`relativeTolerance` = 2e-6 (the artifact rounds to 7 significant figures); a renderer test reproduces all of them.

## Operating point (backend, once; then frozen)

**Amended by version 12 (D-053), see "Version 12" below:** the wetted area is W7-X's measured one (sourced, not tuned),
`Pheat` 7.5 MW is the only operating-point choice, and the first requirement below is replaced by "coils off at step
3000, every peak tile temperature is below `tileLimit`" (the owner's decision retires "some above, some below"). The
text from here to "Version 12" is the history of versions 3–11.

Until version 11: the view had to show both regimes, so `Pheat` (2–8 MW) and `wettedArea` (0.1–0.2 m²) set the
operating point, each only within its stated range. Requirements, checked by tests and recorded in `model.limitations`:
- `coils-off` at step 3000 (= the view's starting state): at least one diverter's peak tile temperature is above
  `tileLimit` and at least one is below it.
- all coils on from step 0 (a test scenario, not necessarily golden): every peak tile temperature is lower than with
  every coil off at step 3000 (D-046; before D-046: below `tileLimit`, which the physical sweep does not achieve at
  this power).
- all coils on with the seeding target at fRadMax from step 0 (version 9, D-047; a test scenario): every peak tile
  temperature at step 3000 is below `tileLimit`. fRadMax is D-047's value, not tuned for this (since version 11 every
  divertor is detached at it).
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
**Version 11 (D-052), measured, not retuned** (Pheat, wettedArea, fRad, fRadMax unchanged; the version-10 numbers above
are superseded where they differ). Consistency values re-derived as the build derives them: `widthRefTu` 0.216125 →
**0.2160215** keV (the self-consistent mean coils-off T_u at t = 0, D-041's definition, 7 significant figures; the same fixed point with E_ion = 0
gives 0.216127, so the version-8 value already sat 1·10⁻⁵ off it), then `Tcore0` 3.381326 → **3.381538** keV (ISS04 axis
temperature with the new mean T_u). Every coil off at 3 s: T_u 225.1/207.7/206.6/224.6 eV, T_t 39.38/23.13/22.25/38.78 eV
(version 10: 48.4/32.5/31.6/47.8), every divertor attached; conducted peak loads q_t 17.04/12.88/12.64/16.89 MW/m², plate
loads q_plate 16.12/11.78/11.53/15.97 MW/m² (plate fraction 0.946/0.915/0.912/0.946); tiles **D1 1341, D2 929, D3 907,
D4 1326 °C**: D1 and D4 still above the 1200 °C limit, D2 and D3 below (margins 141/126 °C, version 10: 234/219). Every
coil on from 0 s: 1302/914/892/1288 °C, each lower than coils off. Every coil on with the seeding target at 0.6 from 0 s:
382/292/287/379 °C at 3 s (peak heat flux up to 5.1 MW/m²), every tile below the limit and **every divertor detached**
(T_t = T* = 4.29 eV; n_u,out 3.62/2.96/2.91/3.60·10¹⁹ m⁻³ against n_u = 4·10¹⁹). Seeding alone from 1 s (golden
`seeding-at-1s`): 714/513/502/707 °C at 1.5 s (f 0.599, all detached) and 449/326/319/444 °C at 3 s. At 6 MW, every coil
off, the hottest tile is 848 °C. With no correction, every coil off and no seeding, D4 detaches (T_t = T*, n_u,out
2.70·10¹⁹ m⁻³; D1–D3 54.8/34.9/45.9 eV, attached): tiles 1730/1229/1505/259 °C from 0 s, 1686/1200/1443/308 °C from 1 s
(golden `uncorrected-at-1s`); with every coil on and the seeding target at 0.6, D2–D4 detach during the sweep and D1
reaches 7.04 eV, attached but below tTargetMin (marked). All three operating-point requirements hold.

Detachment scan (version 11; a test, steady, every coil off, full correction, f = r directly, so beyond the seeding
clamp), hottest divertor D1:

| f | T_t (eV) | T_u (eV) | Γ_t / Γ_t(0.3) | q_plate / q_plate(0.3) | detached | n_u,out / n_u | total flux (10²³ s⁻¹) | total radiated |
|---|---|---|---|---|---|---|---|---|
| 0.30 | 39.38 | 225.1 | 1.000 | 1.000 | no | 1.000 | 1.408 | 0.349 |
| 0.35 | 31.91 | 217.7 | 1.074 | 0.880 | no | 1.000 | 1.599 | 0.406 |
| 0.40 | 25.06 | 210.1 | 1.170 | 0.764 | no | 1.000 | 1.867 | 0.465 |
| 0.50 | 12.92 | 193.7 | 1.502 | 0.540 | no (D2, D3 yes) | 1.000 | 2.931 | 0.603 |
| 0.55 | 6.89 | 184.8 | 1.962 | 0.420 | no | 1.000 | 3.125 | 0.659 |
| 0.60 | 4.29 | 175.4 | 2.131 | 0.321 | yes | 0.902 | 3.121 | 0.709 |
| 0.70 | 4.29 | 154.3 | 1.362 | 0.205 | yes | 0.655 | 2.341 | 0.782 |
| 0.80 | 4.29 | 128.9 | 0.725 | 0.109 | yes | 0.418 | 1.560 | 0.855 |
| 0.85 | 4.29 | 113.4 | 0.463 | 0.070 | yes | 0.303 | 1.170 | 0.891 |
| 0.90 | 4.29 | 94.7 | 0.247 | 0.037 | yes | 0.193 | 0.780 | 0.927 |

The total flux is the target particle flux integrated over the four footprints, Σ_k Γ_t,k·sin α·A_wet·w_k/b_k (the area
over which the strip deposits each divertor's power). The total radiated fraction is f + (1 − f)(1 − p̄), p̄ the
power-weighted plate fraction: **the model's f excludes the hydrogen ionisation and excitation loss Γ_t·(E_ion − E_rec)**
(4.9 % of P_heat at f 0.3, 5.6 % at 0.35), which a bolometric f_rad includes; f is the radiated fraction upstream of the
recycling region, Feng et al.'s P_in·f_rad term.

Each divertor's ion flux rolls over at its fold: D1 0.561, D2 0.475, D3 0.469, D4 0.559 (fixed 60-step bisection on
the detached flag); the colder divertors first. The **total** flux peaks at f 0.561, where D1 and D4 fold (their flux
rises steeply into the fold, while D2 and D3 have been falling since 0.47): found on a 0.001 grid over [0, 0.99] and 60
golden-section steps inside the best cell (`total_flux_peak`). The plate load falls faster than the power because the
footprint widens as T_u falls (w ∝ T_u^(−5/4)) and the plate fraction drops to (E_ion + E_rec)/(2E_ion) = 0.727 once
detached. **The widening assumes a fixed density** (step 8b: χ_⊥ and n fixed), while the detached closure lowers n_u
(λ_q ∝ √n at fixed χ_⊥ would narrow the footprint again): the hottest divertor's peak flux density falls by 10.0 from
its fold to f 0.9, and that overshoot rests on the widening; the total flux, in which the width cancels (Γ_t·w/b ∝ P_k
once detached), follows the power alone: 4.4, inside Feng et al.'s 3–5.
Fixtures (`model.detachmentFixtures`; claimed as the papers state them, `comparison` equal at the printed precision,
atLeast, or range with `claimedMax`; nothing tuned; 0.85 and 0.9 lie above fRadMax, so they are steady values of the
closure, not states the actuator reaches; each description states that f excludes the ionisation and excitation loss):
rollover-frad, the f of the total-flux peak, claimed 0.5 equal at 2 decimals (Feng et al. 2021, experiment: "at which
frad exceeds 50%"; EMC3-EIRENE has its maximum at 0.43), computed 0.561 (total radiated 0.681): **no match**;
peak-heat-flux-reduction-085, q_plate(0.35)/q_plate(0.85) of the hottest divertor, claimed at least 10 (Schmitz et al.
2021: > 5 → < 0.5 MW/m², "an order of magnitude"), computed 12.6: **matches**; ion-flux-ratio-085, the hottest
divertor's Γ_t(0.85)/Γ_t(0.35) (a local flux density, like Schmitz's probe), claimed 0.30 equal at 2 decimals ("to 30%
of the attached values"), computed 0.431: **no match**; ion-flux-drop-peak-to-09, total flux at its peak over that at
0.9 (Feng's is a total recycling flux), claimed 3–5 (EMC3-EIRENE), computed 4.39: **matches**. Total radiated
fraction at the points used: 0.406 at f 0.35, 0.681 at the peak, 0.891 at 0.85, 0.927 at 0.9. Stated mismatch: the closure's upstream
drop lands in the density (n_u,out 0.30·n_u at 0.85 while T_u falls only from 225 to 113 eV), whereas W7-X measured n_sep
roughly constant at ~4·10¹⁹ m⁻³ with the edge temperature falling (Schmitz et al., Nucl. Fusion 61 (2021) 016026,
doi:10.1088/1741-4326/abb51e); Feng et al. trace the flux drop to the upstream (LCFS) pressure set by cross-field
transport, which this 1D closure does not contain.
Version 3 (D-032): lumped tile, `tileGain` 100 °C per MW m⁻², `tauTile` 1 s, `Pheat` 6 MW.
Version 2 (D-031): sheath-law deposition from a 2D diffusion edge, `nSep` 6e19, `incidence` 4°, not energy-conserving.
Version 1 (D-028): `tileGain` 165, `heatFluxScale` 0.2, T_ped 1 keV, T_t 0.01 keV.

## Version 12 (D-053): W7-X's measured wetted area

**Owner decision (2026-12-01):** "Use W7-X's real area". The owner accepted two consequences up front:
- at normal power the tiles stay far below the limit;
- the simple two-point closure detaches where W7-X stayed attached, and that is shown as a stated mismatch.

No equation changes. The parameter changes below each carry their source in `model.parameters`.

| key | version 11 | version 12 | source / status |
|---|---|---|---|
| wettedArea | 0.1 (tuned) | **0.4865109** m² | per modelled divertor. The machine-wide A_wet = P_div/q_peak = Σ_k P_k / max_k q_t,k (every coil off, full correction, f = fRad, the conducted load) is 1.5 m²: Jakubowski et al., Nucl. Fusion 61 (2021) 106003, §2.3 and Table 1, standard configuration, "up to 1.5 m²". Niemann et al. 2020: A_wet grows from 0.6 m² at P_SOL = 1 MW to 1.5 m² at 4 MW; P_div here is 5.25 MW, so the saturated value applies. `derive_wetted_area`: 40 halvings of [0.1, 1.0] m², T_λ re-derived at each step (80 damped fixed-point passes); result 0.48651086, written to 7 significant figures. The build checks the machine A_wet to 1e-6 (computed 1.4999995 m²). This sets q_peak (3.5 MW/m² conducted) by construction, so it is an input, not a validation. The anchor #20180814.024 (4.5 MW, ≈ 3.5 MW/m²) would give ≈ 1.3 m²; not used. |
| widthRefTu | 0.2160215 | **0.1374099** keV | re-derived by its existing definition (mean coils-off T_u, damped fixed point); not tuned |
| Tcore0 | 3.381538 | **3.538761** keV | re-derived by its existing definition (`confinement()["axisT"]`) |
| kRef | 350 | **300** W m⁻¹ K⁻¹ | NB31 CFC through the thickness at room temperature (Hildebrandt et al., EPS 2005); T_ref = 20 °C. kScale (700 °C) is kept, so k(800 °C) is now ~142 W m⁻¹ K⁻¹ (was ~166); its description says so |

Source wording added, values unchanged: tileLimit 1200 °C (Puig Sitjes et al. 2021, the CFC surface limit); control
coils 8 turns, ±2.5 kA (Füllenbach et al., SOFE 2017; the turn count in ε is no longer an assumption); α = 2° (Endler,
preprint: 1–3°, 2.5° in the design); n_u = 4·10¹⁹ m⁻³ (Jakubowski arXiv:2001.02067, the attached anchor #20180814.024,
n_sep 4–6·10¹⁹); L_c = 200 m (upstream to target, about half of the published target-to-target 283–350+ m).
Retired: `TUNED`, `TUNING_RANGES` and `MODEL_MD_START`. Pheat stays 7.5 MW, now the only operating-point choice (W7-X
ECRH, ~8.5 MW in the torus).

**Measured at the version-12 set** (the build reproduces every one; `test_H20_…`):
- Stability number 0.4448 (k_ref 300).
- Every coil off at 3 s, full correction: tiles **D1 205.6, D2 161.1, D3 158.6, D4 204.0 °C**; T_u 143.2/132.2/131.5/142.8
  eV; every divertor detached (T_t = T* = 4.29 eV, n_u,out 2.17/1.78/1.76/2.16·10¹⁹ m⁻³); plate loads
  2.54/1.92/1.89/2.52 MW/m². Every coil on from 0 s: 201.2/159.2/156.7/199.7 °C. Every coil on with the seeding target
  at 0.6 from 0 s: 100.3/83.2/82.2/99.7 °C (n_u,out 1.17/0.96/0.94/1.16·10¹⁹). Seeding alone from 1 s (golden):
  136.3/109.2/107.7/135.3 °C at 1.5 s, 103.3/84.9/83.9/102.7 °C at 3 s.
- No correction, every coil off from 0 s: 245.1/193.8/222.6/77.0 °C at 3 s (golden `uncorrected-at-1s` at 3 s:
  243.9/193.0/220.9/78.8 °C).
- Every divertor is detached at f = 0, 0.1, 0.2 and 0.3, full and no correction: there is no attached state anywhere on
  the scan, and `rollover()` returns None for every divertor. Every divertor is on the reduced detached closure, which
  holds T_t at T* = 4.29 eV (below tTargetMin, 8 eV) by design; "outside the attached model" is kept for an attached
  divertor below tTargetMin, so it is not used at the operating point (the artifact and the limitations say so).
- Every coils-off divertor is attached only above P_heat ≈ 15.7 MW with full correction (no correction: ≈ 29.6 MW).
- Hottest coils-off tile after 10 s (step 10000):

  | Correction | at 7.5 MW | at 17 MW | P_heat that brings it to 1200 °C |
  |---|---|---|---|
  | full | 206.6 °C | 1011 °C | ≈ 18.3 MW |
  | none | 246.6 °C | 1339 °C | ≈ 16.2 MW |

  W7-X's heating capability: about 8.5 MW of ECRH in the torus, plus NBI 7 MW (its hydrogen pulses are limited to about
  5 s), plus an ICRH target of > 0.8 MW. That sum is 16.3 MW, given as about 16 MW in all; it is a sum of system figures,
  not a published total. So in this model the tiles reach the limit only near W7-X's full heating power, uncorrected. At
  that rounding this is not a pass/fail statement: 16.2 lies between 16 and 16.3, and NBI's ~5 s pulses are shorter than
  the 10 s evaluated.

**Regime check (redefined, D-053).** `regime()["ok"]` requires:
- every coil off: every peak is below the limit;
- every coil on lowers every peak;
- every coil on plus seeding at fRadMax keeps every peak below the limit.
D-046's "some above, some below" retires with the owner's decision.

The build adds to the regime record, reported, not required (`power_envelope`, build only; it runs the model many times):
- `powerAtLimit` {full, none}: 12 halvings of [5, 40] MW, the midpoint (±0.0043 MW), hottest coils-off tile at step
  10000. The tile runs are batched (`hottest_tiles`), bit-identical to `run`.
- `attachedAbove` {full, none}: 30 halvings of [1, 60] MW, the attached end, at step 3000 and f = fRad.
- `hottestAtLimitStep` at 7.5 and 17 MW.
- `heatingCapabilityMW` 16, with the breakdown string.
These appear in `model.limitations`. The artifact gains no field for them.

**Detachment fixtures at the version-12 operating point.** There is no attached reference, so the four version-11
fixtures are `status: "notComputable"`, with `computed` and `matches` null and the reason "every divertor is already
detached at the model's f = 0 at this operating point (a total radiated fraction of about 0.27), so there is no attached
reference; W7-X stays attached up to a bolometric f_rad ≈ 0.5". The 0.27 is computed, f + (1 − f)(1 − p̄) at f = 0 with
the detached plate fraction p̄ = (E_ion + E_rec)/(2E_ion): the model's f excludes the ionisation loss a bolometer counts.
- No ratio between two detached states is formed. The scan is not moved to another power to make them computable.
- `detachment_scan()` gives the onset, the total-flux peak, the hottest divertor's drop and every compared quantity as
  None. The rule is general: not computable when every divertor is detached at f = 0 (`attached_reference`).

New fixture `anchor-attached`, comparison `"state"`:
- W7-X discharge #20180814.024 (P_div ≈ 4.5 MW, n_sep 4–6·10¹⁹ m⁻³) was attached (Jakubowski et al., arXiv:2001.02067).
- Claimed: "attached". Computed: the model at P_div = 4.5 MW (P_heat = 4.5/(1 − fRad) = 6.43 MW), steady, every coil
  off, full correction, f = fRad. It is "attached" only if every divertor is on the attached branch, else "detached".
- Result: **detached, Mismatch**. Reason (stated in `reason`): Feng et al. 2021, the one-dimensional closure misses the
  cross-field transport and the long connection length in the islands.
- No momentum-loss factor was added: tuning one to the anchor would fit a fixture.
- No measured W7-X target temperature is quoted, because none was found in the sources.
- `printedDecimals` is 0 and unused for `state`. It stays required, so the contract keeps one field set for every
  fixture.

Contract (`contracts/heatfield.schema.json`):
- each detachment fixture gains `status` (`computed` | `notComputable`) and an optional `reason`;
- `computed` and `matches` are null exactly when the status is notComputable, enforced by `if`/`then`, and then
  `reason` is required;
- `claimed` and `computed` are strings for comparison `state`, numbers otherwise;
- the comparison enum gains `state`.

**Guards (check_stability).** At this operating point every divertor is detached at fRad and fRadMax, and no divertor
folds in f. Two guards would otherwise go vacuous, so version 12 changes them:
- Every divertor, attached or detached, must satisfy Spitzer conduction with its final load to 1e-6. An attached one
  must also satisfy the target power balance to 1e-6. A detached one must sit exactly at T*, past the fold at n_u, with
  n_u,out < n_u.
- The fold-continuity guard now crosses a real fold in load (`fold_load`, `check_fold`). The hottest divertor's
  coils-off load P_k·b_k is scaled by factors of 2 to bracket its fold, then halved 60 times on the detached flag. That
  is the same as scaling P_heat. The fold lies at about 1.7 times the operating load.
- New: the written wettedArea must give the machine-wide 1.5 m² to 1e-6.
- A cache-only change: with every coil off the edge does not depend on n, so `solve` keys it at n = 0. The version-11
  artifact rebuilt with it was byte-identical.

**Limitations to state** (in `model.limitations`):
- **Attached vs detached.** The closure detaches where W7-X stays attached (the anchor mismatch). The likely cause is
  cross-field transport and the long connection length in the islands (Feng 2021). No momentum-loss factor was added.
- **No overheating at the operating point.** No tile nears the limit. The control loop is a safety net that stays idle.
  Overload in this model needs about 16 MW uncorrected, W7-X's full heating capability.
- **Hot spots.** Real W7-X overloads come from local hot spots: leading edges, and strike-line shifts by the toroidal
  current. These are not modelled.
- **q_peak** is set by the chosen A_wet, so it is an input, not a validation.
- **fRadMax = 0.6** has no physical basis now (open owner decision; unchanged).
- **kScale** keeps version 4's shape. With the sourced k_ref, k(800 °C) is ~142 W m⁻¹ K⁻¹, not the ~170 the old
  description gave.

Every golden is regenerated at the version-12 set, relativeTolerance 2e-6. The renderer reproduces them.

## Version 14 (D-056, corrected by D-057): W7-X's predicted toroidal-current strike-line shift towards the pumping gap, and the control coils to move it back

> **Corrected by D-057 (2026-12-12).** D-056 applied Boscary's 2 MW/m² — the rating of the *side* tile facing the pumping
> gap, which takes mainly radiation — to the strike-line load on the top of the last tile. That surface is rated
> 5 MW/m² ("the end of the top part … 5 MW/m²", Boscary §3). With `ratingEdge` = 5 MW/m² no zone is ever over its
> rating at W7-X power (max load/rating 0.475, D1 end tile), the loop never energises (I_cc = 0 at the midpoint and at
> every corner), the build requires only that the event is computed, and the Hölbe/Lore fixture is a mismatch. The
> zone "edge tile" is now called "end tile" (id `edge` kept). The overload results below (edge tile over from t_0, the
> −0.53 kA pre-ramp, the failing corners, the "equal" Hölbe/Lore row) were computed under the misapplied 2 MW/m²
> rating and are kept only as the record of D-056; **no backend test reproduces them**. The backend tests exercise the loop
> on labelled synthetic plate loads (4.8 and 12 MW/m²; 6 MW/m² for the overload state) and the texts on a labelled
> 2 MW/m² copy (H28b); the renderer tests that show
> the loop acting use a labelled STRESS copy of the artifact with `ratingEdge` = 2 MW/m².

**Owner decision (2026-12-08):** "do that". The view should show a divertor overheating and a change of the magnetic
field that prevents it, while staying W7-X in look and physics. The mechanism is W7-X's own field-driven overload. The
net toroidal (bootstrap) current grows on the L/R time and moves the strike line toward the pumping gap. There it
transiently overloads the low-rated edge tiles of the target elements. W7-X designed scraper elements against it.
**This is a PREDICTED scenario, never measured as an event.** Steps 1–13 above are unchanged. The only change to them is
P_heat 7 MW, which re-derives T_λ and Tcore0. The event is computed on its own coordinate (`event.py`), in the build.

### Equations

- **Toroidal current:** I_tor(t) = I_∞·(1 − exp(−t/τ)). The window starts at t_0 = −τ·ln(1 − I_0/I_∞) ≈ 28.67 s
  (I_tor = I_0 = 22 kA). Below I_0 the configuration is limited, not island-diverted, and is not modelled. The run
  ends at t_end = 5τ = 200 s (I_tor = 42.71 kA). The 43 kA end state is evaluated separately at I_tor = I_∞.
- **Target coordinate s** (m) is the distance from the pumping gap along a target element. s ≥ 0 is on the element and
  s < 0 is in the gap.
  - Display grid: nodes s_i = i·L_el/N_s, i = 0…N_s, so ds = 1.987 mm. Each tile is 13 cells, and the zone edges are
    nodes to the 7 written figures.
  - Zone peaks and power fractions are closed forms, not grid samples.
- **Strike line:** s_k(t) = s_43 − k_I·(I_∞ − I_tor(t)) − k_cc·I_cc,k(t). It is linear in both currents (an estimate).
  Positive I_cc moves the line toward the gap (larger island), negative I_cc away from it: on the vertical target
  (Śleczka 2018); assumed for the horizontal target.
- **Footprint:** q_k(s) = q_plate,k·exp(−(s − s_k)²/(2σ_s²)), with σ_s = λ_int/√(2π) (so ∫q ds = q_plate,k·λ_int).
  - q_plate,k is step 10's plate load of divertor k: every coil off, full correction, t = 0, at the loop's state f
    (f = fRad with no seeding). The peak therefore comes from the v12 edge closure.
  - Power is conserved over the toroidal wetted length L_wet,k = A_wet·w_k/(b_k·λ_int):
    q_plate,k·λ_int·L_wet,k = P_k·b_k·p_k/(A_wet·w_k)·λ_int·L_wet,k = P_k·p_k.
  - At B_0 and T_λ, L_wet = A_wet/λ_int = 4.865 m per modelled divertor. At 7 MW the per-divertor values are
    D1 3.750, D2 4.957, D3 5.048 and D4 3.783 m (the compressed D1/D4 are narrower).
  - λ_int is the same for every divertor and every I_cc, as D-056 states it. Compression and the edge-dependent width
    enter through L_wet,k, not through σ_s.
- **Zones:** end tile [0, L] (id `edge`), top-end tile [L, 2L], main area [2L, L_el], with L = edgeTileLength.
  - Zone load: q_z = q_plate,k·exp(−d²/(2σ_s²)), d being the distance from s_k to the zone (0 inside it).
  - Load/rating is q_z/q_r,z. **Pass/fail is heat flux against rating.** No edge-tile temperature limit is published.
    The θ-strip tile temperature (step 11) is still computed for the main area.
- **Power fractions:**
  - gap: f_gap = Φ(−s_k/σ_s);
  - beyond the far end: Φ(−(L_el − s_k)/σ_s);
  - on the element: the rest.
  - The three sum to 1. The gap panels (steel, 0.2 MW/m², 200 °C, Puig Sitjes et al. 2019) are not modelled as a load.
- **Control loop** (`event.command`, the reference policy the renderer mirrors). Time steps are Δt_ev, from t = 0 (the
  pulse start) to t_end. At each step, for each divertor:
  1. **Forecast:** take the coils-off strike line s0(t') at every window time t' ∈ [max(t, t_0), t + H].
  2. **Forbidden intervals:** every zone with q_plate > m·q_r forbids the open interval (a − d_z, b + d_z), where
     d_z = σ_s·√(2·ln(q_plate/(m·q_r))).
  3. **Candidates:** 0, −I_cc,max, and every I_cc that puts the strike line exactly at a forbidden interval's upper end
     at some forecast time. All are clipped to [−I_cc,max, 0].
  4. **Target I*:** the least negative candidate that keeps the line outside every forbidden interval at *every*
     forecast time. If none does, the least negative one that does so at the earliest forecast time. The line is never
     commanded into a zone now, but it may have to cross one later. If none does even that, −I_cc,max.
  5. **Ramp:** I_cc ← I_cc + clip(I* − I_cc, ±İ_cc·Δt_ev), with |I_cc| ≤ I_cc,max. The loop releases when the forecast
     clears.
  6. **Seeding backup (v12 rule):** the seeding target is fRadMax while the coils at the cap could not hold the
     **unseeded** load (f = fRad), and fRad otherwise. Because the test uses the unseeded load, it does not chatter as
     f falls back. f follows the target with step 13's lag over Δt_ev.
  - Before t_0 only window times are forecast, so the loop pre-sets I_cc during the unmodelled limited phase.
  - Only window samples (t ≥ t_0) are reported.
- **Event report (build):** computed and reported at the midpoint band and the 8 corners; whether a zone is over its
  rating, coils off or with the loop, is reported, never required (D-057). `event.check_required` stops the build only
  if a field is missing or a value is not finite. The contract pins `event.required.pass` (computed) to true;
  `coilsOffOverRating`/`loopWithinRating` are computed booleans.
- **The band:** (a) and (b) are also run at the 8 corners, s_43 ∈ {3, 7} cm, k_I ∈ {0.14, 0.40} cm/kA,
  k_cc ∈ {11.7, 17} cm/kA. Corners are reported, not required; a corner where the loop fails keeps its reason.

### Parameters added or changed (artifact `model.parameters`, each with its source string)

| key | symbol | value | unit | source / status |
|---|---|---|---|---|
| Pheat | P_heat | **7** (v12: 7.5) | MW | Geiger et al., IAEA FEC 2010 THC/P2-02: standard configuration, 2.5 T, n_e0 = 1.5·10²⁰ m⁻³, 7 MW ECRH |
| widthRefTu | T_λ | **0.1347278** (v12: 0.1374099) | keV | re-derived by its definition at 7 MW |
| Tcore0 | T_0 | **3.44288** (v12: 3.538761) | keV | re-derived (ISS04 at 7 MW) |
| wettedArea | A_wet | **0.4865108** (v12: 0.4865109) | m² | re-derived by its definition. P_div 4.9 MW ≥ 4 MW, so the saturated 1.5 m² applies |
| sweepAmplitude | A_s | 0.0283019 (unchanged) | rad | **illustrative only, not the measurement, not the protection**; the source record is corrected (above) |
| currentInf | I_∞ | 43 | kA | Geiger 2010: "increases with an L/R-time of about 40s to about 43kA" |
| currentTau | τ | 40 | s | Geiger 2010 |
| currentWindowStart | I_0 | 22 | kA | Lore et al., NF 59 (2019), doi:10.1088/1741-4326/ab18d1 (0 and 11 kA limited; 22 and 32 kA overload); Hölbe et al., WPS1-PR(16)16074 (22 kA transitional phase) |
| strikeAt43 | s_43 | 0.05 (band 0.03–0.07) | m | Lore 2019: "stripe pattern 3 - 7 cm from the pumping gap" at 32 and 43 kA; midpoint |
| strikeShift | k_I | 0.0027 (band 0.0014–0.0040) | m/kA | Lore 2019: 2–3 cm per ~13–14 kA (0.14–0.23 cm/kA) and 1–2 cm per ~5 kA (0.2–0.4 cm/kA); midpoint; **linear: an estimate** |
| coilShift | k_cc | 0.117 (band to 0.17) | m/kA | Śleczka et al., EPS 2018 P2.1020: 7 cm at +600 A, vertical target. Sign from Śleczka (±2000 A simulation) and Gao et al., NF 63 (2023) 026031. **Linear, DC = AC and extrapolated beyond ±600 A: an estimate** |
| coilShiftHigh | k_cc,hi | 0.17 | m/kA | Śleczka 2018: horizontal target up to 20 cm peak to peak at ±600 A (20/1.2) |
| footprintWidth | λ_int | 0.10 | m | Gao et al., NF 63 (2023) 026031, doi:10.1088/1741-4326/acaf0e: λ_int,tar ≈ 10 cm |
| elementLength | L_el | 0.594 | m | Boscary et al., WPS1-CP(16)16491, Table 1 (type 1S) |
| edgeTileLength | L | 0.02582609 | m | 594 mm / 23 top tiles (Boscary Table 1): **an estimate** (the tile length is not given) |
| targetCells | N_s | 299 | – | display grid, 13 cells per tile |
| ratingEdge / ratingTopEnd / ratingMain | q_r | 5 / 5 / 10 | MW/m² | Boscary et al., WPS1-CP(16)16491, §3: "The end of the top part of the element is designed to withstand a heat flux of 5 MW/m²" (the end tile's top surface, which takes the strike line); the 2 MW/m² there is the side facing the pumping gap, loaded mainly by radiation, not modelled (D-057). ratingTopEnd (the next tile) is **an estimate**; main area 10 |
| qualificationEdge | q_q,edge | 3 | MW/m² | Hölbe et al. 2016: element ends "qualified for up to 3 MW/m2". Shown beside the design value; not used for pass/fail |
| coilCurrentMax | I_cc,max | 2.5 | kA | Śleczka 2018: "DC current of up to 2500 A"; Füllenbach et al., SOFE 2017 |
| coilRampRate | İ_cc | 1 | kA/s | **estimate**: the supplies drive 625 A AC at up to 20 Hz (Śleczka 2018), a slew of ≈ 79 kA/s. A DC full-current ramp is taken nearly two orders slower. The cap is reached in 2.5 s ≪ τ |
| loopMargin | m | 0.9 | – | the loop's stated margin (a choice fixed before the event was run; not tuned) |
| loopHorizon | H | 10 | s | forecast horizon (a choice fixed before the run: four times the 2.5 s ramp) |
| eventStep | Δt_ev | 0.1 | s | event and loop step (I_tor changes < 0.06 kA per step) |
| eventEndTau | t_end/τ | 5 | – | run to 5τ |

### Measured at the version-14 set after D-057 (the build reproduces each one; `test_H21`–`test_H29`)

- Plate peaks D1–D4: 2.374 / 1.796 / 1.763 / 2.353 MW/m² (every divertor detached); conducted 3.27/2.47/2.43/3.24.
- Coils off, max load/rating (end / top-end / main): D1 0.475/0.475/0.237, D2 0.359/0.359/0.179, D3 0.353/0.353/0.176,
  D4 0.471/0.471/0.235. No zone is over its rating; at 43 kA the D1 end tile is 0.395.
- With the loop: identical; I_cc stays 0, no seeding, no time over (also without the pre-ramp).
- Corners: coils off = loop max 0.4748 in every corner; nothing over; at s_43 3 cm, k_I 0.40 cm/kA the strike line still
  starts 5.4 cm into the gap.
- Fixtures: Hölbe/Lore "overloaded at 22–32 kA, acceptable at 43 kA" → computed "not overloaded …": **mismatch**;
  Lore 1–2 cm per ~5 kA → 1.35 (match); Lore 2–3 cm per ~13–14 kA → 3.645 (mismatch); Śleczka 14 cm → 14.04 (match).

### D-056 record (computed with the misapplied 2 MW/m² end-tile rating; history, not reproduced by tests)

**Footprint.**
- Plate peaks: D1 2.374, D2 1.796, D3 1.763, D4 2.353 MW/m². Every divertor is detached.
- Conducted loads: 3.27/2.47/2.43/3.24 MW/m².
- D2 and D3 are below the 2 MW/m² rating at any position, so only D1 and D4 can overload.
- The overload is marginal. D-056's probe used the *conducted* 3.5 MW/m² of version 12. The tiles receive the plate
  load, so the probe's margins do not carry over.

**(a) Coils off, midpoint band.**
- The strike line is at −0.67 cm at 22 kA: in the gap, which takes 0.567 of the power.

| I_tor (kA) | t (s) | s_k (cm) | gap fraction | edge load/rating D1 / D2 / D3 / D4 |
|---|---|---|---|---|
| 22 | 28.67 | −0.67 | 0.567 | 1.170 / 0.885 / 0.869 / 1.160 |
| 27 | 39.54 | 0.68 | 0.432 | 1.187 / 0.898 / 0.882 / 1.177 |
| 32 | 54.53 | 2.03 | 0.305 | 1.187 / 0.898 / 0.882 / 1.177 |
| 37 | 78.78 | 3.38 | 0.198 | 1.163 / 0.880 / 0.864 / 1.153 |
| 42 | 150.45 | 4.73 | 0.118 | 1.027 / 0.777 / 0.763 / 1.018 |
| 43 (steady) | — | 5.00 | 0.105 | 0.988 / 0.747 / 0.734 / 0.979 |

- **D1:** the edge tile is over its rating from t_0 (22 kA). The last sample over is 198.07 s (42.70 kA).
- **D4:** over from t_0; last over at 176.17 s (42.47 kA).
- D2 and D3 are never over. The top-end and main zones are never over.
- **43 kA end state:** within rating, at 0.988 of it. That is marginal. The run end (42.71 kA) is at 0.9994.
- Against the 3 MW/m² qualification, or against Lore's 5 MW/m² wording, nothing is ever over.

**(b) With the loop, midpoint band. Every zone stays within rating.**
- The maximum load/rating is 0.900, the margin.
- **D1:** I_cc −0.532 kA, set during the limited phase before t_0. It is −0.054 kA at t_end; it is not released, because
  the 43 kA end is not within the 0.9 margin.
- **D4:** −0.528 kA.
- D2 and D3 are never energised.
- Time at the cap: 0. Seeding: not used.
- Switched on only at t_0 with I_cc = 0 (no forecast before the window), the edge tile is over its rating for 0.5 s,
  peaking at 1.187. That is reported, not required.

**Band corners** (reported; c = k_cc). In every corner, coils off, the edge tile is over its rating.

| s_43 (cm) | k_I (cm/kA) | s at 22 kA (cm) | first over at (kA) | 43 kA over? | loop max load/rating | I_cc min (kA), c 11.7 / 17 | pass |
|---|---|---|---|---|---|---|---|
| 3 | 0.14 | 0.06 | 22 | yes | 0.900 | −0.469 / −0.323 | yes |
| 3 | 0.40 | −5.4 | 29.68 | yes | **1.187** | −0.860 / −0.595 | **no** (0.9 s / 0.7 s over) |
| 7 | 0.14 | 4.06 | 22 | no | 0.900 | −0.127 / −0.088 | yes |
| 7 | 0.40 | −1.4 | 22 | no | 0.900 | −0.594 / −0.409 | yes |

Why the two corners fail:
- The coils-off strike line starts 5.4 cm into the gap and in this run crosses the edge tile inside the window (with a 15 s horizon it pre-crosses in the limited phase, see below).
- I_cc ≤ 0 can only move it away from the gap. While it crosses at the ramp rate, the peak sits on the edge tile.
- The cap could hold the zone at every instant, so seeding is not triggered.
- They fail because the 10 s forecast horizon, fixed before the run, does not reach the crossing from before t₀. With a
  15 s horizon both pass (max 0.900) by pre-crossing in the unmodelled limited phase.
- The time over depends on the estimated 1 kA/s ramp: at 5 kA/s it is 0.2 s at both k_cc, against 0.9 s / 0.7 s.
- These sensitivities are computed by the build (`corner_summary`) and written into each corner's `failureReason`. The
  horizon and the ramp are not changed.

**Corners under the first, pre-revision loop policy** (kept so that "result unchanged" can be audited).
- That policy commanded the most negative requirement over the horizon, and decided seeding on the current load. It
  could command the strike line *into* the edge zone, because the forbidden set in s is not convex. It was replaced
  after the first event run by the policy above (D-056 work, 2026-12-08).
- Same margin, horizon, ramp and step. Re-run with `event.required_current` at commit `880227f` (removed since, D-064).

| s₄₃ (cm) | k_I (cm/kA) | k_cc (cm/kA) | max load/rating | time over (s) | I_cc min (kA) | pass |
|---|---|---|---|---|---|---|
| 3 | 0.14 | 11.7 / 17 | 0.900 / 0.900 | 0 / 0 | −0.469 / −0.323 | yes / yes |
| 3 | 0.40 | 11.7 / 17 | 1.187 / 1.187 | **6.0 / 6.0** | −0.728 / −0.501 | no / no |
| 7 | 0.14 | 11.7 / 17 | 0.900 / 0.900 | 0 / 0 | −0.127 / −0.088 | yes / yes |
| 7 | 0.40 | 11.7 / 17 | 0.900 / 0.900 | 0 / 0 | −0.594 / −0.409 | yes / yes |
| midpoint 5 | 0.27 | 11.7 | 0.900 | 0 | −0.532 | yes |

- Unchanged by the revision: pass/fail at every corner and the whole midpoint result.
- Changed: the two failing corners. They were over for 6.0 s, against 0.9 / 0.7 s now, and their I_cc min moved from
  −0.728 / −0.501 to −0.860 / −0.595 kA.

### Fixtures (`model.event.fixtures`; claimed as stated, computed, mismatches kept)

| id | claimed | computed | outcome |
|---|---|---|---|
| holbe-lore-edge-overload | overloaded at 22–32 kA, acceptable at 43 kA (state) | overloaded at 22–32 kA, acceptable at 43 kA | equal by the comparison rule, but **not a clean match**. Coils off, the model stays over rating until about 42.7 kA: D1's last sample over is at 198.07 s, in a 171 s window from 28.67 to 200 s. "Acceptable at 43 kA" holds only at the steady asymptote, with a 1.2 % margin. Lore's recovery by about 32 kA is not reproduced. The outcome depends on the 2 MW/m² design rating. This contradicts D-056's expected mismatch. |
| lore-shift-5kA | 1–2 cm per ~5 kA | 1.35 cm | matches (consistency check: k_I is built from it) |
| lore-shift-transform | 2–3 cm per ~13–14 kA | 3.65 cm (13.5 kA) | **no match** (consistency check: k_I's midpoint is above this statement's 0.14–0.23 cm/kA) |
| sleczka-peak-to-peak | 14 cm at ±600 A (0 decimals) | 14.04 cm | matches (consistency check: k_cc comes from the same 7 cm) |

**Version-12 fixtures (`model.event.priorFixtures`).**
- The Rstd share fixtures are still valid. They do not depend on P_heat, and their values are unchanged.
- The anchor-attached fixture is still valid: it is recomputed at its own P_div of 4.5 MW, and it is still a mismatch.
- The four detachment-scan fixtures are not applicable. They are still not computable at 7 MW.
- The five goldens are still valid. They are regenerated at 7 MW, and every value changes.

**Limitations (`model.event.limitations`, shown by the view).**
- A predicted scenario, never measured.
- Naujoks et al. 2026: the coils did not fix W7-X's measured OP2 overloads (read in full 2026-12-14: TM5h at its
  650 °C limit and, at times, TM7h hot spots > 1200 °C at ~4–5 MW ECRH, despite coils and ECCD; only heavy seeding
  considerably reduced them; see the D-058 amendment).
- Baffles: Gao 2023 reports 0.6 → 1.5 MW/m² for I_cc +1 → −1 kA. The model has no baffles.
- The coarse Gaussian against a geometry of a few cm.
- The linear shifts and the extrapolated k_cc (estimates).
- Heat flux, not temperature.
- No ECCD at this density.
- The scraper element was W7-X's designed answer.
- The plate-versus-conducted peak.
- The pre-ramp in the limited phase.
- The gap fraction is not modelled as a load, and the loop has no gap constraint. At t_0 with the loop, D1…D4 send
  0.08 / 0.57 / 0.57 / 0.08 of their power into the gap; D2 and D3 are never energised.
- The targets are mixed (`horizontal-sign`). The overload, the 3–7 cm stripe and k_I are on the horizontal target (Lore
  2019). k_cc and its sign are from the vertical target. Śleczka measured the horizontal line moving the opposite way
  at ±600 A. The model assumes D-056's sign.
- The sweep is illustrative.

**Contract.**
- `model.event` (required): scenario, footprint, targetGrid, zones, midpoint (coilsOff, loop, entryWithoutPreramp,
  series), corners, required, fixtures, priorFixtures and limitations.
- 25 new required parameters.
- A shared `$defs/fixture`, used by `detachmentFixtures` and `event.fixtures`.

Every golden is regenerated at P_heat 7 MW. relativeTolerance stays 2e-6.

**Version-12 numbers superseded at 7 MW.**
- Tiles, every coil off at 3 s: 193.3/152.0/149.7/191.8 °C. Every coil on: 189.2/150.3/148.0/187.8. Seeded:
  95.5/79.6/78.6/94.9.
- Uncorrected from 0 s: 229.9/182.3/209.1/73.8 °C.
- T_u: 140.4/129.6/128.9/140.0 eV.
- powerAtLimit ≈ 17.9 MW (full) and ≈ 15.8 MW (none).
- attachedAbove ≈ 15.3 / 28.8 MW. The fold is at ≈ 1.8 times the operating load.
- ISS04: τ_E 0.155 s, W 1.09 MJ, ⟨T⟩ 1.24 keV.
