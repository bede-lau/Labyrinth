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
- G7. (Amended D-066: the tubes and markers show with Field lines on, through a wider cut in the ring.) Three.js scene: gray surface; selected tube coloured by |B|; other tube muted; start/centre/end markers.
- G8. (Amended D-066.) The bean/triangular selector (keyboard accessible) sits in Details for experts under the GPU plan, labelled as a plan with nothing running; it switches the highlighted tube in the scene and the slice.
- G9. (Amended D-066.) The cross-section (sampled surface + dashed plasma boundary, with units) is in Details for experts, with one slider and buttons to the five divertors.
- G11. (Amended D-066: the choice of other heating levels is retired from the view.) The view opens on *W7-X ECRH 3.6 MW* (G14), already running. Details states, as a mismatch, that W7-X's measured overloads occur at about 4–5 MW and persisted despite the coils and ECCD (Naujoks et al. 2026). The scenario models and their recomputed results stay tested in `scenarioRegime.test.ts`.
- G12. (Amended D-066: the lever table and its live status left the view.) W7-X's weak spot, the middle target TM5h (D-059): the share is read from Naujoks et al. 2026 Fig. 5 (EMC3-Lite, 3.0 MW/m² peak per ~1 MW unit at 10 MW) and the steady temperature from the sourced 650 °C / 1 MW/m² rating; the computed table stays tested in `middleTarget.test.ts`. The view states the reading uncertainty (2.5–3.5 MW/m²), that the model's detachment does not relieve TM5h, and that the share comes from the standard configuration while the view's equilibrium is high-mirror.
- G13. Retired by D-066: the manual seeding lever. It made the status read "safe" with the loop off. The seeding model stays tested (H17).
- G14. (Amended D-066: the chart and the statements below are in How it works, "Sources and limits", and Details for experts.) The control loop protects TM5h with a magnetic field change (D-061, D-065): the heating choice *W7-X ECRH 3.6 MW* (steady), the one the view opens on, inside the control panel (task 09 A7), with the heat streams following the measured shares. TM5h per W7-X unit uses the measured unit shares of Gao et al. 2026 Fig. 7 (.036 trim only, .051 trim + control coils), recomputed by a test from the legend fits and checked against the printed Rstd, with a sourced warm-up τ_5 = 60 s (Naujoks l.88). Loop off: the hottest TM5h (5u, drawn on D5) rises and crosses 650 °C (≈ 124 s) and settles ≈ 741 °C, flagged as overheating only once it is over. Loop on: the forecast of the settled value triggers the control coils 0 → 480 A (ramp from the sourced slope), the field change is visible (coil glow, current, magnetic-field chip, Field change view), the heat moves between divertors, and every TM5h settles under 650 °C (≈ 576 °C). A loop-off/loop-on time chart computed in the browser shows both. The view states: in-discharge switching from a forecast is the project's proposal (W7-X sets it per discharge), shares measured at 1.8 MW and assumed to keep their pattern, the 2.5–3.5 MW/m² reading flips the verdict at its ends, above ≈ 4.1 MW the coils alone are not enough, standard vs high-mirror configuration.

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
