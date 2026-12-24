"""Artifact ``heatfield.json`` (contract ``heatfield.schema.json``): Heat & field (task 10, D-027).

Real data (provenance kind ``derived``): VMEC surfaces, LCFS field lines. Model output (kind ``model``): the illustrative
edge heat model of tasks/10-heat-field/MODEL.md, its parameters and golden checkpoints. The model is run on its inputs
exactly as this artifact writes them (7 significant figures, ``common.io.normalize``), so the renderer's port starts from
identical numbers.
"""
from __future__ import annotations

import math

from ... import __version__
from ...common import io, paths
from ...common.provenance import STELLA_COMMIT, provenance, source
from ..geometry.artifact import WOUT_URL
from ..geometry.vmec import VmecEquilibrium
from . import event, grids, model

ARTIFACT_ID = "heatfield"
SCHEMA = "heatfield.schema.json"

RUNTIME = "not recorded (artifact is byte-deterministic; no wall-clock values are stored)"
MODEL_SPEC = "tasks/10-heat-field/MODEL.md"

MODEL_VERSION = 14
MODEL_NAME = ("Two-point scrape-off layer with an ionisation-cost target closure and conducting CFC tiles, energy "
              "conserved, and W7-X's predicted toroidal-current shift of the strike line towards the pumping gap with "
              f"the control coils to move it back (MODEL.md version {MODEL_VERSION})")
SUMMARY = (
    "Edge heat model on the last closed flux surface (LCFS) of the real W7-X VMEC equilibrium. A fixed heating power "
    "(7 MW, 30 % radiated with no seeding) crosses the LCFS and leaves through four schematic divertors: each takes the power of its "
    "toroidal sector, compressed by |B| at its strike line, onto its wetted target area, so the power conducted to the "
    "targets is exactly the heating power less the radiated part. The two-point model (Spitzer parallel conduction along "
    "the field lines, pressure balance) closed at the target by a power balance that includes the cost of ionising the "
    "recycled neutrals (version 11) gives each divertor's upstream and target temperature; when the power is too low "
    "for that balance (target temperature at E_ion/γ ≈ 4.3 eV) the divertor is detached: the closure holds the target "
    "temperature there and the ion flux and the plate load fall (the upstream density becomes the output). The plates "
    "receive the sheath heat plus the energy of surface recombination; the rest of the ionisation cost stays in the "
    "divertor volume. The LCFS sits at the upstream temperature while the plates show the target temperature. The core "
    "temperature follows from the ISS04 energy confinement time at the heating power. Control coils perturb |B| and "
    "sweep each strike "
    "line, spreading the load over the tile strip. Impurity seeding raises the radiated fraction towards a target, at "
    "most 60 % (where every divertor is detached in this reduced closure), with the ~200 ms rise of W7-X's "
    "radiated-power feedback. The intrinsic error field of W7-X (n = 1 and n = 2) shares the power unevenly between the divertors; "
    "by default it is fully corrected (trim coils and an n = 2 control-coil pattern, as on W7-X), and switching the "
    "correction off moves power from one divertor to another through the plasma edge (never plate to plate). "
    "Each tile is 6 mm of CFC armour that conducts the heat through its "
    "thickness, with temperature-dependent conductivity and heat capacity, into a water-cooled copper heat sink. The "
    "heating, transport, sheath and tile-material inputs are W7-X orders of magnitude; the strip width is illustrative; the "
    "illustrative AC coil sweep (±1.5 cm at 5 Hz) is NOT the amplitude of W7-X's AC sweep experiment (14 cm peak to "
    "peak at ±600 A on the vertical target, D-056) and is not the protection; its field is an estimate. The wetted area is the one W7-X "
    "measured (version 12: machine-wide 1.5 m²), so at the 7 MW operating point every divertor is detached in this "
    "reduced closure (where W7-X stays attached: a stated mismatch) and no tile nears the 1200 °C limit; the tiles reach "
    "it only near W7-X's full heating power. Version 14 (D-056) adds W7-X's own field-driven strike-line shift, a "
    "PREDICTED scenario never measured as an event: the net toroidal (bootstrap) current grows to 43 kA on a 40 s L/R "
    "time (Geiger et al. 2010, 7 MW) and moves the strike line towards the pumping gap, onto the end tile, whose top "
    "surface is rated 5 MW/m² (Boscary et al., §3; D-057 corrected D-056's 2 MW/m², the rating of the side facing the "
    "gap). At the model's plate load no zone is over its rating: the "
    "sources predict an end-tile overload in this phase that the model does not reproduce (a displayed mismatch); "
    "along the target element the footprint is a 10 cm-wide Gaussian carrying the divertor's plate "
    "power, and a forecasting loop drives a negative DC control-coil current (at most 2.5 kA) that moves the strike line "
    "away from the gap (on the vertical target (Śleczka 2018); assumed for the horizontal target), just enough to keep every zone within 0.9 of its rating, "
    "with seeding as the backup. Pass/fail "
    "there is heat flux against rating, not temperature. Not fitted, not a simulation of W7-X, and every number it "
    "gives is labelled model."
)
EQUATIONS = [
    {"id": "power",
     "text": "P_k = P_heat·(1 − f_rad)·u_k·e_k·f_k·Σ_m u_m / Σ_m u_m·e_m·f_m,  u_k = mean(s_k),  f_k = 1 − η·c_k,  "
             "s_k(φ) = G_k / Σ_m G_m,  G_k = g(φ − φ_k, π/N_div)",
     "meaning": "Governing equation (used to predict how the heat moves): energy conservation. The heating power that "
                "is not radiated (f_rad is the radiated fraction of the state, see the radiation lag) leaves through the divertors, each taking the share "
                "of its toroidal sector; a coil that "
                "is on would lower its divertor's weight by 1 − η, renormalised so the total never changes; η is 0 "
                "because the coils sweep with zero-mean AC, which moves no power between divertors on average; e_k is "
                "the error-field weight (below), 1 with full correction; the two-point "
                "model below turns each share into the target load and the edge temperatures."},
    {"id": "error-field",
     "text": "e_k = max(0, 1 + Σ_(n=1,2) κ_n·(β_n/10⁻⁴)·cos(n·(φ_k + δ) − ψ_n)),  β_n = b_n,int·(1 − x_n)",
     "meaning": "Error field and its correction (version 10, D-051): the intrinsic n = 1 and n = 2 error field of W7-X "
                "(|b11| ≈ |b22| ≈ 0.5·10⁻⁴) makes the divertors take unequal power, P ∝ a0 + A1·cos(φ − φ1) + "
                "A2·cos(2φ − φ2) (Gao et al., Nucl. Fusion 66 (2026) 076015). The correction setting x_n of the "
                "schedule entry cancels mode n: full (trim coils 109 A and the n = 2 control-coil pattern 480 A, "
                "x_1 = x_2 = 1, e ≡ 1), trim (x_1 = 1, x_2 = 0) or none (x_1 = x_2 = 0). Heat never passes plate to "
                "plate: the field moves where the edge plasma deposits it, and the renormalisation keeps the total."},
    {"id": "target-load",
     "text": "q_t,k = P_k·b_k/(A_wet·w_k),  Q_k(θ) = q_plate,k·g(θ − θ_s,k(t), σ_θ·w_k/b_k),  b_k = B_k/B_0,  "
             "w_k = (T_u,k/T_λ)^e_λ  (e_λ = −5/4)",
     "meaning": "Peak conducted heat flux on target k (MW/m²): its power on the wetted area, compressed with |B| at the "
                "strike line (a flux tube's cross-section shrinks as 1/B); the plate load q_plate,k (version 11: the "
                "conducted load less the ionisation cost that stays in the volume, see detachment) is spread along the "
                "tile strip around the strike line, narrowed as 1/B, so the strip deposits exactly the divertor's plate "
                "power. The footprint width follows the edge (version 8): "
                "λ_q = (χ_⊥τ_∥)^½ with the conduction-limited drain time τ_∥ ∝ L_c²n/(κ_0T_u^(5/2)), so a hotter edge gives a "
                "narrower footprint and a higher peak (a modelling choice: measured widths depend mainly on the poloidal field); solved together with the "
                "two-point model (they depend on each "
                "other)."},
    {"id": "two-point",
     "text": "q_∥ = q_t/sin α,  T_u^ν = T_t^ν + ν·q_∥·L_c/κ_0  (ν = 7/2),  q_∥ = Γ_t·e·(γ·T_t + E_ion),  "
             "Γ_t = n_t·c_s(T_t),  2·n_t·T_t = n_u·T_u",
     "meaning": "The two-point model of the scrape-off layer (version 11, D-052): Spitzer conduction along the connection "
                "length L_c sets the upstream temperature T_u; at the target the conducted heat flux pays the sheath "
                "(γ·T_t per ion) and the ionisation cost E_ion of each recycled atom (Krasheninnikov & Kukushkin, J. "
                "Plasma Phys. 2017, eq. 4.7; Feng et al., Nucl. Fusion 2021, eq. 1); pressure is balanced along the "
                "field line (c_s = √(2eT_t/m_i), no momentum loss). The attached solution is the hot root of "
                "γ·T_t − R·√T_t + E_ion = 0."},
    {"id": "detachment",
     "text": "T_t = T* = E_ion/γ,  Γ_t = q_∥/(2·e·E_ion),  n_u,out = 2·n_t·T*/T_u  when R² < 4·γ·E_ion;  "
             "q_plate = q_t·(γ·T_t + E_rec)/(γ·T_t + E_ion)",
     "meaning": "Below the power at which the attached root would fall under T* (≈ 4.3 eV) the balance has no solution "
                "at fixed upstream density: the reduced closure holds T_t at T* and lets the upstream density be the "
                "output, so the ion flux rolls over and falls with the conducted power (continuous with the attached "
                "branch). The plate receives the sheath heat and the surface recombination energy E_rec (13.6 eV); "
                "E_ion − E_rec per ion stays in the divertor volume. W7-X measured the separatrix density roughly "
                "constant with the temperature falling (Schmitz et al. 2021): the closure's density drop is a stated "
                "mismatch, and T_t below T* is not computed."},
    {"id": "lcfs-map",
     "text": "T_LCFS(θ, φ) = T_u(φ) = Σ_k s_k(φ)·T_u,k",
     "meaning": "The LCFS sits at the upstream temperature of its toroidal sector. The island divertor's targets lie "
                "outside the LCFS, so the two-point drop to the target temperature T_t happens in the scrape-off layer "
                "and is shown on the diverter plates, not on this surface."},
    {"id": "field",
     "text": "B = B_VMEC·(1 + ε Σ_k a_k(t) h_k(θ, φ)),  a_k(t) = c_k cos(2πft),  h_k = g(φ − φ_k, σ_cφ)·g(θ − θ_d, σ_cθ)",
     "meaning": "|B| of the VMEC equilibrium with the perturbation of control coil k at diverter k, ε estimated from the coil current "
                "(c_k = 1 while its toggle is on); h_k is the coil's envelope."},
    {"id": "strike-line",
     "text": "θ_s,k(t) = θ_d + A_s·a_k(t)",
     "meaning": "A coil that is on sweeps its diverter's strike line up and down the target at frequency f, spreading "
                "the load (strike-point sweeping)."},
    {"id": "core",
     "text": "τ_E = C·a^α_a·R^α_R·P_heat^α_P·(n̄/n_unit)^α_n·B_0^α_B·ι_2/3^α_ι,  τ_E·P_heat = 3·n̄·⟨T⟩·V,  "
             "T_0 = T_e + 3(⟨T⟩ − T_e)",
     "meaning": "Core temperature from energy confinement: the ISS04 stellarator scaling gives the energy confinement "
                "time, the stored energy is the heating power times it, and with a flat density the volume-mean "
                "temperature ⟨T⟩ follows (V = 2π²Ra²); the profile T_e + (T_0 − T_e)(1 − ρ²)² gives the axis "
                "temperature T_0 (cross-sections; T_e the mean upstream temperature, with no seeding). g(x, σ) = exp(−x²/(2σ²))."},
    {"id": "tiles",
     "text": "ρ·c(T)·∂T/∂t = ∂/∂z(k(T)·∂T/∂z), −k ∂T/∂z = Q·MW at z = 0, −k ∂T/∂z = (T − T_cool)/R_sink at z = d",
     "meaning": "Heat conduction through the CFC tile of diverter k (depth z, every θ cell of its strip): the load "
                "enters the surface, the water-cooled heat sink takes it away at the back; k(T) falls and c(T) rises "
                "with temperature as for NB31 CFC. The surface temperature is compared with the tile limit T_lim."},
    {"id": "radiation",
     "text": "f_(n+1) = f_n + (r_n − f_n)·(1 − exp(−Δt/τ_rad)),  r_n = min(max(seeding, f_rad,0), f_rad,max),  "
             "f_0 = f_rad,0",
     "meaning": "Radiative edge actuator (version 9, D-047): impurity seeding raises the radiated fraction f_rad "
                "towards its target r, which lies between the intrinsic fraction f_rad,0 (no seeding) and the "
                "ceiling f_rad,max, as a first-order lag whose 10–90 % rise 2.2·τ_rad = 200 ms is W7-X's closed-loop "
                "radiated-power feedback. Less power reaches the targets, the edge cools and the footprint widens; past "
                "the fold of the target closure the divertor detaches (version 11). The stored-energy cost of seeding "
                "is not modelled."},
    {"id": "toroidal-current",
     "text": "I_tor(t) = I_∞·(1 − exp(−t/τ)),  t_0 = −τ·ln(1 − I_0/I_∞)",
     "meaning": "Version 14 (D-056), a predicted scenario: the net toroidal (bootstrap) current of W7-X's standard "
                "configuration at 7 MW grows to I_∞ = 43 kA on the L/R time τ = 40 s (Geiger et al., IAEA FEC 2010). "
                "The event window starts at I_0 = 22 kA (t_0 ≈ 28.7 s); below it the configuration is limited and not "
                "modelled."},
    {"id": "strike-position",
     "text": "s_k(t) = s_43 − k_I·(I_∞ − I_tor(t)) − k_cc·I_cc,k(t)",
     "meaning": "Strike-line centre of divertor k as the distance s from the pumping gap along the target element "
                "(linear, an estimate): 5 cm at 43 kA, 0.27 cm closer to the gap per kA below it (Lore et al. 2019), and "
                "11.7 cm away from the gap per kA of negative DC control-coil current (on the vertical target (Śleczka 2018); assumed for the horizontal "
                "target)."},
    {"id": "target-footprint",
     "text": "q_k(s) = q_plate,k·exp(−(s − s_k)²/(2σ_s²)),  σ_s = λ_int/√(2π),  q_zone = q_plate,k·exp(−d²/(2σ_s²)),  "
             "f_gap = Φ(−s_k/σ_s)",
     "meaning": "The footprint along the target is a Gaussian of integral width λ_int = 10 cm (Gao et al. 2023) whose "
                "peak is the version-12 plate load; over the toroidal wetted length L_wet,k = A_wet·w_k/(b_k·λ_int) it "
                "carries exactly the divertor's plate power. Each zone (end tile, top-end tile, main area; 5, 5 and 10 "
                "MW/m², Boscary et al.; D-057) takes the Gaussian at its nearest point (d the distance from s_k to the zone); "
                "the fraction at s < 0 enters the pumping gap."},
    {"id": "control-loop",
     "text": "I_cc,k ← I_cc,k + clip(I*_k − I_cc,k, ±İ_cc·Δt_ev),  I*_k = max{I ∈ [−I_cc,max, 0]: q_zone(s_k(t'; I)) ≤ "
             "m·q_r,zone for every zone and every t' ∈ [t, t + H]}",
     "meaning": "The control loop (version 14): it forecasts the zone loads along I_tor(t) over the horizon H and "
                "commands the least negative coil current that keeps every zone within the margin m of its rating, "
                "ramped at İ_cc and capped at 2.5 kA; it releases when the forecast clears. If no current does so at "
                "every forecast time it keeps the present time safe; if even the cap cannot, seeding is the backup."},
]


def discretization(stability: float) -> str:
    return (
        "LCFS grid of `grid` (nTheta θ × nPhi φ; every index periodic, i mod nTheta and j mod nPhi; cell c = j·nTheta + i), "
        "θ_i = 2πi/nTheta, φ_j = 2πj/nPhi, dθ = 2π/nTheta, dφ = 2π/nPhi. Inputs exactly as written in this artifact: "
        "B_s = surfaces[last].B (LCFS |B|, T), φ_k = diverters.items[k].phi, θ_d = diverters.thetaCentre, every parameter "
        "= model.parameters[name].value. wrap(x) = x − 2π·floor(x/(2π) + 0.5); g(x, σ) = exp(−x²/(2σ²)). t_n = n·Δt with n "
        "counted from the initial condition; the coils c_k of step n are those of the coil-schedule entry with the "
        "largest fromStep ≤ n, and the seeding target r_n = min(max(s, f_rad,0), f_rad,max) with s that same entry's "
        "seeding (f_rad,0 = fRad if the entry has none; not inherited from an earlier entry), f_rad,max = fRadMax. The "
        "radiated fraction is a state, f_n, f_0 = fRad. The edge is quasi-steady (its time scales, microseconds, are far "
        "below Δt): at t_n, for coils c and radiated fraction f: (1) a_k = c_k·cos(2πf·t_n); (2) h_k[c] = g(wrap(φ_j − φ_k), σ_cφ)·g(wrap(θ_i − θ_d), σ_cθ); "
        "(3) B[c] = B_s[c]·(1 + ε·Σ_k a_k·h_k[c]); (4) θ_s,k = θ_d + A_s·a_k; "

        "(6a) error-field weights (version 10) with the correction setting of the same schedule entry "
        "(errorFieldCorrection; full if the entry has none, not inherited from an earlier entry): (x_1, x_2) = (1, 1) "
        "for full, (1, 0) for trim, (0, 0) for none, β_n = b_n·(1 − x_n) (b_1 = errorFieldB1, b_2 = errorFieldB2), "
        "t_n = κ_n·(β_n/10⁻⁴)·cos(n·(φ_k + δ) − ψ_n) (κ_n = shareKappa_n, ψ_n = errorFieldPhase_n, δ = unitPhaseOffset), "
        "e_k = max(0, (1 + t_1) + t_2) (exactly 1 with full); "
        "(6) s_k[j] = G_k[j]/Σ_m G_m[j], G_k[j] = g(wrap(φ_j − φ_k), π/N_div), u_k = mean_c s_k, f_k = 1 − η·c_k, "
        "P_k = P_heat·(1 − f)·u_k·e_k·f_k·(Σ_m u_m)/(Σ_m u_m·e_m·f_m) (MW, sums in order m = 0…3); "
        "(7) j_k = round(φ_k/dφ) mod nPhi, x = θ_s,k/dθ, i₀ = floor(x), w = x − i₀, "
        "B_k = (1 − w)·B[j_k, i₀] + w·B[j_k, i₀+1], b_k = B_k/B_0; (8) q_t,k = P_k·b_k/(A_wet·w_k) (MW/m²); "
        "(8b) w_k = (T_u,k/T_λ)^e_λ (1 with no plasma); (9) Q_k[i] = q_plate,k·g(wrap(θ_i − θ_s,k), σ_θ·w_k/b_k) "
        "(the plate load, below); "
        "(10) q_∥ = q_t,k·MW/sin α (W/m²; no power: q_t = T_u = T_t = 0, w = 1, not detached, Γ_t = n_u,out = 0, "
        "plate fraction 1), X = ν·q_∥·L_c/κ_0, T_u = X^(1/ν) from w_k = 1, then N_2pt times (no tolerance exit): "
        "q_∥ = q_t,k·MW/sin α, R = 2·q_∥/(n_u·keV·T_u·c_0) with c_0 = √(2·keV/(m_i·amu)), D = R·R − 4·γ·E_ion "
        "(E_ion = ionisationCost, products left to right); if D ≥ 0: s = (R + √D)/(2·γ), T_t = s·s (attached); else "
        "T_t = E_ion/γ (detached); T_u = (T_t^ν + X)^(1/ν) (keV), then w_k (8b), q_t,k (8) and X with the new w_k "
        "(8, 8b, 10 solved together); detached_k is the last pass's branch. After the loop, from the final q_t,k, T_u, "
        "T_t: q_∥ = q_t,k·MW/sin α, Γ_t = q_∥/(keV·(γ·T_t + E_ion)), n_t = Γ_t/(c_0·√T_t), n_u,out = 2·n_t·T_t/T_u, "
        "plate fraction p_k = (γ·T_t + E_rec)/(γ·T_t + E_ion) (E_rec = recombinationEnergy), q_plate,k = q_t,k·p_k "
        "(the closure is continuous at D = 0, so a branch that two implementations decide differently there changes T_t "
        "only as √D). One step n → n+1: (11) every strip cell k, i holds N_z tile cells "
        "S[z] (°C, z = 0 at the surface), dz = d/N_z, k(T) = k_ref/(1 + (T − T_ref)/T_k), "
        "c(T) = c_∞ − (c_∞ − c_ref)·exp(−(T − T_ref)/T_c), q = Q_k[i]·MW (W/m²) with Q_k (plate load) at t_n, the coils and correction of step n and f = f_n; "
        "G_z = 2·k_z·k_(z+1)/(dz·(k_z + k_(z+1))), F_z = G_z·(S[z] − S[z+1]), sink = (S[N_z−1] − T_cool)/(dz/(2k_(N_z−1)) + "
        "R_sink); net[0] = q, net[z] −= F_z, net[z+1] += F_z, net[N_z−1] −= sink (in that order); "
        "S[z] ← S[z] + Δt·net[z]/(ρ·c(S[z])·dz), with k and c of the old S; the surface temperature "
        "Tt_k[i] = S[0] + q·dz/(2·k(S[0])) from the new S[0]; (13) after the tiles, the radiated fraction "
        "f_(n+1) = f_n + (r_n − f_n)·(1 − exp(−Δt/τ_rad)) (τ_rad = tauRad); (12) the new state's LCFS temperature at "
        "t_(n+1) with the same coils and correction and f = f_(n+1), "
        "T[c] = T_u[j] = Σ_k s_k[j]·T_u,k (the LCFS at the upstream temperature). The initial state: "
        "every tile cell and surface T_cool, f_0 = fRad, T from (12) at t_0 with every coil off and f_0. "
        "Diagnostics of the state after n steps (golden checkpoints): t = n·Δt; probesT = T at each model.probes [i, j]; "
        "meanT = arithmetic mean of T over all cells; peakTileC[k] = max_i Tt_k[i]; peakHeatFlux[k] = max_i Q_k[i] (plate) "
        "at t_n with the coils and correction of step n and f_n; fRad = f_n; detached[k] = detached_k at t_n with the "
        "coils and correction of step n and f_n. Stability: the only explicit update is the tile conduction, monotone when "
        "Δt·max(2k_ref/dz, k_ref/dz + 1/(dz/(2k_ref) + R_sink))/(ρ·c_ref·dz) ≤ 1 (inner and back cell; k and c at T_ref "
        f"bound every cell above T_ref ≤ T_cool); here {stability:.4f}."
    )


def geometry_details(axis_b_spread: float, axis_b_mean: float) -> str:
    return (
        "No external reference for these grids exists in this repo. They are evaluated with the VMEC reader and "
        "straight-field-line tracer that geometry.json validates against stella's saved rho 0.7 output (stella's radial "
        "interpolation; |B| and iota at rho 0 and rho 1 use its half-grid extrapolation). On the magnetic axis (rho 0) R "
        "and Z do not depend on theta, but |B| does: that extrapolation leaves the m > 0 |B| modes non-zero at s = 0, so "
        f"within one phi plane the axis |B| varies with theta by up to {axis_b_spread:.3f} T "
        f"({100 * axis_b_spread / axis_b_mean:.1f} % of its mean {axis_b_mean:.2f} T); its theta mean on each plane is "
        "the m = 0 part. The diverter positions are schematic (the owner's four), not W7-X data."
    )


def _tiles(values) -> str:
    return ", ".join(f"D{k + 1} {v:.0f} °C" for k, v in enumerate(values))


EFFENBERG = ("Effenberg et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab32c4: \"High radiative power losses "
             "(≥ 80%) were found to reduce the divertor heat loads globally by 2/3\", detachment \"for the price of a "
             "loss of (≥ -15%) in the stored energy\"")
IAEA = ("IAEA Technical Meeting on Divertor Concepts 2025, contribution 37601: W7-X's radiated-power feedback reaches "
        "\"a rise time of less than 200 ms\" with ~10 % overshoot, and stable detachment at f_rad ≈ 85 %")
EFFENBERG_URL = "https://doi.org/10.1088/1741-4326/ab32c4"
GAO26 = ("Y. Gao, S. Bozhenkov, Y. Feng, S. Thiede, M.W. Jakubowski et al., \"Compensation of 1/1 and 2/2 error field in "
         "Wendelstein 7-X via divertor heat load symmetrization\", Nucl. Fusion 66 (2026) 076015, "
         "doi:10.1088/1741-4326/ae738e")
LAZ18 = ("S.A. Lazerson, S. Bozhenkov, B. Israeli, M. Otte, H. Niemann et al., \"Error fields in the Wendelstein 7-X "
         "stellarator\", Plasma Phys. Control. Fusion 60 (2018) 124002, doi:10.1088/1361-6587/aae96b")
GAO26_URL = "https://doi.org/10.1088/1741-4326/ae738e"
LAZ18_URL = "https://doi.org/10.1088/1361-6587/aae96b"
FIXTURE_SOURCE = ("Gao et al., Nucl. Fusion 66 (2026) 076015, doi:10.1088/1741-4326/ae738e: forward field, standard "
                  "configuration, 1.8 MW ECRH; Rstd (eq. 7) = the mean of the upper and lower halves' Rstd, each the "
                  "population standard deviation over the mean of the five units' integrated power; global error bar "
                  "0.03. The model evaluates the upper half only (five units at φ = 72°·m + δ): equivalent while no "
                  "weight clips, but under clipping trim-worst is 0.543 at δ = +15° against 0.566 at δ = −15°")
IAEA_URL = "https://conferences.iaea.org/event/394/contributions/37601"
# version 11 (D-052): the target closure with an ionisation cost, and W7-X's detachment measurements
KK17 = ("S.I. Krasheninnikov & A.S. Kukushkin, \"Physics of ultimate detachment of a tokamak divertor plasma\", J. Plasma "
        "Phys. 83 (2017) 155830501, doi:10.1017/S0022377817000654 (eq. 4.7: the target power balance with the "
        "ionisation cost; E_ion ≈ 30/40 eV; eq. 4.9: the fold at T ≈ E_ion/γ)")
FENG21 = ("Y. Feng, M. Jakubowski, R. König et al., \"Understanding detachment of the W7-X island divertor\", Nucl. Fusion "
          "61 (2021) 086012, doi:10.1088/1741-4326/ac0772 (eq. 1: P_in = γT_tΓ + ε_iΓ + P_in·f_rad; roll-over when T_t "
          "falls below ε_i/γ ≈ 4 eV; particle-flux response from f_rad > 50 % in experiment, maximum at 0.43 in "
          "EMC3-EIRENE, then a fall by 3–5 to f_rad 0.9; momentum loss nearly constant, the upstream pressure drives "
          "the drop)")
SCHMITZ21 = ("O. Schmitz, Y. Feng, M. Jakubowski et al., \"Stable heat and particle flux detachment with efficient particle "
             "exhaust in the island divertor of Wendelstein 7-X\", Nucl. Fusion 61 (2021) 016026, "
             "doi:10.1088/1741-4326/abb51e (peak heat flux > 5 → < 0.5 MW/m², an order of magnitude; ion flux to 30 % "
             "of attached; f_rad > 0.8 detached; separatrix density roughly constant at ~4·10¹⁹ m⁻³ while the edge "
             "temperature falls; no evidence of volume recombination)")
LEONARD18 = ("A.W. Leonard, \"Plasma detachment in divertor tokamaks\", Plasma Phys. Control. Fusion 60 (2018) 044001, "
             "doi:10.1088/1361-6587/aaa7a9 (13.6 + 2.2 eV deposited at the surface per recombining deuterium ion; "
             "pressure loss from T_e,div ≈ 5 eV on C-Mod)")
KK17_URL = "https://doi.org/10.1017/S0022377817000654"
FENG21_URL = "https://doi.org/10.1088/1741-4326/ac0772"
SCHMITZ21_URL = "https://doi.org/10.1088/1741-4326/abb51e"
LEONARD18_URL = "https://doi.org/10.1088/1361-6587/aaa7a9"
JAK20 = ("M. Jakubowski et al., arXiv:2001.02067: the reference discharge #20180814.024 (P_div ≈ 4.5 MW, n_sep "
         "4–6·10¹⁹ m⁻³), attached")
JAK20_URL = "https://arxiv.org/abs/2001.02067"
JAK21_URL = "https://doi.org/10.1088/1741-4326/ac1b68"
JAK21 = ("M. Jakubowski et al., Nucl. Fusion 61 (2021) 106003, doi:10.1088/1741-4326/ac1b68, §2.3 and Table 1: the "
         "wetted area, standard "
         "configuration, \"up to 1.5 m²\" (Niemann et al. 2020: 0.6 m² at P_SOL = 1 MW growing to 1.5 m² at 4 MW)")
DETACHMENT_SOURCES = {"feng": FENG21, "schmitz": SCHMITZ21, "jakubowski": JAK20}
# version 14 (D-056)
LORE19_URL = "https://doi.org/10.1088/1741-4326/ab18d1"
GAO23_URL = "https://doi.org/10.1088/1741-4326/acaf0e"
NAUJOKS26_URL = "https://doi.org/10.1002/ctpp.70122"


def event_record(rep: dict) -> dict:
    """model.event: the version-14 event report with each fixture's source written out (sourceKey -> source)."""
    out = dict(rep)
    out["fixtures"] = [{**{k: v for k, v in f.items() if k != "sourceKey"}, "source": event.EVENT_SOURCES[f["sourceKey"]]}
                       for f in rep["fixtures"]]
    return out


def detachment_fixtures(fixtures: list[dict]) -> list[dict]:
    """model.detachmentFixtures: W7-X's detachment claims as the papers state them (claimed; claimedMax for a range)
    against the steady scan (computed), with the comparison, the printed precision of each claim, its source, and
    (version 12) its status: "notComputable" (computed and matches null, with the reason) when there is no attached
    reference; the anchor discharge's state is compared as a category ("state")."""
    out = []
    for f in fixtures:
        rec = {"id": f["id"], "description": f["description"], "claimed": f["claimed"], "computed": f["computed"],
               "comparison": f["comparison"], "printedDecimals": f["printedDecimals"], "matches": f["matches"],
               "status": f["status"], "source": DETACHMENT_SOURCES[f["sourceKey"]]}
        if "claimedMax" in f:
            rec["claimedMax"] = f["claimedMax"]
        if "reason" in f:
            rec["reason"] = f["reason"]
        out.append(rec)
    return out


def _claim(f: dict) -> str:
    if f["comparison"] == "atLeast":
        return f"≥ {f['claimed']:g}"
    if f["comparison"] == "range":
        return f"{f['claimed']:g}–{f['claimedMax']:g}"
    if f["comparison"] == "state":
        return str(f["claimed"])
    return f"{f['claimed']:g}"


def _fixture_result(f: dict) -> str:
    """claimed against computed as the limitations state it; a not-computable fixture is never shown as a match."""
    if f["status"] == "notComputable":
        return f"{f['id']}: claimed {_claim(f)}, not computable"
    computed = f["computed"] if f["comparison"] == "state" else f"{f['computed']:.{f['printedDecimals'] + 1}f}"
    return (f"{f['id']}: claimed {_claim(f)}, computed {computed}"
            f"{' (matches)' if f['matches'] else ' (does not match)'}")


def detachment_text(scan: dict, dfix: list[dict], params: dict, reg: dict | None = None) -> str:
    """Version 11 (D-052) limitations: the closure, its fold, the stated mismatches, the steady scan and the fixtures;
    version 12 (D-053): with no attached reference the four scan fixtures are not computable and the anchor discharge is
    compared as a state."""
    hot = scan["hottest"]
    rows = {r["r"]: r for r in scan["rows"]}
    first, r85 = rows[0.3], rows[0.85]
    pts = scan["points"]
    fold = 1000 * params["ionisationCost"] / params["sheathGamma"]
    roll = ", ".join(f"D{k + 1} {r:.3f}" if r is not None else f"D{k + 1} none" for k, r in enumerate(scan["rollover"]))
    fx = "; ".join(_fixture_result(f) for f in dfix)
    plate = (params["ionisationCost"] + params["recombinationEnergy"]) / (2 * params["ionisationCost"])
    radiated = ", ".join(f"{v['totalRadiated']:.3f} at f {v['r']:.3f}" if key == "peak" else
                         f"{v['totalRadiated']:.3f} at f {v['r']:g}" for key, v in pts.items())
    closure = (
        "Detachment (version 11, D-052): the conducted heat flux pays the sheath and the ionisation cost of each "
        f"recycled atom, q_∥ = Γ_t·e·(γT_t + E_ion) with E_ion = {1000 * params['ionisationCost']:g} eV (Krasheninnikov & "
        "Kukushkin 2017, eq. 4.7; Feng et al. 2021, eq. 1). With the upstream density fixed this balance folds at "
        f"T* = E_ion/γ = {fold:.2f} eV; past the fold the reduced closure holds T_t = T*, Γ_t = q_∥/(2·e·E_ion), and the "
        "upstream density n_u,out = 2·n_t·T*/T_u becomes the output, continuous with the attached branch (T_t approaches "
        "T* as the square root of the distance to the fold: a kink, no jump). T_t below T* is not computed. The plates "
        f"receive the sheath heat and the surface recombination energy E_rec = {1000 * params['recombinationEnergy']:g} eV "
        f"per ion: a detached plate gets (E_ion + E_rec)/(2·E_ion) = {plate:.3f} of the conducted load. The model's "
        "radiated fraction f excludes that hydrogen ionisation and excitation loss Γ_t·(E_ion − E_rec), which a "
        "bolometric f_rad includes: the total radiated fraction f + (1 − f)(1 − p̄), p̄ the power-weighted plate "
        f"fraction, is {radiated} (steady, every coil off). Stated mismatch: "
        "the closure's upstream drop lands in the density (steady, every coil off, f 0.85: the hottest divertor's "
        f"n_u,out is {r85['nUpOut'] / params['nSep']:.2f} of n_u while its T_u falls only from {1000 * first['Tu']:.0f} "
        f"eV at f 0.3 to {1000 * r85['Tu']:.0f} eV), whereas W7-X measured the separatrix density roughly constant at "
        "~4·10¹⁹ m⁻³ and the edge temperature falling (Schmitz et al. 2021); Feng et al. 2021 attribute the flux drop to "
        "the falling upstream (LCFS) pressure set by cross-field transport, which this 1D closure does not contain. The "
        "footprint widening w ∝ T_u^(−5/4) assumes a fixed density, while the detached closure lowers n_u (λ_q ∝ √n "
        "would narrow the footprint again). Momentum loss to "
        "neutrals is omitted (nearly constant on W7-X, Feng et al.), but in tokamaks it starts below ~5–10 eV, so an "
        f"attached divertor between T* and tTargetMin = {1000 * params['tTargetMin']:g} eV is computed and marked. The "
        "ionisation cost is fixed (it rises as the target cools) and volume recombination is left out (no evidence on "
        "W7-X, Schmitz et al.). ")
    if scan["attachedReference"]:
        body = (
            f"The hottest divertor's peak flux density falls by {scan['hotPeakDrop']:.1f} from its fold to f 0.9 and its "
            "peak heat flux by more than the power, and both rest on that widening; the total particle flux, in which "
            f"the width cancels, follows the power alone ({scan['computed']['ion-flux-drop-peak-to-09']:.1f} from its "
            "peak to f 0.9). Steady scan, every coil off and full correction, f = r beyond the seeding clamp: the "
            f"divertors fold (their ion flux rolls over) at f {roll} (the hottest divertor is D{hot + 1}; the first at "
            f"{scan['onset']:.3f}); the total target particle flux, integrated over the footprints, peaks at "
            f"f {scan['totalPeak']['r']:.3f}. ")
    else:
        above = "" if reg is None or "attachedAbove" not in reg else (
            " With every coil off and full correction every divertor is attached only above P_heat ≈ "
            f"{reg['attachedAbove']['full']:.1f} MW (no correction: ≈ {reg['attachedAbove']['none']:.1f} MW).")
        body = (
            "At the version-12 operating point (D-053: W7-X's measured wetted area) every divertor is already detached "
            "at f = 0: in the steady scan, every coil off and full correction, f = r beyond the seeding clamp, the "
            f"hottest divertor D{hot + 1} sits at T* at every f, with n_u,out {first['nUpOut'] / params['nSep']:.2f} of "
            f"n_u at f 0.3 and {rows[0.9]['nUpOut'] / params['nSep']:.2f} at f 0.9, and no divertor folds within f 0–0.99 "
            f"(rollover {roll}). The four scan fixtures need an attached reference, so they are not computable: "
            f"{model.no_attached_reference(params)}. No ratio between two detached states is formed, and the scan is not moved to "
            "another power to make them computable. The anchor discharge #20180814.024 (P_div ≈ 4.5 MW), attached on "
            "W7-X (Jakubowski et al., arXiv:2001.02067), is detached in the model: a stated mismatch. The likely cause "
            "is the cross-field transport and the long connection length in the islands (Feng et al. 2021), which the "
            "one-dimensional closure misses; no momentum-loss factor was added, because tuning one to the anchor would "
            f"fit a fixture.{above} ")
    return (
        closure + body
        + "Fixtures (claimed as the papers state them: equal at the printed precision, at least, a range, or a state; "
        f"nothing is tuned to them): {fx}. Sources: {KK17}; {FENG21}; {SCHMITZ21}; {LEONARD18}; {JAK20}."
    )


def _ev(values) -> str:
    return ", ".join(f"D{k + 1} {1000 * v:.2f} eV" for k, v in enumerate(values))


def _weights(values) -> str:
    return ", ".join(f"D{k + 1} {v:.3f}" for k, v in enumerate(values))


def share_fixtures(params: dict) -> list[dict]:
    """model.shareFixtures: GAO26's Rstd (claimed) against the model's five-unit Rstd (computed), with the source."""
    return [{"id": f["id"], "description": f["description"], "claimed": f["claimed"], "computed": f["computed"],
             "matches": f["matches"], "source": FIXTURE_SOURCE} for f in model.share_fixtures(params)]


def four_divertor_peak(weights: list[float], phis: list[float], params: dict) -> str:
    """Which of the four schematic divertors takes the most power with no correction, against the one nearest the
    n = 1 power peak (phi = psi_1 - delta)."""
    hot = max(range(len(weights)), key=lambda k: weights[k])
    peak = params["errorFieldPhase1"] - params["unitPhaseOffset"]
    near = min(range(len(weights)), key=lambda k: abs(math.remainder(phis[k] - peak, model.TWO_PI)))
    if hot == near:
        return f"On the four schematic divertors D{hot + 1}, the one nearest the n = 1 peak, takes the most power. "
    return (f"On the four schematic divertors the n = 2 term puts the most power on D{hot + 1}, not on D{near + 1}, "
            "the divertor nearest the n = 1 peak. ")


def error_field_text(unc: dict, fixtures: list[dict], params: dict) -> str:
    """Version 10 (D-051) limitations: sources, assumptions, fixtures and, with version 11, which divertors detach with
    no correction."""
    t_min = 1000 * unc["tTMin"]
    tt_off, tt_on = unc["ttOff"], unc["ttOnSeeded"]
    det_off = [f"D{k + 1}" for k, v in enumerate(unc["detachedOff"]) if v]
    det_on = [f"D{k + 1}" for k, v in enumerate(unc["detachedOnSeeded"]) if v]
    band_off = [f"D{k + 1}" for k, v in enumerate(tt_off) if v < unc["tTMin"] and not unc["detachedOff"][k]]
    band_on = [f"D{k + 1}" for k, v in enumerate(tt_on) if v < unc["tTMin"] and not unc["detachedOnSeeded"][k]]
    n_up = ", ".join(f"D{k + 1} {v / 1e19:.2f}·10¹⁹ m⁻³" for k, v in enumerate(unc["nUpOutOff"]) if unc["detachedOff"][k])
    w5 = model.error_field_weights(params, [model.TWO_PI * m / model.FIVE_UNITS for m in range(model.FIVE_UNITS)],
                                   model.residual_field(params, "none"))
    fx = "; ".join(f"{f['id']}: claimed {f['claimed']:g}, computed {f['computed']:.2g}"
                   f"{'' if f['matches'] else ' (does not match)'}" for f in fixtures)
    validity = (f"detached (version 11: the closure holds T_t at T* = {1000 * unc['tFold']:.2f} eV and lets the upstream "
                f"density fall) are {', '.join(det_off) or 'no divertor'} with every coil off"
                f"{f' (upstream density {n_up})' if n_up else ''} and {', '.join(det_on) or 'no divertor'} at some "
                "point of the sweep with seeding; ")
    if band_off or band_on:
        band = band_off + [d for d in band_on if d not in band_off]
        validity += (f"{', '.join(band)} {'is' if len(band) == 1 else 'are'} attached but below {t_min:g} eV, where the momentum and "
                     "volume losses the closure omits matter (computed and marked). ")
    else:
        validity += f"no attached divertor falls below {t_min:g} eV, where the omitted momentum losses would matter. "
    if all(unc["detachedOff"]) and all(unc["detachedOnSeeded"]):  # no attached divertor: say only what holds
        validity = validity.replace(f"no attached divertor falls below {t_min:g} eV, where the omitted momentum losses "
                                    "would matter. ", "")
    if all(unc["detachedOff"]):
        validity += (f"with no correction every divertor is on the reduced detached closure, which holds T_t at T* = "
                     f"{1000 * unc['tFold']:.2f} eV by design (below {t_min:g} eV; \"outside the attached model\" marks "
                     "only an attached divertor below it). ")
    return (
        "Error field and its correction (version 10, D-051): the intrinsic n = 1 and n = 2 error field of W7-X "
        "(|b11| ≈ |b22| ≈ 0.5·10⁻⁴) shares the power unevenly between the divertors, and the correction (trim coils at "
        "109 A for n = 1 and an n = 2 control-coil pattern at 480 A, Gao et al. 2026's optimum) evens it out. Heat moves "
        "between divertors through the plasma edge, never plate to plate; the AC coil sweep keeps η = 0 and moves no "
        "average power. By default every schedule entry is fully corrected (e ≡ 1: the power split of version 9). The modulation per 10⁻⁴ of field (κ_1 "
        "0.72, κ_2 0.70) comes from one EMC3-Lite example (800 kW, "
        "χ⊥ = 1 m²/s) and is taken as linear, valid only up to |b| ≈ 10⁻⁴; the n = 1 phase assumes the power pattern "
        "turns with the field phase. Conditional on δ = +15° (with −15° the n = 1 term alone peaks at module 3) and on "
        "the illustrative ψ_2, at Gao et al.'s worst trim phase the model's upper ring gives 1u 1.06, 2u 1.62, 3u 1.33, "
        "4u 1.04, 5u 0.00 of the mean: it agrees that 2u is hottest (measured 2018 and 2026: heat \"concentrated on … "
        "2u and 4l\"), but Gao et al. measured 4u among the units that \"receive significantly less heat\" (the model "
        "has it near the mean), and the model's coldest unit 5u (clipped at 0) is not among those listed low; "
        "the n = 2 phase ψ_2 is illustrative; the unit offset δ = 15° is an inference. Gao et al. measured at 1.8 MW "
        "and low density: the same relative asymmetry at this scenario's power is an assumption, and Gao et al. note "
        "that a higher χ⊥ reduces it. Five targets stand for one half (upper) of W7-X's ten units; the upper/lower "
        "drift asymmetry is not modelled (no integrated ratio in the sources). The correction is a per-discharge DC "
        "setting in the experiments (one setting per shot in Gao et al.'s tables); the view lets it be changed live "
        "for illustration, and it is not part of the fast control loop. Fixtures (Rstd of the five units' power, "
        f"computed from the model's five unit weights at φ = 72°·m, 2 significant figures): {fx}. κ is not tuned to "
        "hit them (Gao et al.'s own EMC3-Lite runs are \"qualitatively consistent\" with the experiment, \"although "
        "the asymmetry level is rather reduced\", consistent with computed below claimed): the worst-phase case (b11 "
        "about doubled, taken as 10⁻⁴) is at the edge of the linear range, where one unit's "
        "weight clips at 0; the model has no residual field after full correction, so it gives 0 where W7-X "
        "measured 0.067. No forward-field measurement without correction exists (Gao et al.'s reference discharge "
        "was lost), so the uncorrected setting has no fixture. "
        f"With no correction the weights of the four divertors are {_weights(unc['weights']['none'])} (trim only: "
        f"{_weights(unc['weights']['trim'])}); on the five-unit ring the coldest unit gets {min(w5):.2f} of the mean. "
        f"{four_divertor_peak(unc['weights']['none'], unc['phis'], params)}"
        f"Every coil off with no correction from 0 s the peak tile temperatures at {model.REGIME_STEP * params['dt']:g} s "
        f"are {_tiles(unc['offFromZero'])} (from 1 s, golden uncorrected-at-1s: {_tiles(unc['offFromOneSecond'])}). "
        f"With no correction the target temperature is {_ev(tt_off)} with every coil "
        f"off and no seeding, and {_ev(tt_on)} at the coldest point of the sweep with every coil on and the seeding "
        f"target at fRadMax; {validity}"
        f"Sources: {GAO26}; {LAZ18}."
    )


def _mw(value: float | None) -> str:
    return "not reached in the scanned range" if value is None else f"≈ {value:.1f} MW"


def overload_text(reg: dict, params: dict) -> str:
    """Version 12 (D-053): where the tiles would reach the limit, from the build's power envelope (reported)."""
    if "powerAtLimit" not in reg:
        return ""
    hot, pal, cap = reg["hottestAtLimitStep"], reg["powerAtLimit"], reg["heatingCapabilityMW"]
    step_s = model.LIMIT_STEP * params["dt"]
    def at(c: str) -> str:
        return " and ".join(f"{v:.0f} °C at {float(ph):g} MW" for ph, v in hot[c].items())

    return (
        f"Overload (reported, not required): the hottest coils-off tile after {step_s:g} s is {at('full')} with full "
        f"correction and {at('none')} with none; it reaches the {reg['limit']:g} °C limit at "
        f"P_heat {_mw(pal['full'])} with full correction and {_mw(pal['none'])} with none (fixed bisection, "
        f"{model.POWER_BISECTIONS} halvings of {model.POWER_RANGE[0]:g}–{model.POWER_RANGE[1]:g} MW, every other "
        f"parameter as written). W7-X's heating capability: {model.HEATING_CAPABILITY}. So in this model the tiles reach "
        f"the limit only near W7-X's full heating power (about {cap:g} MW), and with full correction only above it; "
        "this is a statement at that rounding, not a pass/fail (the uncorrected value is "
        f"{_mw(pal['none']).removeprefix('≈ ')} against a capability of about {cap:g}–16.3 MW, and "
        f"NBI's hydrogen pulses last about 5 s against the {step_s:g} s evaluated here). Real W7-X overloads come from local "
        "hot spots and leading edges, which are not modelled, and from strike-line shifts by the toroidal current, "
        "which version 14 models in the target coordinate (model.event). ")


def limitations(reg: dict, params: dict, unc: dict | None = None, fixtures: list[dict] | None = None,
                scan: dict | None = None, dfix: list[dict] | None = None) -> str:
    limit = reg["limit"]
    above = [f"D{k + 1}" for k, v in enumerate(reg["off"]) if v > limit]
    off_state = ("all below" if not above else f"{', '.join(above)} above")
    detached_off = [f"D{k + 1}" for k, v in enumerate(reg["offDetached"]) if v]
    t_min = params["tTargetMin"]
    t_star = 1000 * params["ionisationCost"] / params["sheathGamma"]
    # "outside the attached model" marks an attached divertor below tTargetMin; a detached divertor is on the reduced
    # detached closure, which holds T_t at T* by design
    outside = [f"D{k + 1}" for k, v in enumerate(reg["offTt"]) if v < t_min and not reg["offDetached"][k]]
    if all(reg["offDetached"]):
        validity = (f"every divertor is on the reduced detached closure, which holds T_t at T* = {t_star:.2f} eV by "
                    f"design, below tTargetMin = {1000 * t_min:g} eV (\"outside the attached model\" marks only an "
                    "attached divertor below tTargetMin; there is none at the operating point). ")
    elif outside:
        validity = (f"{', '.join(outside)} {'is' if len(outside) == 1 else 'are'} attached below tTargetMin = "
                    f"{1000 * t_min:g} eV, outside the attached model at the operating point (computed and marked). ")
    else:
        validity = f"no attached divertor falls below tTargetMin = {1000 * t_min:g} eV at the operating point. "
    machine = reg.get("machineWettedArea")
    return (
        "Reduced model, not a simulation of W7-X. The heating power, radiated fraction, connection length, "
        "Spitzer coefficient, sheath coefficient, separatrix density and incidence angle are W7-X orders of magnitude, "
        "and the wetted area is W7-X's measured one (version 12); "
        "the tile armour (6 mm CFC NB31) and the 30 °C cooling water follow the W7-X target elements, the material fits "
        "are approximate and the heat-sink resistance is an effective lumped value, not calibrated; the strip width at T_λ remains illustrative and the "
        "coil field is an estimate (since version 8 the width follows the edge temperature as T_u^(−5/4), a conduction-limited scrape-off layer with a "
        "fixed cross-field diffusivity; measured widths depend mainly on the poloidal field). "
        "The parameters are not fitted to measurements, and the model is not verified against measurements or a W7-X "
        "simulation (this repo holds no measured or simulated W7-X temperature, divertor-load or coil-response data). "
        "The geometry and |B| are real (VMEC wout_w7x_kjm.nc); temperatures, heat fluxes and tile temperatures are model "
        "output. Energy is conserved by construction: the power conducted to the targets is the heating power less the "
        "radiated fraction; the plates receive it less (E_ion − E_rec) per recycled ion (version 11), which is lost in the "
        "divertor volume and, like the radiated power, deposited nowhere; and the target strip narrows as 1/B with the "
        "compression so that it deposits exactly its divertor's plate power "
        "(each radian of strip is A_wet/(√(2π)·σ_θ) of target area). The narrowed strip (σ_θ/b_k ≈ 0.1 rad) is "
        "finer than the θ grid (0.13 rad): while a strike line sits between nodes the sampled peak heat flux reads up "
        "to ~20–25 % below q_plate (the deposited power is unaffected). "
        "The two-point model is a reduced closure: electrons only in the Spitzer conduction, T_e = T_i at the sheath, "
        "no momentum (pressure) loss along the field line, a fixed ionisation cost per recycled atom (in reality it rises "
        "as the target cools), no volume recombination and no volume losses along the field line other than the radiated "
        "fraction and the ionisation cost; the iteration is run a fixed number of times, converged while the scrape-off "
        "layer is conduction-limited (the build checks Spitzer conduction and, for an attached divertor, the target "
        "power balance to 1e-6 at the operating loads, and the closure across a real fold in load). The power is shared "
        "between the four "
        "divertors by toroidal sector; W7-X has ten island-divertor units, so each schematic divertor here carries "
        "about 2.5 times the power of a real one. The LCFS temperature is each sector's upstream temperature: no 2D "
        "transport across the surface and no poloidal variation (the edge is quasi-steady; only the tiles evolve). The "
        "core temperature uses the ISS04 empirical scaling (renormalisation 1) with a flat density and a fixed profile "
        "shape; it is steady (W = τ_E·P_heat, no core energy dynamics in the heat view), the scaling scatters by ~15 % rms, "
        "n_i = n_e (no Z_eff dilution), and T_e is the mean upstream temperature with every coil off, not each plane's. The control-coil response is not "
        "validated by a field-line calculation: the illustrative AC θ-strip sweep "
        "(±1.5 cm, 5 Hz, mapped one to one from target to LCFS) is NOT the measurement: W7-X's AC sweep experiment "
        "(Śleczka et al., EPS 2018 P2.1020, full paper) moved the vertical-target strike line 14 cm peak to peak and the "
        "horizontal one up to 20 cm at ±600 A, 5 Hz (version 12's \"~3 cm peak to peak\" reading was wrong, corrected by "
        "D-056); the sweep is not the protection (version 14 uses the DC coil current, model.event); ε (7.2·10⁻⁴) is an order-of-magnitude "
        "estimate at 600 A with 8 turns (Füllenbach et al., SOFE 2017: 8 turns, ±2.5 kA); η is 0 (a zero-mean sweep moves no "
        "power between divertors; a DC island shift that would is not modelled); the coil envelope widths are "
        "estimates from the coil size (the PRD keeps a validated coil response, state transfer across "
        "equilibria and matched divertor and core-energy measurements for a later milestone). Each tile cell conducts only "
        "through its depth (1D: no lateral conduction along the strip, no erosion, no radiation from the surface); the "
        "heat sink and water film are one thermal resistance without heat capacity, and the CFC fits k(T), c(T) are "
        "approximations to published NB31 data; the surface temperature extrapolates with k at the first cell's centre "
        "(a few °C below the Kirchhoff form at 16 MW/m²). The prediction is this model run ahead from the current state, not the GENE-X "
        "spatial-parallel run (D-027 §6). "
        "Operating point (version 12, D-053, the owner's decision \"Use W7-X's real area\"; nothing is tuned): "
        f"P_heat {params['Pheat']:g} MW (version 14: the toroidal-current scenario of Geiger et al. 2010; the only "
        "operating-point choice) and the "
        f"wetted area W7-X measured, A_wet = {params['wettedArea']:.7g} m² per modelled divertor, so that the "
        f"machine-wide A_wet = P_div/q_peak is "
        f"{'1.5' if machine is None else f'{machine:.4f}'} m² ({JAK21}). This sets the peak load by construction, so "
        "q_peak is an input, not a validation. With every coil off, at "
        f"{model.REGIME_STEP * params['dt']:g} s (the view's starting state) the peak tile temperatures are "
        f"{_tiles(reg['off'])}: {off_state} the {limit:g} °C tile limit (the CFC surface limit, Puig Sitjes et al. "
        f"2021). With every coil on from 0 s they are {_tiles(reg['on'])} at the same time, each lower"
        f"{'' if all(o < f for o, f in zip(reg['on'], reg['off'], strict=True)) else ' (NOT each lower)'}. At the "
        "operating point no tile nears the limit: the tile-temperature control loop is a safety net that stays idle "
        "(the version-14 toroidal-current event, model.event, is where the control coils act). Every coil off, "
        f"{', '.join(detached_off) or 'no divertor'} {'is' if len(detached_off) == 1 else 'are'} detached (target "
        f"temperature held at T* = {1000 * params['ionisationCost'] / params['sheathGamma']:.2f} eV); {validity}"
        + overload_text(reg, params) +
        "The radiative edge actuator (version 9, D-047): impurity seeding drives the radiated "
        f"fraction from its intrinsic {params['fRad']:g} towards a target of at most fRadMax = {params['fRadMax']:g}, "
        f"with a first-order lag τ_rad = {params['tauRad']:g} s (10–90 % rise 2.2·τ_rad = 200 ms, set to the reported "
        f"upper bound of W7-X's closed-loop rise time, < 200 ms, taken as 10–90 %; the overshoot is not modelled). With every coil on and the seeding "
        f"target at {params['fRadMax']:g} "
        f"from 0 s the peak tile temperatures at {model.REGIME_STEP * params['dt']:g} s are {_tiles(reg['seeded'])} "
        f"(radiated fraction {reg['seededFRad']:.2f}, peak heat flux up to {max(reg['seededHeatFlux']):.1f} MW/m²): "
        f"{'all below the limit' if all(v < limit for v in reg['seeded']) else 'NOT all below the limit'}. "
        f"The ceiling is D-047's value, not tuned; since version 11 it no longer marks the attached limit, and since "
        "version 12 every divertor is detached already at the intrinsic fraction, so 0.6 has no physical basis (an open "
        "owner decision, unchanged): at "
        f"{params['fRadMax']:g}, every coil on at {model.REGIME_STEP * params['dt']:g} s, "
        f"{', '.join(f'D{k + 1}' for k, v in enumerate(reg['seededDetached']) if v) or 'no divertor'} "
        f"{'is' if sum(reg['seededDetached']) == 1 else 'are'} detached (target temperature held at "
        f"{1000 * reg['coldTt']:.2f} eV, upstream density "
        f"{', '.join(f'{v / 1e19:.2f}' for v in reg['seededNUpOut'])}·10¹⁹ m⁻³ against n_u = "
        f"{params['nSep'] / 1e19:g}·10¹⁹ m⁻³). Stable detachment sits at f_rad ≈ 0.85 on W7-X (IAEA 2025; "
        "Schmitz et al. 2021: 0.8–0.9); the actuator here stops at fRadMax. The stored-energy cost of seeding (≥ 15 % in "
        "Effenberg et al.) is not modelled: the core keeps the ISS04 confinement at the heating power. The radiated power "
        "and the ionisation loss are deposited nowhere in the model (no radiation load on the wall or targets). "
        f"Sources: {EFFENBERG}; {IAEA}."
        + ("" if scan is None else " " + detachment_text(scan, dfix or [], params, reg))
        + ("" if unc is None else " " + error_field_text(unc, fixtures or [], params))
    )


def build() -> dict:
    eq = VmecEquilibrium(paths.WOUT_W7X_KJM)
    wout_src = source("W7-X high-mirror VMEC equilibrium wout_w7x_kjm.nc (stella test_5_fluxtube)", WOUT_URL,
                      paths.WOUT_W7X_KJM)
    # Everything the model reads, rounded exactly as the artifact writes it (common/io.py, 7 significant figures).
    data = io.normalize({
        "grid": {"nTheta": grids.N_THETA, "nPhi": grids.N_PHI, "layout": grids.LAYOUT, "angles": grids.ANGLES},
        "surfaces": grids.surfaces(eq),
        "fieldLines": grids.field_lines(eq),
        "diverters": grids.diverters(),
        "parameters": model.parameter_records(),
        "probes": [list(p) for p in model.PROBES],
    })
    inputs = model.inputs_from_artifact({**data, "model": {"parameters": data["parameters"], "probes": data["probes"]}})
    m = model.Model(inputs)
    stability = m.check_stability()
    scenarios = model.golden(m)
    reg = model.regime(m, scenarios, envelope=True)  # version 12: with the power envelope (build only)
    unc = model.uncorrected(m, scenarios)
    fixtures = share_fixtures(inputs.params)
    scan = model.detachment_scan(m)
    dfix = detachment_fixtures(model.detachment_fixtures(m, scan))
    ev = event_record(event.event_report(m))
    event.check_required(ev)  # D-057: the build stops only if the event cannot be computed (no overload required)
    if not reg["ok"]:
        raise ValueError(f"MODEL.md regime requirements not met: coils off {reg['off']}, all on {reg['on']}, "
                         f"all on with seeding at fRadMax {reg['seeded']}, limit {reg['limit']}")
    dt = inputs.params["dt"]
    t_end = max(c["t"] for sc in scenarios for c in sc["checkpoints"])
    return {
        "schemaVersion": 1,
        "equilibrium": {"name": "wout_w7x_kjm", "configuration": "W7-X high-mirror (KJM)", "nfp": eq.nfp,
                        "source": wout_src},
        "grid": data["grid"],
        "surfaces": data["surfaces"],
        "fieldLines": data["fieldLines"],
        "diverters": data["diverters"],
        "model": {
            "name": MODEL_NAME,
            "version": MODEL_VERSION,
            "summary": SUMMARY,
            "equations": EQUATIONS,
            "discretization": discretization(stability),
            "parameters": data["parameters"],
            "probes": data["probes"],
            "golden": {"relativeTolerance": model.RELATIVE_TOLERANCE, "scenarios": scenarios},
            "shareFixtures": fixtures,
            "detachmentFixtures": dfix,
            "limitations": limitations(reg, inputs.params, unc, fixtures, scan, dfix),
            "event": ev,
        },
        "geometryProvenance": provenance(
            "derived",
            solver_revision=(f"labyrinth_main {__version__} VMEC reader and straight-field-line tracer "
                             f"(stella {STELLA_COMMIT[:8]} conventions)"),
            units=("R, Z, x, y, z in m; B = |B| in T (absolute VMEC bmnc, not normalised by B_ref); rho, s and iota "
                   "dimensionless; theta, phi and alpha in rad"),
            coverage=(f"{grids.N_RADIAL + 1} flux surfaces rho = m/{grids.N_RADIAL}, m = 0..{grids.N_RADIAL} (s = rho^2; "
                      "rho 0 the magnetic axis, rho 1 the last closed flux surface), each on "
                      f"{grids.N_THETA} VMEC theta x {grids.N_PHI} phi over the whole torus (phi-major, periodic, no "
                      f"duplicated seam); {grids.N_FIELD_LINES} field lines on the last closed flux surface, alpha = "
                      f"2 pi m/{grids.N_FIELD_LINES}, one toroidal turn phi in [0, 2 pi] with {grids.FIELD_LINE_SAMPLES} "
                      "samples each (stella convention theta* = alpha + iota*zeta)"),
            sources=[wout_src],
            outcome="not-applicable",
            details=geometry_details(*grids.axis_b_theta_spread(data["surfaces"][0]["B"])),
            runtime=RUNTIME,
        ),
        "provenance": provenance(
            "model",
            solver_revision=(f"labyrinth_main {__version__} heatfield reference model version {MODEL_VERSION} "
                             f"({MODEL_SPEC}), explicit Euler, dt = {dt:g} s"),
            units=("T (plasma temperature) in keV; tile temperatures in °C; heat flux q and strip load Q in MW/m^2; "
                   "|B| in T; t in s; angles in rad"),
            coverage=(f"last closed flux surface, {inputs.n_theta} theta x {inputs.n_phi} phi; golden scenarios "
                      f"{', '.join(sc['id'] for sc in scenarios)} from t = 0 to {t_end:g} s (steps of {dt:g} s); "
                      "regime checks with every coil on, and with every coil on and the seeding target at fRadMax, to "
                      "the same time; with no error-field correction, every coil off to the same time and the two-point "
                      "target over one sweep period; a steady detachment scan, every coil off, radiated fraction "
                      f"{model.DETACHMENT_SCAN[0]:g} to {model.DETACHMENT_SCAN[-1]:g} (beyond the seeding clamp); "
                      "version 12 (D-053), reported in the limitations, outside the golden time range: the power "
                      f"envelope, every coil off from t = 0 to {model.LIMIT_STEP * dt:g} s at P_heat "
                      f"{model.POWER_RANGE[0]:g}–{model.POWER_RANGE[1]:g} MW (and at "
                      f"{', '.join(f'{ph:g}' for ph in model.POWER_POINTS)} MW), full and no correction, and the steady "
                      f"edge at P_heat {model.ATTACH_RANGE[0]:g}–{model.ATTACH_RANGE[1]:g} MW at {model.REGIME_STEP * dt:g} "
                      f"s; the anchor state, steady, at P_div {model.ANCHOR_PDIV:g} MW (P_heat "
                      f"{model.ANCHOR_PDIV / (1 - inputs.params['fRad']):.2f} MW); the build's fold guard, the hottest "
                      "divertor's edge across its fold in load; version 14 (D-056), reported in model.event, outside "
                      "the golden time range: the predicted toroidal-current event from t_0 = "
                      f"{ev['scenario']['t0']:.2f} s (I_tor 22 kA) to {ev['scenario']['tEnd']:g} s in steps of "
                      f"{ev['scenario']['step']:g} s on the target coordinate s (0 to "
                      f"{inputs.params['elementLength']:g} m), coils off and with the control loop, at the midpoint of "
                      f"the sourced band and at its {len(ev['corners'])} corners"),
            t_start=0.0,
            t_end=t_end,
            sources=[wout_src, source(f"Model specification {MODEL_SPEC} (version {MODEL_VERSION}, D-027)", MODEL_SPEC),
                     source("Śleczka et al., Modulation of the strike line position using control coils in Wendelstein "
                            "7-X, EPS 2018 P2.1020 (full paper: ±600 A at 5 Hz moved the vertical-target strike line 14 cm peak to "
                            "peak, 7 cm towards the gap at +600 A, the horizontal one up to 20 cm; DC up to 2500 A; "
                            "k_cc and the cap of version 14, D-056)",
                            "https://indico.ipp.cas.cz/event/13/contributions/110/"),
                     source("Effenberg et al., Nucl. Fusion 59 (2019): high radiative power losses (≥ 80 %) reduce the "
                            "divertor heat loads globally by 2/3, for a loss of ≥ 15 % in the stored energy (D-047)",
                            EFFENBERG_URL),
                     source("IAEA Technical Meeting on Divertor Concepts 2025, contribution 37601: W7-X radiated-power "
                            "feedback, rise time less than 200 ms, ~10 % overshoot; stable detachment at f_rad ≈ 85 % "
                            "(D-047)", IAEA_URL),
                     source("Gao et al., Compensation of 1/1 and 2/2 error field in Wendelstein 7-X via divertor heat "
                            "load symmetrization, Nucl. Fusion 66 (2026) 076015: intrinsic |b11| ≈ |b22| ≈ 0.5e-4, trim "
                            "109 A and control coils 480 A, Rstd 0.75 / 0.27 / 0.067, EMC3-Lite example a0 80, A1 29, "
                            "A2 28 (D-051)", GAO26_URL),
                     source("Lazerson et al., Error fields in the Wendelstein 7-X stellarator, Plasma Phys. Control. "
                            "Fusion 60 (2018) 124002: uncorrected, the module-2 upper divertor takes the most heat; "
                            "trim-coil correction (D-051)", LAZ18_URL),
                     source("Krasheninnikov & Kukushkin, Physics of ultimate detachment of a tokamak divertor plasma, J. "
                            "Plasma Phys. 83 (2017) 155830501: target power balance with the ionisation cost (eq. 4.7), "
                            "E_ion ≈ 30/40 eV, fold at E_ion/γ (eq. 4.9) (D-052)", KK17_URL),
                     source("Feng et al., Understanding detachment of the W7-X island divertor, Nucl. Fusion 61 (2021) "
                            "086012: global power balance (eq. 1), roll-over below ε_i/γ ≈ 4 eV, from f_rad > 50 % "
                            "(experiment), flux fall 3–5 to f_rad 0.9 (EMC3-EIRENE) (D-052)", FENG21_URL),
                     source("Schmitz et al., Stable heat and particle flux detachment with efficient particle exhaust in "
                            "the island divertor of Wendelstein 7-X, Nucl. Fusion 61 (2021) 016026: peak heat flux down "
                            "an order of magnitude, ion flux to 30 % of attached, separatrix density roughly constant "
                            "(D-052)", SCHMITZ21_URL),
                     source("Leonard, Plasma detachment in divertor tokamaks, Plasma Phys. Control. Fusion 60 (2018) "
                            "044001: surface recombination energy 13.6 (+ 2.2) eV per ion (D-052)", LEONARD18_URL),
                     source("Jakubowski et al., Nucl. Fusion 61 (2021) 106003, §2.3 and Table 1: wetted area of the "
                            "standard configuration \"up to 1.5 m²\" (the wettedArea parameter, D-053)", JAK21_URL),
                     source("Jakubowski et al., arXiv:2001.02067: the reference discharge #20180814.024 (P_div ≈ 4.5 "
                            "MW, n_sep 4–6·10¹⁹ m⁻³) was attached (the anchor-attached fixture, D-053)", JAK20_URL),
                     source("Stangeby, Basic physical processes and reduced models for plasma detachment, Plasma Phys. "
                            "Control. Fusion 60 (2018) 044022 (abstract): pressure-momentum loss begins below ~10 eV, very "
                            "strong by 1 eV (the tTargetMin label, D-052)", "https://doi.org/10.1088/1361-6587/aaacf6"),
                     source("Geiger et al., IAEA FEC 2010 THC/P2-02: freely evolving bootstrap current, standard "
                            "configuration, 2.5 T, n_e0 = 1.5e20 m^-3, 7 MW ECRH, 43 kA on an L/R time of about 40 s; "
                            "current drive insufficient at O2 densities (version 14, D-056)",
                            "n/a (IAEA FEC 2010 paper THC/P2-02; no URL recorded)"),
                     source("Lore et al., Nucl. Fusion 59 (2019): mimic configurations of the toroidal-current overload, "
                            "22-32 kA target-edge overload, 43 kA stripe 3-7 cm from the pumping gap, 1-2 cm per ~5 kA "
                            "(version 14, D-056)", LORE19_URL),
                     source("Boscary et al., \"Power load limits of the W7-X target elements\", EUROfusion "
                            "WPS1-CP(16)16491 (pure.mpg.de item 2142866): 10 MW/m² on the main area; §3: \"The end of "
                            "the top part of the element is designed to withstand a heat flux of 5 MW/m²\" (the end "
                            "tile's top surface, which takes the strike line), while the side facing the pumping gap "
                            "(2 MW/m²) is loaded with mainly radiation and neutrals; Table 1 (594 mm, 23 top tiles) "
                            "(version 14, D-056; rating corrected by D-057)",
                            "n/a (EUROfusion preprint WPS1-CP(16)16491, pure.mpg.de item 2142866; no URL recorded)"),
                     source("Hölbe et al., EUROfusion WPS1-PR(16)16074: the 22 kA transitional phase overloads the "
                            "divertor edge; element ends qualified for up to 3 MW/m² (version 14, D-056)",
                            "n/a (EUROfusion preprint WPS1-PR(16)16074; no URL recorded)"),
                     source("Gao et al., Nucl. Fusion 63 (2023) 026031: integral strike-line width ≈ 10 cm; I_cc +1 → "
                            "−1 kA raised the simulated baffle load 0.6 → 1.5 MW/m² (version 14, D-056)", GAO23_URL),
                     source("Naujoks et al., Contrib. Plasma Phys. 2026: W7-X's measured OP2 overloads were not fixed by "
                            "the control coils, trim coils or ECCD; only heavy seeding reduced them (version 14, D-056)",
                            NAUJOKS26_URL),
                     source("Puig Sitjes et al., JINST 2019 (arXiv:1910.04270): pumping-gap panels limited to 0.2 MW/m² "
                            "and 200 °C (version 14, D-056)", "https://arxiv.org/abs/1910.04270")],
            outcome="not-applicable",
            details=("Reduced model, not a W7-X simulation: physics inputs are W7-X orders of magnitude; strip width "
                     "illustrative; coil sweep from Śleczka et al. (EPS 2018 P2.1020), coil field estimated; seeding "
                     "lag from W7-X's radiated-power feedback (IAEA 2025, contribution 37601), seeding ceiling "
                     "D-047's value; target closure with an ionisation cost and a detached reduced branch (version 11, "
                     "Krasheninnikov & Kukushkin 2017, Feng et al. 2021); tile "
                     "material fits approximate; parameters not fitted to measurements, and not verified against measurements or a simulation of W7-X (none "
                     "exist in this "
                     "repo). The error-field power sharing (version 10) is compared with Gao et al. 2026's Rstd in "
                     f"model.shareFixtures ({sum(bool(f['matches']) for f in fixtures)} of {len(fixtures)} match at "
                     "printed precision); the detachment closure (version 11) with Schmitz et al. 2021 and Feng et "
                     f"al. 2021 and the anchor discharge of Jakubowski et al. in model.detachmentFixtures "
                     f"({sum(f['matches'] is True for f in dfix)} of "
                     f"{sum(f['status'] == 'computed' for f in dfix)} computable match, "
                     f"{sum(f['matches'] is False for f in dfix)} not; "
                     f"{sum(f['status'] == 'notComputable' for f in dfix)} not computable); the version-14 "
                     "toroidal-current event (a predicted scenario) with Hölbe et al. 2016, Lore et al. 2019 and "
                     f"Śleczka et al. 2018 in model.event.fixtures ({sum(bool(f['matches']) for f in ev['fixtures'])} "
                     f"of {len(ev['fixtures'])} match, three of them consistency checks of sourced inputs). Its only "
                     "other check is "
                     "internal: the renderer's TypeScript port is checked against the golden "
                     f"checkpoints of this Python reference to relativeTolerance {model.RELATIVE_TOLERANCE:g}."),
            runtime=RUNTIME,
        ),
    }
