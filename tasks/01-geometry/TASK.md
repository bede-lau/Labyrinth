# 01 · Locate the tubes (replay)

PRD: High-mirror W7-X geometry at normalized radius 0.8. Select the bean or triangular field line. Unsampled regions stay gray. **Acceptance:** the bean field strength agrees with all 129 saved stella samples to their printed precision.

## Owner
backend: backend-engineer (`main/labyrinth_main/features/geometry/`) · frontend: frontend-engineer (`renderer/src/features/geometry/`)

## Expected outcome
Backend (artifact `artifacts/geometry.json`, contract `contracts/geometry.schema.json`):
- G1. VMEC reader loads `data/raw/wout_w7x_kjm.nc` (nfp 5, ns 99) and evaluates R, Z, |B|, λ at any s by radial interpolation (full-grid R/Z, half-grid |B|/λ, as stella does).
- G2. Straight-field-line tracer: given s, α and ζ-range, solve θ* = θ + λ(θ, ζ) for θ (Newton, tol 1e-12) and return samples.
- G3. **Tracer reproduces stella's saved geometry**: `data/raw/stella_test2_vmec_geometry.geometry` (torflux 0.49, nfield_periods 6.073867, nzed 24 → 25 samples, α 0). Every `zeta` and `bmag` agrees to the printed 4 significant figures (|Δ| ≤ half a unit in the last printed place). If not achievable, report max error honestly and set `allWithinPrintedPrecision: false`.
- G4. Artifact at ρ 0.8 (s 0.64): bean (ζc 0°) and triangular (ζc 36°), each centred on the outboard midplane (θ* 0 at ζc), one poloidal turn (θ* ∈ [−π, π]), 129 samples (nzed 128), with R, Z, x, y, z and |B|/B_ref.
- G5. Gray surface mesh at s 0.64 and plasma-boundary (s 1) cross-sections at each ζc; bean outboard midplane R at ζ 0 is within [6.05, 6.25] m and Z ≈ 0.
- G6. `validation.acceptance129` reports the result of comparing the 129 saved Modal stella samples at ρ 0.8 (D-029).

Frontend:
- G7. Three.js scene: gray surface; selected tube coloured by |B|; other tube muted; start/centre/end markers.
- G8. Bean/triangular selector (keyboard accessible) switches the scene and the cross-section inset.
- G9. Cross-section inset (sampled surface + dashed plasma boundary) with units.
- G11. Heating choice (D-058; amended by D-065): the view opens on *W7-X ECRH 3.6 MW* (G14), already running; *W7-X today* (7.7 MW mean, modulated) and *Full heating* (17 MW steady) are chosen under Model detail with the heating off (restarts from cold), then wait for Start, beside which the choice sits. Under Full heating the view states the scenario's limits (above the ~16 MW capability sum; NBI pulses ~5 s) and the model result, recomputed by a test at printed precision: uncorrected one divertor crosses the 1200 °C tile limit, trim only moves the hot spot and still crosses, full correction keeps every divertor under; the divertor balance line names any divertor computed over the limit, live, and says "overheating" only then. It also states, as a mismatch, that W7-X's measured overloads occur at ~4–5 MW at weak spots this model lacks and persisted despite the coils and ECCD (Naujoks et al. 2026).
- G12. W7-X's weak spot, the middle target TM5h (D-059): each divertor's TM5h is loaded as a W7-X divertor unit carrying that divertor's share of the convective power, with the share read from Naujoks et al. 2026 Fig. 5 (EMC3-Lite, 3.0 MW/m² peak per ~1 MW unit at 10 MW), and its steady temperature from the sourced 650 °C / 1 MW/m² rating. The view shows each TM5h's steady value at the current power live ("would overheat if this power were sustained" only when computed ≥ 650 °C) and a table, computed and recomputed by a test at printed precision, of the hottest TM5h for no / trim / full correction × no seeding / seeding at f_rad 0.6, with the onset power against Naujoks' "about 4–5 MW". It states what each lever does without calling the combined case prevented (its margin is inside the 2.5–3.5 MW/m² reading uncertainty), and that the sweep cannot relieve TM5h in this model, the loop does not watch it, the model's detachment does not relieve it, and the share comes from the standard configuration while the view's equilibrium is high-mirror (stated mismatches).
- G13. A manual seeding lever beside the error-field correction (D-060): Off (f_rad 0.3) or At the ceiling (f_rad 0.6, D-047). It works mid-run, the radiated fraction follows with the model's lag (τ_rad printed from the parameter) and the live TM5h values fall; it is disabled while the control loop is on (the loop owns seeding; switching the loop off returns seeding to Off) and resets to Off on a restart. The TM5h live region announces only state words and divertor ids, not the °C values.
- G14. The control loop protects TM5h with a magnetic field change (D-061, D-065): the heating choice *W7-X ECRH 3.6 MW* (steady), the one the view opens on, inside the control panel (task 09 A7), with the heat streams following the measured shares. TM5h per W7-X unit uses the measured unit shares of Gao et al. 2026 Fig. 7 (.036 trim only, .051 trim + control coils), recomputed by a test from the legend fits and checked against the printed Rstd, with a sourced warm-up τ_5 = 60 s (Naujoks l.88). Loop off: the hottest TM5h (5u, drawn on D5) rises and crosses 650 °C (≈ 124 s) and settles ≈ 741 °C, flagged as overheating only once it is over. Loop on: the forecast of the settled value triggers the control coils 0 → 480 A (ramp from the sourced slope), the field change is visible (coil glow, current, field-change card), the heat moves between divertors, and every TM5h settles under 650 °C (≈ 576 °C). A loop-off/loop-on time chart computed in the browser shows both. The view states: in-discharge switching from a forecast is the project's proposal (W7-X sets it per discharge), shares measured at 1.8 MW and assumed to keep their pattern, the 2.5–3.5 MW/m² reading flips the verdict at its ends, above ≈ 4.1 MW the coils alone are not enough, standard vs high-mirror configuration.

> **Retired by D-064:** the |B|(θ*) chart (part of G8 and G9). No view had drawn it since `6c4b092`; |B| is shown as the tube's colour with its colour bar (G7), and its values stay tested by G3 and G4.
>
> **Retired by D-064:** the validation panel (G10). Its page had been unreachable since D-050; the comparison itself stays in the artifact and is tested by G3 and G6.

## Tests
| # | Test |
|---|---|
| G1 | `main/tests/test_geometry.py::test_vmec_reader_header` |
| G2 | `main/tests/test_geometry.py::test_sfl_root_solve_roundtrip` |
| G3 | `main/tests/test_geometry.py::test_reproduces_stella_saved_bmag_to_printed_precision` |
| G4 | `main/tests/test_geometry.py::test_artifact_tubes_129_samples_centered` |
| G5 | `main/tests/test_geometry.py::test_surface_and_bean_outboard_midplane` |
| G6 | `main/tests/test_geometry.py::test_acceptance129_matches_saved_modal_bean_samples` |
| G7–G9, G11–G14 | `renderer/src/features/geometry/*.test.ts(x)` (one or more `test()` per outcome) |

## Status
DONE — verified at 058f8f1 (D-065)

Independent verification passed at `628d997` on 2026-11-22. See the final run in [VERIFY.md](VERIFY.md).

Previous baseline verified at commit 3faed3a: tasks/01-geometry/VERIFY.md final run, `Verdict: PASS` (external verifier, 2026-11-20). Reviewer APPROVE in the 2026-11-20 review round (status.md, Session 3).
