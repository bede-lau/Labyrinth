"""Edge heat model, version 12: the Python reference of tasks/10-heat-field/MODEL.md (D-027 §3, §5; D-031; D-032; D-047;
D-051; D-052; D-053).

Version 12 (D-053, the owner's decision "Use W7-X's real area") changes no equation: the wetted area is W7-X's measured
one (machine-wide A_wet = P_div/q_peak = 1.5 m², Jakubowski et al. NF 61 (2021) 106003), kRef is NB31's room-temperature
value, and the frozen consistency values are re-derived. At this operating point every divertor is detached and no tile
nears the limit; the detachment fixtures have no attached reference (not computable) and the anchor discharge, attached
on W7-X, is a stated mismatch.

This is NOT a simulation of W7-X. The scrape-off layer at each divertor is the two-point model (Spitzer parallel
conduction, pressure balance) closed at the target by a power balance with an ionisation cost (version 11, D-052:
q_par = Gamma_t e (gamma T_t + E_ion), Krasheninnikov & Kukushkin JPP 2017 eq. 4.7, Feng et al. NF 2021 eq. 1); below
the fold T_t = E_ion/gamma the closure holds T_t there and lets the upstream density be the output (detached, reduced
closure). It is fed by a fixed heating power, so the power conducted to the targets is exactly the heating power less
the radiated fraction (energy is conserved by construction); the plates receive the sheath part plus the surface
recombination energy, and the rest of the ionisation cost is lost in the divertor volume. The radiated fraction
is a state, f_n: it follows a seeding target (impurity seeding, D-047) with a first-order lag. The
physics inputs are
W7-X orders of magnitude; the strip width is illustrative; the coil sweep follows W7-X's AC sweep experiment
(Śleczka et al., EPS 2018 P2.1020) and its field is an estimate from the coil current (no field-line calculation);
nothing is fitted to measurements; the four diverters are schematic. Every output
is provenance `model`.

The renderer's TypeScript port reads every input from `artifacts/heatfield.json` and must reproduce the golden
checkpoints written here to `relativeTolerance`. So this module consumes its inputs exactly as they are written to the
artifact (`inputs_from_artifact` on the 7-significant-figure dict, see `artifact.py`), and follows MODEL.md literally:

* grid: theta_i = 2*pi*i/nTheta, phi_j = 2*pi*j/nPhi, dtheta = 2*pi/nTheta, dphi = 2*pi/nPhi; arrays have shape
  (nPhi, nTheta), so element [j, i] is cell c = j*nTheta + i; every index is periodic;
* inputs: B_s = surfaces[-1].B (LCFS |B|, T), phi_k = diverters.items[k].phi, theta_d = diverters.thetaCentre, every
  parameter = model.parameters[name].value;
* one step n -> n+1 (t_n = n*dt) updates the tiles from the loads at t_n; the LCFS temperature of a state is the
  quasi-steady two-point solution at its own time with the coils that drove the step into it (coils off at step 0);
* the coils of step n are those of the coil-schedule entry with the largest fromStep <= n (they drive step n -> n+1
  and the diagnostics of the state after n steps); the seeding target of step n is that same entry's "seeding"
  (omitted: fRad), clamped to [fRad, fRadMax];
* the loads of step n use the state's f_n; after the tiles, f_(n+1) = f_n + (r_n - f_n)(1 - exp(-dt/tauRad)), and the
  new state's LCFS temperature uses the coils of step n and f_(n+1);
* version 10 (D-051): the error-field correction of step n is that same entry's "errorFieldCorrection" (omitted:
  "full", not inherited); it sets the error-field weights e_k of step 6a, which are exactly 1 with "full";
* version 11 (D-052): the target closure of step 10 includes the ionisation cost and the detached branch; the tiles
  (step 11) and the strip loads (step 9) get the plate fraction (gamma T_t + E_rec)/(gamma T_t + E_ion) of the
  conducted load q_t, which alone sets the upstream temperature and the footprint width.
"""
from __future__ import annotations

import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace

import numpy as np

TWO_PI = 2 * math.pi
N_DIVERTERS = 4

# name: (value, unit, symbol, description). MODEL.md's table (version 12, D-032, D-047, D-051, D-052, D-053). Since
# version 12 the wetted area is W7-X's measured one (sourced, not tuned) and Pheat (7.5 MW) is the only operating-point
# choice. The four schematic diverters carry the power W7-X's ten units share. Spitzer's exponent and the fixed
# iteration count of the two-point solve are data, so that neither implementation holds a numeric constant of the model.
PARAMETERS: dict[str, tuple[float, str, str, str]] = {
    "Tcore0": (3.44288, "keV", "T_0", "core temperature on axis (cross-sections only), from energy confinement: the "
               "ISS04 stellarator scaling at P_heat gives the stored energy, hence the mean and axis temperature"),
    "majorRadius": (5.5, "m", "R", "W7-X major radius"),
    "minorRadius": (0.53, "m", "a", "W7-X effective minor radius"),
    "coreDensity": (6.0e19, "m⁻³", "n̄", "line-averaged density (flat profile assumed; W7-X high-performance range)"),
    "densityUnit": (1.0e19, "m⁻³", "n_unit", "density unit of the ISS04 scaling (unit conversion)"),
    "iss04C": (0.134, "s", "C", "ISS04 coefficient: τ_E = C a^α_a R^α_R P^α_P (n̄/n_unit)^α_n B^α_B ι_2/3^α_ι"),
    "iss04A": (2.28, "–", "α_a", "ISS04 exponent of the minor radius (m)"),
    "iss04R": (0.64, "–", "α_R", "ISS04 exponent of the major radius (m)"),
    "iss04P": (-0.61, "–", "α_P", "ISS04 exponent of the heating power (MW)"),
    "iss04N": (0.54, "–", "α_n", "ISS04 exponent of the line-averaged density (10¹⁹ m⁻³)"),
    "iss04B": (0.84, "–", "α_B", "ISS04 exponent of the field (T)"),
    "iss04Iota": (0.41, "–", "α_ι", "ISS04 exponent of the rotational transform at two-thirds of the minor radius"),
    "rhoBlend": (0.7, "–", "ρ_b", "inside ρ_b the cross-section shows the core profile only"),
    "B0": (2.5, "T", "B_0", "reference field"),
    "sigmaTheta": (0.12, "rad", "σ_θ", "width in θ of the target strip at B_0 and T_λ (illustrative)"),
    "widthExponent": (-1.25, "–", "e_λ", "the footprint width scales as T_u^e_λ: λ_q = (χ_⊥ τ_∥)^(1/2), and in this "
                      "conduction-limited scrape-off layer (T_t ≪ T_u) the parallel loss time is Spitzer conduction, "
                      "τ_∥ ∝ L_c² n/(κ_0 T_u^(5/2)), so with χ_⊥ and n fixed e_λ = −5/4 (a hotter edge drains faster "
                      "along the field, so the heat spreads less across it; the sheath-limited estimate would give −1/4, "
                      "and measured widths depend mainly on the poloidal field: a modelling choice, not a fit)"),
    "widthRefTu": (0.1347278, "keV", "T_λ", "upstream temperature at which σ_θ and A_wet are given: the mean coils-off "
                   "nominal T_u (a damped fixed point, re-derived by this definition at the version-14 P_heat of 7 MW, "
                   "not tuned; version 12: 0.1374099 at 7.5 MW), so the nominal operating point is unchanged"),
    "sweepAmplitude": (0.02830189, "rad", "A_s", "strike-line excursion (amplitude) of the illustrative AC coil sweep, as θ on the LCFS: 1.5 cm/a, the version-12 value KEPT FOR THE ILLUSTRATIVE θ-STRIP SWEEP ONLY; it is NOT the measurement and is NOT the protection in version 14 (D-056: the DC control-coil current in the target coordinate is). Corrected source record: Śleczka et al., EPS 2018 P2.1020 (full paper), 600 A AC at 5 Hz moved the vertical-target strike line 7 cm towards the pumping gap at +600 A, 14 cm peak to peak, and the horizontal one in the opposite direction by up to 20 cm; version 12 read this as ~3 cm peak to peak, which was wrong"),
    "sweepFrequency": (5.0, "Hz", "f", "coil sweep frequency: 5 Hz, as in the W7-X sweep experiment (Śleczka et al., EPS 2018 P2.1020)"),
    "epsilon": (7.2e-4, "–", "ε", "relative |B| change of one control coil at its centre on the LCFS at the 600 A sweep current: 600 A × 8 turns (8 turns, ±2.5 kA: Füllenbach et al., SOFE 2017) on a loop of ~0.35 m radius gives μ_0NI/2r ≈ 9 mT in its plane, ~4 mT at the edge ~0.3 m away, of which part is along B, so ΔB/B ≈ 7.2·10⁻⁴ at 2.5 T (order-of-magnitude estimate, D-044, D-046)"),
    "sigmaCoilPhi": (0.20, "rad", "σ_cφ", "coil envelope width in φ: a control coil ~1 m wide behind the baffle at R ≈ 5.5 m spans ~0.2 rad (estimate from the coil size)"),
    "sigmaCoilTheta": (0.60, "rad", "σ_cθ", "coil envelope width in θ: its field spreads over ~0.3 m of the LCFS poloidally, ~0.6 rad at a = 0.53 m (estimate from the coil size)"),
    "shareShift": (0.0, "–", "η", "a coil fully on lowers its divertor's power weight by 1 − η, renormalised so the total is unchanged. 0: the coils sweep with zero-mean AC, which moves the strike line back and forth but no power between divertors on average (a DC offset that shifts the island phase would; not modelled, D-045)"),
    "Pheat": (7.0, "MW", "P_heat", "heating power crossing the LCFS, the only operating-point choice: 7 MW of ECRH, "
              "the power of the freely evolving toroidal-current scenario of Geiger et al., IAEA FEC 2010 THC/P2-02 "
              "(standard configuration, 2.5 T, n_e0 = 1.5·10²⁰ m⁻³; version 14, D-056; version 12: 7.5 MW, W7-X's ECRH "
              "in the torus, a different source)"),
    "fRad": (0.3, "–", "f_rad,0", "intrinsic radiated fraction with no seeding: the fraction of the heating power radiated "
             "before it reaches the targets when no impurity is seeded; the initial value of the state f and the lower "
             "bound of the seeding target"),
    "fRadMax": (0.6, "–", "f_rad,max", "ceiling of the seeding target, kept at D-047's value (not tuned). Since version "
                "11 (D-052) it is no longer an attached-validity limit: at 0.6 every divertor is past the fold of the "
                "target closure (detached reduced closure, T_t held at E_ion/γ), and W7-X's deep detachment "
                "(f_rad ≈ 0.8–0.9, Schmitz et al. 2021) lies above it. Since version 12 (D-053) every divertor is "
                "detached already at fRad, so 0.6 has no physical basis (an open owner decision; unchanged)"),
    "tauRad": (0.0909, "s", "τ_rad", "time constant of the radiated fraction following its seeding target (first-order "
               "lag), set so the 10–90 % rise 2.2·τ_rad is 200 ms: the reported upper bound of the closed-loop rise time of W7-X's radiated-power feedback, taken as 10–90 % "
               "(piezo valves, bolometer proxy, N2 and Ne: \"a rise time of less than 200 ms\", IAEA Technical Meeting on "
               "Divertor Concepts 2025, contribution 37601; its ~10 % overshoot is not modelled, D-047)"),
    "wettedArea": (0.4865108, "m²", "A_wet", "effective wetted target area per modelled divertor at B_0 and T_λ, "
                   "W7-X's measured area (version 12, D-053; sourced, not tuned): chosen so that the machine-wide "
                   "A_wet = P_div/q_peak is 1.5 m², Jakubowski et al., Nucl. Fusion 61 (2021) 106003, §2.3 and Table 1, "
                   "standard configuration: \"up to 1.5 m²\" (Niemann et al. 2020: A_wet grows from 0.6 m² at P_SOL = "
                   "1 MW to 1.5 m² at 4 MW; the model's P_div is 4.9 MW at 7 MW (version 14; 5.25 MW at version 12's "
                   "7.5 MW), so the saturated value applies; re-derived at 7 MW: 0.4865108, version 12 0.4865109). The model's "
                   "machine A_wet is Σ_k P_k / max_k q_t,k with every coil off, full correction and f = fRad, bisected with "
                   "T_λ re-derived at each step, written to 7 significant figures. This sets the peak load by "
                   "construction, so q_peak is an input, not a validation. The anchor discharge #20180814.024 (4.5 MW, "
                   "≈ 3.5 MW/m²) would give ≈ 1.3 m²; it is not used"),
    "connectionLength": (200.0, "m", "L_c", "parallel connection length, upstream to target (island divertor): about "
                         "half of the published target-to-target length, 283–350+ m"),
    "kappa0": (6.324555e13, "W m⁻¹ keV⁻⁷ᐟ²", "κ_0", "Spitzer parallel conductivity coefficient (2000 W m⁻¹ eV⁻⁷ᐟ²)"),
    "conductionExponent": (3.5, "–", "ν", "Spitzer exponent: q_∥ L_c = (κ_0/ν)(T_u^ν − T_t^ν), ν = 7/2"),
    "twoPointIterations": (20.0, "–", "N_2pt", "fixed iteration count of the two-point solve"),
    "sheathGamma": (7.0, "–", "γ", "sheath heat-transmission coefficient"),
    # version 11 (D-052): the target power balance with an ionisation cost, and the surface recombination energy
    "ionisationCost": (0.030, "keV", "E_ion", "energy lost from the plasma per recycled hydrogen atom up to its "
                       "ionisation (ionisation, excitation and dissociation radiation): \"E_ion ≈ 30/40 eV\" "
                       "(Krasheninnikov & Kukushkin, J. Plasma Phys. 83 (2017) 155830501, eq. 4.7, "
                       "doi:10.1017/S0022377817000654); the target power balance q_∥ = Γ_t·e·(γT_t + E_ion) is Feng et "
                       "al., Nucl. Fusion 61 (2021) 086012, eq. 1 (doi:10.1088/1741-4326/ac0772), whose roll-over "
                       "threshold ε_i/γ ≈ 4 eV at γ = 7 implies ε_i ≈ 28 eV. Fixes the fold T* = E_ion/γ"),
    "recombinationEnergy": (0.0136, "keV", "E_rec", "energy each ion deposits on the plate when it recombines at the "
                            "surface: the hydrogen ionisation potential 13.6 eV (Leonard, Plasma Phys. Control. Fusion 60 "
                            "(2018) 044001, doi:10.1088/1361-6587/aaa7a9, gives 13.6 + 2.2 eV for atomic plus molecular "
                            "recombination of deuterium; the molecular part is left out). The plate receives "
                            "Γ_t·e·(γT_t + E_rec); E_ion − E_rec per ion stays in the divertor volume"),
    "nSep": (4.0e19, "m⁻³", "n_u", "upstream (separatrix) density: Jakubowski et al., arXiv:2001.02067, the anchor "
             "discharge #20180814.024 (attached), n_sep 4–6·10¹⁹ m⁻³"),
    "ionMass": (1.0, "u", "m_i", "ion mass (hydrogen plasma)"),
    "incidence": (0.03490659, "rad", "α", "field-line incidence angle on the target (2°): Endler et al. (preprint) give "
                  "1–3°, 2.5° in the design"),
    "keV": (1.602176634e-16, "J", "keV", "one keV in joules (unit conversion)"),
    "amu": (1.66053906660e-27, "kg", "u", "atomic mass unit (unit conversion)"),
    "MW": (1.0e6, "W", "MW", "one megawatt in watts (unit conversion)"),
    "tileThickness": (0.006, "m", "d", "CFC armour thickness (W7-X target elements: NB31 tiles, ~6 mm machined)"),
    "tileCells": (6.0, "–", "N_z", "conduction cells through the tile thickness"),
    "tileDensity": (1900.0, "kg m⁻³", "ρ", "CFC NB31 density"),
    "kRef": (300.0, "W m⁻¹ K⁻¹", "k_ref", "NB31 CFC conductivity through the thickness at room temperature "
             "(Hildebrandt et al., EPS 2005; version 12, D-053); T_ref = 20 °C, so it enters k(T) directly"),
    "kScale": (700.0, "°C", "T_k", "k(T) = k_ref/(1 + (T − T_ref)/T_k): the shape of the approximate fit of version 4, "
               "kept (not re-fitted); with k_ref = 300 it gives ~142 W m⁻¹ K⁻¹ at 800 °C (with version 11's k_ref = "
               "350 it gave ~166)"),
    "cpRef": (710.0, "J kg⁻¹ K⁻¹", "c_ref", "graphite specific heat at T_ref"),
    "cpHigh": (2000.0, "J kg⁻¹ K⁻¹", "c_∞", "high-temperature limit of the graphite specific heat"),
    "cpScale": (670.0, "°C", "T_c", "c(T) = c_∞ − (c_∞ − c_ref)·exp(−(T − T_ref)/T_c): ~1600 at 800 °C (approximate fit)"),
    "Tref": (20.0, "°C", "T_ref", "reference temperature of the material fits"),
    "sinkResistance": (4.5e-5, "m² K W⁻¹", "R_sink",
                       "effective lumped resistance of the Cu interlayer, CuCrZr heat sink and water film per unit area (not "
                       "calibrated; it puts the CFC/Cu interface at ~1000 °C at 22 MW m⁻², consistent with element tests "
                       "in which the interlayer approached its ~1100 °C melting point above 22 MW m⁻²)"),
    "Tcool": (30.0, "°C", "T_cool", "cooling-water temperature (W7-X design inlet 30 °C)"),
    "tileLimit": (1200.0, "°C", "T_lim", "tile surface temperature limit: the CFC surface limit (Puig Sitjes et al. "
                  "2021)"),
    "dt": (0.001, "s", "Δt", "time step"),
    "spinup": (3.0, "s", "t_spin", "the view starts from the state after this time with every coil off"),
    # version 10 (D-051): the intrinsic error field and its correction share the power between the divertors (step 6a)
    "errorFieldB1": (0.5e-4, "–", "b₁₁", "intrinsic n = 1 error field |b11| at the LCFS, normalised to B: ≈ 0.5·10⁻⁴ "
                     "(Gao et al., Nucl. Fusion 66 (2026) 076015, which also cites an earlier estimate of "
                     "(0.8 ± 0.1)·10⁻⁴)"),
    "errorFieldB2": (0.5e-4, "–", "b₂₂", "intrinsic n = 2 error field |b22| at the LCFS: ≈ 0.5·10⁻⁴ (Gao et al., "
                     "Nucl. Fusion 66 (2026) 076015)"),
    "shareKappa1": (0.72, "per 1e-4", "κ₁", "n = 1 modulation of the divertor power per 10⁻⁴ of |b11|: A1/a0 = 29/80 ≈ "
                    "0.36 at 0.5·10⁻⁴ in Gao et al.'s EMC3-Lite example (Nucl. Fusion 66 (2026) 076015, 800 kW, "
                    "χ⊥ = 1 m²/s), taken as linear; valid up to |b| ≈ 10⁻⁴ (above it Gao et al.'s cosine fit fails)"),
    "shareKappa2": (0.70, "per 1e-4", "κ₂", "n = 2 modulation of the divertor power per 10⁻⁴ of |b22|: A2/a0 = 28/80 ≈ "
                    "0.35 at 0.5·10⁻⁴ in the same EMC3-Lite example (Gao et al., Nucl. Fusion 66 (2026) 076015), "
                    "linear, same validity"),
    "errorFieldPhase1": (2.042035, "rad", "ψ₁", "angle of the n = 1 power peak (117°): Gao et al.'s simulated example "
                         "(Nucl. Fusion 66 (2026) 076015) peaks at −45° for a b11 phase of 0, and the intrinsic b11 "
                         "phase is 162°, so 117°. ASSUMPTION: the power pattern turns with the field phase (the sign "
                         "convention is not stated). Check, conditional on δ = +15° (an inference; with δ = −15° "
                         "the n = 1 term alone peaks at module 3) and on the illustrative ψ₂: at Gao et al.'s worst "
                         "trim phase the model's upper ring gives 1u 1.06, 2u 1.62, 3u 1.33, 4u 1.04, 5u 0.00 of the "
                         "mean. It agrees that 2u is hottest (Lazerson et al., PPCF 60 (2018) 124002; Gao et al. 2026: "
                         "heat \"concentrated on … 2u and 4l\"), but Gao et al. measured 4u among the units that "
                         "\"receive significantly less heat\", where the model has 4u near the mean, and the model's "
                         "coldest unit (5u, clipped at 0) is not among those listed low"),
    "errorFieldPhase2": (1.466077, "rad", "ψ₂", "angle parameter of the n = 2 power pattern (84°): the intrinsic b22 "
                         "phase −126° (Gao et al., Nucl. Fusion 66 (2026) 076015, forward field) plus the example's "
                         "−150° offset, −276° ≡ 84°. ILLUSTRATIVE: no measured unit pattern for n = 2 alone"),
    "unitPhaseOffset": (0.2617994, "rad", "δ", "each modelled divertor stands for the upper unit of a module, centred "
                        "15° from the module centre (control coils at ±15°, Gao et al., Nucl. Fusion 66 (2026) 076015); "
                        "which half-module holds the upper unit is an inference, not stated in the sources"),
    "trimCurrent": (109.0, "A", "I_trim", "trim-coil amplitude that cancels b11 = 0.5·10⁻⁴ (Gao et al., Nucl. Fusion "
                    "66 (2026) 076015; display only, the model reads the correction setting)"),
    "controlCurrent": (480.0, "A", "I_cc,2", "n = 2 control-coil amplitude that cancels b22 = 0.5·10⁻⁴ (Gao et al., "
                       "Nucl. Fusion 66 (2026) 076015; display only, the model reads the correction setting)"),
    "tTargetMin": (0.008, "keV", "T_t,min", "since version 11 (D-052) a labelling threshold, not a build guard: below "
                   "it the momentum (pressure) and volume losses that the reduced closure omits become important "
                   "(pressure loss starts below ~10 eV and is strong by 1 eV, Stangeby, Plasma Phys. Control. Fusion 60 "
                   "(2018) 044022, doi:10.1088/1361-6587/aaacf6; C-Mod ~5 eV, Leonard 2018), so a divertor whose "
                   "target temperature lies between the fold T* = E_ion/γ and T_t,min is "
                   "computed but marked. T_t below T* is not computed: the detached reduced closure holds T_t at T* and "
                   "lets the upstream density fall instead, while W7-X measured n_sep roughly constant with T falling "
                   "(Schmitz et al., Nucl. Fusion 61 (2021) 016026), a stated mismatch (D-047, D-051, D-052). At the "
                   "version-12 operating point every divertor is detached: on the reduced detached closure, which holds "
                   "T_t at T* = 4.29 eV by design, below this threshold (\"outside the attached model\" marks only an "
                   "attached divertor below it; there is none there, D-053)"),
    # version 14 (D-056, ratings corrected by D-057): the toroidal-current strike-line shift on the target and the DC control coils.
    # The event lives in the target coordinate s (event.py); every value is sourced or labelled an estimate.
    "currentInf": (43.0, "kA", "I_∞", "steady-state net toroidal (bootstrap) current of the predicted scenario, "
                   "I_tor(t) = I_∞(1 − e^(−t/τ)): \"The final bootstrap current increases with an L/R-time of about 40s "
                   "to about 43kA\" (Geiger et al., IAEA FEC 2010 THC/P2-02: standard configuration, 2.5 T, n_e0 = "
                   "1.5·10²⁰ m⁻³, 7 MW ECRH). A predicted scenario, never measured as an event (version 14, D-056)"),
    "currentTau": (40.0, "s", "τ", "L/R time on which the net toroidal current grows: \"about 40s\" (Geiger et al., IAEA FEC "
                   "2010 THC/P2-02)"),
    "currentWindowStart": (22.0, "kA", "I_0", "start of the modelled window: below ~22 kA the configuration is limited, "
                           "not island-diverted, and is not modelled (Lore et al., Nucl. Fusion 59 (2019), "
                           "doi:10.1088/1741-4326/ab18d1: the 0 and 11 kA mimic configurations are limited at the "
                           "analysed toroidal angle, 22 and 32 kA are \"predicted to result in overload of the target "
                           "edges\"; Hölbe et al., WPS1-PR(16)16074: the transitional phase \"where approximately half "
                           "(22 kA) of the steady-state Itor (43 kA) is reached\"); t_0 = −τ·ln(1 − I_0/I_∞) ≈ 28.7 s"),
    "strikeAt43": (0.05, "m", "s_43", "strike-line centre at I_tor = I_∞, as the distance s from the pumping gap along the "
                   "target element: midpoint of \"the stripe pattern 3 - 7 cm from the pumping gap\" of the 32 and 43 kA "
                   "configurations (Lore et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab18d1); the band "
                   "uses 3 and 7 cm"),
    "strikeAt43Low": (0.03, "m", "s_43,lo", "low end of the sourced s_43 band (Lore et al. 2019: 3 cm)"),
    "strikeAt43High": (0.07, "m", "s_43,hi", "high end of the sourced s_43 band (Lore et al. 2019: 7 cm)"),
    "strikeShift": (0.0027, "m/kA", "k_I", "strike-line shift per kA of net toroidal current (towards the pumping gap as "
                    "I_tor falls below I_∞), taken as LINEAR over 22–43 kA (an estimate): the midpoint of 0.14–0.40 "
                    "cm/kA from Lore et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab18d1, whose two "
                    "statements give \"~2-3cm towards the pumping gap\" for a 2 % "
                    "transform reduction equivalent to \"~13-14kA\" of current (0.14–0.23 cm/kA) and \"~ 5kA, resulting "
                    "in a 1-2 cm shift of the heat flux profile away from the pumping gap\" (0.2–0.4 cm/kA); the band "
                    "uses 0.14 and 0.40 cm/kA"),
    "strikeShiftLow": (0.0014, "m/kA", "k_I,lo", "low end of the k_I band (Lore et al. 2019: 2 cm per 14 kA)"),
    "strikeShiftHigh": (0.0040, "m/kA", "k_I,hi", "high end of the k_I band (Lore et al. 2019: 2 cm per 5 kA)"),
    "coilShift": (0.117, "m/kA", "k_cc", "strike-line shift per kA of DC control-coil current, positive I_cc towards the "
                  "pumping gap: 7 cm at +600 A on the vertical target (Śleczka et al., EPS 2018 P2.1020, full paper: the "
                  "vertical strike line \"moves towards the pumping gap with increasing current (by 7 cm)\", \"The "
                  "maximum amplitude of the movement is 14 cm\"); sign: more current, larger island, strike line "
                  "towards the gap on the vertical target (Śleczka 2018); assumed for the horizontal target (Śleczka 2018, ±2000 A simulation; Gao et al., Nucl. Fusion 63 (2023) "
                  "026031, doi:10.1088/1741-4326/acaf0e; Śleczka's measured horizontal line moved the opposite way). Linear, and extrapolated beyond the measured ±600 A (an estimate); the "
                  "DC response is taken equal to the 5 Hz AC one (an estimate). Lower end of the band"),
    "coilShiftHigh": (0.17, "m/kA", "k_cc,hi", "high end of the k_cc band: the horizontal strike line moved \"up to 20 "
                      "cm\" peak to peak at ±600 A (Śleczka et al., EPS 2018 P2.1020), 20 cm / 1.2 kA ≈ 17 cm/kA "
                      "(that target moves the opposite way; only the magnitude is used)"),
    "footprintWidth": (0.10, "m", "λ_int", "integral strike-line width at the target, λ_int = ∫q ds / q_max: \"λ_int,tar ≈ "
                       "10 cm\" on the vertical target (Gao et al., Nucl. Fusion 63 (2023) 026031, "
                       "doi:10.1088/1741-4326/acaf0e, high-mirror, 1.8 MW). The footprint is a Gaussian in s with "
                       "σ_s = λ_int/√(2π) ≈ 4 cm, the same for every divertor; its toroidal wetted length L_wet,k = "
                       "A_wet·w_k/(b_k·λ_int) (A_wet/λ_int ≈ 4.87 m at B_0 and T_λ) carries the compression and the "
                       "edge-dependent width, so the footprint carries exactly the divertor's plate power"),
    "elementLength": (0.594, "m", "L_el", "length of a target element along s: type 1S, 594 mm (Boscary et al., "
                      "WPS1-CP(16)16491, Table 1); load beyond it (s > L_el) is reported, not modelled"),
    "edgeTileLength": (0.02582609, "m", "L_tile", "length along s of the end tile and of the next (top-end) tile: "
                       "594 mm / 23 top tiles ≈ 2.6 cm (Boscary et al., WPS1-CP(16)16491, Table 1, type 1S; an "
                       "ESTIMATE: the tile length is not given, only the element length and the tile count)"),
    "targetCells": (299.0, "–", "N_s", "cells of the 1-D target grid from the gap (s = 0) to L_el: ds = L_el/N_s ≈ 1.99 "
                    "mm, 13 cells per tile, so the zone edges are grid nodes (display grid; the zone peaks and the "
                    "power fractions are closed forms)"),
    "ratingEdge": (5.0, "MW/m²", "q_r,edge", "design heat-flux rating of the end tile's top surface (the end top tile "
                   "next to the pumping gap), which takes the convective strike-line load: \"The end of the top part of "
                   "the element is designed to withstand a heat flux of 5 MW/m²\" (Boscary et al., WPS1-CP(16)16491, "
                   "\"Power load limits of the W7-X target elements\", pure.mpg.de item 2142866, §3). The "
                   "2 MW/m² of the same paper is the side (\"gap tile\") facing the pumping gap, which \"will be loaded "
                   "with mainly radiation and neutral particles fluxes\" and takes no strike-line load in the model "
                   "(D-057; D-056 applied 2 MW/m² here, which was wrong). Pass/fail is this heat flux, not a "
                   "temperature (no published end-tile temperature limit)"),
    "qualificationEdge": (3.0, "MW/m²", "q_q,edge", "qualification of the element ends, shown beside the 5 MW/m² design "
                          "value and not resolved: \"The target element ends have been successfully qualified for up to "
                          "3 MW/m2\" (Hölbe et al., WPS1-PR(16)16074). It is BELOW the design value it accompanies "
                          "(stated, not resolved; D-057). Not used for pass/fail"),
    "ratingTopEnd": (5.0, "MW/m²", "q_r,top", "rating of the next tile after the end tile, still the end of the top part "
                     "of the element (an ESTIMATE that the 5 MW/m² end-of-top-part rating extends over a second tile; its "
                     "length is the same estimate): \"The end of the top part of the element is designed to withstand a "
                     "heat flux of 5 MW/m²\" (Boscary et al., WPS1-CP(16)16491, pure.mpg.de item 2142866, §3)"),
    "ratingMain": (10.0, "MW/m²", "q_r,main", "rating of the main area: \"a stationary heat flux of 10 MW/m² on its main "
                   "area\" (Boscary et al., WPS1-CP(16)16491)"),
    "coilCurrentMax": (2.5, "kA", "I_cc,max", "largest DC control-coil current: \"DC current of up to 2500 A\" (Śleczka et "
                       "al., EPS 2018 P2.1020; ±2.5 kA, Füllenbach et al., SOFE 2017)"),
    "coilRampRate": (1.0, "kA/s", "İ_cc", "ESTIMATE of the DC ramp rate of a control coil: no DC step time is published. "
                     "The supplies drive \"AC current of up to 625 A and with frequency of up to 20 Hz\" (Śleczka et "
                     "al., EPS 2018 P2.1020), a slew of 2π·20 Hz·0.625 kA ≈ 79 kA/s; a DC ramp is taken nearly two "
                     "orders slower (inductive, full current), 1 kA/s, so the cap is reached in 2.5 s, far faster than "
                     "τ = 40 s"),
    "loopMargin": (0.9, "–", "m", "the loop's stated margin: it commands just enough negative I_cc to keep every zone at "
                   "or below m times its rating (a choice fixed before the event was run, not tuned)"),
    "loopHorizon": (10.0, "s", "H", "forecast horizon of the loop: at time t it forecasts the zone loads along I_tor(t') "
                    "for t' in [t, t + H] (a choice, fixed before the event was run: H is four times the 2.5 s ramp to "
                    "the cap). The loop runs from the start of the pulse; before t_0 (limited phase) it forecasts only "
                    "window times, so it pre-sets I_cc before the window starts"),
    "eventStep": (0.1, "s", "Δt_ev", "time step of the event run and of the loop (quasi-steady heat flux: the edge is "
                  "steady on this scale, and I_tor changes by < 0.06 kA per step)"),
    "eventEndTau": (5.0, "–", "t_end/τ", "the event runs from t_0 to t_end = 5τ = 200 s, I_tor ≈ 0.993·I_∞ (well past the "
                    "approach to 43 kA); the 43 kA end state is evaluated separately at I_tor = I_∞"),
}
# version 10 (D-051): error-field correction settings -> (x_1, x_2), the corrected fraction of each mode
CORRECTIONS: dict[str, tuple[int, int]] = {"full": (1, 1), "trim": (1, 0), "none": (0, 0)}
DEFAULT_CORRECTION = "full"
FIVE_UNITS = 5  # the fixtures' ring: five upper units at phi = 72 deg * m (GAO26's Rstd is per half, N = 5)
# claimed (Gao et al. 2026, forward field, standard configuration, 1.8 MW ECRH): id, description, claimed, decimals,
# residual (beta_1, beta_2) in units of the intrinsic |b11|, |b22|. Worst trim phase: b11 ≈ doubled (the worst scanned
# phase is 144° from the optimum: 2·sin72° ≈ 1.90·b11; Rstd 0.537–0.544, printed 0.54 unchanged); 2 is used.
SHARE_FIXTURES: tuple[tuple[str, str, float, int, tuple[float, float]], ...] = (
    ("rstd-trim-best", "Rstd of the five units' power, trim coils at their best phase (b11 cancelled, b22 left)",
     0.27, 2, (0.0, 1.0)),
    ("rstd-trim-worst", "Rstd of the five units' power, trim coils at their worst phase (b11 about doubled, b22 left)",
     0.75, 2, (2.0, 1.0)),
    ("rstd-full", "Rstd of the five units' power, trim coils (109 A) and the n = 2 control-coil pattern (480 A)",
     0.067, 3, (0.0, 0.0)),
)
# Version 12 (D-053): the wetted area is W7-X's measured one, so nothing is tuned. The machine-wide wetted area
# A_wet = P_div / q_peak (Jakubowski et al., Nucl. Fusion 61 (2021) 106003: "up to 1.5 m²", standard configuration) that
# the written wettedArea reproduces (Σ_k P_k / max_k q_t,k, every coil off, full correction, f = fRad), and the tolerance
# of that check (the written value has 7 significant figures).
MACHINE_WETTED_AREA = 1.5  # m^2
MACHINE_WETTED_AREA_TOLERANCE = 1e-6
# The anchor discharge (Jakubowski et al., arXiv:2001.02067): #20180814.024, P_div ≈ 4.5 MW, attached.
ANCHOR_PDIV = 4.5  # MW
# W7-X's heating capability (D-053): sum of system figures, not a published total.
HEATING_CAPABILITY_MW = 16.0
HEATING_CAPABILITY = ("about 8.5 MW of ECRH in the torus, plus NBI 7 MW (its hydrogen pulses are limited to about 5 s), "
                      "plus an ICRH target of > 0.8 MW: 8.5 + 7 + 0.8 ≈ 16.3, given as about 16 MW in all (sum of system "
                      "figures, not a published total)")
# Version 12 (D-053), reported, not required: the Pheat at which the hottest coils-off tile reaches tileLimit at step
# LIMIT_STEP (fixed-count bisection, POWER_BISECTIONS halvings of POWER_RANGE, the midpoint reported: ±0.0043 MW), and the
# Pheat above which every coils-off divertor is attached at REGIME_STEP and f = fRad (ATTACH_BISECTIONS halvings of
# ATTACH_RANGE, the attached end reported). Both run at the written parameters with Pheat changed (T_λ and Tcore0 stay).
LIMIT_STEP = 10000
POWER_RANGE = (5.0, 40.0)
POWER_BISECTIONS = 12
ATTACH_RANGE = (1.0, 60.0)
ATTACH_BISECTIONS = 30
POWER_POINTS = (7.5, 17.0)  # Pheat (MW) at which the hottest coils-off tile at LIMIT_STEP is reported
FOLD_BISECTIONS = 60  # the build's fold guard: halvings of the load bracket across the hottest divertor's fold
# How the written wettedArea and widthRefTu were derived (derive_wetted_area; a test re-derives them): T_λ by a damped
# fixed point, WIDTH_REF_ITERATIONS times T <- (T + mean T_u(T))/2; the area by AREA_BISECTIONS halvings of AREA_RANGE
WIDTH_REF_ITERATIONS = 80
AREA_RANGE = (0.1, 1.0)  # m^2
AREA_BISECTIONS = 40

PROBES: tuple[tuple[int, int], ...] = ((12, 0), (12, 18), (12, 36), (12, 54), (0, 0), (24, 9), (36, 27), (6, 45))
RELATIVE_TOLERANCE = 2e-6

SCENARIOS: tuple[dict, ...] = (
    {"id": "coils-off", "description": "Every coil off from step 0 (t = 0).",
     "coilSchedule": ({"fromStep": 0, "coils": (0, 0, 0, 0)},), "checkpoints": (250, 1000, 3000)},
    {"id": "coils-D1-D3", "description": "Coils at D1 and D3 on from step 0, D2 and D4 off.",
     "coilSchedule": ({"fromStep": 0, "coils": (1, 0, 1, 0)},), "checkpoints": (250, 1000, 3000)},
    {"id": "switch-at-1s", "description": "Every coil off from step 0, every coil on from step 1000 (t = 1 s).",
     "coilSchedule": ({"fromStep": 0, "coils": (0, 0, 0, 0)}, {"fromStep": 1000, "coils": (1, 1, 1, 1)}),
     "checkpoints": (1000, 1500, 3000)},
    {"id": "seeding-at-1s", "description": "Every coil off; the seeding target at fRadMax from step 1000 (t = 1 s).",
     "coilSchedule": ({"fromStep": 0, "coils": (0, 0, 0, 0)},
                      {"fromStep": 1000, "coils": (0, 0, 0, 0), "seeding": PARAMETERS["fRadMax"][0]}),
     "checkpoints": (1000, 1500, 3000)},
    {"id": "uncorrected-at-1s", "description": "Every coil off; the error-field correction switched off (\"none\") from "
                                              "step 1000 (t = 1 s).",
     "coilSchedule": ({"fromStep": 0, "coils": (0, 0, 0, 0)},
                      {"fromStep": 1000, "coils": (0, 0, 0, 0), "errorFieldCorrection": "none"}),
     "checkpoints": (1000, 1500, 3000)},
)
ALL_ON = ({"fromStep": 0, "coils": (1, 1, 1, 1)},)  # regime check (MODEL.md "Tuning"), not golden
ALL_OFF = SCENARIOS[0]["coilSchedule"]
# D-047: every coil on with the seeding target at fRadMax from step 0 (regime check, not golden)
ALL_ON_SEEDED = ({"fromStep": 0, "coils": (1, 1, 1, 1), "seeding": PARAMETERS["fRadMax"][0]},)
# keV, written as parameter tTargetMin. Version 11 (D-052): a labelling threshold (the closure omits the momentum and
# volume losses that matter below it), no longer the build's refusal of an fRadMax (D-047)
T_T_MIN = PARAMETERS["tTargetMin"][0]
REGIME_STEP = 3000

# version 11 (D-052): the steady coils-off detachment scan (f = r, full correction, beyond the seeding clamp) and its
# fixtures: id, description, claimed, claimedMax (range only, else None), comparison, printed decimals, source key.
# comparison "equal": equal at printedDecimals; "atLeast": computed >= claimed; "range": claimed <= computed <= claimedMax
DETACHMENT_SCAN = tuple(round(0.30 + 0.05 * i, 2) for i in range(13))  # 0.30 ... 0.90
ROLLOVER_BISECTIONS = 60  # fixed count (deterministic): the radiated fraction at which a divertor's closure folds
TOTAL_FLUX_GRID = 0.001  # step of the scan that brackets the peak of the total target particle flux
TOTAL_FLUX_REFINE = 60  # fixed golden-section steps inside that bracket
COMPARISONS = ("equal", "atLeast", "range", "state")  # "state" (version 12): a categorical claim, equal as a string
# Version 12 (D-053): the four fixtures above need an attached reference (the attached state at f 0.35, or a fold in the
# scan). When every divertor is already detached at f = 0 they are not computable: no ratio between two detached states
# is formed, and the scan is not moved to another power to make them computable.
def no_attached_reference(params: Mapping[str, float]) -> str:
    """The not-computable reason. It keeps the model's f (which excludes the hydrogen ionisation and excitation loss)
    apart from W7-X's bolometric f_rad: at f = 0 with every divertor detached, the total radiated fraction is
    f + (1 - f)(1 - p) with the detached plate fraction p = (E_ion + E_rec)/(2 E_ion), formatted at 2 decimals."""
    plate = (params["ionisationCost"] + params["recombinationEnergy"]) / (2 * params["ionisationCost"])
    f = 0.0
    total = f + (1 - f) * (1 - plate)
    return (f"every divertor is already detached at the model's f = 0 at this operating point (a total radiated "
            f"fraction of about {total:.2f}), so there is no attached reference; W7-X stays attached up to a bolometric "
            "f_rad ≈ 0.5")
ANCHOR_FIXTURE = {
    "id": "anchor-attached",
    "description": ("W7-X discharge #20180814.024 (P_div ≈ 4.5 MW, n_sep 4–6·10¹⁹ m⁻³) was attached (Jakubowski et al., "
                    "arXiv:2001.02067). Computed: the model's state at P_div = 4.5 MW (P_heat = 4.5/(1 − fRad)), steady, "
                    "every coil off, full correction, f = fRad: \"attached\" if every divertor is on the attached branch "
                    "of the target closure, else \"detached\""),
    "claimed": "attached",
    "comparison": "state",
    "printedDecimals": 0,
    "sourceKey": "jakubowski",
    "reason": ("Feng et al. 2021: the one-dimensional closure misses the cross-field transport in the islands (and their "
               "long connection length), so it detaches where W7-X stays attached; no momentum-loss factor is added, "
               "since tuning one to the anchor would fit a fixture"),
}
F_EXCLUDES = ("The model's f excludes the hydrogen ionisation and excitation loss Γ_t·(E_ion − E_rec), which a bolometric "
              "f_rad includes (the artifact reports the total radiated fraction f + (1 − f)(1 − p̄) at each point used)")
DETACHMENT_FIXTURES: tuple[tuple[str, str, float, float | None, str, int, str], ...] = (
    ("rollover-frad", "radiated fraction f at which the total target particle flux, Σ_k Γ_t,k·sin α·A_wet·w_k/b_k (the "
     "ion flux integrated over each footprint, as the strip deposits it), peaks (steady, every coil off; the "
     "individual divertors fold at their own f, listed in the limitations). Feng et al.: the particle-flux response "
     "starts \"at which frad exceeds 50%\" (experiment; EMC3-EIRENE has its maximum at 0.43); compared at the printed "
     "50 % (2 decimals). " + F_EXCLUDES,
     0.5, None, "equal", 2, "feng"),
    ("peak-heat-flux-reduction-085", "peak target heat flux of the hottest divertor at f 0.35 over that at 0.85 "
     "(plate load, steady, every coil off). Schmitz et al.: peak heat flux falls from > 5 to < 0.5 MW/m², \"drop by an "
     "order of magnitude\", with 0.8 < f_rad < 0.9 detached: at least 10. 0.85 lies above fRadMax: a steady value of "
     "the closure, not a state the actuator reaches. " + F_EXCLUDES,
     10.0, None, "atLeast", 0, "schmitz"),
    ("ion-flux-ratio-085", "target ion flux density of the hottest divertor's strike point at f 0.85 relative to f 0.35 "
     "(steady, every coil off). Schmitz et al.: \"decrease of the particle flux measurements to 30% of the attached "
     "values\" (I_sat, probe ~5 cm from the strike line, attached at f_rad 0.35–0.4); a single value, compared at 2 "
     "decimals. 0.85 lies above fRadMax. " + F_EXCLUDES,
     0.30, None, "equal", 2, "schmitz"),
    ("ion-flux-drop-peak-to-09", "total target particle flux (as in rollover-frad) at its peak over that at f 0.9 "
     "(steady, every coil off). Feng et al. (EMC3-EIRENE): from f_rad 0.43 to 0.9 the recycling flux falls by a factor "
     "of 3–5 (a total flux, so the model's total is compared; the hottest divertor's peak flux density falls about "
     "twice as far, since its footprint widens as T_u falls). 0.9 lies above fRadMax. " + F_EXCLUDES,
     3.0, 5.0, "range", 0, "feng"),
)


def fixture_matches(computed: float | str, claimed: float | str, claimed_max: float | None, comparison: str,
                    decimals: int) -> bool:
    """A claim as the paper states it: equal at its printed precision, at least the claim, inside the claimed range, or
    (version 12) the same categorical state."""
    if comparison == "state":
        return bool(computed == claimed)
    if comparison == "equal":
        return bool(round(computed, decimals) == round(claimed, decimals))
    if comparison == "atLeast":
        return bool(computed >= claimed)
    if comparison == "range" and claimed_max is not None:
        return bool(claimed <= computed <= claimed_max)
    raise ValueError(f"unknown comparison {comparison!r} (or a range without claimedMax)")


def wrap(x):
    """wrap(x) = x - 2*pi*floor(x/(2*pi) + 0.5), into [-pi, pi)."""
    return x - TWO_PI * np.floor(x / TWO_PI + 0.5)


def gauss(x, sigma: float):
    """g(x, sigma) = exp(-x^2/(2 sigma^2))."""
    return np.exp(-(x * x) / (2 * sigma * sigma))


def check_correction(correction: str) -> str:
    if correction not in CORRECTIONS:
        raise ValueError(f"errorFieldCorrection must be one of {sorted(CORRECTIONS)}, got {correction!r}")
    return correction


def residual_field(params: Mapping[str, float], correction: str) -> tuple[float, float]:
    """Step 6a: beta_n = b_n,int * (1 - x_n), the |b_nn| left after the correction (x_n = 1: mode n corrected)."""
    x1, x2 = CORRECTIONS[check_correction(correction)]
    return params["errorFieldB1"] * (1 - x1), params["errorFieldB2"] * (1 - x2)


def error_field_weights(params: Mapping[str, float], phis: Sequence[float], beta: tuple[float, float]) -> list[float]:
    """Step 6a (version 10, D-051): e_k = max(0, (1 + t_1) + t_2), t_n = kappa_n (beta_n/1e-4) cos(n (phi_k + delta) -
    psi_n): the error field's n = 1 and n = 2 power modulation of divertor k (kappa per 1e-4 of |b_nn|). With beta = 0
    every e_k is exactly 1."""
    d = params["unitPhaseOffset"]
    out = []
    for phi in phis:
        t1 = params["shareKappa1"] * (beta[0] / 1e-4) * math.cos(1 * (phi + d) - params["errorFieldPhase1"])
        t2 = params["shareKappa2"] * (beta[1] / 1e-4) * math.cos(2 * (phi + d) - params["errorFieldPhase2"])
        out.append(max(0.0, (1 + t1) + t2))
    return out


def relative_std(values: Sequence[float]) -> float:
    """GAO26 eq. 7 for one half: population standard deviation (divide by N) over the mean."""
    n = len(values)
    mean = sum(values) / n
    return math.sqrt(sum((v - mean) ** 2 for v in values) / n) / mean


def share_fixtures(params: Mapping[str, float]) -> list[dict]:
    """GAO26's Rstd (claimed) against the model's (computed from the five unit weights e_m at phi = 72 deg * m, the
    unit offset delta added in step 6a). The power of unit m is proportional to e_m (equal sectors, no coil shift).
    Compared at the claim's printed precision (2 significant figures)."""
    phis = [TWO_PI * m / FIVE_UNITS for m in range(FIVE_UNITS)]
    out = []
    for fid, description, claimed, decimals, (r1, r2) in SHARE_FIXTURES:
        beta = (r1 * params["errorFieldB1"], r2 * params["errorFieldB2"])
        computed = relative_std(error_field_weights(params, phis, beta))
        out.append({"id": fid, "description": description, "claimed": claimed, "computed": computed,
                    "printedDecimals": decimals,
                    "matches": bool(round(computed, decimals) == round(claimed, decimals))})
    return out


def parameter_records() -> dict[str, dict]:
    return {name: {"value": v, "unit": u, "symbol": sym, "description": d} for name, (v, u, sym, d) in PARAMETERS.items()}


@dataclass(frozen=True)
class Inputs:
    """Everything the model reads, as written to the artifact."""

    n_theta: int
    n_phi: int
    b_lcfs: np.ndarray  # (nPhi, nTheta), T
    iota: float
    params: Mapping[str, float]
    theta_d: float
    phi_k: tuple[float, ...]
    probes: tuple[tuple[int, int], ...] = PROBES
    iota23: float = float("nan")  # rotational transform at rho = 2/3 (linear between the written surfaces)

    def with_params(self, **changes: float) -> Inputs:
        return replace(self, params={**self.params, **changes})


def inputs_from_artifact(art: Mapping) -> Inputs:
    """The model's inputs read from an artifact dict (normally the 7-significant-figure one), as the renderer does."""
    grid = art["grid"]
    n_theta, n_phi = int(grid["nTheta"]), int(grid["nPhi"])
    lcfs = art["surfaces"][-1]
    if lcfs["rho"] != 1:
        raise ValueError("the last surface must be the LCFS (rho 1)")
    b = np.asarray(lcfs["B"], dtype=float)
    if b.shape != (n_theta * n_phi,):
        raise ValueError(f"LCFS |B| has {b.size} values, expected nTheta*nPhi = {n_theta * n_phi}")
    div = art["diverters"]
    if [d["id"] for d in div["items"]] != ["D1", "D2", "D3", "D4"]:
        raise ValueError("expected diverters D1..D4")
    if n_phi % 4:
        raise ValueError("nPhi must be a multiple of 4 so that the diverters lie on grid planes")
    return Inputs(
        n_theta=n_theta,
        n_phi=n_phi,
        b_lcfs=b.reshape(n_phi, n_theta),
        iota=float(lcfs["iota"]),
        params={k: float(v["value"]) for k, v in art["model"]["parameters"].items()},
        theta_d=float(div["thetaCentre"]),
        phi_k=tuple(float(d["phi"]) for d in div["items"]),
        probes=tuple((int(i), int(j)) for i, j in art["model"]["probes"]),
        iota23=iota_at(art["surfaces"], 2 / 3),
    )


def iota_at(surfaces: Sequence[Mapping], rho: float) -> float:
    """Rotational transform at rho, linear between the two written surfaces around it."""
    for lo, hi in zip(surfaces, surfaces[1:], strict=False):
        if lo["rho"] <= rho <= hi["rho"]:
            w = (rho - lo["rho"]) / (hi["rho"] - lo["rho"])
            return float((1 - w) * lo["iota"] + w * hi["iota"])
    raise ValueError(f"no surfaces around rho {rho}")


@dataclass(frozen=True)
class State:
    n: int  # steps taken from the initial condition; t_n = n*dt
    T: np.ndarray  # (nPhi, nTheta), keV
    tiles: np.ndarray  # (4, nTheta), degC: surface temperature of the target strip of diverter k along theta, at phi_k
    slab: np.ndarray  # (4, nTheta, N_z), degC: cell temperatures through the tile thickness (index 0 at the surface)
    f: float  # radiated fraction f_n (version 9, D-047): the loads of step n use it


@dataclass
class Model:
    inp: Inputs
    _cache: dict = field(init=False, repr=False)

    def __post_init__(self) -> None:
        inp, p = self.inp, self.inp.params
        if len(inp.phi_k) != N_DIVERTERS:
            raise ValueError("the model has four diverters")
        n_t, n_p = inp.n_theta, inp.n_phi
        self.dtheta = TWO_PI / n_t
        self.dphi = TWO_PI / n_p
        self.theta = TWO_PI * np.arange(n_t) / n_t  # theta_i
        self.phi = TWO_PI * np.arange(n_p) / n_p  # phi_j
        self.b_s = np.asarray(inp.b_lcfs, dtype=float)
        # Step 2 (time independent): coil envelope h_k[c] = g(wrap(phi_j - phi_k), s_cphi) * g(wrap(theta_i - theta_d), s_ctheta)
        g_theta_d = gauss(wrap(self.theta - inp.theta_d), p["sigmaCoilTheta"])
        self.h = np.stack([gauss(wrap(self.phi - pk), p["sigmaCoilPhi"])[:, None] * g_theta_d[None, :] for pk in inp.phi_k])
        # Step 6: toroidal sectors s_k(phi_j) = G_k / sum_m G_m, G_k = g(wrap(phi_j - phi_k), pi/nDiv)
        big = np.stack([gauss(wrap(self.phi - pk), math.pi / N_DIVERTERS) for pk in inp.phi_k])
        self.sector = big / big.sum(axis=0)[None, :]
        # Step 7: the divertor planes j_k = round(phi_k/dphi) mod nPhi
        self.j_k = tuple(int(round(pk / self.dphi)) % n_p for pk in inp.phi_k)
        self._cache = {}

    # ---- steps 1-4: coils, field, strike lines --------------------------------------------------------------------
    def coil_drive(self, coils: Sequence[int], t: float) -> np.ndarray:
        """Step 1: a_k = c_k * cos(2 pi f t)."""
        c = math.cos(TWO_PI * self.inp.params["sweepFrequency"] * t)
        return np.array([ck * c for ck in coils], dtype=float)

    def field(self, a: np.ndarray) -> np.ndarray:
        """Step 3: B[c] = B_s[c] * (1 + eps * sum_k a_k h_k[c])."""
        pert = a[0] * self.h[0]
        for k in range(1, N_DIVERTERS):
            pert = pert + a[k] * self.h[k]
        return self.b_s * (1.0 + self.inp.params["epsilon"] * pert)

    def strike_lines(self, a: np.ndarray) -> np.ndarray:
        """Step 4: theta_s,k = theta_d + A_s * a_k."""
        return self.inp.theta_d + self.inp.params["sweepAmplitude"] * a

    # ---- steps 6-10: power, compression, target load, two-point model --------------------------------------------
    def radiated(self, f: float | None) -> float:
        """The radiated fraction to use: f, or the intrinsic fRad when None."""
        return self.inp.params["fRad"] if f is None else float(f)

    def error_weights(self, correction: str = DEFAULT_CORRECTION) -> list[float]:
        """Step 6a (version 10): the error-field weight e_k of each divertor for this correction setting."""
        return error_field_weights(self.inp.params, self.inp.phi_k, residual_field(self.inp.params, correction))

    def power_shares(self, coils: Sequence[float] = (0,) * N_DIVERTERS, f: float | None = None,
                     correction: str = DEFAULT_CORRECTION) -> np.ndarray:
        """Step 6: u_k = mean_c(s_k[c]); a coil on lowers its divertor's weight by 1 - eta (renormalised below),
        f_k = 1 - eta c_k, e_k the error-field weight of step 6a (version 10; 1 with full correction),
        P_k = P_heat (1 - f_rad) u_k e_k f_k (sum_m u_m) / (sum_m u_m e_m f_m) (MW), uniform heating, with f_rad the
        state's radiated fraction f_n (version 9; None: fRad). The sum over k is P_heat (1 - f_rad) whatever the coils
        and the correction."""
        p = self.inp.params
        f_rad = self.radiated(f)
        e = self.error_weights(correction)
        u = [float(self.sector[k].mean()) for k in range(N_DIVERTERS)]
        f = [1 - p["shareShift"] * float(coils[k]) for k in range(N_DIVERTERS)]
        total = u[0]
        weighted = u[0] * e[0] * f[0]
        for k in range(1, N_DIVERTERS):
            total = total + u[k]
            weighted = weighted + u[k] * e[k] * f[k]
        if not weighted > 0:  # no heating reaches the edge: nothing to share
            return np.zeros(N_DIVERTERS)
        return np.array([p["Pheat"] * (1 - f_rad) * u[k] * e[k] * f[k] * total / weighted for k in range(N_DIVERTERS)])

    def compression(self, B: np.ndarray, a: np.ndarray) -> np.ndarray:
        """Step 7: b_k = |B| at the strike line on plane j_k (linear in theta between grid nodes) / B_0."""
        ts = self.strike_lines(a)
        out = []
        for k in range(N_DIVERTERS):
            x = ts[k] / self.dtheta
            i0 = math.floor(x)
            fr = x - i0
            row = B[self.j_k[k]]
            out.append(((1 - fr) * row[i0 % self.inp.n_theta] + fr * row[(i0 + 1) % self.inp.n_theta]) / self.inp.params["B0"])
        return np.array(out)

    def target_loads(self, shares: np.ndarray, b: np.ndarray, w: np.ndarray | None = None) -> np.ndarray:
        """Step 8: peak target heat flux q_t,k = P_k b_k / (A_wet w_k) (MW/m^2), w_k the footprint-width factor (8b)."""
        w = np.ones(len(shares)) if w is None else w
        return shares * b / (self.inp.params["wettedArea"] * w)

    def width_factor(self, t_u: float) -> float:
        """Step 8b (version 8): footprint width relative to T_lambda, w = (T_u / T_lambda)^e_lambda (conduction-limited
        SOL, lambda_q ~ T_u^(-5/4)); 1 with no plasma."""
        p = self.inp.params
        return (t_u / p["widthRefTu"]) ** p["widthExponent"] if t_u > 0 else 1.0

    def strip_loads(self, q_t: np.ndarray, a: np.ndarray, b: np.ndarray, w: np.ndarray | None = None) -> np.ndarray:
        """Step 9: Q_k[i] = q_t,k * g(wrap(theta_i - theta_s,k), sigma_theta w_k / b_k) (MW/m^2); (4, nTheta). The flux
        tube narrows as 1/B and widens with w_k, and A_wet scales the same way, so the strip deposits exactly P_k:
        sum_i Q_k[i] dtheta * A_wet / (sqrt(2 pi) sigma_theta)."""
        ts = self.strike_lines(a)
        s = self.inp.params["sigmaTheta"]
        w = np.ones(N_DIVERTERS) if w is None else w
        return np.stack([q_t[k] * gauss(wrap(self.theta - ts[k]), s * w[k] / b[k]) for k in range(N_DIVERTERS)])

    def sound_speed_unit(self) -> float:
        """c_0 = sqrt(2 keV / (m_i amu)) (m/s per keV^(1/2)): c_s(T_t) = c_0 sqrt(T_t), T_e = T_i."""
        p = self.inp.params
        return math.sqrt(2 * p["keV"] / (p["ionMass"] * p["amu"]))

    def fold_temperature(self) -> float:
        """Version 11: T* = E_ion/gamma (keV), the minimum of F(T_t) = (gamma T_t + E_ion)/sqrt(T_t): the target
        temperature below which the attached closure has no solution (KK17 eq. 4.9; Feng et al. 2021: eps_i/gamma)."""
        p = self.inp.params
        return p["ionisationCost"] / p["sheathGamma"]

    def target_closure(self, q_par: float, t_u: float) -> tuple[float, bool]:
        """Step 10's target condition (version 11, D-052): (T_t, detached) from q_par (W/m^2) and T_u (keV). The power
        balance q_par = Gamma_t keV (gamma T_t + E) with Gamma_t = n_t c_0 sqrt(T_t) and 2 n_t T_t = n_u T_u is, with
        s = sqrt(T_t), gamma s^2 - R s + E = 0, R = 2 q_par / (n_u keV T_u c_0). D = R R - 4 gamma E: D >= 0, the hot
        (attached) root s = (R + sqrt(D)) / (2 gamma), T_t = s s; D < 0, past the fold: detached, T_t = E/gamma (the
        reduced closure; the upstream density becomes the output). With E = 0 this is version 10's sheath relation."""
        p = self.inp.params
        g = p["sheathGamma"]
        e = p["ionisationCost"]
        r = 2 * q_par / (p["nSep"] * p["keV"] * t_u * self.sound_speed_unit())
        d = r * r - 4 * g * e
        if d >= 0:
            s = (r + math.sqrt(d)) / (2 * g)
            return s * s, False
        return e / g, True

    def target_fluxes(self, q_t: float, t_u: float, t_t: float) -> tuple[float, float, float]:
        """Version 11: (Gamma_t, n_u,out, plate fraction) from the conducted load q_t (MW/m^2) and the edge
        temperatures (keV). Gamma_t = q_par / (keV (gamma T_t + E_ion)) (m^-2 s^-1, along B); n_t = Gamma_t /
        (c_0 sqrt(T_t)); n_u,out = 2 n_t T_t / T_u (= nSep while attached; lower when detached); the plate receives
        the fraction (gamma T_t + E_rec) / (gamma T_t + E_ion) of q_t. No plasma: (0, 0, 1)."""
        p = self.inp.params
        if not (q_t > 0 and t_t > 0 and t_u > 0):
            return 0.0, 0.0, 1.0
        g = p["sheathGamma"]
        q_par = q_t * p["MW"] / math.sin(p["incidence"])
        gamma_t = q_par / (p["keV"] * (g * t_t + p["ionisationCost"]))
        n_t = gamma_t / (self.sound_speed_unit() * math.sqrt(t_t))
        return gamma_t, 2 * n_t * t_t / t_u, (g * t_t + p["recombinationEnergy"]) / (g * t_t + p["ionisationCost"])

    def two_point(self, q_t: float) -> tuple[float, float]:
        """Step 10 at a fixed load: (T_u, T_t) in keV from the conducted target load q_t (MW/m^2): q_par = q_t MW /
        sin(alpha), X = nu q_par L_c / kappa_0, T_u = X^(1/nu), then N_2pt times: T_t from the target closure
        (version 11), T_u = (T_t^nu + X)^(1/nu). No power, no plasma: (0, 0)."""
        p = self.inp.params
        q_par = q_t * p["MW"] / math.sin(p["incidence"])
        if not q_par > 0:
            return 0.0, 0.0
        nu = p["conductionExponent"]
        x = nu * q_par * p["connectionLength"] / p["kappa0"]
        t_u = x ** (1 / nu)
        t_t = 0.0
        for _ in range(int(p["twoPointIterations"])):
            t_t, _ = self.target_closure(q_par, t_u)
            t_u = (t_t ** nu + x) ** (1 / nu)
        return t_u, t_t

    def edge_point(self, load: float) -> tuple[float, float, float, float, bool]:
        """Steps 8, 8b, 10 together for one divertor (version 8; closure version 11): (q_t, T_u, T_t, w, detached)
        from load = P_k b_k (MW). One fixed-point loop of N_2pt passes, no tolerance exit: each pass computes q_par from
        q_t, T_t from the target closure (step 10), T_u, then the width w (8b) and the load q_t = load/(A_wet w) (8)
        and X. detached is the last pass's branch. No power: (0, 0, 0, 1, False)."""
        p = self.inp.params
        if not load > 0:
            return 0.0, 0.0, 0.0, 1.0, False
        nu = p["conductionExponent"]
        w = 1.0
        q_t = load / p["wettedArea"]
        x = nu * q_t * p["MW"] / math.sin(p["incidence"]) * p["connectionLength"] / p["kappa0"]
        t_u = x ** (1 / nu)
        t_t = 0.0
        detached = False
        for _ in range(int(p["twoPointIterations"])):
            q_par = q_t * p["MW"] / math.sin(p["incidence"])
            t_t, detached = self.target_closure(q_par, t_u)
            t_u = (t_t ** nu + x) ** (1 / nu)
            w = self.width_factor(t_u)
            q_t = load / (p["wettedArea"] * w)
            x = nu * q_t * p["MW"] / math.sin(p["incidence"]) * p["connectionLength"] / p["kappa0"]
        return q_t, t_u, t_t, w, detached

    def solve(self, n: int, coils: Sequence[int], f: float | None = None,
              correction: str = DEFAULT_CORRECTION) -> dict:
        """Steps 1-10 at t_n for these coils, radiated fraction f (None: fRad) and error-field correction (version 10);
        cached per (n, coils, f, correction). q_t is the conducted load (it sets T_u and w); q_plate = q_t times the
        plate fraction is what the strip and the tiles receive (version 11)."""
        f = self.radiated(f)
        c_key = tuple(float(c) for c in coils)
        # every coil off: the drive a_k = c_k cos(2 pi f t) is zero at every t, so the edge does not depend on n (the
        # result is the same bit for bit; a cache optimisation only, version 12)
        n = n if any(c_key) else 0
        key = (n, c_key, f, check_correction(correction))
        hit = self._cache.get(key)
        if hit is not None:
            return hit
        a = self.coil_drive(coils, self.time(n))
        B = self.field(a)
        b = self.compression(B, a)
        shares = self.power_shares(coils, f, correction)
        ep = [self.edge_point(float(shares[k] * b[k])) for k in range(N_DIVERTERS)]  # steps 8, 8b, 10
        fl = [self.target_fluxes(e[0], e[1], e[2]) for e in ep]
        q_t = np.array([e[0] for e in ep])
        frac = np.array([x[2] for x in fl])
        out = {"a": a, "B": B, "b": b, "w": np.array([e[3] for e in ep]), "q_t": q_t,
               "Tu": np.array([e[1] for e in ep]), "Tt": np.array([e[2] for e in ep]),
               "detached": [bool(e[4]) for e in ep], "Gamma": np.array([x[0] for x in fl]),
               "nUpOut": np.array([x[1] for x in fl]), "plateFraction": frac, "q_plate": q_t * frac}
        if len(self._cache) > 64:
            self._cache.clear()
        self._cache[key] = out
        return out

    def lcfs_temperature(self, n: int, coils: Sequence[int], f: float | None = None,
                         correction: str = DEFAULT_CORRECTION) -> np.ndarray:
        """Step 12 (version 7): the LCFS sits at its plane's upstream temperature, T[c] = T_u(phi_j) =
        sum_k s_k(phi_j) T_u,k. The island divertor's targets lie outside the LCFS: the two-point drop to T_t is in the
        scrape-off layer, at the targets, not on this surface."""
        sol = self.solve(n, coils, f, correction)
        return (self.sector * sol["Tu"][:, None]).sum(axis=0)[:, None] * np.ones((1, self.inp.n_theta))

    # ---- core temperature from energy confinement (cross-sections) ----------------------------------------------------
    def confinement(self) -> dict:
        """ISS04: tau_E = C a^aa R^aR P^aP (n/n_unit)^an B^aB iota_2/3^ai (s); stored energy W = tau_E P_heat MW (J);
        with a flat density and T_e = T_i, W = 3 n <T> keV V, V = 2 pi^2 R a^2, so <T> (keV); with the profile
        T = T_e + (T_0 - T_e)(1 - rho^2)^2 (volume mean T_e + (T_0 - T_e)/3) and T_e the mean upstream temperature,
        T_0 = T_e + 3 (<T> - T_e)."""
        p = self.inp.params
        tau = (p["iss04C"] * p["minorRadius"] ** p["iss04A"] * p["majorRadius"] ** p["iss04R"] * p["Pheat"] ** p["iss04P"]
               * (p["coreDensity"] / p["densityUnit"]) ** p["iss04N"] * p["B0"] ** p["iss04B"] * self.inp.iota23 ** p["iss04Iota"])
        volume = 2 * math.pi ** 2 * p["majorRadius"] * p["minorRadius"] ** 2
        energy = tau * p["Pheat"] * p["MW"]
        mean_t = energy / (3 * p["coreDensity"] * volume * p["keV"])
        sol = self.solve(0, (0,) * N_DIVERTERS, p["fRad"])  # the core is not affected by seeding (D-047)
        t_e = float((self.sector * sol["Tu"][:, None]).sum(axis=0).mean())
        return {"tauE": tau, "volume": volume, "energy": energy, "meanT": mean_t, "edgeT": t_e,
                "axisT": t_e + 3 * (mean_t - t_e)}

    # ---- the step ---------------------------------------------------------------------------------------------------
    def initial_state(self) -> State:
        p = self.inp.params
        off = (0,) * N_DIVERTERS
        n_z = int(p["tileCells"])
        return State(0, self.lcfs_temperature(0, off, p["fRad"]), np.full((N_DIVERTERS, self.inp.n_theta), p["Tcool"]),
                     np.full((N_DIVERTERS, self.inp.n_theta, n_z), p["Tcool"]), p["fRad"])

    def time(self, n: int) -> float:
        return n * self.inp.params["dt"]

    def seeding_target(self, seeding: float | None) -> float:
        """Step 13: r = min(max(seeding, fRad), fRadMax); None (no seeding) is fRad."""
        p = self.inp.params
        r = p["fRad"] if seeding is None else float(seeding)
        return min(max(r, p["fRad"]), p["fRadMax"])

    def radiation_step(self, f: float, seeding: float | None) -> float:
        """Step 13: f_(n+1) = f_n + (r_n - f_n)(1 - exp(-dt/tauRad)) (exact for a target held over the step)."""
        p = self.inp.params
        return f + (self.seeding_target(seeding) - f) * (1 - math.exp(-p["dt"] / p["tauRad"]))

    def step(self, st: State, coils: Sequence[int], seeding: float | None = None,
             correction: str = DEFAULT_CORRECTION) -> State:
        """One step n -> n+1: tiles from the loads at t_n with the coils and error-field correction of step n and f_n
        (step 11); the radiated fraction f_(n+1) towards the seeding target of step n (step 13); T of the new state at
        t_(n+1) with the same coils and correction and f_(n+1) (step 12)."""
        sol = self.solve(st.n, coils, st.f, correction)
        loads = self.strip_loads(sol["q_plate"], sol["a"], sol["b"], sol["w"])  # the plate load (version 11)
        slab, tiles = self.conduct(st.slab, loads)  # 11
        f_next = self.radiation_step(st.f, seeding)  # 13
        return State(st.n + 1, self.lcfs_temperature(st.n + 1, coils, f_next, correction), tiles, slab, f_next)  # 12

    # ---- step 11: the tiles ---------------------------------------------------------------------------------------
    def conductivity(self, T):
        """k(T) = k_ref / (1 + (T - T_ref)/T_k) (W m^-1 K^-1)."""
        p = self.inp.params
        return p["kRef"] / (1 + (T - p["Tref"]) / p["kScale"])

    def heat_capacity(self, T):
        """c(T) = c_inf - (c_inf - c_ref) exp(-(T - T_ref)/T_c) (J kg^-1 K^-1)."""
        p = self.inp.params
        return p["cpHigh"] - (p["cpHigh"] - p["cpRef"]) * np.exp(-(T - p["Tref"]) / p["cpScale"])

    def conduct(self, slab: np.ndarray, loads: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Step 11: one explicit conduction step through the tile thickness, cell-centred, dz = d/N_z. The load
        q = Q MW (W/m^2) enters cell 0; neighbours exchange G (T_j - T_j+1), G = 2 k_j k_j+1 / (dz (k_j + k_j+1));
        the last cell loses (T - T_cool) / (dz/(2k) + R_sink) to the water; each cell rho c(T) dz dT/dt = net.
        Returns the new slab and the surface temperature T_0 + q dz / (2 k(T_0)) of the new slab."""
        p = self.inp.params
        dz = p["tileThickness"] / p["tileCells"]
        q = loads * p["MW"]
        k = self.conductivity(slab)
        g = 2 * k[..., :-1] * k[..., 1:] / (dz * (k[..., :-1] + k[..., 1:]))
        flux = g * (slab[..., :-1] - slab[..., 1:])
        sink = (slab[..., -1] - p["Tcool"]) / (dz / (2 * k[..., -1]) + p["sinkResistance"])
        net = np.zeros_like(slab)
        net[..., 0] = q
        net[..., :-1] = net[..., :-1] - flux
        net[..., 1:] = net[..., 1:] + flux
        net[..., -1] = net[..., -1] - sink
        new = slab + p["dt"] * net / (p["tileDensity"] * self.heat_capacity(slab) * dz)
        surface = new[..., 0] + q * dz / (2 * self.conductivity(new[..., 0]))
        return new, surface

    def sink_flux(self, slab: np.ndarray) -> np.ndarray:
        """Heat flux into the water (W/m^2) per strip cell."""
        p = self.inp.params
        dz = p["tileThickness"] / p["tileCells"]
        return (slab[..., -1] - p["Tcool"]) / (dz / (2 * self.conductivity(slab[..., -1])) + p["sinkResistance"])

    # ---- diagnostics ------------------------------------------------------------------------------------------------
    def heat_flux_loads(self, st: State, coils: Sequence[int], correction: str = DEFAULT_CORRECTION) -> np.ndarray:
        """Q_k[i] on the plate from the coils and correction at the state's time t_n and its f_n (steps 1-10, the plate
        load q_plate of version 11); (4, nTheta)."""
        sol = self.solve(st.n, coils, st.f, correction)
        return self.strip_loads(sol["q_plate"], sol["a"], sol["b"], sol["w"])

    def diagnostics(self, st: State, coils: Sequence[int], correction: str = DEFAULT_CORRECTION) -> dict:
        return {
            "step": st.n,
            "t": self.time(st.n),
            "probesT": [float(st.T[j, i]) for i, j in self.inp.probes],
            "meanT": float(st.T.mean()),
            "peakTileC": [float(v) for v in st.tiles.max(axis=1)],
            "peakHeatFlux": [float(v) for v in self.heat_flux_loads(st, coils, correction).max(axis=1)],
            "fRad": float(st.f),
            "detached": list(self.solve(st.n, coils, st.f, correction)["detached"]),
        }

    # ---- stability ---------------------------------------------------------------------------------------------------
    def stability_number(self) -> float:
        """The explicit conduction step's number: dt * (largest total outflow conductance of a cell) / (rho c dz),
        with k and c at T_ref (k falls and c rises with temperature, so above T_ref this bounds every cell). An inner
        cell has 2k/dz, the back cell k/dz + 1/(dz/(2k) + R_sink); the update is monotone while the number is <= 1."""
        p = self.inp.params
        dz = p["tileThickness"] / p["tileCells"]
        inner = 2 * p["kRef"] / dz
        back = p["kRef"] / dz + 1 / (dz / (2 * p["kRef"]) + p["sinkResistance"])
        return p["dt"] * max(inner, back) / (p["tileDensity"] * p["cpRef"] * dz)

    def check_stability(self) -> float:
        """The tile update is monotone when its number is <= 1; the coil perturbation must keep |B| positive."""
        p = self.inp.params
        b_min = self.b_s * (1.0 - p["epsilon"] * self.h.sum(axis=0))
        if not np.all(b_min > 0):
            raise ValueError("the coil perturbation drives |B| to zero")
        number = self.stability_number()
        if not 0 < number <= 1:
            raise ValueError(f"unstable parameters: conduction number {number:.4g} not in (0, 1] (MODEL.md)")
        if not (p["Tcool"] >= p["Tref"] and p["tileCells"] >= 2 and float(p["tileCells"]).is_integer()):
            raise ValueError("the tiles need T_cool >= T_ref (the stability bound) and a whole number (>= 2) of cells")
        if not 0 <= p["shareShift"] < 1:
            raise ValueError("shareShift must lie in [0, 1): a coil cannot shed all of its divertor's power")
        if not p["sinkResistance"] >= 0:
            raise ValueError("the heat-sink resistance must not be negative")
        if not (0 <= p["fRad"] <= p["fRadMax"] < 1 and p["tauRad"] > 0):
            raise ValueError("the radiated fraction needs 0 <= fRad <= fRadMax < 1 and tauRad > 0")
        if not all(p[k] >= 0 for k in ("errorFieldB1", "errorFieldB2", "shareKappa1", "shareKappa2")):
            raise ValueError("the error-field amplitudes and their power modulations must not be negative")
        # Version 11 (D-052): the target closure needs gamma > 0 and 0 <= E_rec <= E_ion (the plate cannot receive
        # more than was conducted: the recombination energy is part of the ionisation cost returned at the surface).
        g, e_ion, e_rec = p["sheathGamma"], p["ionisationCost"], p["recombinationEnergy"]
        if not (g > 0 and e_ion >= 0 and 0 <= e_rec <= e_ion):
            raise ValueError("the target closure needs sheathGamma > 0 and 0 <= recombinationEnergy <= ionisationCost")
        # The fixed N_2pt iterations converge while the layer is conduction-limited (the map's slope stays small).
        # Check the result at the operating loads, every coil off and every coil on, with no seeding (fRad) and at the
        # seeding ceiling (fRadMax): everything finite; every divertor (attached or detached, version 12) must satisfy
        # Spitzer conduction T_u^nu - T_t^nu = nu q_par L_c / kappa_0 with its final load to 1e-6; an attached one also
        # the target power balance q_par = Gamma_t keV (gamma T_t + E_ion), Gamma_t = n_t c_s(T_t), 2 n_t T_t = n_u T_u,
        # to 1e-6; a detached one sits exactly at T*, past the fold (R^2 < 4 gamma E_ion at n_u) with an upstream density
        # below n_u.
        for coils, f in ((c, f) for c in ((0,) * N_DIVERTERS, (1,) * N_DIVERTERS) for f in (p["fRad"], p["fRadMax"])):
            sol = self.solve(0, coils, f)
            for key in ("q_t", "Tu", "Tt", "w", "Gamma", "nUpOut", "plateFraction", "q_plate"):
                if not np.all(np.isfinite(sol[key])):
                    raise ValueError(f"the edge solution is not finite ({key}, f_rad {f:g})")
            for k in range(N_DIVERTERS):
                problem = self.edge_residual(sol["q_t"][k], sol["Tu"][k], sol["Tt"][k], sol["detached"][k],
                                             sol["nUpOut"][k])
                if problem:
                    raise ValueError(f"{problem} (f_rad {f:g})")
        # The closure across its fold, on a real solve (version 12: in load, since the operating point may already be past
        # the fold at every f): the hottest divertor's edge (steps 8, 8b, 10) at its coils-off load P_k b_k scaled by s,
        # which is the same as scaling P_heat; a fixed bisection on its detached flag brackets the fold. T_t must arrive
        # at T* continuously from the attached side, and its ion flux must be largest at the fold (falling with more
        # load while attached, falling with less once detached).
        if e_ion > 0:
            self.check_fold()
        # widthRefTu is the self-consistent mean coils-off upstream temperature (D-041): with the written T_lambda the
        # mean T_u at t = 0, every coil off and no seeding, returns it (7 significant figures)
        mean_tu = float(self.solve(0, (0,) * N_DIVERTERS, p["fRad"])["Tu"].mean())
        if not abs(mean_tu / p["widthRefTu"] - 1) < 1e-6:
            raise ValueError(f"widthRefTu {p['widthRefTu']:.7g} keV is not the mean coils-off T_u {mean_tu:.7g} keV "
                             "(MODEL.md step 8b)")
        axis = self.confinement()["axisT"]
        if not abs(axis / p["Tcore0"] - 1) < 1e-6:
            raise ValueError(f"Tcore0 {p['Tcore0']:.7g} keV is not the ISS04 axis temperature {axis:.7g} keV (MODEL.md)")
        # version 12 (D-053): wettedArea is W7-X's measured area: the machine-wide A_wet = P_div / q_peak it gives (every
        # coil off, full correction, f = fRad) is 1.5 m^2 (7 significant figures)
        area = self.machine_wetted_area()
        if not abs(area / MACHINE_WETTED_AREA - 1) < MACHINE_WETTED_AREA_TOLERANCE:
            raise ValueError(f"wettedArea {p['wettedArea']:.7g} m² gives a machine-wide A_wet of {area:.7g} m², not "
                             f"{MACHINE_WETTED_AREA:g} m² (MODEL.md version 12)")
        return number

    def machine_wetted_area(self) -> float:
        """Version 12 (D-053): the model's machine-wide wetted area A_wet = P_div / q_peak = sum_k P_k / max_k q_t,k (m^2),
        every coil off, full correction, f = fRad, t = 0 (the conducted load q_t)."""
        off = (0,) * N_DIVERTERS
        f = self.inp.params["fRad"]
        return float(self.power_shares(off, f).sum() / self.solve(0, off, f)["q_t"].max())

    def edge_residual(self, q_t: float, t_u: float, t_t: float, detached: bool, n_up_out: float) -> str:
        """Version 12: what is wrong with one divertor's edge solution, or "" (no plasma: nothing to check). Spitzer
        conduction with the final load (attached and detached) and the target power balance at n_u (attached) to 1e-6;
        a detached point (the closure's own branch decision) exactly at T* with an upstream density below n_u."""
        p = self.inp.params
        if not t_u > 0:
            return ""
        nu, g, e_ion = p["conductionExponent"], p["sheathGamma"], p["ionisationCost"]
        q_par = q_t * p["MW"] / math.sin(p["incidence"])
        x = nu * q_par * p["connectionLength"] / p["kappa0"]
        if not abs((t_u ** nu - t_t ** nu) / x - 1) < 1e-6:
            return "two-point iteration not converged at the operating loads (conduction residual)"
        if detached:
            # the branch was decided by the closure itself (D < 0 at the values of the last pass, before T_u and q_t
            # were updated), so it is not re-derived here from the final values, which may sit on either side of D = 0
            # right at the fold; the detached point must be exactly at T* with an upstream density below n_u
            if not (t_t == self.fold_temperature() and n_up_out < p["nSep"]):
                return "detached closure not at the fold"
            return ""
        c_s = self.sound_speed_unit() * math.sqrt(t_t)
        balance = (p["nSep"] * t_u / (2 * t_t)) * c_s * p["keV"] * (g * t_t + e_ion)
        if not abs(balance / q_par - 1) < 1e-6:
            return "two-point iteration not converged at the operating loads (target power balance residual)"
        return ""

    def fold_load(self, k: int) -> float | None:
        """Version 12: the load P_k b_k (MW) at which divertor k's edge (steps 8, 8b, 10) reaches the fold, from its
        coils-off load at fRad scaled up or down by factors of 2 to bracket it, then FOLD_BISECTIONS halvings on the
        detached flag; returns the attached end. None if no bracket within a factor 2^30."""
        off = (0,) * N_DIVERTERS
        f = self.inp.params["fRad"]
        load = float(self.power_shares(off, f)[k] * self.solve(0, off, f)["b"][k])
        if not load > 0:
            return None
        lo = hi = load
        if self.edge_point(load)[4]:  # detached: raise the load until attached
            for _ in range(30):
                hi = 2 * hi
                if not self.edge_point(hi)[4]:
                    break
            else:
                return None
            lo = hi / 2
        else:  # attached: lower it until detached
            for _ in range(30):
                lo = lo / 2
                if self.edge_point(lo)[4]:
                    break
            else:
                return None
            hi = 2 * lo
        for _ in range(FOLD_BISECTIONS):
            mid = 0.5 * (lo + hi)
            if self.edge_point(mid)[4]:
                lo = mid
            else:
                hi = mid
        return hi

    def check_fold(self) -> None:
        """Version 12: the target closure across the hottest coils-off divertor's fold, in load (see check_stability)."""
        off = (0,) * N_DIVERTERS
        hot = int(np.argmax(self.solve(0, off, self.inp.params["fRad"])["q_t"]))
        at = self.fold_load(hot)
        if at is None:
            return

        def ion_flux(load: float) -> float:
            q_t, t_u, t_t, _, _ = self.edge_point(load)
            return self.target_fluxes(q_t, t_u, t_t)[0]

        _, _, t_t, _, detached = self.edge_point(at)
        if not (not detached and abs(t_t / self.fold_temperature() - 1) < 1e-3):
            raise ValueError("the target closure is not continuous at the fold")
        g_fold = ion_flux(at)
        for s in (0.99, 1.01):
            if not g_fold >= ion_flux(s * at):
                raise ValueError("the target ion flux is not largest at the fold")


# ---- version 12 (D-053): how the written wetted area and T_lambda follow from their definitions ------------------------
def derive_width_ref(inp: Inputs) -> float:
    """T_lambda by its definition (D-041): the mean coils-off upstream temperature at t = 0, f = fRad, with the widths
    taken at T_lambda itself; a damped fixed point T <- (T + mean T_u(T))/2, WIDTH_REF_ITERATIONS times from the
    written widthRefTu."""
    t = inp.params["widthRefTu"]
    off = (0,) * N_DIVERTERS
    for _ in range(WIDTH_REF_ITERATIONS):
        mean_tu = float(Model(inp.with_params(widthRefTu=t)).solve(0, off, inp.params["fRad"])["Tu"].mean())
        t = 0.5 * (t + mean_tu)
    return t


def derive_wetted_area(inp: Inputs) -> tuple[float, float]:
    """(wettedArea, widthRefTu): the per-divertor area whose machine-wide A_wet = P_div/q_peak (machine_wetted_area) is
    MACHINE_WETTED_AREA, with T_lambda re-derived at each step (derive_width_ref); AREA_BISECTIONS halvings of
    AREA_RANGE, the midpoint. The build writes both to 7 significant figures and checks them (check_stability)."""
    lo, hi = AREA_RANGE
    for _ in range(AREA_BISECTIONS):
        mid = 0.5 * (lo + hi)
        trial = inp.with_params(wettedArea=mid)
        if Model(trial.with_params(widthRefTu=derive_width_ref(trial))).machine_wetted_area() < MACHINE_WETTED_AREA:
            lo = mid
        else:
            hi = mid
    area = 0.5 * (lo + hi)
    trial = inp.with_params(wettedArea=area)
    return area, derive_width_ref(trial)


# ---- runs ---------------------------------------------------------------------------------------------------------------
def schedule_entry(schedule: Sequence[Mapping], n: int) -> Mapping:
    """The schedule entry of step n: the one with the largest fromStep <= n."""
    entries = sorted(schedule, key=lambda e: e["fromStep"])
    if not entries or entries[0]["fromStep"] != 0:
        raise ValueError("a coil schedule starts at step 0")
    current = entries[0]
    for e in entries:
        if e["fromStep"] <= n:
            current = e
    return current


def coils_at(schedule: Sequence[Mapping], n: int) -> tuple[int, ...]:
    """Coils of step n: the schedule entry with the largest fromStep <= n."""
    return tuple(int(c) for c in schedule_entry(schedule, n)["coils"])


def seeding_at(schedule: Sequence[Mapping], n: int) -> float | None:
    """Seeding target of step n: the "seeding" of the same entry as coils_at, or None (no seeding: fRad) when that
    entry has none. It is not inherited from an earlier entry (D-047)."""
    s = schedule_entry(schedule, n).get("seeding")
    return None if s is None else float(s)


def correction_at(schedule: Sequence[Mapping], n: int) -> str:
    """Error-field correction of step n (version 10, D-051): the "errorFieldCorrection" of the same entry as coils_at,
    or "full" when that entry has none. It is not inherited from an earlier entry."""
    return check_correction(schedule_entry(schedule, n).get("errorFieldCorrection", DEFAULT_CORRECTION))


def run(model: Model, schedule: Sequence[Mapping], checkpoints: Sequence[int],
        observe: Callable[[State], None] | None = None) -> tuple[list[dict], State]:
    """Diagnostics of the states after each checkpoint step, and the final state. `observe` sees every state."""
    wanted = sorted(set(int(c) for c in checkpoints))
    last = wanted[-1]
    st = model.initial_state()
    out = []
    while True:
        if observe is not None:
            observe(st)
        if st.n in wanted:
            out.append(model.diagnostics(st, coils_at(schedule, st.n), correction_at(schedule, st.n)))
        if st.n == last:
            return out, st
        st = model.step(st, coils_at(schedule, st.n), seeding_at(schedule, st.n), correction_at(schedule, st.n))


def golden(model: Model) -> list[dict]:
    """The MODEL.md scenarios with their checkpoints (artifact `model.golden.scenarios`)."""
    out = []
    for sc in SCENARIOS:
        checkpoints, _ = run(model, sc["coilSchedule"], sc["checkpoints"])
        schedule = [{"fromStep": e["fromStep"], "coils": list(e["coils"]),
                     **({"seeding": e["seeding"]} if "seeding" in e else {}),
                     **({"errorFieldCorrection": e["errorFieldCorrection"]} if "errorFieldCorrection" in e else {})}
                    for e in sc["coilSchedule"]]
        out.append({"id": sc["id"], "description": sc["description"], "coilSchedule": schedule,
                    "checkpoints": checkpoints})
    return out


def regime(model: Model, golden_scenarios: Sequence[Mapping] | None = None, envelope: bool = False) -> dict:
    """MODEL.md "Operating point" (D-046, D-047, D-053): peak tile temperatures at step 3000 with every coil off, with
    every coil on from step 0, and with every coil on and the seeding target at fRadMax from step 0. envelope (the build
    only, it runs the model many times): add power_envelope's reported values."""
    limit = model.inp.params["tileLimit"]
    off = None
    for sc in golden_scenarios or ():
        if sc["id"] == "coils-off":
            off = next(c["peakTileC"] for c in sc["checkpoints"] if c["step"] == REGIME_STEP)
    if off is None:
        off = run(model, ALL_OFF, [REGIME_STEP])[0][0]["peakTileC"]
    on = run(model, ALL_ON, [REGIME_STEP])[0][0]["peakTileC"]
    seeded_cp = run(model, ({**ALL_ON_SEEDED[0], "seeding": model.inp.params["fRadMax"]},), [REGIME_STEP])[0][0]
    seeded = seeded_cp["peakTileC"]
    # the coldest two-point target at the seeding ceiling: every coil off, and every coil on over one sweep period
    f_max = model.inp.params["fRadMax"]
    period = int(round(1 / (model.inp.params["sweepFrequency"] * model.inp.params["dt"])))
    cold_tt = min(float(model.solve(n, c, f_max)["Tt"].min())
                  for c, steps in (((0,) * N_DIVERTERS, (0,)), ((1,) * N_DIVERTERS, range(period))) for n in steps)
    # Version 12 (D-053, the owner's decision "Use W7-X's real area"): the check asks what the physics now supports:
    # coils off, every peak below the limit; every coil on lowers every peak; every coil on with the seeding target at
    # fRadMax keeps every peak below the limit. (D-046's "some above, some below" retired with that decision.) Version 11
    # (D-052): which divertors are detached at the seeding ceiling, and their upstream density.
    seeded_sol = model.solve(REGIME_STEP, ALL_ON_SEEDED[0]["coils"], float(seeded_cp["fRad"]))
    off_sol = model.solve(REGIME_STEP, ALL_OFF[0]["coils"], model.inp.params["fRad"])
    out = {"limit": limit, "off": off, "on": on, "seeded": seeded, "seededFRad": seeded_cp["fRad"],
           "seededHeatFlux": seeded_cp["peakHeatFlux"], "coldTt": cold_tt,
           "seededDetached": list(seeded_cp["detached"]), "seededTt": [float(v) for v in seeded_sol["Tt"]],
           "seededNUpOut": [float(v) for v in seeded_sol["nUpOut"]],
           "offDetached": list(off_sol["detached"]), "offTt": [float(v) for v in off_sol["Tt"]],
           "offNUpOut": [float(v) for v in off_sol["nUpOut"]], "machineWettedArea": model.machine_wetted_area(),
           "ok": all(v < limit for v in off) and all(o < f for o, f in zip(on, off, strict=True))
           and all(v < limit for v in seeded)}
    if envelope:
        out.update(power_envelope(model))
    return out


def correction_schedule(correction: str) -> tuple[dict, ...]:
    """Every coil off from step 0 with this error-field correction."""
    return ({"fromStep": 0, "coils": (0, 0, 0, 0), "errorFieldCorrection": check_correction(correction)},)


def hottest_tiles(model: Model, cases: Sequence[tuple[float, str]], step: int = LIMIT_STEP) -> list[float]:
    """Version 12: the hottest coils-off tile (degC) after `step` steps from the initial state, for each (Pheat MW,
    correction) case, every other parameter as written. The same as max(run(...)["peakTileC"]) with
    correction_schedule(correction), bit for bit, without the LCFS and diagnostics: every coil off makes the edge
    independent of n, and with no seeding f stays exactly fRad, so the plate loads of every step are the same and only
    the tiles evolve (step 11, elementwise, so the cases are stacked into one array)."""
    loads = []
    for pheat, correction in cases:
        m = Model(model.inp.with_params(Pheat=float(pheat)))
        sol = m.solve(0, (0,) * N_DIVERTERS, m.inp.params["fRad"], correction)
        loads.append(m.strip_loads(sol["q_plate"], sol["a"], sol["b"], sol["w"]))
    q = np.stack(loads)  # (cases, 4, nTheta)
    st = model.initial_state()
    slab = np.broadcast_to(st.slab, q.shape + st.slab.shape[-1:]).copy()
    tiles = np.broadcast_to(st.tiles, q.shape).copy()
    for _ in range(step):
        slab, tiles = model.conduct(slab, q)
    return [float(t.max()) for t in tiles]


def power_at_limit(model: Model, corrections: Sequence[str]) -> dict[str, float | None]:
    """Version 12, reported: for each correction the Pheat (MW) at which the hottest coils-off tile reaches tileLimit at
    LIMIT_STEP; fixed bisection (POWER_BISECTIONS halvings of POWER_RANGE, the corrections in lockstep), the midpoint of
    the last bracket. None if not bracketed."""
    limit = model.inp.params["tileLimit"]
    lo0, hi0 = POWER_RANGE
    ends = hottest_tiles(model, [(ph, c) for c in corrections for ph in (lo0, hi0)])
    brackets = {c: [lo0, hi0] for i, c in enumerate(corrections) if ends[2 * i] < limit <= ends[2 * i + 1]}
    for _ in range(POWER_BISECTIONS):
        if not brackets:
            break
        mids = {c: 0.5 * (lo + hi) for c, (lo, hi) in brackets.items()}
        temps = hottest_tiles(model, [(mids[c], c) for c in brackets])
        for (c, mid), t in zip(mids.items(), temps, strict=True):
            brackets[c][0 if t < limit else 1] = mid
    return {c: (0.5 * sum(brackets[c]) if c in brackets else None) for c in corrections}


def attached_above(model: Model, correction: str) -> float | None:
    """Version 12, reported: the Pheat (MW) above which every coils-off divertor is attached at REGIME_STEP and f = fRad;
    fixed bisection (ATTACH_BISECTIONS halvings of ATTACH_RANGE), the attached end. None if not bracketed."""
    off = (0,) * N_DIVERTERS
    f = model.inp.params["fRad"]

    def any_detached(pheat: float) -> bool:
        return any(Model(model.inp.with_params(Pheat=pheat)).solve(REGIME_STEP, off, f, correction)["detached"])

    lo, hi = ATTACH_RANGE
    if not (any_detached(lo) and not any_detached(hi)):
        return None
    for _ in range(ATTACH_BISECTIONS):
        mid = 0.5 * (lo + hi)
        if any_detached(mid):
            lo = mid
        else:
            hi = mid
    return hi


def power_envelope(model: Model) -> dict:
    """Version 12 (D-053), reported, not required: powerAtLimit, attachedAbove (full and no correction), the hottest
    coils-off tile at LIMIT_STEP at each of POWER_POINTS, and W7-X's heating capability (a sum of system figures)."""
    corrections = ("full", "none")
    points = hottest_tiles(model, [(ph, c) for c in corrections for ph in POWER_POINTS])
    n = len(POWER_POINTS)
    return {"powerAtLimit": power_at_limit(model, corrections),
            "attachedAbove": {c: attached_above(model, c) for c in corrections},
            "hottestAtLimitStep": {c: {f"{ph:g}": points[i * n + j] for j, ph in enumerate(POWER_POINTS)}
                                   for i, c in enumerate(corrections)},
            "heatingCapabilityMW": HEATING_CAPABILITY_MW, "heatingCapability": HEATING_CAPABILITY}


UNCORRECTED_OFF = ({"fromStep": 0, "coils": (0, 0, 0, 0), "errorFieldCorrection": "none"},)  # not golden


def uncorrected(model: Model, golden_scenarios: Sequence[Mapping] | None = None) -> dict:
    """Version 10 (D-051), reported, not required: the error-field weights of every setting; the peak tile
    temperatures at step 3000 with every coil off and no correction from step 0 (and from 1 s, golden
    uncorrected-at-1s); and the coldest two-point target with no correction: every coil off at fRad (no seeding), and
    every coil on with the seeding target at fRadMax over one sweep period, with which divertors are detached
    (version 11: the closure holds T_t at T* there and the upstream density falls)."""
    p = model.inp.params
    off = (0,) * N_DIVERTERS
    late = None
    for sc in golden_scenarios or ():
        if sc["id"] == "uncorrected-at-1s":
            late = next(c["peakTileC"] for c in sc["checkpoints"] if c["step"] == REGIME_STEP)
    if late is None:
        late = run(model, SCENARIOS[-1]["coilSchedule"], [REGIME_STEP])[0][0]["peakTileC"]
    from_zero = run(model, UNCORRECTED_OFF, [REGIME_STEP])[0][0]["peakTileC"]
    period = int(round(1 / (p["sweepFrequency"] * p["dt"])))
    sol_off = model.solve(REGIME_STEP, off, p["fRad"], "none")
    tt_off = [float(v) for v in sol_off["Tt"]]
    sweep = [model.solve(n, (1,) * N_DIVERTERS, p["fRadMax"], "none") for n in range(period)]
    tt_on = np.min([s["Tt"] for s in sweep], axis=0)
    det_on = [any(s["detached"][k] for s in sweep) for k in range(N_DIVERTERS)]
    return {"weights": {c: model.error_weights(c) for c in CORRECTIONS}, "phis": list(model.inp.phi_k),
            "offFromZero": from_zero,
            "offFromOneSecond": late, "ttOff": tt_off, "ttOnSeeded": [float(v) for v in tt_on],
            "detachedOff": list(sol_off["detached"]), "detachedOnSeeded": det_on,
            "nUpOutOff": [float(v) for v in sol_off["nUpOut"]], "gammaOff": [float(v) for v in sol_off["Gamma"]],
            "tTMin": p["tTargetMin"], "tFold": model.fold_temperature()}


# ---- version 11 (D-052): the steady detachment scan and its fixtures --------------------------------------------------
def rollover(model: Model, k: int, lo: float = 0.0, hi: float = 0.99) -> float | None:
    """The radiated fraction at which divertor k reaches the fold (steady, every coil off, full correction): fixed-count
    bisection on its detached flag (ROLLOVER_BISECTIONS halvings of [lo, hi]); returns the attached end. None if it is
    detached at lo or attached at hi. The target ion flux peaks there (it rises while attached, falls when detached)."""
    off = (0,) * N_DIVERTERS
    if model.solve(0, off, lo)["detached"][k] or not model.solve(0, off, hi)["detached"][k]:
        return None
    for _ in range(ROLLOVER_BISECTIONS):
        mid = 0.5 * (lo + hi)
        if model.solve(0, off, mid)["detached"][k]:
            hi = mid
        else:
            lo = mid
    return lo


def total_flux(model: Model, r: float) -> float:
    """The total target particle flux (s^-1), steady, every coil off, f = r: sum_k Gamma_t,k sin(alpha) A_wet w_k / b_k,
    the ion flux on the target (Gamma_t along B times sin alpha) integrated over each footprint (A_wet w_k / b_k, the
    area over which the strip deposits the divertor's power)."""
    p = model.inp.params
    s = model.solve(0, (0,) * N_DIVERTERS, r)
    total = 0.0
    for k in range(N_DIVERTERS):
        total = total + float(s["Gamma"][k]) * math.sin(p["incidence"]) * p["wettedArea"] * float(s["w"][k]) / float(s["b"][k])
    return total


def total_flux_peak(model: Model, lo: float = 0.0, hi: float = 0.99) -> float:
    """The f at which the total target particle flux peaks: the largest value on a grid of step TOTAL_FLUX_GRID over
    [lo, hi], then TOTAL_FLUX_REFINE golden-section steps inside its two neighbours (fixed counts, deterministic)."""
    n = int(round((hi - lo) / TOTAL_FLUX_GRID))
    grid = [lo + i * TOTAL_FLUX_GRID for i in range(n + 1)]
    vals = [total_flux(model, r) for r in grid]
    i = max(range(len(vals)), key=lambda j: vals[j])
    a, b = grid[max(i - 1, 0)], grid[min(i + 1, n)]
    inv = (math.sqrt(5) - 1) / 2
    c, d = b - inv * (b - a), a + inv * (b - a)
    fc, fd = total_flux(model, c), total_flux(model, d)
    for _ in range(TOTAL_FLUX_REFINE):
        if fc >= fd:
            b, d, fd = d, c, fc
            c = b - inv * (b - a)
            fc = total_flux(model, c)
        else:
            a, c, fc = c, d, fd
            d = a + inv * (b - a)
            fd = total_flux(model, d)
    return 0.5 * (a + b)


def total_radiated(model: Model, r: float) -> float:
    """The total radiated fraction at f = r, steady, every coil off: f + (1 - f)(1 - p_bar), p_bar the power-weighted
    plate fraction; the second term is the hydrogen ionisation and excitation loss Gamma_t (E_ion - E_rec) that the
    model's f excludes and a bolometric f_rad includes."""
    s = model.solve(0, (0,) * N_DIVERTERS, r)
    shares = model.power_shares((0,) * N_DIVERTERS, r)
    p_bar = float((shares * s["plateFraction"]).sum() / shares.sum())
    return r + (1 - r) * (1 - p_bar)


def attached_reference(model: Model) -> bool:
    """Version 12 (D-053): the detachment fixtures need an attached reference; there is none when every divertor is
    already detached at f = 0 (steady, every coil off, full correction)."""
    return not all(model.solve(0, (0,) * N_DIVERTERS, 0.0)["detached"])


def detachment_scan(model: Model) -> dict:
    """Steady coils-off scan (f = r directly, beyond the seeding clamp; full correction; t = 0, where every coil off
    makes the time irrelevant): the hottest divertor's T_t, Gamma_t, plate load and detached flag at each r of
    DETACHMENT_SCAN, every divertor's fold, the peak of the total target particle flux, the total radiated fractions,
    and the quantities the fixtures compare. Version 12: with no attached reference (attached_reference) the onset,
    the total-flux peak, the hottest divertor's drop and every compared quantity are None; nothing is formed between
    two detached states."""
    p = model.inp.params
    off = (0,) * N_DIVERTERS
    hot = int(np.argmax(model.solve(0, off, p["fRad"])["q_t"]))

    def at(r: float) -> dict:
        s = model.solve(0, off, r)
        return {"r": r, "Tt": float(s["Tt"][hot]), "Tu": float(s["Tu"][hot]), "gamma": float(s["Gamma"][hot]),
                "qPlate": float(s["q_plate"][hot]), "qConducted": float(s["q_t"][hot]),
                "detached": bool(s["detached"][hot]), "nUpOut": float(s["nUpOut"][hot]),
                "nDetached": int(sum(s["detached"])), "totalFlux": total_flux(model, r),
                "totalRadiated": total_radiated(model, r)}

    rows = [at(r) for r in DETACHMENT_SCAN]
    roll = [rollover(model, k) for k in range(N_DIVERTERS)]
    folds = [r for r in roll if r is not None]
    onset = min(folds) if folds else None
    a35, a85, a90 = at(0.35), at(0.85), at(0.90)
    points = {"0.35": a35, "0.85": a85, "0.9": a90}
    if not attached_reference(model):
        return {"hottest": hot, "rows": rows, "rollover": roll, "onset": onset, "attachedReference": False,
                "totalPeak": None, "points": points, "hotPeakDrop": None,
                "computed": {fid: None for fid, *_ in DETACHMENT_FIXTURES}}
    peak_r = total_flux_peak(model)
    peak = at(peak_r)
    points["peak"] = peak
    return {"hottest": hot, "rows": rows, "rollover": roll, "onset": onset, "attachedReference": True,
            "totalPeak": peak, "points": points,
            "hotPeakDrop": None if roll[hot] is None else at(roll[hot])["gamma"] / a90["gamma"],
            "computed": {"rollover-frad": peak_r,
                         "peak-heat-flux-reduction-085": a35["qPlate"] / a85["qPlate"],
                         "ion-flux-ratio-085": a85["gamma"] / a35["gamma"],
                         "ion-flux-drop-peak-to-09": peak["totalFlux"] / a90["totalFlux"]}}


def anchor_state(model: Model) -> dict:
    """Version 12 (D-053): the model at the anchor discharge's divertor power P_div = ANCHOR_PDIV (P_heat = P_div/(1 -
    fRad)), steady, every coil off, full correction, f = fRad: "attached" if every divertor is attached, else
    "detached", with the per-divertor flags and target temperatures."""
    p = model.inp.params
    pheat = ANCHOR_PDIV / (1 - p["fRad"])
    s = Model(model.inp.with_params(Pheat=pheat)).solve(0, (0,) * N_DIVERTERS, p["fRad"])
    return {"Pheat": pheat, "detached": list(s["detached"]), "Tt": [float(v) for v in s["Tt"]],
            "state": "detached" if any(s["detached"]) else "attached"}


def detachment_fixtures(model: Model, scan: dict | None = None) -> list[dict]:
    """The W7-X detachment claims (claimed, as the papers state them) against the steady scan (computed), each with
    its status (version 12: "notComputable", computed and matches None and a reason, when there is no attached
    reference), then the anchor discharge's state (comparison "state"). Nothing is tuned to them."""
    scan = scan or detachment_scan(model)
    out = []
    for fid, description, claimed, claimed_max, comparison, decimals, src in DETACHMENT_FIXTURES:
        rec = {"id": fid, "description": description, "claimed": claimed, "comparison": comparison,
               "printedDecimals": decimals, "sourceKey": src}
        if scan["attachedReference"]:
            computed = scan["computed"][fid]
            rec.update(status="computed", computed=computed,
                       matches=fixture_matches(computed, claimed, claimed_max, comparison, decimals))
        else:
            rec.update(status="notComputable", computed=None, matches=None, reason=no_attached_reference(model.inp.params))
        if claimed_max is not None:
            rec["claimedMax"] = claimed_max
        out.append(rec)
    a = {k: v for k, v in ANCHOR_FIXTURE.items() if k != "reason"}
    state = anchor_state(model)["state"]
    matches = fixture_matches(state, a["claimed"], None, a["comparison"], a["printedDecimals"])
    # the reason explains the mismatch, so it is given only when there is one
    out.append({**a, "status": "computed", "computed": state, "matches": matches,
                **({} if matches else {"reason": ANCHOR_FIXTURE["reason"]})})
    return out
