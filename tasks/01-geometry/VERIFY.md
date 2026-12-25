# Verify: 01-geometry

Two verifier runs are recorded here. Run 1 covered outcomes G1–G6 on a pre-commit working tree.
Run 2 covers the whole task (G1–G10) at commit 2b1607e and carries the verdict for the task (last line of this file).

## Run 1 — outcomes G1–G6 (2026-11-19, commit 0884d0b + working tree)
Verifier run: 2026-11-19, commit 0884d0b + working tree (geometry files uncommitted: `main/labyrinth_main/features/geometry/{vmec,fieldline,stella_reference,tubes,artifact}.py`, `main/tests/test_geometry.py`, `artifacts/geometry.json`)

**Scope.** This run covered outcomes G1–G6. The frontend outcomes (G7–G10) did not exist at the time
(only `renderer/src/features/geometry/GeometryView.tsx` existed, with no `G7…G10` tests) and were outside this run.
The verdict line of this run is for G1–G6. Run 2 below covers G7–G10.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader: nfp 5, ns 99; R/Z full grid, \|B\|/λ half grid | `test_vmec_reader_header`: header (nfp, ns, mnmax, lasym), a_ref/B_ref vs stella header, 1/ι(0.49) vs qinp 1.112, grid-point weights, Z=λ=0 at (0,0). Half-grid \|B\|/λ is not asserted here directly, but switching either to full grid makes the G3 test fail (mutations C1, C2) | Own netCDF4 reader: ns=99, nfp=5, mnmax_nyq=288; own half-grid ι(0.64)=0.9101565 = artifact `surface.iota` | PASS |
| G2 | Newton solve θ*=θ+λ, tol 1e-12 | `test_sfl_root_solve_roundtrip`: 200 random round-trips to 1e-11, traced points return α to 1e-11 | Own bisection solver (60 iterations, not Newton) gives θ, and from it \|B\|, bit-identical to the author's at all 25 test_2 points (max diff 0.00e+00). Mutations C6 (tol 1e-2) and C7 (ignore λ) make the test fail | PASS |
| G3 | stella test_2: all 25 `zeta` and `bmag` within half a unit in the 4th significant figure | `test_reproduces_stella_saved_bmag_to_printed_precision`: zips all 25 rows with `strict=True`, checks each zeta and bmag against its half-unit, checks round-to-4-s.f. equality, checks θ_vmec against `.vmec.geo` | (a) Own evaluator with **printed** `.vmec.geo` θ_vmec·nfp and the file's `zeta`, half-grid bmnc (j=48/49, w=0.48/0.52): max \|Δ\| 5.5e-4 (exact B_ref) / 6.9e-4 (B_ref 2.604); 5 samples land just outside the half-unit, and all of that is θ_vmec print rounding (re-rounding my own θ the way stella prints it reproduces those values to 0.0e+00; rounding moves \|B\| by up to 2.6e-4). (b) Own evaluator with own λ-solve: max \|Δ\| 4.868e-4, 0/25 outside the half-unit, 25/25 equal after rounding to 4 s.f. Identical to the author's values. Reference-file mutations M1–M5 (+1e-3 on one bmag in the middle, at a 5-decimal row, or on the last row; +1e-4 just past the half-unit; one row deleted) all make the test fail | PASS (worst sample is at 0.974 of the half-unit, a tight but real pass) |
| G4 | ρ 0.8 tubes: bean ζc 0, triangular ζc 36°, θ*∈[−π,π], 129 samples, centre θ*=0 at ζc, R Z x y z \|B\| | `test_artifact_tubes_129_samples_centered`: schema, 129 samples, α=−ιζc, endpoints ±π, monotone, centre θ*=0, ζ=ζc, Z=0, R=max of the cross-section, x/y/z, stellarator up-down symmetry. Mutations C4 (α sign), C5 (128 samples), C5b (ζc 30°) make it fail | From the artifact JSON: 129/129 samples, θ* from −3.1415930 to 3.1415930 (7 s.f.), monotone; centre ζ=0 / 0.6283185, Z=0 / 8e-19; max\|x²+y²−R²\| 1.1e-5 (7-s.f. rounding). Own λ-solve plus evaluation at 5 samples per tube (0, 40, 64, 100, 128): \|B\| agrees to ≤6.3e-7 and R, Z to ≤1e-6 | PASS |
| G5 | Gray mesh at s 0.64 and boundary cross-sections; bean outboard midplane R at ζ 0 in [6.05, 6.25], Z≈0 | `test_surface_and_bean_outboard_midplane` | len(positions)=21600=3·48·150. Bean outboard R=6.13248, Z=0 (mesh, cross-section and own evaluator agree). At φ index 0 and 37: 0/48 mesh points inside own s=0.63 section, 48/48 inside own s=0.65 section and inside own s=1 boundary; mesh vs own s=0.64 R,Z max diff 5e-7. Artifact boundary curves vs own wout[ns−1]: max diff 4.8e-7 | PASS |
| G6 | `acceptance129` = `blocked` with D-007 reason | `test_acceptance129_is_blocked_not_passed`. Mutation C3 (outcome "passed") makes it fail | Artifact `outcome: "blocked"`, reason cites D-007 and stella 6f60964d. Grep: the only assignment is the literal at `artifact.py:93`; no code path sets it to passed | PASS |
| — | Provenance honest | (part of G6 test: kind) | kind `derived`; all 3 source sha256 values equal the sha256 of the `data/raw` files; URLs pinned to stella 6f60964d; runtime marked "not recorded" | PASS (see finding 3) |
| G7–G10 | Frontend | — | — | absent at the time of Run 1; see Run 2 |

### Real output
```
$ python3 -m pytest -q main/tests/test_geometry.py -v      (exit 0)
collected 6 items
main/tests/test_geometry.py ......                                       [100%]
============================== 6 passed in 0.46s ===============================

$ python3 scripts/check_boundaries.py ; echo EXIT=$?
boundary: OK (63 files scanned)
EXIT=0
$ python3 scripts/validate_artifacts.py ; echo EXIT=$?
artifacts: schema-valid
EXIT=0

$ cd main && python3 -m labyrinth_main.build_artifacts --only geometry --out $SP/geo-rebuild
wrote geometry.json add126aac31f
$ cmp $SP/geo-rebuild/geometry.json ../artifacts/geometry.json ; echo CMP=$?
CMP=0
add126aac31f6c637e75f71d1e2dead92a5c6c68d622804220bd246d61763e57  .../geo-rebuild/geometry.json
add126aac31f6c637e75f71d1e2dead92a5c6c68d622804220bd246d61763e57  ../artifacts/geometry.json

$ bash scripts/verify.sh main ; echo VERIFY_EXIT=$?
VERIFY_EXIT=2
━━━ verify.sh summary (scope: main)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  scripts:tests (0s)
  FAIL  main:lint (0s)
  PASS  main:tests (1s)
  PASS  artifacts:schema (1s)
  PASS  artifacts:fresh (0s)
main:lint failures (both outside geometry):
F401 `labyrinth_main.features.live_gx.modal_backend.FUNCTION_NAME` imported but unused
  --> main/labyrinth_main/features/live_gx/modal_app.py:26:88
F401 `http.HTTPStatus` imported but unused
  --> main/labyrinth_main/server/app.py:19:18
$ python3 -m ruff check main/labyrinth_main/features/geometry main/tests/test_geometry.py
All checks passed!
(Also seen mid-run, from a PostToolUse hook: "main/tests/test_live_gx.py:28: cannot parse (invalid syntax)"
 — another agent's file that was being written at the time; the later check_boundaries run was OK.)

# Independent G3 probe (verifier's own numpy+netCDF4 code, no labyrinth_main imports)
ns=99 nfp=5 mnmax_nyq=288 half-grid j0=48 (s=0.484694) j1=49 (s=0.494898) w1=0.5200
theta_vmec as printed   : max|B/Bref - stella bmag| = 1.654e-01
theta_vmec*nfp          : max|B/Bref - stella bmag| = 6.894e-04
B_ref exact from wout = 2.604314 T (header prints 0.2604E+01)
max |mine(2.604)-stella| = 6.894e-04
max |mine(exact)-stella| = 5.516e-04     (samples 6,7,8,16,17,18 marginally outside half-unit: printed-theta rounding)
own theta rounded to printed precision: max|B - B(printed theta_vmec)| = 0.0e+00
bmag sensitivity to printed-theta rounding: max|B(own exact theta) - B(printed theta)| = 2.6e-04
-- own lambda solve (bisection) --
own zeta grid vs printed zeta: max|d| = 3.23e-04
iota(0.49)=0.898963  1/iota=1.11239 (stella qinp 1.112)
own theta/nfp vs .vmec.geo theta_vmec: max|d| = 3.59e-05
own-lambda-solve bmag vs stella: max|d| = 4.868e-04  #outside half-unit: 0 of 25
own rounded to 4 s.f. == stella printed: 25 of 25
-- vs author --
agent maxAbsError 0.0004867958313061749 maxAbsErrorZeta 0.000323189216295372 all True bRef 2.6043144343662177
max|agent - verifier(own lambda solve)| = 0.00e+00
max|agent - verifier(printed theta_vmec)| = 2.64e-04
zeta worst ratio |d|/halfunit = 0.9227026123492799
bmag worst ratio |d|/halfunit = 0.9735916626123498

# G3 reference-file mutations (scratch copy of main/, contracts/, data/raw/; PYTHONDONTWRITEBYTECODE=1)
== M1: row 13 (zeta 0) bmag 0.1091E+01 -> 0.1092E+01 (+1e-3)   1 failed
   E  AssertionError: (np.float64(1.0909534293323702), Printed(value=1.092, half_unit=0.0005))
== M2: row 3 bmag 0.9229E+00 -> 0.9239E+00 (+1e-3)             1 failed
== M3: last row bmag 0.1260E+01 -> 0.1261E+01 (+1e-3)           1 failed
== M4: row 3 bmag 0.9229E+00 -> 0.9230E+00 (+1e-4)             1 failed
== M5: delete one sample row                                    1 failed
== restored                                                     1 passed
# Code mutations (same scratch copy)
== baseline                                   6 passed
== C1: bmnc full-grid instead of half-grid    FAILED test_reproduces_stella_saved_bmag_to_printed_precision
== C2: lmns full-grid                         FAILED test_reproduces_stella_saved_bmag_to_printed_precision
== C2b: B_ref = 2.604 (rounded header)        FAILED test_reproduces_stella_saved_bmag_to_printed_precision
== C3: acceptance129 outcome "passed"         FAILED test_acceptance129_is_blocked_not_passed
== C4: tube alpha sign flipped                FAILED test_artifact_tubes_129_samples_centered
== C5: 128 samples                            FAILED test_artifact_tubes_129_samples_centered
== C5b: triangular zeta_c 30 deg              FAILED test_artifact_tubes_129_samples_centered
== C6: Newton tol 1e-2                        FAILED test_sfl_root_solve_roundtrip
== C7: ignore lambda (theta = theta*)         FAILED test_sfl_root_solve_roundtrip, test_reproduces_stella_...
== restored                                   6 passed

# G4/G5/G6 probe on artifacts/geometry.json (own evaluator)
bean       zc=0.0 n=129 nSamples=129 thetaStar[0]=-3.1415930 [-1]=3.1415930 monotone=True
   centre: thetaStar=0.00e+00 zeta=0.0000000 (zc=0.0000000) Z=0.00e+00 R=6.13248
   max|x^2+y^2-R^2|=1.08e-05  max|z-Z|=0.0e+00
   sample   0: bmag art=1.060369 own=1.060369 |d|=2.9e-07
   sample  40: bmag art=1.135750 own=1.135750 |d|=2.5e-07
   sample  64: bmag art=1.087593 own=1.087593 |d|=3.5e-07
   sample 100: bmag art=0.969442 own=0.969443 |d|=1.5e-07
triangular zc=36.0 n=129 nSamples=129 thetaStar[0]=-3.1415930 [-1]=3.1415930 monotone=True
   centre: thetaStar=0.00e+00 zeta=0.6283185 (zc=0.6283185) Z=8.05e-19 R=5.77941
   max|x^2+y^2-R^2|=1.07e-05
   sample   0: bmag art=1.067601 own=1.067600 |d|=6.3e-07
   sample  40: bmag art=0.999796 own=0.999796 |d|=4.3e-08
   sample 100: bmag art=1.167543 own=1.167543 |d|=8.7e-09
nTheta=48 nPhi=150 len(positions)=21600 3*nT*nP=21600
bean outboard midplane at zeta 0: mesh row0 theta0 R=6.13248 Z=0.0e+00; crossSection max R=6.13248 at Z=0.0e+00; own R(theta=0,zeta=0,s=.64)=6.13248
phi index 0: inside own s=0.63: 0/48; inside own s=0.65: 48/48; inside own boundary (s=1): 48/48; mesh vs own s=0.64 max|dR|=4.9e-07
phi index 37: inside own s=0.63: 0/48; inside own s=0.65: 48/48; inside own boundary (s=1): 48/48; mesh vs own s=0.64 max|dR|=5.0e-07
boundary[bean] n=129 vs own wout[ns-1] at zeta 0: max|dR|=4.8e-07; R 5.515..6.174 Z max 0.832
boundary[triangular] n=129 vs own wout[ns-1] at zeta 36: max|dR|=4.7e-07; R 4.612..5.928 Z max 0.457
acceptance129.outcome: "blocked"
kind: derived | verification: passed
  source data/raw/wout_w7x_kjm.nc: sha256 match=True
  source data/raw/stella_test2_vmec_geometry.geometry: sha256 match=True
$ grep -rn acceptance129 main renderer/src contracts scripts
main/tests/test_geometry.py:165/166 (test only)
main/labyrinth_main/features/geometry/artifact.py:93: "acceptance129": {"outcome": "blocked", ...}
contracts/geometry.schema.json:115 ($ref common verification; enum allows passed|failed|blocked|not-applicable)
```
Tree state: `git status --porcelain` before/after differs only by files other agents added or changed while
this ran (`main/labyrinth_main/server/__init__.py`, `renderer/package.json`, `main/tests/test_live_gx.py`,
`main/tests/test_server.py`, `renderer/scripts/`, `renderer/src/design/`). The verifier wrote only this file.
All mutations were made in the scratch copy.

### Findings
1. **verify.sh main exits 2, for reasons outside geometry.** The `main:lint` failures are in `main/labyrinth_main/features/live_gx/modal_app.py:26`
   (unused `FUNCTION_NAME`) and `main/labyrinth_main/server/app.py:19` (unused `HTTPStatus`), both owned by other agents.
   Ruff on the geometry files: clean. Every other stage passes, including `main:tests` and `artifacts:fresh`.
   Following the caller's scope, the backend verdict uses the geometry test file, boundaries, schema and the byte-identical rebuild.
   A full-repo PASS still needs those two lint errors fixed.
2. **The G3 pass is tight but real.** The worst bmag sample is at 0.974 of the half-unit (4.868e-4 vs 5e-4), and the worst zeta at 0.923.
   This holds only with the exact B_ref = 2.604314 T from the wout file, which is what stella computes. With the rounded header
   value 2.604, the test fails (mutation C2b). The artifact reports the error honestly (`maxAbsError` 4.868e-4).
3. **`provenance.verification.outcome` is `"passed"`** (`artifact.py:102`) because it describes the ρ 0.7 test_2 reproduction.
   Its `details` text says acceptance-129 is blocked, so nothing is hidden. But a UI that read only `provenance.verification.outcome`
   would show "passed". The G10 frontend must show `validation.acceptance129` (BLOCKED), not the provenance outcome.
4. **Weak spots in the tests (none fatal).** `test_vmec_reader_header` (`main/tests/test_geometry.py:41`) does not itself assert
   half-grid placement for |B|/λ. That coverage comes from the G3 test, which fails under mutations C1 and C2. In the G4 test,
   the |B| check (`0.5 < b.min() < b.max() < 1.6`, line ~137) is loose. The along-tube |B| values were confirmed independently
   here to ≤6.3e-7. The schema (`contracts/common.schema.json:22`) allows `passed` for acceptance129; only the G6 test enforces `blocked`.
5. **`.vmec.geo` θ_vmec is printed as θ/nfp.** I confirmed this independently: using the column as printed gives a 0.165 error,
   while θ·nfp reproduces bmag. The author's test relies on this (line ~95), and it is correct.
6. **Frontend G7–G10: absent at the time of Run 1.** Outside this run; they do not affect the G1–G6 verdict. See Run 2.

Verdict scope of Run 1: G1–G6.
Verdict: PASS

## Run 2 — whole task (2026-11-20, commit 2b1607e)
Verifier run: 2026-11-20, commit 2b1607e. The probe copy was taken while `git status --short` was empty, so it equals that commit.
During the run the maintainer committed c6244ec. `git diff --stat 2b1607e c6244ec` is empty for the geometry backend, `main/labyrinth_main/common`,
`main/tests/test_geometry.py`, `artifacts`, `contracts`, `data/raw`, `renderer/src` and the renderer build config, and `verify.sh all` was run once more on a fresh copy of c6244ec (exit 0).

**What was run, and where.**
- `verify.sh renderer` on the shared tree (exit 0).
- `verify.sh all` inside an isolated probe copy (`scripts/probe-copy.sh v01`): five runs on identical bytes, exit 2, 0, 2, 2, 0. The three red runs are explained in finding 10; none has a failing geometry test. One more run on a fresh copy of c6244ec: exit 0.
- Every mutation ran in a probe copy (`v01`, `v01b`). The shared tree was only read. Both copies are deleted.
- Independent probes are the verifier's own scripts (no project imports) and screenshots of the static build at `http://127.0.0.1:4173`.

**Editing note for Run 1.** Run 1's text is kept. Its three sub-headings were demoted one level, the title qualifier moved into the Run 1 heading, and the sentences that described G7–G10 as missing were reworded to say they were absent at that time (the docs gate, `scripts/check_docs.py:46`, reads the old wording as partial verification). No number, command, output or finding of Run 1 was changed.

**The backend changed after Run 1, so G1–G6 were verified again from scratch.** Run 1 checked uncommitted files; its artifact had sha256 `add126aac31f…`. The geometry backend was first committed in 80888d4 and the committed artifact is `3cd6a3d5cdb7…`. The differences visible from Run 1's text: the provenance outcome is now `blocked` (Run 1 finding 3), there is a float64 comparison with stella's `out.nc`, a bisection fallback in the root solve, run parameters parsed from the pinned `.in`, zero-snapping, and three more tests. `status.md` says a later verifier agreed with that state, but this file held no record of it. Since 80888d4 nothing has changed under the geometry backend, its test, the artifact, the contracts or `data/raw` (`git diff --stat 80888d4 HEAD` empty).

### Outcomes
| # | Expected outcome | Test (and which mutations turn it red) | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader: nfp 5, ns 99; R, Z on the full grid, \|B\|, λ on the half grid, any s | `main/tests/test_geometry.py:87` `test_vmec_reader_header`: header, a_ref, B_ref, 1/ι(0.49), stella's radial weights with extrapolation, and R, Z, \|B\| at s 0.64 against an `np.interp` evaluation to 1e-12. Red for B01 (\|B\| on the full grid) and B03 (R on the half grid). λ on the full grid (B02) is caught by the G3 and G4 tests, not by this one | Own reader with own two-point weights: nfp 5, ns 99, 288 modes, B_ref 2.604314434 T, ι(0.64) 0.9101565 = artifact | PASS |
| G2 | Newton solve of θ* = θ + λ(θ, ζ), tol 1e-12 | `:127` `test_sfl_root_solve_roundtrip` and `:144` `test_sfl_root_solve_falls_back_to_bracketing`. Red for B05 (tol 1e-2) and B06 (λ ignored) | Own bisection solver (no Newton) reproduces stella's float64 bmag to 2.94e-13 and all 258 artifact samples (R, Z ≤ 1.3e-6 m, \|B\| ≤ 7.1e-7) | PASS |
| G3 | stella test_2 (ρ 0.7, 25 samples): every zeta and bmag within half a unit of the 4th significant figure | `:169` `test_reproduces_stella_saved_bmag_to_printed_precision` and `:193` `test_reproduces_stella_float64_bmag`. Red for B01, B02, B04 (B_ref 2.604) and B19 (one reference bmag moved by one unit in the last place) | Own evaluation: 0 of 25 outside the half-unit, worst ratio 0.9736 (bmag) and 0.9227 (zeta), 25 of 25 equal after rounding; against float64 `out.nc` max \|Δ\| 2.940e-13; own max abs and rel error 0.0004867958 and 0.0004266396, equal to the artifact | PASS (still a tight pass, as in Run 1) |
| G4 | ρ 0.8 tubes: bean ζc 0°, triangular ζc 36°, θ* ∈ [−π, π], 129 samples, centred on the outboard midplane, with R, Z, x, y, z and \|B\|/B_ref | `:211` `test_artifact_tubes_129_samples_centered`. Red for B07 (α sign), B08 (128 samples), B09 (ζc 30°), B10 (ρ 0.7), B17 (\|B\| left in tesla), B18 (half a turn) | All 129 samples of both tubes against own solve: max \|ΔR\| 1.3e-6 m, \|ΔZ\| 1.3e-6 m, \|Δbmag\| 7.1e-7, x, y, z 3.4e-6 m, α + ιζ − θ* 8.8e-7 (7-s.f. rounding). Sample 64: θ* 0, ζ = ζc, Z 0, R = max of the cross-section. α = −ιζc | PASS |
| G5 | Gray mesh at s 0.64; plasma-boundary (s 1) cross-sections at each ζc; bean outboard midplane R at ζ 0 in [6.05, 6.25] m, Z ≈ 0 | `:271` `test_surface_and_bean_outboard_midplane`. Red for B20 (θ-major ordering). **Not red** for B13, B14 (duplicated seam), B15 (mesh at s 0.5), B16 (boundary at s 0.9): finding 2 | All 7200 mesh vertices against own s 0.64 evaluation: max 5.0e-7 m, φ-major, φ_i = 2πi/150, θ_j = 2πj/48. Seam gap equals the interior step (rows 0.246–0.265 m, columns 0.033–0.091 m), 7200 distinct vertices. Boundaries against own s 1: max 4.8e-7 m, closed. Bean midplane R 6.13248 m, Z 0 | PASS (the outcome holds; the test is loose) |
| G6 | `validation.acceptance129` = `blocked` with the D-007 reason | `:298` `test_acceptance129_is_blocked_not_passed`. Red for B11 (acceptance `passed`) and B12 (provenance `passed`) | Artifact: outcome `blocked`; details cite D-007, stella 6f60964d and "not in this repo"; `provenance.verification.outcome` is also `blocked`; every source sha256 equals the file | PASS |
| G7 | Three.js scene: gray surface; selected tube coloured by \|B\|; other tube muted; start, centre, end markers | `renderer/src/features/geometry/GeometryView.test.tsx:52` `G7 scene: …`. Asserts closed-torus topology of `surfaceTriangles` on an 8×6 grid (every edge in exactly two triangles, V − E + F = 0, both wrap edges present), the scene model in both themes, the real artifact's index count and marker indices, and the colour-bar title. Red for 12 of 16 mutations (F01–F09, F11–F13). The Three.js adapter is replaced by a recorder at `:28`, so the test covers the scene *model*: finding 1 | (a) Own topology check of the 14400 triangles for the real 150×48 mesh. (b) Scene model against own colormap built from the token literals. (c) The real scene graph from `FluxScene.buildContent` with three r187. (d) Screenshots, both selections, light and dark | PASS |
| G8 | Bean/triangular selector (keyboard accessible) switches the scene, the \|B\|(θ*) plot and the inset | `:136` `G8 …`. Real `SegmentedControl`, focus then ArrowRight and ArrowLeft; checks radio state, focus, scene model, chart series and inset title. Red for F20–F24. Not red for F25 and F27: finding 6 | Real artifact in jsdom (ArrowRight) and in a browser (click): coloured tube, markers, colour-bar range 0.917–1.263 → 0.916–1.282, inset ζ 0° → 36°, chart series, centre R 6.132 → 5.779 m all switch | PASS |
| G9 | Cross-section inset (sampled surface, dashed plasma boundary) and \|B\|(θ*) Plotly chart with units | `:163` `G9 …`. Inset layout numbers, dashed and solid stroke attributes, axis labels with units, chart x and y arrays, summary text. Red for F30–F33 and F36–F38. Not red for F34 and F35: finding 6. The Plotly adapter is replaced by a recorder at `:34` | Artifact: 129 of 129 sampled-surface points inside the s 1 boundary, both tubes. Screenshot: solid curve inside the dashed one, 74 px per 0.5 m on both axes, chart axes "Field-line angle θ* (rad)" and "Field strength \|B\| (B_ref)". The chart summary numbers equal own min, max and centre from the artifact | PASS |
| G10 | Validation panel: stella reference result (samples, max error, pass/fail); acceptance-129 shown as BLOCKED with reason, never as passed | `:205` `G10 …`. Red for F40 (read from `provenance.verification`), F41 and F42 (pill hard-coded), F44–F47 (max error, sample count, reason, callout). Not red for F43 (pass/fail hard-coded to Verified): finding 3 | Real artifact: pill `blocked`, reason and unblock step shown, no "Verified" or "passed" in that section. Cross cases on a mutated artifact: A (acceptance `blocked`, provenance `passed`) → still Blocked; B (acceptance `passed`, provenance `blocked`) → shows Verified (finding 7); C (tracer check false) → Failed | PASS |
| — | Three.js is lazy-loaded | no test (F16 passes the whole renderer gate): finding 4 | `dist`: entry chunk 344 kB holds no three code and reaches it only through a dynamic `import()` of `./three.module-….js` inside an effect; three is a separate 743 kB chunk; `index.html` does not preload it. Browser: `#/budget` loads no three; switching to `#/locate` fetches it. Import site `FluxScene.tsx:147`; the other references (`:7-14`) are type-only | PASS |
| — | Provenance and verification state next to the numbers; nothing replayed shown as live | no test (F48–F50 pass): finding 3 | DOM with the real artifact: badge "Derived, Blocked" on the scene panel with the full record behind it, "Derived" on the chart panel, Verified and Blocked pills in the validation panel, eyebrow "Locate the tubes · replay", shell "Replay · $0"; no `[data-status="live"]` and the word "live" does not occur in the view. The inset panel has no mark of its own (finding 8) | PASS |
| — | Boundary rule | `boundary:self-test`, `boundary:scan` stages | `python3 scripts/check_boundaries.py` → `boundary: OK (142 files scanned)`, exit 0 | PASS |
| — | Honesty: PRD numbers that did not reproduce are visible | G6, G10 | The one PRD acceptance number of this task (129 saved stella samples) is shown as BLOCKED with its reason and the step that would unblock it. The ρ 0.7, 25-sample check is labelled as such and is not presented as the PRD acceptance. The view has no fixture list, so nothing is hidden in one | PASS |

### Real output
```
<scratch> = C:\Users\admin\AppData\Local\Temp\claude\cab28ef23558f274\9a7f397a-27eb-4e8c-9851-59a90e804ccb\scratchpad\v01
Every command was started as   wsl.exe -e bash scripts/dev.sh bash <scratch>/<script>.sh
The line after "$" is what that script ran inside WSL. Lines starting with "#" are the verifier's notes, not output.

# ------------------------------------------------------------------ gates
$ cd /mnt/d/Labyrinth && bash scripts/verify.sh renderer      # shared tree, HEAD=2b1607e, 14:16:28Z, git status --short empty
 Test Files  19 passed (19)
      Tests  582 passed (582)
━━━ verify.sh summary (scope: renderer)
  PASS  boundary:self-test (1s)
  PASS  boundary:scan (28s)
  PASS  renderer:typecheck (14s)
  PASS  renderer:tests (76s)
  PASS  renderer:build (4s)
verify.sh: all stages passed.
VERIFY_RENDERER_SHARED_EXIT=0

$ cd ~/.cache/labyrinth-probes/v01 && bash scripts/verify.sh all      # run A1, copy of 2b1607e, 14:13Z; 1-minute load average 31.59 at 14:16:28Z, just after it ended
Error: [vitest-pool]: Failed to start forks worker for test files /home/qqbot/.cache/labyrinth-probes/v01/renderer/src/design/components/components.test.tsx.
Caused by: Error: [vitest-pool-runner]: Timeout waiting for worker to respond
# the same error for src/design/themes.test.ts, src/design/color.test.ts and src/design/designDoc.test.ts
 ✓ src/features/geometry/GeometryView.test.tsx (4 tests) 384ms
 Test Files  15 passed (15)
      Tests  491 passed (491)
     Errors  4 errors
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  docs:handoff (0s)
  PASS  scripts:tests (1s)
  PASS  main:lint (0s)
  PASS  main:tests (26s)
  PASS  artifacts:schema (0s)
  PASS  artifacts:fresh (0s)
  PASS  renderer:typecheck (14s)
  FAIL  renderer:tests (136s)
  PASS  renderer:build (7s)
verify.sh: FAILED — fix the stages above and re-run. Exiting 2.
VERIFY_ALL_COPY_EXIT=2

$ (same command, same copy)                                           # run A2, 14:19:29Z, load 10.59; tree hash 89e286b07eaa…
19 passed in 1.07s
105 passed in 27.15s
artifacts: schema-valid
artifacts: fresh (byte-identical rebuild)
 Test Files  19 passed (19)
      Tests  582 passed (582)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  docs:handoff (0s)
  PASS  scripts:tests (1s)
  PASS  main:lint (0s)
  PASS  main:tests (28s)
  PASS  artifacts:schema (0s)
  PASS  artifacts:fresh (0s)
  PASS  renderer:typecheck (21s)
  PASS  renderer:tests (177s)
  PASS  renderer:build (3s)
verify.sh: all stages passed.
VERIFY_ALL_COPY_EXIT=0

$ (same command, same copy, started detached by the verifier: setsid nohup bash … &)      # runs A3 14:49:45Z and A4 14:57:20Z (A4 on an idle machine)
FAILED main/tests/test_server.py::test_H1_signal_terminates_running_workers_before_exit[SIGINT]
FAILED main/tests/test_server.py::test_H1_shutdown_during_in_flight_launch[spawn-outlives-shutdown]
FAILED main/tests/test_server.py::test_H1_shutdown_during_in_flight_launch[late-spawn-cancelled]
3 failed, 102 passed in 114.80s (0:01:54)
 Test Files  19 passed (19)
      Tests  582 passed (582)
  FAIL  main:tests (115s)
# every other stage PASS. Output shown is A4; A3 failed the same three tests (3 failed, 102 passed in 114.75s)
VERIFY_ALL_COPY_EXIT=2
# cause (sig_probe.sh): the signal dispositions a gate inherits under the two launch modes
attached (as runs A1, A2, A5):
{'SIGINT': '<built-in function default_int_handler>', 'SIGTERM': '0', 'SIGHUP': '0', 'SIGQUIT': '0'}
detached with 'setsid nohup bash … &' (as runs A3, A4):
{'SIGINT': '1', 'SIGTERM': '0', 'SIGHUP': '1', 'SIGQUIT': '1'}
copy A test_server.py has the SIGINT reset line: 0   shared working tree: 1   HEAD: 0

$ (same command, same copy, attached)                                 # run A5, 15:05Z, after every probe; tree hash 89e286b07eaa… unchanged
19 passed in 0.77s
105 passed in 25.38s
 Test Files  19 passed (19)
      Tests  582 passed (582)
  PASS  main:tests (26s)
  PASS  renderer:tests (136s)
verify.sh: all stages passed.
VERIFY_ALL_COPY_EXIT=0

$ bash scripts/probe-copy.sh v01 && cd <copy> && bash scripts/verify.sh all && rm -rf <copy>      # fresh copy of HEAD=c6244ec, 15:10Z
21 passed in 0.85s
127 passed in 25.28s
 Test Files  19 passed (19)
      Tests  582 passed (582)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  docs:handoff (0s)
  PASS  scripts:tests (1s)
  PASS  main:lint (0s)
  PASS  main:tests (25s)
  PASS  artifacts:schema (0s)
  PASS  artifacts:fresh (1s)
  PASS  renderer:typecheck (10s)
  PASS  renderer:tests (150s)
  PASS  renderer:build (3s)
verify.sh: all stages passed.
VERIFY_ALL_HEAD_COPY_EXIT=0

# ------------------------------------------------------------------ named tests, each on its own (shared tree, HEAD=2b1607e, 14:28:48Z)
$ python3 scripts/check_boundaries.py
boundary: OK (142 files scanned)
EXIT=0
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py -v
collected 9 items
main/tests/test_geometry.py .........                                    [100%]
============================== 9 passed in 3.42s ===============================
EXIT=0
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py::test_vmec_reader_header
1 passed in 1.83s
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py::test_sfl_root_solve_roundtrip
1 passed in 1.65s
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py::test_reproduces_stella_saved_bmag_to_printed_precision
1 passed in 2.31s
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py::test_artifact_tubes_129_samples_centered
1 passed in 2.72s
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py::test_surface_and_bean_outboard_midplane
1 passed in 2.12s
$ python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py::test_acceptance129_is_blocked_not_passed
1 passed in 2.05s
$ npm --prefix renderer run -s test -- src/features/geometry/GeometryView.test.tsx -t "G7 " --reporter=verbose
 ✓ src/features/geometry/GeometryView.test.tsx > G7 scene: gray closed surface (seam wrapped), selected tube coloured by |B|, other muted, start/centre/end markers 206ms
      Tests  1 passed | 3 skipped (4)
EXIT=0
$ npm --prefix renderer run -s test -- src/features/geometry/GeometryView.test.tsx -t "G8 " --reporter=verbose
 ✓ src/features/geometry/GeometryView.test.tsx > G8 bean/triangular selector is keyboard accessible and switches the scene, the |B| plot and the inset 225ms
      Tests  1 passed | 3 skipped (4)
EXIT=0
$ npm --prefix renderer run -s test -- src/features/geometry/GeometryView.test.tsx -t "G9 " --reporter=verbose
 ✓ src/features/geometry/GeometryView.test.tsx > G9 cross-section inset (solid sampled surface, dashed boundary) and |B|(θ*) chart with units 160ms
      Tests  1 passed | 3 skipped (4)
EXIT=0
$ npm --prefix renderer run -s test -- src/features/geometry/GeometryView.test.tsx -t "G10 " --reporter=verbose
 ✓ src/features/geometry/GeometryView.test.tsx > G10 validation panel: stella reference result, and acceptance-129 shown as BLOCKED with its reason, never passed 221ms
      Tests  1 passed | 3 skipped (4)
EXIT=0
$ npm --prefix renderer run -s test -- src/features/geometry
 ✓ src/features/geometry/GeometryView.test.tsx (4 tests) 354ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
EXIT=0

# ------------------------------------------------------------------ git (read-only)
$ git log -1 --format="%h %ad %s" --date=iso 0884d0b
0884d0b 2026-11-19 22:03:32 +0000 status: 00 re-verify, 01 backend built and under verification
$ git ls-tree -r --name-only 0884d0b -- main/labyrinth_main/features/geometry main/tests/test_geometry.py artifacts/geometry.json
main/labyrinth_main/features/geometry/__init__.py
$ git log --format="%h %ad %s" --date=iso -- main/labyrinth_main/features/geometry
80888d4 2026-11-20 12:48:27 +0000 Backend data features: geometry, transport, forecast, budget, spatial (verified)
ecf14d5 2026-11-19 21:52:18 +0000 Scaffold Labyrinth: process boundary, exit-2 verify loop, contracts, agents
$ git diff --stat 80888d4 HEAD -- main/labyrinth_main/features/geometry main/tests/test_geometry.py artifacts/geometry.json contracts/geometry.schema.json contracts/common.schema.json data/raw
(end of diff --stat; empty = identical)
$ git show 80888d4:artifacts/geometry.json | sha256sum
3cd6a3d5cdb797edef8be1259b72a1047d8224d3ded3489bec4b90672b819d9c  -
$ git log --format="%h %ad %s" --date=iso 2b1607e..HEAD
c6244ec 2026-11-20 15:07:01 +0000 Wave 1: live-GX stop safety fixed and tested; whole-task verifier runs; review findings recorded
$ git diff --stat 2b1607e HEAD -- main/labyrinth_main/features/geometry main/labyrinth_main/common main/tests/test_geometry.py artifacts contracts data/raw renderer/src renderer/package.json renderer/package-lock.json renderer/vite.config.ts renderer/tsconfig.json
(end; empty = no change on these paths)

# ------------------------------------------------------------------ backend probe (probe_backend.py: own netCDF reader, own weights, own bisection; no labyrinth_main import)
G1 own reader: nfp=5 ns=99 mnmax=288 mnmax_nyq=288
   B_ref=2.604314434 T  a=0.494417 m
G3 input: torflux=0.49 nfield_periods=6.073867 nzed=24
   reference rows: 25; own samples: 25
   own bmag vs printed: worst |d|/half-unit = 0.9736; outside half-unit: 0/25; equal after rounding to 4 s.f.: 25/25
   own zeta vs printed: worst |d|/half-unit = 0.9227
   max |own bmag - printed| = 4.8680e-04
   own bmag vs stella float64 out.nc: max |d| = 2.940e-13 over 25 samples; own zed vs out.nc zed max |d| = 4.441e-16
   artifact stellaReference: samplesCompared=25 maxAbsError=0.0004867958 maxRelError=0.0004266396 allWithinPrintedPrecision=True
   own maxAbsError=0.0004867958 own maxRelError=0.0004266396
G4 own iota(0.64)=0.9101565 artifact surface.iota=0.9101565 rho=0.8 s=0.64
   tube ids: ['bean', 'triangular']
   bean       zc=0.0 nSamples=129 len=129 thetaStar[0]=-3.1415930 [-1]=3.1415930 monotone=True alpha=0.0000000 own -iota*zc=-0.0000000
      centre[64]: thetaStar=0.0 zeta=0.0000000 (zc=0.0000000) R=6.132478 Z=0.0; max crossSection R=6.132478
      all 129 samples vs own solve: max|dR|=1.13e-06 max|dZ|=6.77e-07 max|d bmag|=7.06e-07 max|d x,y,z|=2.85e-06 max|alpha+iota*zeta-thetaStar|=8.42e-07
      bmag min=0.9170504 max=1.2630680 bmagRange=[0.9170504, 1.263068]; dzeta span=6.9034120 own 2pi/iota=6.9034123
      crossSection: n=129 closed=True
   triangular zc=36.0 nSamples=129 len=129 thetaStar[0]=-3.1415930 [-1]=3.1415930 monotone=True alpha=-0.5718682 own -iota*zc=-0.5718682
      centre[64]: thetaStar=0.0 zeta=0.6283185 (zc=0.6283185) R=5.779406 Z=0.0; max crossSection R=5.779406
      all 129 samples vs own solve: max|dR|=1.28e-06 max|dZ|=1.29e-06 max|d bmag|=6.33e-07 max|d x,y,z|=3.40e-06 max|alpha+iota*zeta-thetaStar|=8.82e-07
      bmag min=0.9159186 max=1.2820820 bmagRange=[0.9159186, 1.282082]; dzeta span=6.9034130 own 2pi/iota=6.9034123
      crossSection: n=129 closed=True
G5 nTheta=48 nPhi=150 len(positions)=21600 expected=21600
   all 7200 mesh vertices vs own s=0.64 evaluation (phi-major, phi_i=2pi i/nPhi, theta_j=2pi j/nTheta): max|d|=5.00e-07
   seam not duplicated: |row0-row(nPhi-1)| min=0.2461 max=0.2646 m (interior row step min=0.2461 max=0.2646);
                        |col0-col(nTheta-1)| min=0.0327 max=0.0906 m (interior col step min=0.0327 max=0.0906)
   distinct vertices: 7200 of 7200
   bean outboard midplane (phi 0, theta 0): R=6.13248 Z=0.0 y=0.0
   boundary[bean] n=129 closed=True vs own s=1: max|d|=4.78e-07; R 5.515..6.174 Zmax 0.832
   boundary[triangular] n=129 closed=True vs own s=1: max|d|=4.75e-07; R 4.612..5.928 Zmax 0.457
G6 validation.acceptance129.outcome='blocked'
   details: BLOCKED (decision D-007): the PRD acceptance test compares bean |B| with 129 saved stella samples at rho 0.8, but those samples are not in this repo or at the cited stella commit 6f60964d (only rho 0.7 W7-X VMEC outputs with 13-25 samples exist there: test_2, test_5, test_7). The tracer is instead validated against stella's saved rho 0.7 geometry (25 samples). Unblock: add the stella .geometry/.out.nc file holding the 129 samples to data/raw/.
   provenance.kind='derived' provenance.verification.outcome='blocked'
   source data/raw/wout_w7x_kjm.nc: sha256 matches file = True
   source data/raw/stella_test2_vmec_geometry.geometry: sha256 matches file = True
   source data/raw/stella_test2_vmec_geometry.out.nc: sha256 matches file = True
artifact sha256: 3cd6a3d5cdb797edef8be1259b72a1047d8224d3ded3489bec4b90672b819d9c
PROBE_EXIT=0

# ------------------------------------------------------------------ backend mutations (mutate.py backend; probe copy; python3 -m pytest -q -p no:cacheprovider main/tests/test_geometry.py)
BASELINE rc=0 -> [] 9 passed in 0.52s
  RED      B01 [G1/G3] |B| read on the full grid
  RED      B02 [G1/G3] lambda read on the full grid
  RED      B03 [G1] R read on the half grid
  RED      B04 [G3] B_ref = 2.604 (rounded header value)
  RED      B05 [G2] Newton tolerance 1e-2
  RED      B06 [G2] tracer ignores lambda (theta = theta*)
  RED      B07 [G4] alpha sign flipped
  RED      B08 [G4] 128 samples
  RED      B09 [G4] triangular tube centred at 30 deg
  RED      B10 [G4] rho 0.7
  RED      B11 [G6] acceptance129 outcome passed
  RED      B12 [G6] provenance outcome passed
  SURVIVED B13 [G5] surface mesh duplicates the phi seam (linspace incl. endpoint)
  SURVIVED B14 [G5] surface mesh duplicates the theta seam
  SURVIVED B15 [G5] surface mesh built at s 0.5 instead of 0.64
  SURVIVED B16 [G5] boundary cross-sections at s 0.9 instead of 1
  RED      B17 [G4] bmag left in tesla (not divided by B_ref)
  RED      B18 [G4] tube spans half a poloidal turn
  RED      B19 [G3] reference file: one printed bmag changed by one unit in the last place
  RED      B20 [G5] surface mesh theta-major (phi and theta loops swapped)
RESTORED rc=0 -> [] 9 passed in 0.47s
restored sha256 identical to pristine: True
# which tests went red, three examples
B01 failed=['test_acceptance129_is_blocked_not_passed', 'test_artifact_tubes_129_samples_centered', 'test_reproduces_stella_float64_bmag', 'test_reproduces_stella_saved_bmag_to_printed_precision', 'test_vmec_reader_header']
B11 failed=['test_acceptance129_is_blocked_not_passed']
B20 failed=['test_surface_and_bean_outboard_midplane']

# ------------------------------------------------------------------ frontend probes (zzprobe.test.tsx ran in the probe copy; analyze_frontend.py is the verifier's own check of what it dumped)
== surface triangulation produced by model.surfaceTriangles(150, 48)
  [ok] index count = 6 * nPhi * nTheta — 43200 indices, 14400 triangles (expected 14400)
  [ok] index range 0..V-1 — min 0 max 7199
  [ok] every vertex used, each exactly 6 times (regular closed grid) — 7200 of 7200 vertices used; valence set [6]
  [ok] no index-degenerate triangle
  [ok] no zero-area triangle on the real positions — area min 3.405e-03 max 1.163e-02 m^2, total 104.36 m^2
  [ok] every edge shared by exactly 2 triangles (closed surface, no boundary edge) — 21600 edges; multiplicities {2: 21600}
  [ok] consistent winding (each directed edge once, its reverse once)
  [ok] Euler characteristic V - E + F = 0 (torus) — 7200 - 21600 + 14400 = 0
  [ok] one connected component
  [ok] every edge joins periodic grid neighbours (no long edge across the torus) — 0 bad edges
  [ok] each of the nPhi*nTheta periodic cells is covered by exactly 2 triangles on its 4 corners — 7200 cells
  [ok] phi seam closed: 2*nTheta triangles join row nPhi-1 to row 0 — 96 (expected 96)
  [ok] theta seam closed: 2*nPhi triangles join column nTheta-1 to column 0 — 300 (expected 300)
  [ok] longest triangle edge is a grid step or cell diagonal (< 0.30 m), not a chord across the surface — edge length min 0.0269 max 0.2823 m
  (contrast: a non-wrapping triangulation would have 14006 triangles and 392 boundary edges)
== wireframe produced by model.surfaceWire(150, 48)
  [ok] segment count = 50 poloidal circles * 48 + 24 toroidal curves * 150 — 6000 (expected 6000)
  [ok] every wire curve is closed (all wire vertices have even degree) — degrees {4: 1200, 2: 3600}
  [ok] wire includes the wrap segments in both directions
== scene model (model.buildSceneModel) vs own computation from the artifact + token literals
  [ok] bean/light: selected tube has per-sample colours = colormap((|B|-min)/(max-min)) — max |d| 2.73e-08; |B|/B_ref 0.9171..1.2631; bmagRange in artifact [0.9170504, 1.263068]
  [ok] bean/light: other tube (triangular) has NO |B| colours, is muted (opacity < 1) and thinner — opacity 0.35 radius 0.028 vs selected 0.044800000000000006 colour #a8482a
  [ok] bean/light: markers start/centre/end at samples 0 / 64 (theta*=0) / 128 of the selected tube
  [ok] bean/light: surface colours are the gray tokens and independent of the selection — line #b8c6cc fill #eef2f4 (HLS saturation 0.16, 0.21; channel spread 0.078)
  [ok] triangular/dark: selected tube has per-sample colours = colormap((|B|-min)/(max-min)) — max |d| 2.90e-08; |B|/B_ref 0.9159..1.2821; bmagRange in artifact [0.9159186, 1.282082]
  [ok] triangular/dark: surface colours are the gray tokens and independent of the selection — line #3c4d55 fill #162228 (HLS saturation 0.17, 0.29; channel spread 0.098)
  [ok] selection changes what is highlighted (coloured tube and markers differ; surface identical)
# the same checks pass for triangular/light and bean/dark
== real Three.js scene graph from FluxScene.buildContent (three r187, light theme)
  bean: children = [('Mesh', 'BufferGeometry'), ('LineSegments', 'BufferGeometry'), ('Mesh', 'TubeGeometry'), ('Mesh', 'TubeGeometry'), ('Mesh', 'BoxGeometry'), ('Mesh', 'BoxGeometry'), ('Mesh', 'SphereGeometry'), ('Mesh', 'SphereGeometry'), ('Mesh', 'ConeGeometry'), ('Mesh', 'ConeGeometry')]
  [ok] bean: surface fill mesh = 7200 vertices, 43200 indices, gray token colour, no vertex colours — colour #eef2f4 opacity 0.35
  [ok] bean: surface wireframe = LineSegments, 12000 indices, gray token colour, no vertex colours — colour #b8c6cc
  [ok] bean: bean tube follows the artifact samples — 513 rings; max distance of a ring centre from the sample polyline 7.32 mm
  [ok] bean: SELECTED tube (bean) carries per-vertex colours that equal colormap(|B|) at the nearest point of the field line (criterion: < 0.02 sRGB within 0.6 of one sample spacing, and > 20x below a 4-sample displacement) — max sRGB |d| 0.0128 allowing a shift of <= 0.6 sample (largest shift needed 0.20); 0.0404 with no shift allowed; 0.0002 when the neighbouring samples' colours (not |B|) are interpolated; contrast: displaced by 4 samples 0.62; 513 rings; within-ring spread 0.0e+00; opacity 1
  [ok] bean: UNSELECTED tube (triangular) has no vertex colours, flat identity colour, transparent — colour #a8482a opacity 0.35
  [ok] bean: markers = box (start, sample 0), sphere (centre, sample 64), cone (end, sample 128), each with a halo, on the SELECTED tube — [('BoxGeometry', 1), ('BoxGeometry', 1.45), ('SphereGeometry', 1), ('SphereGeometry', 1.45), ('ConeGeometry', 1), ('ConeGeometry', 1.45)]
  [ok] triangular: SELECTED tube (triangular) carries per-vertex colours that equal colormap(|B|) at the nearest point of the field line (criterion: < 0.02 sRGB within 0.6 of one sample spacing, and > 20x below a 4-sample displacement) — max sRGB |d| 0.0163 allowing a shift of <= 0.6 sample (largest shift needed 0.26); 0.0302 with no shift allowed; 0.0002 when the neighbouring samples' colours (not |B|) are interpolated; contrast: displaced by 4 samples 0.59; 513 rings; within-ring spread 0.0e+00; opacity 1
  [ok] triangular: UNSELECTED tube (bean) has no vertex colours, flat identity colour, transparent — colour #0b7f80 opacity 0.35
== DOM rendered by the real GeometryView (adapters recorded), real artifact
  -- real artifact, bean (default)
     provenance badge: Provenance of field-line geometry: Derived, Blocked
     pills: [('derived', 'Derived', 'Field lines on the ρ = 0.8 flux surface'), ('blocked', 'Blocked', 'Field lines on the ρ = 0.8 flux surface'), ('derived', 'Derived', 'Field strength along the line, |B|(θ*)'), ('passed', 'Verified', 'Tracer vs stella saved geometry (ρ 0.7)'), ('blocked', 'Blocked', 'PRD acceptance: bean |B| vs all 129 saved stella samples (ρ 0.8)')]
     acceptance129 pill: blocked / 'Blocked'
     live pill present: False; word 'live' in text: False; eyebrows: ['Locate the tubes · replay', 'Bean tube', 'Bean tube', 'Locate the tubes']
     colour bar: Colour bar: Bean (ζ = 0°) coloured by |B| / B_ref from 0.917 (dark) to 1.263 (light) | text '|B| / Bref0.9171.0901.263'
     stats: ['Centre R: 6.132 m', 'Centre Z: 0.000 m', 'Field-line label α: 0.0000 rad', 'Samples: 129', 'Samples compared: 25', 'Max |Δ| in |B|: 0.000487 B ref', 'Max relative Δ: 0.0427 %']
  props bean: {"sceneSelected": "bean", "colouredTube": ["bean"], "mutedTube": ["triangular@0.35"], "chartSeries": "Bean (ζ = 0°): |B| at 129 samples", "chartN": 129, "chartY0": 1.060369, "chartAxes": ["Field-line angle θ* (rad)", "Field strength |B| (B<sub>ref</sub>)"]}
  -- real artifact, triangular (keyboard ArrowRight)
     colour bar: Colour bar: Triangular (ζ = 36°) coloured by |B| / B_ref from 0.916 (dark) to 1.282 (light) | text '|B| / Bref0.9161.0991.282'
     stats: ['Centre R: 5.779 m', 'Centre Z: 0.000 m', 'Field-line label α: minus 0.5719 rad', 'Samples: 129', 'Samples compared: 25', 'Max |Δ| in |B|: 0.000487 B ref', 'Max relative Δ: 0.0427 %']
  props triangular: {"sceneSelected": "triangular", "colouredTube": ["triangular"], "mutedTube": ["bean@0.35"], "chartSeries": "Triangular (ζ = 36°): |B| at 129 samples", "chartN": 129, "chartY0": 1.067601, "chartAxes": ["Field-line angle θ* (rad)", "Field strength |B| (B<sub>ref</sub>)"]}
  -- CASE A: validation.acceptance129=blocked, provenance.verification.outcome=passed
     provenance badge: Provenance of field-line geometry: Derived, Verified
     acceptance129 pill: blocked / 'Blocked'
  -- CASE B: validation.acceptance129=passed, provenance.verification.outcome=blocked
     provenance badge: Provenance of field-line geometry: Derived, Blocked
     acceptance129 pill: passed / 'Verified'
     acceptance129 text: PRD acceptance: bean |B| vs all 129 saved stella samples (ρ 0.8)VerifiedBLOCKED (decision D-007): the PRD acceptance test compares bean |B| with 129 saved stella samples at rho 0.8, but those samples are not in this repo or at the cited stella commit 6f60964d 
  -- CASE C: stellaReference.allWithinPrintedPrecision=false
     pills: [('derived', 'Derived', 'Field lines on the ρ = 0.8 flux surface'), ('blocked', 'Blocked', 'Field lines on the ρ = 0.8 flux surface'), ('derived', 'Derived', 'Field strength along the line, |B|(θ*)'), ('failed', 'Failed', 'Tracer vs stella saved geometry (ρ 0.7)'), ('blocked', 'Blocked', 'PRD acceptance: bean |B| vs all 129 saved stella samples (ρ 0.8)')]
FRONTEND PROBE: ALL CHECKS OK
ANALYZE_EXIT=0
$ python3 -I <scratch>/probe_inset.py /mnt/d/Labyrinth
bean       zetaDeg=0.0 sampled-surface points inside the s=1 boundary: 129/129; closed polylines: True, True; tube centre (sample 64: R 6.132478, Z 0.0) lies on the sampled curve within 0.0e+00 m; R range sampled 5.649..6.132, boundary 5.515..6.174
           chart: 129 samples, theta* -3.142..3.142; |B| min 0.9171 at theta* -2.847, max 1.2631 at theta* -2.209; centre 1.0876
triangular zetaDeg=36.0 sampled-surface points inside the s=1 boundary: 129/129; closed polylines: True, True; tube centre (sample 64: R 5.779406, Z 0.0) lies on the sampled curve within 0.0e+00 m; R range sampled 4.721..5.779, boundary 4.612..5.928
           chart: 129 samples, theta* -3.142..3.142; |B| min 0.9159 at theta* -2.258, max 1.2821 at theta* -2.847; centre 0.9833
# UI text for the same numbers (browser, static build):
#   Bean (ζ = 0°): 129 samples over θ* −3.142 to 3.142 rad. |B| ranges from 0.9171 B_ref (θ* −2.847 rad) to 1.2631 B_ref (θ* −2.209 rad); centre (θ* 0) 1.0876 B_ref.
#   Triangular (ζ = 36°): 129 samples over θ* −3.142 to 3.142 rad. |B| ranges from 0.9159 B_ref (θ* −2.258 rad) to 1.2821 B_ref (θ* −2.847 rad); centre (θ* 0) 0.9833 B_ref.

# ------------------------------------------------------------------ frontend mutations (mutate.py frontend; probe copies; npm --prefix renderer run -s test -- src/features/geometry/GeometryView.test.tsx --reporter=json)
BASELINE rc=0 -> {'G7': 'passed', 'G8': 'passed', 'G9': 'passed', 'G10': 'passed'}
# The harness ran as three pieces: a first attached run (stopped by the verifier after F01, then restarted detached) and two
# detached streams in the copies v01 and v01b. The F01 line is rewritten in the summary format; its log line was
#   F01 [G7] no phi wrap in surfaceTriangles (open seam between last and first phi row)  -> RED (target test red) rc=1 failed=['G7']
# The other 42 lines are the two streams' SUMMARY lines, merged in id order.
  RED      F01 [G7] no phi wrap in surfaceTriangles (open seam between last and first phi row)
  RED      F02 [G7] no theta wrap in surfaceTriangles (open seam between last and first theta column)
  RED      F03 [G7] gridIndex does not wrap theta (flat index runs into the next phi row)
  RED      F04 [G7] gridIndex clamps phi instead of wrapping (degenerate seam triangles)
  RED      F05 [G7] selected tube gets no |B| colours
  RED      F06 [G7] both tubes coloured by |B| (other tube not muted)
  RED      F07 [G7] unselected tube opacity 1
  RED      F08 [G7] |B| colour normalised by a fixed [0, 2] instead of the tube's bmagRange
  RED      F09 [G7] surface wireframe takes the bean series colour instead of gray
  SURVIVED F10 [G7] surface FILL takes the bean series colour instead of gray
  RED      F11 [G7] centre marker placed at sample 0
  RED      F12 [G7] markers taken from the unselected tube
  RED      F13 [G7] colour bar loses its |B| / B_ref title
  SURVIVED F14 [G7] colour bar loses its numeric ticks (unlabelled scale)
  SURVIVED F15 [G7] FluxScene adapter paints the surface fill in a tube colour (adapter is mocked in tests)
  SURVIVED F16 [G7] three imported statically (no lazy load)
  RED      F20 [G8] selector onChange is a no-op
  RED      F21 [G8] |B| chart always shows the bean tube
  RED      F22 [G8] cross-section inset always shows the bean tube
  RED      F23 [G8] scene model always built for bean
  RED      F24 [G8] SegmentedControl ignores the keyboard
  SURVIVED F25 [G8] inset plasma boundary stays the bean boundary after switching
  SURVIVED F27 [G8] colour-bar range stays the bean range after switching
  RED      F30 [G9] plasma boundary not dashed
  RED      F31 [G9] |B| axis loses its unit
  RED      F32 [G9] theta* axis loses its unit
  RED      F33 [G9] chart plots R instead of |B|
  SURVIVED F34 [G9] inset Z axis drawn at half scale (unequal aspect)
  SURVIVED F35 [G9] inset draws the boundary curve in place of the sampled surface
  RED      F36 [G9] inset R axis loses its unit
  RED      F37 [G9] inset boundary path built from the sampled surface
  RED      F38 [G9] chart x axis uses zeta instead of theta*
  RED      F40 [G10] acceptance-129 read from provenance.verification instead of validation.acceptance129
  RED      F41 [G10] acceptance-129 pill hard-coded to blocked
  RED      F42 [G10] acceptance-129 pill hard-coded to passed
  SURVIVED F43 [G10] stella-reference pill hard-coded to Verified (ignores allWithinPrintedPrecision)
  RED      F44 [G10] max error shown as 0
  RED      F45 [G10] samples compared shown as 129
  RED      F46 [G10] blocked reason text dropped
  RED      F47 [G10] blocked callout not rendered for a blocked outcome
  SURVIVED F48 [G10] provenance badge removed from the scene panel
  SURVIVED F49 [G10] scene panel eyebrow says live instead of replay
  SURVIVED F50 [G10] chart panel shows a LIVE pill on replayed data
RESTORED rc=0 -> {'G7': 'passed', 'G8': 'passed', 'G9': 'passed', 'G10': 'passed'}
restored sha256 identical to pristine: True
# how three of them failed
F01 G7: AssertionError: expected false to be true // Object.is equality
F03 G7: AssertionError: expected 48 to be 47 // Object.is equality
F41 G10: AssertionError: expected null not to be null
# all 12 survivors applied together (type-clean variants; F14 as reversed tick labels), then the whole renderer gate, probe copy v01b, 15:01:42Z
$ bash scripts/verify.sh renderer
 ✓ src/features/geometry/GeometryView.test.tsx (4 tests) 222ms
 Test Files  19 passed (19)
      Tests  582 passed (582)
dist/assets/index-CwJbStGj.js             1,087.43 kB │ gzip:   296.24 kB
dist/assets/plotly.min-Cm9H_uKN.js        4,651.96 kB │ gzip: 1,422.29 kB
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  renderer:typecheck (10s)
  PASS  renderer:tests (142s)
  PASS  renderer:build (3s)
verify.sh: all stages passed.
VERIFY_RENDERER_MUTANT_EXIT=0
mutant entry chunk: index-CwJbStGj.js 1087431 bytes; THREE.* message strings inside: 4; files named three*: 0
# a first attempt at 14:48:31Z exited 2 because the shared renderer/node_modules was being reinstalled (14:49:49–14:50:37Z):
Error: Cannot find module '/mnt/d/Labyrinth/renderer/node_modules/vitest/suppress-warnings.cjs'

# ------------------------------------------------------------------ lazy loading of three
$ ls -l renderer/dist/assets          # bytes, shared dist; the probe-copy builds produced the same file names
10528 Gallery-FHFM4YrV.js
3795 Gallery-HuXzu4Bj.css
61442 index-2hdb9thG.css
344213 index-D6civ2KJ.js
4651969 plotly.min-CDaxrom7.js
599 rolldown-runtime-WkwZ5CU-.js
742801 three.module-CeVBJVoU.js
== import( occurrences in entry
      1 import(`./Gallery-FHFM4YrV.js`)
      2 import(`./plotly.min-CDaxrom7.js`)
      1 import(`./three.module-CeVBJVoU.js`)
== library-body signatures (strings that exist only inside three itself)
index-D6civ2KJ.js: THREE.* message strings=0  isWebGLRenderer/gl_Position occurrences=0
three.module-CeVBJVoU.js: THREE.* message strings=4  isWebGLRenderer/gl_Position occurrences=15
== modulepreload links
<link rel="modulepreload" crossorigin href="/assets/rolldown-runtime-WkwZ5CU-.js">
# browser pane, fresh tab, performance.getEntriesByType('resource') after loading http://127.0.0.1:4173/#/budget
"/assets/index-D6civ2KJ.js script","/assets/rolldown-runtime-WkwZ5CU-.js other","/assets/index-2hdb9thG.css link","/artifacts/budget.json fetch","/api/live/status fetch","/api/live/status fetch"
# then after switching the same tab to #/locate
…,"/artifacts/geometry.json fetch","/assets/plotly.min-CDaxrom7.js script","/assets/three.module-CeVBJVoU.js script"],"canvases":["803x438 in geo-scene__canvas"]

# ------------------------------------------------------------------ screenshots
Start-Process -FilePath "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" -ArgumentList @("--headless=new","--no-first-run","--hide-scrollbars","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--user-data-dir=<scratch>\profile","--window-size=1440,2400","--virtual-time-budget=15000","--screenshot=<scratch>\locate_bean.png","http://127.0.0.1:4173/#/locate") -Wait -NoNewWindow
326462 bytes written to file <scratch>\locate_bean.png
# served artifact: sha256 3cd6a3d5cdb797edef8be1259b72a1047d8224d3ded3489bec4b90672b819d9c (same as the committed one)
# WebGL rendered (software). Seen: closed gray wireframe torus; bean line coloured dark blue to yellow, triangular line faint;
# square, circle and triangle markers; colour bar "|B| / B_ref" 0.917, 1.090, 1.263; pills Derived and Blocked beside the title;
# inset with a solid curve inside a dashed one; chart with both axis titles and units; validation panel: Verified (25, 0.000487 B_ref,
# 0.0427 %, 2.9 × 10^-13) and Blocked with the D-007 reason and "To unblock: …". Header: "Replay · $0".
# Triangular selection and the dark theme were looked at in the browser pane (click on the radio; prefers-color-scheme emulation).

# ------------------------------------------------------------------ tree state at the end
$ git status --short
 M tasks/01-geometry/VERIFY.md
probe copies left that belong to this verifier: 0
```

### Findings
No product defect was found: every outcome holds on the committed artifact and in the running build. The findings are about what the tests would not notice, and about the gates.

**Major (test gaps)**
1. **The Three.js and Plotly adapters are never executed by a test.** `GeometryView.test.tsx:28-39` replaces `./FluxScene` and `./PlotlyChart` with recorders, `renderer/src/shell/App.test.tsx:10` replaces the whole view, and no other test imports this folder. So `FluxScene.tsx:28-112` (`buildContent`: materials, the per-ring \|B\| colour mapping, marker shapes) and `PlotlyChart.tsx:21-59` have no coverage. F15 (the adapter paints the surface in a tube colour) passes the full renderer gate. The G7 test is a real test of the scene model (12 mutations turn it red), but that the model becomes the right Three.js objects rests on probe (c) and the screenshots of this run. Fix: export `buildContent` and add a node-environment test that builds it with real `three`, as probe (c) does, asserting gray materials, vertex colours on the selected tube only and six marker meshes; mock `three` and `plotly.js-dist-min` at the library level, as the transport view does, instead of the adapter modules.
2. **The G5 backend test does not pin what G5 states.** `main/tests/test_geometry.py:271-294`: four of five G5 mutations pass all nine tests — a duplicated φ seam (B13), a duplicated θ seam (B14), the mesh built at s 0.5 (B15), the boundary taken at s 0.9 (B16). The renderer's triangulation depends on the no-seam convention (`contracts/geometry.schema.json:33`). The committed artifact is right (probe above), and `artifacts:fresh` only proves that the artifact equals the code. Fix: compare every mesh vertex with `_Independent(0.64)` and both boundary curves with `_Independent(1.0)`; assert that row nPhi−1 differs from row 0, column nTheta−1 from column 0, and that row 1 sits at φ = 2π/nPhi.
3. **Nothing tests the failing branch of the tracer check or the honesty labels of this view.** These pass every test: F43 (pill hard-coded to Verified whatever `allWithinPrintedPrecision` says, `ValidationPanel.tsx:35-43`), F48 (provenance badge removed, `GeometryView.tsx:62`), F49 (eyebrow says live, `GeometryView.tsx:59`), F50 (a LIVE pill on the replayed chart, `GeometryView.tsx:129`). The code is right today: case C renders Failed, there is no live pill, the eyebrow says replay. Fix: in G10 render a fixture with `allWithinPrintedPrecision: false` and expect Failed; assert the provenance badge's accessible name, the replay eyebrow and the absence of `[data-status="live"]`.

**Minor**
4. **Lazy loading of three has no guard.** F16 (static import, `FluxScene.tsx:147`) passes typecheck, all 582 tests and the build; the entry chunk grows from 344 kB to 1087 kB. Fix: a build test that fails when the entry chunk contains a three-only string or exceeds a size budget.
5. **G7 does not assert the surface fill colour or the colour-bar ticks.** F10 (`model.ts:167`) and F14 (`ColorBar.tsx:14-18`) pass; reversed tick labels pass too. The test checks only `surface.line` (`GeometryView.test.tsx:84`) and the bar's title and gradient (`:130-132`). Fix: assert `surface.fill` against the token and the three tick texts against `bmagRange`.
6. **G8 and G9 do not look at the curves or the scale after a switch.** These pass: F25 (dashed boundary stays the bean one, `GeometryView.tsx:115`), F27 (colour-bar range stays the bean one, `GeometryView.tsx:53`), F34 (Z drawn at half scale although the subtitle says "equal R and Z scale", `model.ts:368`), F35 (the component draws the boundary path as the sampled surface, `CrossSectionInset.tsx:56`). The fixture gives both tubes the same \|B\| values (`fixture.ts:13`), so a stale range could not be seen even if it were asserted. Fix: give the fixture tubes different \|B\|; after ArrowRight assert the colour-bar label and the two path `d` attributes against `insetLayout` for the triangular tube; assert `Y` scale = `X` scale.
7. **The view shows whatever outcome the artifact carries for acceptance-129.** With `validation.acceptance129.outcome: "passed"` the panel shows a Verified pill beside details that still begin with BLOCKED (case B; `ValidationPanel.tsx:18-19,71-83`). It reads the right field and ignores `provenance.verification.outcome` (case A), as `interface.md` §2 asks. Only the backend test stops `passed` (B11); the schema allows it (`contracts/geometry.schema.json:115-118`, already listed in `interface.md` §10). Fix: tighten the schema to `const: "blocked"` by a decision entry until the 129 samples exist.
8. **Two provenance marks are weaker than the rule "next to every number".** The chart panel's pill is the literal `derived` (`GeometryView.tsx:129`), not `g.provenance.kind`. The inset panel (`GeometryView.tsx:108-122`) shows four numbers with no mark in that panel. Fix: pass `g.provenance.kind` and add the badge or a pill to the inset panel.
9. **The float64 figure is scraped from prose.** `model.ts:397-402` reads "2.9e-13 over 25 samples" out of `provenance.verification.details` with a regex; G10 checks the regex against fixture text only (`GeometryView.test.tsx:207`, `fixture.ts:70-72`). If the backend rewords the sentence the line disappears without a failing test. Fix: assert `float64Match(real.provenance.verification.details)` is not null in the part of G7 that loads the real artifact, or add a structured field by a contract change.
10. **Gate runs that were red (none in a geometry test).** A1: four vitest worker forks failed to start while seven agents had the load average near 30; all 491 tests that ran passed; exit 2. A3, A4: three `main/tests/test_server.py::test_H1_*` tests timed out because the verifier started those two runs detached, which hands the gate an ignored SIGINT; the test file at 2b1607e does not reset it, the one at c6244ec does (`main/tests/test_server.py:440`). The same bytes are green when started normally (A2, A5), and so is c6244ec. For the maintainer: `verify.sh` can go red under heavy parallel load with no failing assertion.
11. **Record keeping.** Until this run, this file described a pre-commit state of the backend (artifact `add126aac31f…`) while `status.md` and the TASK status line called G1–G6 verified at the committed state (`3cd6a3d5cdb7…`).

**Run 1 findings, status now.** 1 (lint errors outside geometry): gone, `main:lint` passes. 2 (tight G3 pass): unchanged, 0.9736 of the half-unit. 3 (provenance outcome `passed`): fixed, `main/labyrinth_main/features/geometry/artifact.py:110`, asserted at `main/tests/test_geometry.py:307-308`. 4 (weak spots): the G1 test now catches \|B\| on the wrong grid (B01) and the G4 test re-derives every 8th sample; the schema still allows `passed` (finding 7). 5: unchanged and correct.

**A note on probe (c).** The first criterion for the tube colours (0.03 sRGB with no shift allowed) failed at 0.040 and 0.030. The spline parameter is not arc length inside a segment, so the adapter's colour sits up to 0.26 of one sample spacing away from the chord projection used by the probe. Allowing 0.6 of a spacing gives 0.013 and 0.016, against 0.62 and 0.59 for a displacement of four samples, and 0.0002 when the two neighbouring samples' colours are interpolated, which is what the adapter does (`FluxScene.tsx:71-76`). The criterion was changed after seeing the first result; the numbers are given so the reader can judge.

**Not checked.** WebGL on a real GPU and in browsers other than Chromium-based ones (software rendering was used). Pointer-drag orbit; keyboard orbit only through `orbitForKey` in the G7 test. Plotly hover text. Screen-reader output. The 129 saved stella samples themselves (blocked, D-007).

**Basis of the verdict.** `verify.sh renderer` on the shared tree exits 0, and `verify.sh all` exits 0 on the verified bytes (A2, A5) and on c6244ec. Three other runs on the same bytes exited 2 with no failing geometry test: one under a load average near 30 (A1) and two that the verifier started with SIGINT ignored (A3, A4); see finding 10. Each of G1–G10 has a named test that asserts the outcome and goes red when the outcome is broken (47 of 63 mutations). The independent probes agree with every outcome. Findings 1–3 are gaps in what the tests cover, not failures of the outcomes.

Verdict: PASS

## Run 3 — whole task
Verifier run: 2026-11-20, commit 3faed3a

**Scope (short, as the owner asked).** `git status --short` showed no change under the owned paths (`main/labyrinth_main/features/geometry/`, `renderer/src/features/geometry/`), `main/tests/test_geometry.py`, `artifacts/geometry.json` or `contracts/geometry.schema.json`; only `status.md` and other tasks' VERIFY.md files were modified in the shared tree. The gate evidence is the maintainer's `verify.sh all` at 3faed3a on this tree: exit 0, 11 of 11 stages (boundary self-test 134 shapes, scripts 71 passed, ruff clean, main 331 passed, artifacts schema + fresh, tsc clean, vitest 1350 passed, vite build OK). This run did not repeat it. It re-ran this task's tests, made one independent probe per outcome group and spent five mutations on the five Run 2 gaps that matter for the outcomes (B15, B13, F15, F25, F43 survived in Run 2).

**What changed since Run 2 (2b1607e).** The tracer code (`vmec.py`, `fieldline.py`, `tubes.py`) is unchanged. `artifact.py` and `stella_reference.py` gained the structured float64 check `validation.float64Reference` (D-023 §4). The contract fixes `acceptance129.outcome` at `const "blocked"` (`contracts/geometry.schema.json:130-134`, D-023 §3). `FluxScene.tsx` only exports `buildContent` and gained comments. The tests were extended for Run 2 findings 1–9. Run 2's 20 backend mutations of the tracer were not repeated: the tracer code is unchanged and the assertions that caught them are still in the tests.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader: nfp 5, ns 99; R and Z on the full grid, bmag and lambda on the half grid, at any s | `main/tests/test_geometry.py:92` `test_vmec_reader_header`: header, a_ref, B_ref, 1/iota(0.49), stella radial weights including extrapolation, and R, Z, bmag at s 0.64 against an np.interp evaluation to 1e-12. Passed | Own netCDF reader: nfp 5, ns 99, 288 modes, B_ref 2.604314434 T, a 0.494417 m. Own iota(0.64) 0.9101565, the same as the artifact | PASS |
| G2 | Newton solve of theta* = theta + lambda, tol 1e-12, returning samples | `:132` `test_sfl_root_solve_roundtrip` and `:149` `test_sfl_root_solve_falls_back_to_bracketing`. Passed. Code unchanged; Run 2 turned them red with B05 and B06 | Own vectorised bisection (no Newton) matches stella's float64 bmag to 2.94e-13 and all 258 artifact samples (G4 row) | PASS |
| G3 | stella test_2 (rho 0.7, 25 samples): every zeta and bmag within half a unit in the last printed place | `:174` `test_reproduces_stella_saved_bmag_to_printed_precision`, `:198` `test_reproduces_stella_float64_bmag`, and the float64 tests `:233` to `:402` (tolerance 1e-10 checked on perturbed copies of out.nc, published bounds, a byte-identical rebuild under another BLAS kernel). All passed | Own evaluation: 0 of 25 outside the half-unit. The worst sample uses 0.9736 of the half-unit for bmag and 0.9227 for zeta. Max abs error 4.868e-4, the same as the artifact's 0.0004867958. Against float64 out.nc: 2.940e-13 abs and 2.998e-13 rel, below the published 4e-13 bounds | PASS (tight: 0.9736 of the half-unit) |
| G4 | rho 0.8 tubes: bean at zeta_c 0, triangular at 36 deg, theta* in [-pi, pi], 129 samples, centred on the outboard midplane, with R, Z, x, y, z and bmag/B_ref | `:415` `test_artifact_tubes_129_samples_centered`: schema, iota, alpha = -iota zeta_c, ends at -pi and pi, uniform zeta, sample 64 at theta* 0 with Z 0 and the cross-section's max R, every 8th sample re-derived, RK4 along B. Passed | All 129 samples of both tubes against own solve: R 1.3e-6 m, Z 1.3e-6 m, bmag 7.1e-7, x/y/z 3.4e-6 m, alpha + iota zeta - theta* 8.8e-7. Sample 64: theta* 0, Z 0, R 6.132478 and 5.779406 m, each its cross-section's max. alpha 0 and -0.5718682, equal to -iota zeta_c | PASS |
| G5 | Gray mesh at s 0.64; plasma-boundary (s 1) cross-sections at each zeta_c; bean outboard-midplane R in [6.05, 6.25] m with Z about 0 | `:483` `test_surface_and_bean_outboard_midplane`. It now checks every vertex and every boundary point against an independent evaluation, plus the seam steps and distinct vertices. Passed. M1 (mesh at s 0.5) and M2 (duplicated phi seam) turn it red | Every one of the 7200 vertices against own s 0.64: 5.0e-7 m. 7200 distinct vertices. Seam gaps 0.246 m (phi) and 0.033 m (theta). Boundaries against own s 1: 4.8e-7 m. Bean midplane R 6.13248 m, Z 0 | PASS |
| G6 | `validation.acceptance129` = blocked, with the D-007 reason | `:551` `test_acceptance129_is_blocked_not_passed` and `:571` `test_acceptance129_schema_rejects_passed`. The schema refuses passed, failed, not-applicable, BLOCKED and null. Passed | Artifact: outcome blocked, and the details cite D-007, 129 and "not in this repo". Schema outcome is `const "blocked"`. Provenance outcome blocked. All three source sha256 equal their files | PASS |
| G7 | Three.js scene: gray surface; selected tube coloured by bmag; other tube muted; start, centre and end markers | `GeometryView.test.tsx:56` tests the scene model. `FluxScene.test.tsx:57`, `:150` and `:197` use real three with only WebGLRenderer replaced. `lazyLoad.test.ts:32` and `:47` guard the lazy import. Passed. M3 (adapter paints the fill in a tube colour) turns `FluxScene.test.tsx:57` red | Real three `buildContent` on the real artifact, both selections: 10 children (fill, wireframe, 2 tubes, 6 markers). Fill eef2f4 and wireframe b8c6cc equal the surface tokens. 7200 vertices, 14400 triangles. The selected tube has vertex colours (135 and 149 distinct); the other tube has none and opacity 0.35. Markers sit exactly at samples 0, 64 and 128 | PASS |
| G8 | Bean/triangular selector (keyboard accessible) switches the scene, the bmag(theta*) plot and the inset | `GeometryView.test.tsx:154`: focus, then ArrowRight and ArrowLeft; checks that the colour-bar ticks, both inset paths and the centre dot follow the switch. Passed. M4 (inset boundary stays the bean one) turns it red | Real artifact in jsdom, ArrowRight: the checked radio and focus move to Triangular. The scene model is triangular, the chart's y values equal the triangular bmag samples exactly, the inset heading shows 36 deg. Ticks change from 0.917, 1.090, 1.263 to 0.916, 1.099, 1.282 (the bmagRange) | PASS |
| G9 | Cross-section inset (sampled surface, dashed plasma boundary) and bmag(theta*) Plotly chart with units | `GeometryView.test.tsx:207`, plus `PlotlyChart.test.tsx:19` and `:63` with Plotly mocked at the library level. Passed | Real artifact: both inset curves have 129 points. The boundary has dash "4 3" and the sampled curve is solid. Pixels per metre are equal in R and Z: 112.69 and 112.69 (bean), 177.71 and 177.72 (triangular). Axis titles: field-line angle in rad, and field strength in B_ref | PASS |
| G10 | Validation panel: stella reference result (samples, max error, pass/fail); acceptance-129 shown as BLOCKED with its reason, never as passed | `GeometryView.test.tsx:273`, `:323`, `:345` and `:418`. Passed. M5 (tracer pill hard-coded to Verified) turns `:323` red | Real artifact: tracer pill "passed" reads Verified, with 25 samples. The float64 line gives bounds of 4.0e-13 and says every sample is within tolerance. The acceptance pill reads Blocked, with the D-007 reason and the unblock step, and no Verified or passed text. No live pill. The two summary pills at the top read "ρ 0.7 check verified" and "129-sample acceptance blocked" | PASS |

### Real output
```
<scratch> = C:\Users\admin\AppData\Local\Temp\claude\cab28ef23558f274\9a7f397a-27eb-4e8c-9851-59a90e804ccb\scratchpad\vt-01-geometry
Every command ran as  wsl.exe -e bash scripts/dev.sh <command>  from D:\Labyrinth. Lines starting with "#" are the verifier's notes.

$ python3 --version
Python 3.12.3
$ git log --oneline -1
3faed3a Review round: all six areas approved; 91 confirmed findings fixed
$ git status --short -- main/labyrinth_main/features/geometry renderer/src/features/geometry main/tests/test_geometry.py artifacts/geometry.json contracts/geometry.schema.json
(end)
$ git diff --stat 2b1607e 3faed3a -- main/labyrinth_main/features/geometry main/tests/test_geometry.py renderer/src/features/geometry artifacts/geometry.json contracts/geometry.schema.json
 artifacts/geometry.json                            |   2 +-
 contracts/geometry.schema.json                     |  23 +-
 main/labyrinth_main/features/geometry/artifact.py  |  43 ++-
 .../features/geometry/stella_reference.py          |  41 ++-
 main/tests/test_geometry.py                        | 290 ++++++++++++++++++++-
 renderer/src/features/geometry/FluxScene.test.tsx  | 205 +++++++++++++++
 renderer/src/features/geometry/FluxScene.tsx       |  11 +-
 ...
 16 files changed, 1127 insertions(+), 89 deletions(-)

# ---- task tests, shared tree, HEAD 3faed3a
$ python3 -m pytest -p no:cacheprovider -v main/tests/test_geometry.py
test_geometry.py::test_vmec_reader_header PASSED
test_geometry.py::test_sfl_root_solve_roundtrip PASSED
test_geometry.py::test_sfl_root_solve_falls_back_to_bracketing PASSED
test_geometry.py::test_reproduces_stella_saved_bmag_to_printed_precision PASSED
test_geometry.py::test_reproduces_stella_float64_bmag PASSED
test_geometry.py::test_float64_comparison_flags_bmag_or_zed_outside_tolerance PASSED
test_geometry.py::test_float64_max_rel_error_is_relative_to_stella_bmag PASSED
test_geometry.py::test_float64_reference_exposed_in_artifact PASSED
test_geometry.py::test_float64_failure_fails_the_tracer_validation PASSED
test_geometry.py::test_float64_published_rel_bound_is_the_relative_error PASSED
test_geometry.py::test_float64_failure_names_its_cause PASSED
test_geometry.py::test_float64_noise_does_not_change_the_artifact PASSED
test_geometry.py::test_float64_reference_identical_under_another_blas_kernel PASSED
test_geometry.py::test_stella_reference_rejects_mismatched_input PASSED
test_geometry.py::test_artifact_tubes_129_samples_centered PASSED
test_geometry.py::test_surface_and_bean_outboard_midplane PASSED
test_geometry.py::test_acceptance129_is_blocked_not_passed PASSED
test_geometry.py::test_acceptance129_schema_rejects_passed PASSED
============================== 18 passed in 6.77s ==============================
$ npm --prefix renderer run -s test -- src/features/geometry --reporter=verbose
 ✓ src/features/geometry/lazyLoad.test.ts > G7 three stays lazy-loaded: no static import of three anywhere in renderer/src 1572ms
 ✓ src/features/geometry/lazyLoad.test.ts > G7 the lazy-load guard recognises every static import form and ignores type-only and dynamic ones 3ms
 ✓ src/features/geometry/FluxScene.test.tsx > G7 buildContent turns the scene model into real Three.js objects: closed gray surface, |B|-coloured selected tube, muted other tube, six marker meshes 25ms
 ✓ src/features/geometry/FluxScene.test.tsx > G7 FluxScene mounts the model through three, rebuilds it on selection, answers the keyboard and cleans up 189ms
 ✓ src/features/geometry/FluxScene.test.tsx > G7 FluxScene says so when WebGL cannot start, and points at the text equivalents 15ms
 ✓ src/features/geometry/PlotlyChart.test.tsx > G9 the |B|(θ*) spec reaches Plotly unchanged, on a labelled image, and is purged on unmount 226ms
 ✓ src/features/geometry/PlotlyChart.test.tsx > G9 a chart that cannot be drawn says so instead of leaving an empty box 25ms
 ✓ src/features/geometry/GeometryView.test.tsx > G7 scene: gray closed surface (seam wrapped), selected tube coloured by |B|, other muted, start/centre/end markers 200ms
 ✓ src/features/geometry/GeometryView.test.tsx > G8 bean/triangular selector is keyboard accessible and switches the scene, the |B| plot and the inset 105ms
 ✓ src/features/geometry/GeometryView.test.tsx > G9 cross-section inset (solid sampled surface, dashed boundary) and |B|(θ*) chart with units 43ms
 ✓ src/features/geometry/GeometryView.test.tsx > G10 validation panel: stella reference result, and acceptance-129 shown as BLOCKED with its reason, never passed 68ms
 ✓ src/features/geometry/GeometryView.test.tsx > G10 the tracer check follows the artifact: a failing stella reference is shown as Failed, never as Verified 40ms
 ✓ src/features/geometry/GeometryView.test.tsx > G10 honesty labels: both checks named above the fold, provenance badge, replay eyebrow, kind from the artifact, no live pill 77ms
 ✓ src/features/geometry/GeometryView.test.tsx > FF-6 the scene footer links the equilibrium source only when it is a web address; a repository path is named, not linked 41ms
 ✓ src/features/geometry/GeometryView.test.tsx > FB-5 the float64 check is validation.float64Reference: its numbers, its verdict, its source; the prose is not read 21ms
 ✓ src/features/geometry/GeometryView.test.tsx > DS-15 the cross-section inset is capped at its drawn size, so its labels keep their type size 6ms
 Test Files  4 passed (4)
      Tests  16 passed (16)
VITEST_EXIT=0
$ python3 scripts/check_boundaries.py
boundary: OK (167 files scanned)
EXIT=0

# ---- backend probe: python3 -I <scratch>/probe_backend.py /mnt/d/Labyrinth (own netCDF read, own np.interp, own bisection; no labyrinth_main import)
G1 own reader: nfp=5 ns=99 modes=288 B_ref=2.604314434 T a=0.494417 m
G3 rows=25 own bmag vs printed: worst |d|/half-unit=0.9736 outside=0/25; zeta worst=0.9227 outside=0/25; max|d bmag|=4.8680e-04
   own vs float64 out.nc: max|d bmag|=2.940e-13 max rel=2.998e-13 max|d zed|=6.7e-16
   artifact stellaReference: n=25 maxAbs=0.0004867958 allWithin=True
   artifact float64Reference: n=25 maxAbs<=4e-13 maxRel<=4e-13 tol=1e-10 allWithin=True; own error below the published bound: True
G4 rho=0.8 s=0.64 artifact iota=0.9101565 own iota=0.9101565
   bean       zc=0.0 n=129/129 th*[0]=-3.1415930 th*[-1]=3.1415930 alpha=0.0000000 own -iota*zc=-0.0000000
      centre[64]: th*=0.0 zeta-zc=0.0e+00 Z=0.0 R=6.132478 max xsec R=6.132478
      vs own: max|dR|=1.1e-06 |dZ|=6.8e-07 |d bmag|=7.1e-07 |dx|=2.9e-06 |dy|=2.7e-06 |dz|=6.8e-07 |alpha+iota*zeta-th*|=8.4e-07
   triangular zc=36.0 n=129/129 th*[0]=-3.1415930 th*[-1]=3.1415930 alpha=-0.5718682 own -iota*zc=-0.5718682
      centre[64]: th*=0.0 zeta-zc=-3.1e-08 Z=0.0 R=5.779406 max xsec R=5.779406
      vs own: max|dR|=1.3e-06 |dZ|=1.3e-06 |d bmag|=6.3e-07 |dx|=3.0e-06 |dy|=3.4e-06 |dz|=1.3e-06 |alpha+iota*zeta-th*|=8.8e-07
G5 mesh 150x48: max|d| vs own s=0.64 = 5.0e-07 m; distinct vertices 7200/7200; |row0-rowLast| min 0.246 m; |col0-colLast| min 0.033 m
   boundary[bean] n=129 vs own s=1: max|d|=4.8e-07 m
   boundary[triangular] n=129 vs own s=1: max|d|=4.7e-07 m
   bean outboard midplane (phi 0, theta 0): R=6.13248 Z=0.0
G6 acceptance129.outcome='blocked'; mentions D-007=True, 129=True
   details: BLOCKED (decision D-007): the PRD acceptance test compares bean |B| with 129 saved stella samples at rho 0.8, but those samples are not in this repo o...
   schema acceptance129.properties.outcome = {'const': 'blocked'}
   provenance kind='derived' verification.outcome='blocked'
   source data/raw/wout_w7x_kjm.nc: sha256 matches file = True
   source data/raw/stella_test2_vmec_geometry.geometry: sha256 matches file = True
   source data/raw/stella_test2_vmec_geometry.out.nc: sha256 matches file = True
artifact sha256: 1df0e9d5bdfd752a18065caac43d0d037f5d42beb91e97aac75cd9f35517e992
PROBE_EXIT=0
# (a first run printed zeta worst=nan: the probe's half-unit used log10 of the printed 0.0000E+00; fixed to read the printed exponent, rerun above)

# ---- frontend probe: <scratch>/zzverify.test.tsx copied into the probe copy (scripts/probe-copy.sh vt-01-geometry), run, removed
# real artifact; real three for buildContent; real GeometryView with FluxScene and PlotlyChart recorded
$ npm --prefix renderer run -s test -- src/features/geometry/zzverify.test.tsx
 ✓ src/features/geometry/zzverify.test.tsx (1 test) 249ms
 Test Files  1 passed (1)
      Tests  1 passed (1)
FE_PROBE_EXIT=0
G7_bean: children Mesh:BufferGeometry, LineSegments:BufferGeometry, Mesh:TubeGeometry x2, Mesh:BoxGeometry x2, Mesh:SphereGeometry x2, Mesh:ConeGeometry x2
         fillHex eef2f4 (token eef2f4) fillVertexColors false; wireHex b8c6cc (token b8c6cc); surfaceVertices 7200 triangles 14400
         tubes: bean vertexColors true colorAttr true opacity 1; triangular vertexColors false colorAttr false a8482a opacity 0.35
         selectedDistinctColours 135; markerMaxErr 0
G7_triangular: same children and surface; bean vertexColors false 0b7f80 opacity 0.35; triangular vertexColors true opacity 1; distinct 149; markerMaxErr 0
G8_initial:        checked ["Bean · ζ 0°:true","Triangular · ζ 36°:false"] scene bean; chart "Bean (ζ = 0°): |B| at 129 samples", y = artifact bmag: true
                   inset "Cross-section at ζ = 0°"; ticks 0.917 1.090 1.263 (bmagRange 0.9170504, 1.263068)
                   inset sampled n 129 sx 112.6896 sy 112.6862; boundary n 129 sx 112.6932 sy 112.6893; boundary dash "4 3", sampled dash null
G8_afterArrowRight: checked ["Bean · ζ 0°:false","Triangular · ζ 36°:true"] scene triangular; chart "Triangular (ζ = 36°): |B| at 129 samples", y = artifact bmag: true
                   inset "Cross-section at ζ = 36°"; ticks 0.916 1.099 1.282 (bmagRange 0.9159186, 1.282082)
                   inset sampled n 129 sx 177.7119 sy 177.7205; boundary n 129 sx 177.7005 sy 177.7054; boundary dash "4 3", sampled dash null
G8_focus: "Triangular · ζ 36°"
chartX: ["Field-line angle θ* (rad)","Field strength |B| (B<sub>ref</sub>)"]
G10: stellaPill passed:Verified
     stellaText "All 25 saved samples agree to their printed 4 significant figures (within half a unit in the last printed place)."
     float64 "Against stella’s float64 output (out.nc): max |Δ| in |B| ≤ 4.0 × 10−13 Bref, relative ≤ 4.0 × 10−13, over 25 samples. Tolerance 1.0 × 10−10 Bref: every sample is within it."
     accPill blocked:Blocked; accSaysPassedOrVerified false; livePills 0
     accText "PRD acceptance: bean |B| vs all 129 saved stella samples (ρ 0.8)BlockedBlocked: Not checked: the 129 saved samples are not availableBLOCKED (decision D-007): the PRD acceptance test compares bean |B| with 129 saved stella samples at rho 0.8, but those samples "
     verdictPills ["passed:ρ 0.7 check verified","blocked:129-sample acceptance blocked"]
# (the JSON dump is condensed here, values unchanged)

# ---- mutations: python3 -I <scratch>/mutate.py <probe copy>; one at a time, target test file only, restored after each
RED      M1 [G5] surface mesh built at s 0.5 instead of 0.64  rc=1 ['1 failed, 17 passed in 3.13s']
           failed: test_surface_and_bean_outboard_midplane
RED      M2 [G5] surface mesh duplicates the phi seam (linspace with the end point)  rc=1 ['1 failed, 17 passed in 3.14s']
           failed: test_surface_and_bean_outboard_midplane
RED      M3 [G7] Three.js adapter paints the surface fill in the first tube's colour  rc=1 ['Test Files  1 failed (1)', 'Tests  1 failed | 2 passed (3)']
           failed: G7 buildContent turns the scene model into real Three.js objec
RED      M4 [G8] inset plasma boundary stays the bean one after switching  rc=1 ['Test Files  1 failed (1)', 'Tests  1 failed | 8 passed (9)']
           failed: G8 bean/triangular selector is keyboard accessible and switche
RED      M5 [G10] tracer pill hard-coded to Verified  rc=1 ['Test Files  1 failed (1)', 'Tests  2 failed | 7 passed (9)']
           failed: G10 the tracer check follows the artifact: a failing stella ref
all five files restored to their original sha256: True
MUTATE_EXIT=0
# M5 turned two tests red. The harness names only tests whose title starts with "G<n>", so the second one is not named.
# mutation sites: M1 main/labyrinth_main/features/geometry/artifact.py:116, M2 tubes.py:66, M3 renderer/src/features/geometry/FluxScene.tsx:46,
#                 M4 GeometryView.tsx:152, M5 ValidationPanel.tsx:56
$ rm -rf ~/.cache/labyrinth-probes/vt-01-geometry; ls ~/.cache/labyrinth-probes | grep -c vt-01-geometry
0
```

### Findings
No product defect found. All ten outcomes hold on the committed artifact, and each has a named test that asserts it. The five mutations aimed at Run 2's surviving gaps all turn the target test red.

**Run 2 findings, status at 3faed3a**
1. Adapters never run in a test: fixed. `renderer/src/features/geometry/FluxScene.test.tsx:17-35` runs the adapter against real three with only WebGLRenderer replaced (M3 turns it red). `PlotlyChart.test.tsx:9` mocks `plotly.js-dist-min` at the library level.
2. The G5 test did not pin the mesh: fixed. `main/tests/test_geometry.py:492-535` checks every vertex and boundary point against an independent evaluation, plus the seam (M1 and M2 turn it red).
3. No test of a failing tracer result or of the honesty labels: fixed. See `GeometryView.test.tsx:323` (M5 turns it red) and `:345`.
4. Lazy loading: now guarded at the source level by `renderer/src/features/geometry/lazyLoad.test.ts:32-45`. It reads import sites rather than the built chunk. This run did not mutate it.
5. Fill colour and colour-bar ticks: now asserted at `GeometryView.test.tsx:90` and `:149`.
6. G8 and G9 curves and scale: fixed. `GeometryView.test.tsx:177-204` covers the switch (M4 turns it red) and `:225-241` the equal R and Z scale. The fixture tubes now have different bmag ranges (`:181`).
7. The schema allowed `passed`: fixed by D-023 §3. See `contracts/geometry.schema.json:130-134`, `main/tests/test_geometry.py:571`, and the renderer refusal at `renderer/src/features/geometry/types.ts:87-88`, tested at `GeometryView.test.tsx:304-315`.
8. Provenance marks: the chart and inset panels now carry the artifact's kind (`GeometryView.test.tsx:359-362`, `:379-380`).
9. Float64 figure scraped from prose: fixed by the structured `validation.float64Reference` (D-023 §4), tested at `GeometryView.test.tsx:418` and `main/tests/test_geometry.py:269`.
10. Gate runs: the maintainer's `verify.sh all` at 3faed3a exits 0. This run did not rerun it.

**Minor**
- G3 still passes by a narrow margin: one bmag sample sits at 0.9736 of the half-unit (`main/tests/test_geometry.py:183`). This is unchanged since Run 1. The float64 comparison (2.94e-13) shows the margin comes from stella's 4-figure printing, not from tracer error.
- `tasks/01-geometry/TASK.md:37` still says frontend G7–G10 are "unverified/unreviewed". That status line is out of date after Run 2 and this run. It is bookkeeping for the maintainer, not an owned file.

**Not checked in this run.** WebGL rendering in a browser and screenshots. Run 2 did both at 2b1607e; since then `FluxScene.tsx` changed only by exporting `buildContent` and adding comments. The G1–G4 and G6 mutation sets of Run 2 were not repeated, because the tracer code is unchanged. The 129 saved stella samples are not available (blocked by design, D-007).

Verdict: PASS

## Run 4 — whole task
Verifier run: 2026-11-22, commit 628d997

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader handles the supplied equilibrium and radial interpolation | `pytest main/tests/test_geometry.py` | Direct netCDF inspection reports `nfp=5`, `ns=99`, and `rmnc` shape `(99, 288)`. | PASS |
| G2 | Straight-field-line solve is accurate | `test_sfl_root_solve_roundtrip` in `main/tests/test_geometry.py` | The committed artifact has 129 ordered samples for both requested tubes. | PASS |
| G3 | Tracer matches the saved 25-sample stella geometry at printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | `geometry.json` records 25 compared samples and `allWithinPrintedPrecision=true`. | PASS |
| G4 | Both 129-sample tubes have the specified centers and data | `test_artifact_tubes_129_samples_centered` | Bean centre is ζ=0, R=6.132478, Z=0. Triangular centre is ζ=0.6283185, R=5.779406, Z=0. | PASS |
| G5 | Surface and bean outboard-midplane geometry are correct | `test_surface_and_bean_outboard_midplane` | Artifact contains 21,600 surface positions and both boundary cross-sections. | PASS |
| G6 | 129-sample Modal acceptance is reported honestly | `test_acceptance129_matches_saved_modal_bean_samples` | Artifact reports `acceptance129.outcome=passed` and details the maximum normalized field error. | PASS |
| G7 | Scene has the surface, field-coloured selection, muted alternative, and markers | `renderer/src/features/geometry/FluxScene.test.tsx` and `GeometryView.test.tsx` | Offline Chromium rendered one Three canvas and the geometry SVGs. | PASS |
| G8 | Keyboard selector updates all tube-specific visualisations | `GeometryView.test.tsx` | Offline Chromium selected the triangular tube and rendered its associated content. | PASS |
| G9 | Cross-section and labelled magnetic-field chart are rendered | `GeometryView.test.tsx` and `PlotlyChart.test.tsx` | Offline Chromium showed the triangular cross-section at ζ = 36°. | PASS |
| G10 | Validation information and its outcome are visible | `GeometryView.test.tsx` | Offline Chromium rendered the `129-sample acceptance verified` status. | PASS |

### Real output
```
$ pytest main/tests/test_geometry.py
18 passed in 1.63s

$ npm --prefix renderer run -s test -- src/features/geometry
Test Files  4 passed (4)
Tests  13 passed (13)

$ bash scripts/verify.sh all
71 passed in 26.24s
378 passed in 51.10s
artifacts: schema-valid
artifacts: fresh (byte-identical rebuild)
Test Files  40 passed (40)
Tests  1720 passed (1720)
verify.sh: all stages passed.

$ offline Chromium probe against Vite on 127.0.0.1:4177
geometry: triangular selector, Three canvas, validation outcome, and ζ=36° cross-section passed
```

### Findings
No defects found. The offline Chromium probe used a dedicated Vite server in an isolated worktree at 628d997. Earlier verification text describing the 129-sample acceptance as blocked is historical. The merged artifact and the current task test now correctly record the saved Modal comparison as passed under D-029.

Verdict: PASS

## Run 5 — whole task
Verifier run: 2026-11-30, commit 1595603

Tree state: `git status --short` showed only other tasks' VERIFY.md files modified (05, 08, 09). Owned files clean. No WSL: `verify.sh all` was not run; native equivalents below. test_live_gx and test_server need POSIX signals and were not run. `scripts/probe-copy.sh` could not run (no python on PATH), so no mutation probes were done in this run.

`git diff --stat 628d997 1595603` over the owned paths: only `renderer/src/features/geometry/` changed (42 files, +4046 -209: new PlasmaExplorer, PowerFlow, flowArrows, heatedEdge, GeometryView rewrite, tests). `main/labyrinth_main/features/geometry/` is unchanged.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99, radial interpolation | `test_vmec_reader_header` (18 passed in tests/test_geometry.py) | Backend code unchanged since 628d997; artifact rebuilt byte-identical | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | Rebuilt artifact byte-identical to committed | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | Rebuilt artifact byte-identical, so allWithinPrintedPrecision unchanged | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | Same rebuild sha256 match | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | Same rebuild sha256 match | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | Same rebuild sha256 match | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | `GeometryView.test.tsx:47` G7 (passes) | `tsc --noEmit` exit 0; FluxScene.tsx changed by one line | PASS |
| G8 | Keyboard selector switches scene, plot, inset | `GeometryView.test.tsx:151` G8 (passes; selector is now in the header GPU assignments popup) | Test reads colour-bar range, inset paths and centre dot per tube | PASS |
| G9 | Inset and chart with units | `GeometryView.test.tsx:214` G9 (passes) | PlotlyChart.test.tsx passes | PASS |
| G10 | Validation panel: stella result and acceptance-129 status with details | No test. The `G10 …` test that existed at 628d997 (old GeometryView.test.tsx:281) was deleted. `ValidationView.test.tsx` only asserts the 25-sample stella text. Nothing asserts the acceptance129 block (`ValidationPanel.tsx:82`) or its outcome. | `ValidationPanel.tsx` still has the acceptance129 and float64 blocks and is mounted at `ValidationView.tsx:21` | FAIL (no test covers G10) |

### Real output
```
$ python -m pytest -q tests/test_geometry.py        (from main)
18 passed in 9.49s

$ python -m labyrinth_main.build_artifacts --only geometry --out <scratch>
wrote geometry.json 53194e1b065c
sha256 rebuilt   53194e1b065c047a86754c3cb85542a3da865f5471f840f2299d9abb8b375e3f
sha256 committed 53194e1b065c047a86754c3cb85542a3da865f5471f840f2299d9abb8b375e3f
manifest geometry sha256 53194e1b065c047a86754c3cb85542a3da865f5471f840f2299d9abb8b375e3f

$ python scripts/check_boundaries.py
boundary: OK (259 files scanned)

$ npx vitest run src/features/geometry              (from renderer)
 Test Files  14 passed (14)
      Tests  42 passed (42)

$ npx tsc --noEmit -p .
tsc=0
```

### Findings
1. G10 has no test (blocking). TASK.md:32 requires a `test()` named `G10 …`. The previous one was removed when the validation panel moved to the Validation route, and `grep G10` across renderer/src finds nothing. The acceptance-129 status, result and comparison details have no assertion anywhere. Fix: add a `G10` test (for example in `features/validation/ValidationView.test.tsx` or `GeometryView.test.tsx`) that asserts the stella max error, the pass/fail pill and the acceptance129 block, and update TASK.md's test column if the file moves.
2. `GeometryView.test.tsx:285` asserts acceptance129 is absent from Locate, which is consistent with the move but is not coverage of G10.
3. Not checked: WebGL rendering in a browser, since the scene changed heavily (PlasmaExplorer, PowerFlow). Only jsdom tests ran (canvas getContext not implemented messages are jsdom noise).
4. Backend G1–G6 are unaffected by the diff. The byte-identical rebuild supports that.

Verdict: FAIL — G10 (validation panel) has no test since the `G10` test was deleted after 628d997; add one and re-verify

## Run 6 — whole task
Verifier run: 2026-11-30, commit cd3d7e7

Tree state: `git status --short` showed only other tasks' VERIFY.md files modified (03, 05, 08, 09); owned files clean. No WSL: `verify.sh all` was not run; native equivalents below. `scripts/probe-copy.sh` was not usable (no python on PATH), so no mutation probes. In place of mutations, the new G10 tests mutate their own fixture (a synthetic blocked acceptance129, a false allWithinPrintedPrecision) and assert the displayed result changes.

`git diff --stat 1595603 cd3d7e7` over the owned paths: two lines in `ParticleReadout.tsx` and `StrikeMonitor.tsx`; the backend is unchanged.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99, radial interpolation | `test_vmec_reader_header` (18 passed in tests/test_geometry.py) | Artifact rebuilt byte-identical to committed and manifest | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | Same rebuild sha256 match | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | Same rebuild sha256 match | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | Same rebuild sha256 match | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | Same rebuild sha256 match | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | Same rebuild sha256 match | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | `GeometryView.test.tsx:47` G7 | `tsc --noEmit` exit 0 | PASS |
| G8 | Keyboard selector switches scene, plot, inset | `GeometryView.test.tsx:151` G8 | Test reads colour-bar range, inset paths and centre dot per tube | PASS |
| G9 | Inset and chart with units | `GeometryView.test.tsx:214` G9 | PlotlyChart test passes in the same run | PASS |
| G10 | Validation panel: stella result and acceptance-129 status with details | `ValidationView.test.tsx:47, :63, :81` (three tests named G10, matching the TASK.md test column) | Read the tests: values are taken from the committed geometry.json (samplesCompared, maxAbsError to 6 decimals, maxRelError percent, acceptance129 outcome and details) and compared with the rendered panel. Fixture mutations (blocked acceptance129 with a synthetic reason, allWithinPrintedPrecision false) change the pill and text, so they are not tautological. | PASS |

### Real output
```
$ python -m pytest -q tests/test_geometry.py        (from main)
18 passed in 9.11s

$ python -m labyrinth_main.build_artifacts --only geometry --out <scratch>
wrote geometry.json 53194e1b065c
sha256 rebuilt   53194e1b065c047a86754c3cb85542a3da865f5471f840f2299d9abb8b375e3f
sha256 committed 53194e1b065c047a86754c3cb85542a3da865f5471f840f2299d9abb8b375e3f
manifest geometry sha256 53194e1b065c047a86754c3cb85542a3da865f5471f840f2299d9abb8b375e3f

$ python scripts/check_boundaries.py
boundary: OK (259 files scanned)

$ npx vitest run src/features/geometry src/features/validation   (from renderer)
 Test Files  15 passed (15)
      Tests  47 passed (47)

$ npx tsc --noEmit -p .
tsc=0
```

### Findings
1. The blocker from Run 5 is resolved: three `G10` tests now exist in `renderer/src/features/validation/ValidationView.test.tsx` and TASK.md's test column names that file.
2. Not checked: WebGL rendering in a real browser (jsdom only; the "getContext not implemented" lines are jsdom noise). `verify.sh all` and the POSIX-signal tests did not run (no WSL).

Verdict: PASS

## Run 7 — whole task
Verifier run: 2026-11-30, commit fe1c014

Tree state: `git status --short` was clean at the start (branch control-loop-hysteresis). No WSL: `verify.sh all` was not run; the native checks below stand in for it. `scripts/probe-copy.sh` mutation probes were not possible without WSL; probes are diffs and source/test reads.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | `git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py`: empty (main/ changed only in features/heatfield and test_heatfield.py). Native venv re-ran test_geometry.py: pass. | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | `git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py`: empty (main/ changed only in features/heatfield and test_heatfield.py). Native venv re-ran test_geometry.py: pass. | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | `git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py`: empty (main/ changed only in features/heatfield and test_heatfield.py). Native venv re-ran test_geometry.py: pass. | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | `git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py`: empty (main/ changed only in features/heatfield and test_heatfield.py). Native venv re-ran test_geometry.py: pass. | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | `git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py`: empty (main/ changed only in features/heatfield and test_heatfield.py). Native venv re-ran test_geometry.py: pass. | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | `git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py`: empty (main/ changed only in features/heatfield and test_heatfield.py). Native venv re-ran test_geometry.py: pass. | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | `GeometryView.test.tsx` G7 | Geometry view files changed for heat model v10 (D-051): ErrorFieldControl, PowerFlow, StrikeMonitor, ParticleReadout, CalculationLog, PlasmaExplorer, flowArrows, heatedEdge, CoreSlice, SectionHeat. The geometry suite (incl. new ErrorFieldPanel.test.tsx) passes in the 166-test run; tsc exit 0. | PASS |
| G8 | Keyboard selector switches scene, plot, inset | `GeometryView.test.tsx` G8 | Geometry view files changed for heat model v10 (D-051): ErrorFieldControl, PowerFlow, StrikeMonitor, ParticleReadout, CalculationLog, PlasmaExplorer, flowArrows, heatedEdge, CoreSlice, SectionHeat. The geometry suite (incl. new ErrorFieldPanel.test.tsx) passes in the 166-test run; tsc exit 0. | PASS |
| G9 | Inset and chart with units | `GeometryView.test.tsx` G9 | Geometry view files changed for heat model v10 (D-051): ErrorFieldControl, PowerFlow, StrikeMonitor, ParticleReadout, CalculationLog, PlasmaExplorer, flowArrows, heatedEdge, CoreSlice, SectionHeat. The geometry suite (incl. new ErrorFieldPanel.test.tsx) passes in the 166-test run; tsc exit 0. | PASS |
| G10 | Validation panel: stella result and acceptance-129 status | `ValidationView.test.tsx` G10 tests | No validation path appears in the diff since cd3d7e7; suite passes. | PASS |

### Real output
```
$ cd renderer && npx vitest run src/features/geometry src/features/transport src/features/live-gx src/features/validation
 Test Files  20 passed (20)
      Tests  166 passed (166)
$ cd renderer && npx tsc --noEmit -p .
tsc=0
$ python scripts/check_boundaries.py
boundary: OK (262 files scanned)
$ git diff --stat cd3d7e7 fe1c014 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py
(empty)
$ venv python -m pytest -q main/tests/test_geometry.py main/tests/test_transport.py
34 passed in 17.38s
```

### Findings
- Geometry-view changes since cd3d7e7 are D-051 additions (error-field control, power flow, outside-the-attached-model marker) plus the particle table now scrolling inside its card (`ParticleReadout.tsx`, `geometry.css` `.particle-readout__scroll`, region with tabIndex 0). Tests: `ErrorFieldPanel.test.tsx`, `flowArrows.test.ts`, `GeometryView.test.tsx`. The scroll behaviour is CSS only and is not asserted visually.
- The G1-G6 artifact rebuild was not repeated; geometry backend code, its tests and `contracts/geometry.schema.json` are unchanged (the contracts diff touches only heatfield).
- Not checked: WebGL in a real browser (jsdom only), `verify.sh all`.

Verdict: PASS

## Run 8 — whole task
Verifier run: 2026-12-01, commit f52a2e8

Tree state: `git status --short` was empty at the start and at the end (branch control-loop-hysteresis). No WSL: `verify.sh all` was not run; the native checks below stand in for it. Mutation probes in a `probe-copy.sh` copy were not possible without WSL; probes are diffs and test/source reads.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | `git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json`: empty. Backend geometry code, its tests, contract and artifact are byte-identical, so the Run 7 backend result carries forward (the backend suite was not re-run). | PASS (carried forward) |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | `git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json`: empty. Backend geometry code, its tests, contract and artifact are byte-identical, so the Run 7 backend result carries forward (the backend suite was not re-run). | PASS (carried forward) |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | `git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json`: empty. Backend geometry code, its tests, contract and artifact are byte-identical, so the Run 7 backend result carries forward (the backend suite was not re-run). | PASS (carried forward) |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | `git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json`: empty. Backend geometry code, its tests, contract and artifact are byte-identical, so the Run 7 backend result carries forward (the backend suite was not re-run). | PASS (carried forward) |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | `git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json`: empty. Backend geometry code, its tests, contract and artifact are byte-identical, so the Run 7 backend result carries forward (the backend suite was not re-run). | PASS (carried forward) |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | `git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json`: empty. Backend geometry code, its tests, contract and artifact are byte-identical, so the Run 7 backend result carries forward (the backend suite was not re-run). | PASS (carried forward) |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | `GeometryView.test.tsx` G7 tests | Geometry view files changed for heat model v11 (D-052): PowerFlow, StrikeMonitor, ParticleReadout, flowArrows, PlasmaExplorer, CalculationLog, heatedEdge, geometry.css. The `G7`..`G9` tests are still present by name in the geometry suite; the full geometry suite passes (see output) and tsc exits 0. | PASS |
| G8 | Keyboard selector switches scene, plot, inset | `GeometryView.test.tsx` G8 | Geometry view files changed for heat model v11 (D-052): PowerFlow, StrikeMonitor, ParticleReadout, flowArrows, PlasmaExplorer, CalculationLog, heatedEdge, geometry.css. The `G7`..`G9` tests are still present by name in the geometry suite; the full geometry suite passes (see output) and tsc exits 0. | PASS |
| G9 | Inset and chart with units | `GeometryView.test.tsx` G9 tests | Geometry view files changed for heat model v11 (D-052): PowerFlow, StrikeMonitor, ParticleReadout, flowArrows, PlasmaExplorer, CalculationLog, heatedEdge, geometry.css. The `G7`..`G9` tests are still present by name in the geometry suite; the full geometry suite passes (see output) and tsc exits 0. | PASS |
| G10 | Validation panel: stella result and acceptance-129 status | `ValidationView.test.tsx` G10 tests | `git diff --stat fe1c014 f52a2e8 -- renderer/src/features/validation`: empty. Validation suite passes in the run below. | PASS |

### Real output
```
$ cd renderer && npx vitest run src/features/geometry src/design src/features/validation
 Test Files  1 failed | 26 passed (27)
      Tests  1 failed | 1416 passed (1417)
 FAIL  src/features/geometry/heatedEdge.test.ts > cold startup heats the core before the edge (0-D energy balance)...
 TestTimeoutError: Test timed out in 5000ms.   (another verifier was running in parallel)
$ cd renderer && npx vitest run src/features/geometry/heatedEdge.test.ts   (re-run alone)
 Test Files  1 passed (1)
      Tests  9 passed (9)
$ cd renderer && npx tsc --noEmit -p .
tsc=0
$ python scripts/check_boundaries.py
boundary: OK (262 files scanned)
$ git diff --stat fe1c014 f52a2e8 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json
(empty)
```

### Findings
- The one timeout in the combined run is the 0-D startup simulation test taking about 17 s alone against a 5 s default timeout; it passes alone and the other 1416 tests passed. It is load-sensitive and may flake under CI load (`renderer/src/features/geometry/heatedEdge.test.ts:142`).
- The D-052 geometry changes are display wording and marks for detached or near-detachment states; the tests for them are in `flowArrows.test.ts`, `ErrorFieldPanel.test.tsx` and `GeometryView.test.tsx`.
- Not checked: `verify.sh all`, backend tests re-run, WebGL in a real browser (jsdom only).

Verdict: PASS

## Run 9 — whole task
Verifier run: 2026-12-08, commit 881d2e1

Tree state: `git status --short` was empty at the start (branch control-loop-hysteresis). No WSL distribution: `verify.sh all` was not run; native checks stand in for it. Mutation probes in a probe-copy were not possible without WSL; probes are diffs, test reads and re-runs.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json: empty (byte-identical); backend suite re-run natively: 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json: empty (byte-identical); backend suite re-run natively: 18 passed | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json: empty (byte-identical); backend suite re-run natively: 18 passed | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json: empty (byte-identical); backend suite re-run natively: 18 passed | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json: empty (byte-identical); backend suite re-run natively: 18 passed | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json: empty (byte-identical); backend suite re-run natively: 18 passed | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | FluxScene.test.tsx and GeometryView.test.tsx G7 tests | The G7..G10 tests exist by name (grep) and assert on built scene, DOM and chart spec. v12 (D-053) touched PowerFlow, PlasmaExplorer, StrikeMonitor, ParticleReadout, flowArrows, heatedEdge and their tests; the geometry plus validation suites pass (16 files, 61 tests) and tsc exits 0. | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 | The G7..G10 tests exist by name (grep) and assert on built scene, DOM and chart spec. v12 (D-053) touched PowerFlow, PlasmaExplorer, StrikeMonitor, ParticleReadout, flowArrows, heatedEdge and their tests; the geometry plus validation suites pass (16 files, 61 tests) and tsc exits 0. | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx and PlotlyChart.test.tsx G9 tests | The G7..G10 tests exist by name (grep) and assert on built scene, DOM and chart spec. v12 (D-053) touched PowerFlow, PlasmaExplorer, StrikeMonitor, ParticleReadout, flowArrows, heatedEdge and their tests; the geometry plus validation suites pass (16 files, 61 tests) and tsc exits 0. | PASS |
| G10 | Validation panel: stella result and acceptance-129 status | `ValidationView.test.tsx` G10 tests (3) | `git diff --stat f52a2e8 881d2e1 -- renderer/src/features/validation`: empty; suite passes in the run below. | PASS |

### Real output
```
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  16 passed (16)
      Tests  61 passed (61)
$ cd renderer && npm run -s typecheck
tsc=0
$ python -m pytest -q main/tests/test_geometry.py   (PYTHONUTF8=1, scratchpad site on PYTHONPATH)
18 passed in 4.96s
$ python scripts/check_boundaries.py
boundary: OK (262 files scanned)
$ git diff --stat f52a2e8 881d2e1 -- main/labyrinth_main/features/geometry main/tests/test_geometry.py contracts/geometry.schema.json artifacts/geometry.json renderer/src/features/validation
(empty)
```

### Findings
- No defects found. The v12 geometry changes (D-053) are in PowerFlow.tsx, PlasmaExplorer.tsx, flowArrows.ts and heatedEdge.ts, with small edits to StrikeMonitor.tsx and ParticleReadout.tsx; their tests (`flowArrows.test.ts`, `ErrorFieldPanel.test.tsx`, `GeometryView.test.tsx`, `heatedEdge.test.ts`) pass.
- jsdom prints "HTMLCanvasElement getContext not implemented" noise; it is not a failure.
- Not checked: `verify.sh all`, WebGL in a real browser (jsdom only), mutation probes.

Verdict: PASS

## Run 10 — whole task
Verifier run: 2026-12-08, commit 8afba9c

Tree state: verified the uncommitted working tree on top of 8afba9c, as the caller requested (`git status` is NOT clean: `renderer/src/features/geometry/divertorTargets.ts` modified and `divertorTargets.test.ts` untracked). Run 10 is therefore stale once those files are committed. No WSL: `verify.sh all` and the full renderer suite were not rerun; the full suite is cited from task 08 Run 8 (1852/1852, same tree apart from test-name tightening and a comment). No mutation probes.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | `git diff --stat 881d2e1 HEAD` on geometry backend, test, contract, artifact, validation: empty; backend file re-run: 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same diff empty; 18 passed | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same diff empty; 18 passed | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same diff empty; 18 passed | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same diff empty; 18 passed | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same diff empty; 18 passed | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | FluxScene.test.tsx, GeometryView.test.tsx G7 | geometry plus validation vitest: 17 files, 65 tests passed (includes the 4 new divertorTargets tests); the display change touches only tile colour in divertorTargets.ts, not the G7 scene objects | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 | same vitest run passed; tsc exits 0 | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx, PlotlyChart.test.tsx G9 | same vitest run passed | PASS |
| G10 | Validation panel: stella result and acceptance-129 | `ValidationView.test.tsx` G10 (3 tests) | validation dir untouched; same vitest run passed | PASS |

### Real output
```
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  17 passed (17)
      Tests  65 passed (65)
$ cd renderer && npx tsc --noEmit -p .
tsc=0
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (263 files scanned)
$ cd main && PYTHONUTF8=1 PYTHONPATH=<scratchpad site> python -m pytest -q tests/test_geometry.py
18 passed in 7.75s
$ git diff --stat -- renderer/src/features/geometry
 renderer/src/features/geometry/divertorTargets.ts | 25 +++++++++++++++++++----
```

### Findings
- No defects. The change is display-only (`tileWarmth` colour ramp); backend, contract and artifact are byte-identical to the prior verified commit.
- Environment: jsonschema and netCDF4 were missing natively and were installed into a scratchpad `--target` dir, not the repo.
- Not checked: `verify.sh all`, full renderer suite (cited from task 08 Run 8), WebGL in a real browser, mutation probes.

Verdict: PASS

## Run 11 — whole task
Verifier run: 2026-12-08, commit 198c7a3

Tree state: `git status --short` was empty at the start (HEAD 198c7a3, branch control-loop-hysteresis). No WSL: `verify.sh all` and the full renderer suite were not rerun (full suite cited from task 08 Run 8). No mutation probes.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | `git diff --stat 881d2e1 HEAD` on geometry backend, test, contract, artifact, validation: empty; backend file re-run: 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same diff empty; 18 passed | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same diff empty; 18 passed | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same diff empty; 18 passed | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same diff empty; 18 passed | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same diff empty; 18 passed | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | FluxScene.test.tsx, GeometryView.test.tsx G7 | geometry plus validation vitest: 17 files, 65 tests passed (includes the 4 new divertorTargets tests); the display change touches only tile colour in divertorTargets.ts, not the G7 scene objects | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 | same vitest run passed; tsc exits 0 | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx, PlotlyChart.test.tsx G9 | same vitest run passed | PASS |
| G10 | Validation panel: stella result and acceptance-129 | `ValidationView.test.tsx` G10 (3 tests) | validation dir untouched; same vitest run passed | PASS |

### Real output
```
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  17 passed (17)
      Tests  65 passed (65)
$ cd renderer && npx tsc --noEmit -p .
tsc=0
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (263 files scanned)
$ cd main && python -m pytest -q tests/test_geometry.py   (scratchpad deps on PYTHONPATH)
18 passed in 4.81s
```

### Findings
- No defects. Same checks as Run 10, now at the committed tree.
- Not checked: `verify.sh all`, full renderer suite, WebGL in a real browser, mutation probes.

Verdict: PASS

## Run 12 — whole task
Verifier run: 2026-12-08, commit 86518e6

Tree state: full commit 86518e6d3695da42577ea5df1352216506aa7db3 (branch control-loop-hysteresis). `git status --short` at the start was empty for task 01's owned files (the only later change was another verifier's tasks/10-heat-field/VERIFY.md). No WSL: `verify.sh all` was not run; its parts were run directly. No mutation probes.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | `git diff --stat 198c7a3 HEAD` on geometry backend, test, contract, artifact: empty; pytest test_geometry.py 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same empty diff; 18 passed | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | artifacts/geometry.json read directly: stellaReference allWithinPrintedPrecision true, 25 samples, maxAbsError 0.000487 | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | artifact read: bean and triangular have 129 samples, thetaStar -pi at first, 0.0 at index 64, +pi at last; fields R Z x y z bmag present | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | artifact read: bean centre R 6.1325 m (in 6.05 to 6.25), Z 0.0 | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | artifact read: outcome passed, max error 0.000486 in B over B_ref | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | FluxScene.test.tsx and GeometryView.test.tsx G7 tests | vitest geometry+validation: 18 files, 76 tests passed; full suite 64 files, 1885 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same runs; diff of GeometryView.test.tsx read: only label and text updates for v14, no G assertions removed; no skip/only/todo in geometry or validation | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx and PlotlyChart.test.tsx G9 tests | same runs | PASS |
| G10 | Validation panel: stella result and acceptance-129 | ValidationView.test.tsx G10 tests (3) | validation dir unchanged since 198c7a3; same runs | PASS |

### Real output
```
$ python scripts/check_boundaries.py
boundary: OK (271 files scanned)
$ python -m pytest -q main/tests/test_geometry.py
..................                                                       [100%]
18 passed in 6.39s
$ npm --prefix renderer run -s typecheck
tc=0
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  18 passed (18)
      Tests  76 passed (76)
$ npm --prefix renderer run -s test
 Test Files  64 passed (64)
      Tests  1885 passed (1885)
   Duration  680.45s
exit=0
```

### Findings
- No defects. The v14 (D-056) changes in EdgeTileEvent.tsx, GeometryView.tsx, PlasmaExplorer.tsx, divertorTargets.ts, geometry.css and heatedEdge.ts are heat-story UI; the geometry backend, contract and artifact are unchanged since the previous verified commit.
- Test edits (GeometryView.test.tsx, ErrorFieldPanel.test.tsx, scenarioRegime.test.ts, heatedEdge.test.ts) update labels, P_heat 7 MW expectations and one re-measured regime list; none weakens a G7 to G10 assertion. ErrorFieldPanel.test.tsx:248 expectation changed to the re-measured v14 value, with a comment.
- Not checked: `verify.sh all`, WebGL in a real browser, mutation probes.

Verdict: PASS

## Run 13 — whole task
Verifier run: 2026-12-09, commit 4c97ecd plus the UNCOMMITTED working tree

Tree state: HEAD 4c97ecd (branch control-loop-hysteresis); the caller asked for verification of the uncommitted display-only change (modified: renderer/src/features/geometry/EdgeTileEvent.tsx, FieldChangeCard.tsx, PlasmaExplorer.tsx, divertorTargets.ts, fieldChange.ts, geometry.css and their tests, renderer/src/features/heatfield/HeatScene.tsx and sim.ts, status.md). The rule "verify a committed tree" is therefore NOT met: this run goes stale and `check_docs.py` still reports task 01 as changed after 86518e6 until the change is committed and re-verified. `verify.sh all` was not run (no WSL distribution; the owner chose to skip it); its parts were run directly. `git diff HEAD -- main contracts artifacts` is empty, so G1 to G6 are unchanged.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | backend, contract, artifact diff vs HEAD empty; pytest test_geometry.py 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same (artifact unchanged since Run 12 read-out) | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | FluxScene.test.tsx and GeometryView.test.tsx G7 tests | vitest geometry+heatfield+validation: 31 files, 220 tests passed; the diff touches only divertor/heat-story code, no flux-scene code | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same run; no G test changed in the diff (only EdgeTileEvent.test.tsx and fieldChange.test.ts changed) | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx and PlotlyChart.test.tsx G9 tests | same run | PASS |
| G10 | Validation panel: stella result and acceptance-129 | ValidationView.test.tsx G10 tests | same run; validation dir untouched | PASS |

### Event outcomes checked (the D-056 view change, not G-numbered in TASK.md)
- Nothing claimed before start: EdgeTileStatusLine returns the idle text "shown once the plasma is started" (data-over="idle") when `!ev.started` (EdgeTileEvent.tsx:60-66); labels use `eventLabels = !!sim.event?.started` (HeatScene.tsx); edge tiles are `visible = false` unless `sim.event.started` (divertorTargets.ts update). `started` is false at construction and after reset (sim.ts). Tests: "status beside the switch: nothing claimed before the plasma is started" (also asserts no /over|overheat/ in the idle text and a return to idle on reset), "the drawn edge tiles ... hidden until the plasma is started", "scene labels carry the edge reading only once the plasma is started". All passed.
- No "overheating" for the heat-flux overload: the status text says "Edge tiles over their heat-flux rating", "heat flux, not temperature"; the label says "edge flux X.XX×" with a warning mark; the status test asserts `not.toHaveTextContent(/overheat/i)`. The only remaining "Overheating" string (PlasmaExplorer.tsx:149) is the pre-existing whole-target temperature aria-description, driven by tileLimit, not the event.
- Wording vs code: coil glow floor 0.5 for |I_cc| >= 1e-3 kA, 0 below, 1 at the 2.5 kA cap (divertorTargets.ts coilGlow); ControlCoilsNote text ("dim at 0, lit at half brightness with any current, up to full at the cap") matches. Edge tile = one extra tile at one end of D1-D4 (k < EVENT_DIVERTORS), coloured by edgeTileShade of load/rating, text says "schematic: which end faces the pumping gap is not modelled" and "not by temperature". Field map and card: fieldChangeCells adds eps*(I_cc/0.6 kA)*h_k (EPSILON_CURRENT_KA = 0.6, matching the artifact's "at the 600 A sweep current"); the field-story text says the sign convention is not sourced. Test recomputes the formula independently at four cells.
- Plausibility of "up to about 0.3 % at the 2.5 kA cap": 0.00072 x 2.5/0.6 = 0.30 % for h_k = 1; consistent.
- Mutation probe in a throwaway copy outside the repo (renderer sources copied, node_modules junctioned; deleted afterwards): forcing the idle branch off (`if (false)`) and removing the 1e-3 kA off-threshold in coilGlow made 3 of 16 EdgeTileEvent tests fail (the idle-status test, the coilGlow test and the live-panel test). The tests detect the mutations.

### Real output
```
$ npx --prefix renderer vitest run --root renderer src/features/geometry src/features/heatfield src/features/validation
 Test Files  31 passed (31)
      Tests  220 passed (220)
   Duration  770.90s (tests 99%)
$ npm --prefix renderer run -s typecheck
tc=0
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (271 files scanned)
$ python -m pytest -q main/tests/test_geometry.py   (scratchpad venv)
..................                                                       [100%]
18 passed in 5.82s
$ PYTHONUTF8=1 python scripts/check_docs.py   (uncommitted tree, as expected)
DOCS ERROR: tasks/01-geometry/TASK.md: Status DONE but tasks/01-geometry/VERIFY.md files owned by the task changed after the verified commit 86518e6: renderer/src/features/geometry/EdgeTileEvent.test.tsx, ... geometry.css. Re-verify, or the task is not DONE
DOCS ERROR: tasks/10-heat-field/TASK.md: ... renderer/src/features/heatfield/HeatScene.tsx, renderer/src/features/heatfield/sim.ts. Re-verify, or the task is not DONE
```
Mutation run (copy): `Tests  3 failed | 13 passed (16)`.

### Findings
- No functional defect found. The full renderer suite (about 11 minutes) was not run; the geometry, heatfield and validation directories (31 files) were. `verify.sh all`, WebGL in a real browser and a visual check of the labels/edge tile were not checked.
- status.md (2026-12-09 entry) wording differs slightly from the code: it quotes the label as "edge 1.19x" and says the tile is drawn "at the gap end"; the code prints "edge flux 1.19x" and the view says explicitly that which end faces the gap is not modelled. The in-app wording is the correct one; status.md should be aligned.
- check_docs.py will keep failing for tasks 01 and 10 until the change is committed and a verifier re-runs on that commit (this run names an uncommitted tree).

Verdict: PASS

## Run 14 — whole task
Verifier run: 2026-12-09, commit 2861ed8

Tree state: HEAD 2861ed8 (branch control-loop-hysteresis), `git status` clean before the run. `verify.sh all` was NOT run (native Windows, no WSL distribution; the owner chose to skip it); its parts were run directly. The commit is the display-only change Run 13 examined as an uncommitted tree; `git diff 4c97ecd 2861ed8 -- main contracts artifacts` is empty, so G1 to G6 are unchanged. The full renderer suite (1892 tests, 64 files) passed on the same tree shortly before the commit, per the caller; I did not rerun it.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | main/contracts/artifacts diff 4c97ecd..2861ed8 empty; pytest test_geometry.py plus test_heatfield.py 75 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same; artifact byte-unchanged | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | FluxScene.test.tsx and GeometryView.test.tsx G7 tests | vitest geometry+heatfield+validation: 31 files, 220 tests passed; tsc exit 0 | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same run | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx and PlotlyChart.test.tsx G9 tests | same run | PASS |
| G10 | Validation panel: stella result and acceptance-129 | ValidationView.test.tsx G10 tests | same run; validation dir not in the commit | PASS |

### Event outcomes (D-056 view change, not G-numbered)
- The commit stat shows only EdgeTileEvent(.test).tsx, FieldChangeCard.tsx, PlasmaExplorer.tsx, divertorTargets.ts, fieldChange(.test).ts, geometry.css, heatfield/HeatScene.tsx, heatfield/sim.ts, status.md and this VERIFY.md. No G7 to G10 test file other than EdgeTileEvent.test.tsx and fieldChange.test.ts was changed, so no G assertion was weakened. Run 13's reading of the idle status, the "edge flux" wording and its mutation probe (3 of 16 EdgeTileEvent tests failed under mutation) applies to this identical code; I did not repeat the mutation probe.

### Real output
```
$ git diff 4c97ecd 2861ed8 -- main contracts artifacts   (stat lines: 0)
$ npx --prefix renderer vitest run --root renderer src/features/geometry src/features/heatfield src/features/validation
 Test Files  31 passed (31)
      Tests  220 passed (220)
   Duration  643.37s (tests 99%)
exit=0
$ npm --prefix renderer run -s typecheck
tc=0
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (271 files scanned)
$ python -m pytest -q main/tests/test_heatfield.py main/tests/test_geometry.py
75 passed in 161.58s (0:02:41)
```

### Findings
- No defect found. Not checked: `verify.sh all`, the full renderer suite (cited, not rerun), WebGL in a real browser, mutation probes (not repeated; see Run 13).
- Run 13 does not name a commit; this run supersedes it for the gate.

Verdict: PASS

## Run 15 — whole task
Verifier run: 2026-12-13, commit c8e7128
Tree state: `git status` clean at c8e7128 (branch control-loop-hysteresis). `verify.sh all` was NOT run (native Windows, no WSL); its parts were run directly. The commit is D-057: display changes in renderer/src/features/geometry (DivertorBalanceStatus, EdgeTileEvent, PlasmaExplorer, PowerFlow, divertorTargets, geometry.css and tests) plus heatfield backend/contract/artifact changes. `git diff --stat 2861ed8 c8e7128 -- artifacts/geometry.json contracts/geometry.schema.json main/labyrinth_main/features/geometry` is empty, so G1 to G6 inputs are unchanged.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | geometry artifact, schema and code diff 2861ed8..c8e7128 empty; pytest test_geometry.py 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | GeometryView.test.tsx and FluxScene.test.tsx G7 tests | vitest src/features/geometry 18 files, 94 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 tests | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 tests | validation dir not touched by c8e7128; not rerun | PASS (unchanged since Run 14) |

### D-057 event outcomes (not G-numbered), read in the tests
- No warning within rating: EdgeTileEvent.test.tsx:160 asserts no svg (no alert or check icon) once started; :207-247 asserts no end tile takes the warning colour within rating, red only over it.
- Divertor balance line: DivertorBalanceStatus.test.tsx asserts idle (no numbers), waiting after Start, then hottest and coolest (MW, MW/m2, degC as the labels), Rstd, coil currents by setting, "Near-even, within rating" / "Uneven, within rating" headings, never the same tile as hottest and coolest, reset on Power off, and the per-discharge DC statement (line 59, 102). The text "overheating" is asserted absent in GeometryView.test.tsx:334.
- Correction control beside Start and the Control loop switch, not in the power panel: GeometryView.test.tsx:394-403.
- Not independently probed: the exact label string "D1 194°C · 1.32 MW · end 0.47×" and coil currents 0 / 109 A / 109 A + 480 A were not read off a live render (no browser); the label share test (DivertorBalanceStatus.test.tsx:115) and the coil-current test (:42) cover the format and derivation. No mutation probe run.

### Real output
```
$ git status --short      (empty)   HEAD c8e7128
$ npx --prefix renderer vitest run --root renderer src/features/geometry
 Test Files  18 passed (18)
      Tests  94 passed (94)
   Duration  47.50s
$ npx --prefix renderer vitest run --root renderer src/features/geometry/flowArrows.test.ts
 Test Files  1 passed (1)
      Tests  9 passed (9)
$ npm --prefix renderer run -s typecheck
tc=0
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (273 files scanned)
$ PYTHONUTF8=1 python -m pytest -q main/tests/test_geometry.py
18 passed in 5.79s
```
flowArrows.test.ts did not time out in the geometry-directory run (it passed there and alone).

### Findings
- No defect found. Not checked: `verify.sh all`, the full renderer suite, WebGL in a browser, mutation probes, the live server.
- Before this run, check_docs.py reported the task stale at 2861ed8 for the ten owned files; this run names c8e7128. Task 10 (heat-field) shows the same staleness and needs its own run.

Verdict: PASS

## Run 16 — whole task
Verifier run: 2026-12-13, commit 284b512
Tree state: `git status --short` empty at 284b512 (branch control-loop-hysteresis). `verify.sh all` was NOT run (native Windows, owner skipped WSL); its parts were run directly. The commit is D-058 (Full heating 17 MW scenario): changes in renderer/src/features/geometry (heatedEdge, HeatingChoiceControl, GeometryView, PlasmaExplorer, DivertorBalanceStatus, EdgeTileEvent, plasmaLayers, thermalForecast.worker and tests). `git diff --stat c8e7128 284b512` over artifacts/geometry.json, contracts/geometry.schema.json, main/labyrinth_main/features/geometry, main/tests/test_geometry.py and renderer/src/features/validation is empty, so G1 to G6 and G10 inputs are unchanged.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | backend and artifact diff c8e7128..284b512 empty; pytest test_geometry.py 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | GeometryView.test.tsx and FluxScene.test.tsx G7 tests | vitest src/features/geometry and validation: 19 files, 107 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 tests | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 tests | validation dir in the run, passed; source unchanged since c8e7128 | PASS |
| G11 | Heating choice beside Start (W7-X today default, Full heating 17 MW), limits stated, model result recomputed at printed precision, balance line names any divertor over the limit and says overheating only then | scenarioRegime.test.ts (two G11 tests), GeometryView.test.tsx (three G11 tests), DivertorBalanceStatus.test.tsx (two G11 tests), thermalForecast.worker.test.ts (one G11 test) | read all eight tests against TASK.md G11; all ran and passed inside the 107 | PASS |

### G11 reading
- scenarioRegime.test.ts:106 pins 17 MW mean, lo=hi=17, modulation 0, default equal to 'today' (factor 1.1, modulation 0.12) and the two labels. :122 runs the five-target model headless for 14 s under none, trim, full and a 16 MW uncorrected case, and compares first-crossing divertor, crossing time (0.1 s), steady peak (whole degC) and regimes with the constants the view prints (FULL_HEATING_PEAKS_C): none D2 at 3.7 s, 1278 degC; trim D4 at 3.7 s, 1276 degC with D2 under; full correction no crossing, 592 to 665 degC; 16 MW uncorrected under the limit at 1112 degC. Not tautological: values come from a simulation, the constants are separate.
- GeometryView.test.tsx:458 asserts the radiogroup sits in .reactor-controls with Start, default today, disabled while running, rebuild at 17 MW with correction carried, and today's paragraph restored byte for byte. :497 asserts the printed paragraph strings (17 MW steady, ~16 MW capability, NBI ~5 s, the model result sentence) and pins FULL_HEATING_PEAKS_C to literal numbers, so the printed text and the recomputed values are tied through the test above. :529 asserts no 7 MW note at today.
- DivertorBalanceStatus.test.tsx:174 asserts overheating only at or above the limit (limit - 0.01 gives none), naming and temperature wording. :186 runs a live 17 MW simulation: no overheating words at 2 s, D2 computed over the limit by the test itself, then after switching to full correction every divertor is under and the line says so.
- thermalForecast.worker.test.ts:31 asserts the worker, given scenario 'full', decides with the 17 MW model and differs from today's decision (coils [1,1,1,1,1] versus [0,0,0,0,0]).

### Real output
```
$ git status --short      (empty)   HEAD 284b512
$ python -m pytest -q main/tests/test_geometry.py     (PYTHONUTF8=1, scratchpad venv)
18 passed in 7.82s
$ python scripts/check_boundaries.py
boundary: OK (274 files scanned)
$ npm --prefix renderer run -s typecheck
tc=0
$ npx --prefix renderer vitest run --root renderer src/features/geometry src/features/validation
 Test Files  19 passed (19)
      Tests  107 passed (107)
   Duration  80.50s
```
flowArrows.test.ts did not time out; no rerun was needed. The "getContext() not implemented" lines are jsdom canvas notices, not failures.

### Findings
- No defect found. Not checked: `verify.sh all`, the full renderer suite, WebGL in a browser, the live server, mutation probes (no isolated copy was made; the G11 tests were judged by reading and by their recomputation from the simulation).
- The 17 MW outcomes (1278 degC and so on) are model results of the reduced thermal model, as the view says; they are not W7-X measurements.

Verdict: PASS

## Run 17 — whole task
Verifier run: 2026-12-14, commit 73edbc0
Tree state: `git status --short` empty at 73edbc0 (branch control-loop-hysteresis). `verify.sh all` was NOT run (native Windows, owner skipped WSL); its parts were run directly. `git diff 284b512 73edbc0 --stat` lists decision.md, GeometryView.test.tsx (+3), PlasmaExplorer.tsx (+11 -1), status.md, TASK.md (G11 sentence), VERIFY.md, tasks/10-heat-field/MODEL.md. Nothing under main/, artifacts/, contracts/ or renderer/src/features/validation changed, so G1 to G6 and G10 inputs are unchanged since Run 16; their tests were nevertheless re-run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | pytest test_geometry.py re-run, 18 passed; backend diff 284b512..73edbc0 empty | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | GeometryView.test.tsx and FluxScene.test.tsx G7 tests | vitest src/features/geometry and validation re-run: 19 files, 107 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 tests | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 tests | validation dir in the same run passed; source unchanged | PASS |
| G11 | Heating choice, Full heating limits and model result, balance line, and the stated mismatch with W7-X measured overloads (Naujoks et al. 2026) | scenarioRegime.test.ts, GeometryView.test.tsx (G11 tests incl. the new full-heating-mismatch assertion at line 512), DivertorBalanceStatus.test.tsx, thermalForecast.worker.test.ts | source-text check of every mismatch claim against nauj.txt (see G11 reading); all G11 tests passed in the 107 | PASS |

### G11 reading
- New assertion GeometryView.test.tsx:512-514 reads data-testid full-heating-mismatch from the rendered view and checks the whole sentence with toBe (exact, whitespace-normalised). It is not tautological: the text is rendered by PlasmaExplorer.tsx FullHeatingIntro (span at line ~143) and the test holds a separate literal. The tile limit and the 16-17 MW range are interpolated from the model constants and the literal pins them (1200 and 16 to 17).
- Claims against nauj.txt (treated as data): line 27 gives overheating of components even at about PECRH 4-5 MW, depending on configuration. Line 109 gives TM5h and TM6h in the middle with limited cooling and a 650 C limit, other horizontal and vertical targets 1200 C. Line 137 gives the middle targets a heat-load capability under 1 MW/m2 and 650 C. Line 120 gives the TM7h hot spot in the initial target element exceeding the 1200 C threshold in instances where TM6h was critical (so "at times" and "first element of TM7h" are supported). Lines 221-223 give TM5h and TM7h affected for most configurations despite considerable efforts with the control and trim coils and ECCD, and only heavy impurity seeding considerably reduced the loads. Line 21 gives Contributions to Plasma Physics 2026. All sentence claims about W7-X are supported. One nuance: "above all TM5h" is the paragraph's emphasis on the 650 C middle target; line 223 names TM5h and TM7h together, which is consistent.
- The model-side clauses (one target per divertor, one limit, end tiles not recomputed, route to overheating is the imbalance at 16-17 MW) describe this model and are covered by the earlier recomputation tests. The Gao et al. Rstd figures (0.75, 0.067) are labelled as claimed fixture values; their source was not part of this check, and the sentence presents them as claimed, not computed.
- TASK.md G11 now requires the mismatch statement; it is present and pinned.

### Real output
```
$ git status --short      (empty)   HEAD 73edbc0
$ python -m pytest -q main/tests/test_geometry.py     (PYTHONUTF8=1, scratchpad venv)
18 passed in 6.56s
$ python scripts/check_boundaries.py
boundary: OK (274 files scanned)
$ npm --prefix renderer run -s typecheck
tc=0
$ npx --prefix renderer vitest run --root renderer src/features/geometry src/features/validation
 Test Files  19 passed (19)
      Tests  107 passed (107)
   Duration  59.00s
```
The "getContext() not implemented" lines are jsdom canvas notices, not failures.

### Findings
- No defect found. Not checked: `verify.sh all`, the full renderer suite, WebGL in a browser, the live server, the Gao et al. figures against their source, mutation probes (no isolated copy was made; the new assertion is an exact string match, so any wording change fails it by construction).
- The 17 MW outcomes are model results of the reduced thermal model, as the view says; the mismatch sentence states that they do not reproduce W7-X's measured overloads at 4-5 MW.

Verdict: PASS

## Run 18 — whole task
Verifier run: 2026-12-14, commit eb18665
Tree state: `git status --short` empty at eb18665 (branch control-loop-hysteresis). `verify.sh all` was NOT run (native Windows, WSL unavailable); its parts were run directly. Since Run 17 (73edbc0) the diff adds the TM5h layer (D-059): middleTarget.ts, MiddleTargetStatus.tsx, their tests, PlasmaExplorer.tsx, geometry.css, GeometryView.test.tsx, TASK.md G12. Nothing under main/, artifacts/ or contracts/ is part of this change, so G1 to G6 inputs are unchanged; their tests were nevertheless re-run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | pytest test_geometry.py re-run, 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | GeometryView.test.tsx and FluxScene.test.tsx G7 tests | vitest geometry and validation: 21 files, 121 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 tests | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 tests | validation dir in the same run passed; source unchanged | PASS |
| G11 | Heating choice, Full heating limits and result, balance line, stated mismatch with measured overloads | scenarioRegime.test.ts, GeometryView.test.tsx, DivertorBalanceStatus.test.tsx | all G11 tests passed in the 121; G11 source unchanged since Run 17 | PASS |
| G12 | TM5h middle-target layer: load from Fig. 5 share, steady T from 650 C / 1 MW/m2, live "would overheat if sustained" only at 650 C or more, lever table recomputed, onset vs 4-5 MW, no "prevented" for the combined case, stated mismatches | middleTarget.test.ts (8 G12 tests), MiddleTargetStatus.test.tsx (5 G12 tests), GeometryView.test.tsx G12 test | hand recomputation from the lever table (see G12 reading); text assertions read | PASS |

### G12 reading
- Hand recomputation (Python, scratchpad hand.py) from the formulas in middleTarget.ts and D-059: mean-unit onset 10*0.9976/(3.0*0.7) = 4.750 MW, matches the pinned 4.8 (4.750 in the source comment). From the pinned 7.7 MW uncorrected hottest 1364.8 C: q = (1364.8-30)/620 = 2.153 MW/m2, P_unit = q*0.9976/3.0 = 0.7159 MW, hence P_k/meanP = 0.7159/0.539 = 1.328 (Sigma P = 7.7*0.7 = 5.39 MW, /10). The seeded no-correction cell 792.7 C at Sigma P = 7.7*0.4 gives the same ratio 1.328 (1.3282 vs 1.3281), as it must since correction fixes the share ratio and f only scales the total. Full heating 2976.9 C vs 1364.8 C gives (2976.9-30)/(1364.8-30) = 2.2077 = 17/7.7 = 2.2078. Hottest-uncorrected onset 7.7/2.153 = 3.577 MW matches the pinned 3.577 and 3.6. The full+seeded band 511.9 to 704.6 C gives q 0.777 and 1.088, ratio 1.3999 vs 3.5/2.5 = 1.4, as the linear peak scaling requires. The pinned table is therefore internally consistent with the stated formulas.
- Wording: MiddleTargetStatus.tsx contains no "overheating" and no "prevent" (grep). Tests assert not.toHaveTextContent(/overheating/) on the whole section (MiddleTargetStatus.test.tsx:76, :105) and not.toMatch(/prevent/i) on the lever text (:103). Over-limit wording is "would overheat if this power were sustained", produced only when computed T >= 650 (tm5hOverLimit). The combined case reads "608 C, under 650 C only within the input uncertainty (2.5-3.5 MW/m2 gives 512-705 C): it reaches the limit's neighbourhood, not a margin"; under Full heating the sentence switches to "still over the limit" computed from the band. The sentences are whole-string toBe assertions against separate literals, not tautologies.
- Stated mismatches present and pinned: sweep cannot relieve TM5h (eta 0, asserted by its own test), loop does not watch TM5h, model detachment not used, Fig. 5 is the standard configuration while the view's equilibrium is high-mirror (KJM).

### Real output
```
$ git status --short      (empty)   HEAD eb18665
$ python -X utf8 -m pytest -q main/tests/test_geometry.py     (scratchpad venv, PYTHONUTF8=1)
18 passed in 6.22s
$ python -X utf8 scripts/check_boundaries.py
boundary: OK (278 files scanned)
$ npm --prefix renderer run -s typecheck
(no output)  exit 0
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  21 passed (21)
      Tests  121 passed (121)
   Duration  58.71s
$ python -X utf8 scripts/check_docs.py    (run before this run was appended)
DOCS ERROR: ... VERIFY.md final run has no result row for outcome(s) G12 ...
DOCS ERROR: ... files owned by the task changed after the verified commit 73edbc0 ...
```
Both docs errors were the expected stale-run complaints that this run answers; the final docs gate result is for the caller to confirm after this file is committed.

### Findings
- No defect found. Not checked: `verify.sh all` (WSL unavailable), the full renderer suite, WebGL in a browser, the Fig. 5 numbers against the paper (taken from nauj.txt via the constants and D-059, not re-read), mutation probes (no isolated copy made; the text assertions are exact matches, and the hand recomputation checked the numbers independently).
- The TM5h numbers are a reduced-model layer with a stated 2.5-3.5 MW/m2 reading uncertainty; the view says so and does not call the combined case prevented.

Verdict: PASS

## Run 19 — whole task
Verifier run: 2026-12-14, commit 2cd535d
Tree state: `git status --short` empty at 2cd535d (branch control-loop-hysteresis). `verify.sh all` was NOT run (native Windows, WSL unavailable); its parts were run directly. Since Run 18 (eb18665) the change adds the manual seeding lever (SeedingControl.tsx and test, D-060, TASK.md G13) and the TM5h live-region change. Nothing under main/, artifacts/ or contracts/ changed, so G1 to G6 are unchanged; their tests were re-run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | pytest test_geometry.py re-run, 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | GeometryView.test.tsx and FluxScene.test.tsx G7 tests | vitest geometry and validation: 22 files, 127 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 tests | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 tests | same; source unchanged | PASS |
| G11 | Heating choice, Full heating limits and result, balance line, stated mismatch | scenarioRegime.test.ts, GeometryView.test.tsx, DivertorBalanceStatus.test.tsx | all G11 tests passed in the 127; source unchanged | PASS |
| G12 | TM5h middle-target layer | middleTarget.test.ts, MiddleTargetStatus.test.tsx, GeometryView.test.tsx G12 | hand recomputation in Run 18 (formulas unchanged); no "overheating"/"prevent" wording assertions still pass | PASS |
| G13 | Manual seeding lever: disabled with loop on, mid-run seeding lowers live TM5h with lag, tau_rad printed from parameter, resets to Off, TM5h live region has no °C readings | SeedingControl.test.tsx (4 G13 tests), GeometryView.test.tsx G13 test, MiddleTargetStatus.test.tsx G13 aria test | test source read; SeedingControl.tsx read (see G13 reading) | PASS |

### G13 reading
- Loop on disables the lever: SeedingControl.tsx sets `disabled: loopOn` on both radios (lines 29 and 34); the test at SeedingControl.test.tsx:37 checks the disabled state and the loop note, and :101 clicks At the ceiling with the loop on and asserts sim.seeding stays at fRad and Off stays checked. GeometryView.test.tsx:559 checks enabled with loop off, disabled with loop on, and reset to Off on restart.
- Seeding lowers live TM5h: SeedingControl.test.tsx:53 clicks At the ceiling mid-run, asserts sim.seeding equals fRadMax, asserts f after one tau_rad equals fRadMax − (fRadMax − fRad)·exp(−n·dt/tau_rad) to 9 places and is neither at once nor complete, then compares against an unseeded twin simulation at the same time and phase: hottest TM5h 1004 °C before and 586 °C after (below the unseeded twin and below 650), Off returns the target, reset restores Off. The twin makes it non-tautological.
- tau_rad from the parameter: the component reads `tauRad` from sim.model.params (SeedingControl.tsx:27) and prints formatNumber(tauRad, 2) and 3·tau_rad (line 48); the test pins "0.09 s (95 % of the step in 3τrad ≈ 0.3 s)", consistent with artifact.py:616 (10–90 % rise 2.2·tau_rad = 200 ms).
- No °C in the status region: MiddleTargetStatus.test.tsx:123 asserts the role=status element is tm5h-state with aria-live polite, that its text is exactly "D2 … TM5h would overheat if this power were sustained, over its 650 °C limit" (ids and the constant limit only) or "steady values under the 650 °C limit", and that it does not contain the tm5h-readings element, which holds the per-divertor °C values outside the region. The 650 °C limit is a constant, not a changing reading.

### Real output
```
$ git status --short      (empty)   HEAD 2cd535d
$ python -X utf8 -m pytest -q main/tests/test_geometry.py     (scratchpad venv, PYTHONUTF8=1)
18 passed in 5.00s
$ python -X utf8 scripts/check_boundaries.py
boundary: OK (280 files scanned)
$ npm --prefix renderer run -s typecheck
(no output)  exit 0
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  22 passed (22)
      Tests  127 passed (127)
   Duration  64.12s
```
check_docs.py result is recorded in the report to the caller after this file was written.

### Findings
- No defect found. Not checked: `verify.sh all` (WSL unavailable), the full renderer suite, a browser or screen reader, mutation probes (no isolated copy made). The tau_rad value 0.09 was confirmed only through the test and artifact.py's description, not by parsing artifacts/heatfield.json.

Verdict: PASS

## Run 20 — whole task
Verifier run: 2026-12-14, commit 6d3656c
Tree state: `git status --short` empty at 6d3656c (branch control-loop-hysteresis). `verify.sh all` was NOT run (native Windows, WSL unavailable); its parts were run directly. `git diff 2cd535d 6d3656c --stat` lists GeometryView.test.tsx (+7), status.md and VERIFY.md only: the G13 test now drives the real Control loop switch from At the ceiling to Off. No source file changed, so every outcome other than the new assertion is unchanged since Run 19; all tests were re-run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | pytest test_geometry.py re-run, 18 passed | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R in range | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured selected tube, muted other, markers | GeometryView.test.tsx and FluxScene.test.tsx G7 tests | vitest geometry and validation: 22 files, 127 tests passed | PASS |
| G8 | Keyboard selector switches scene, plot, inset | GeometryView.test.tsx G8 test | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 tests | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 tests | same; source unchanged | PASS |
| G11 | Heating choice, Full heating limits and result, balance line, stated mismatch | scenarioRegime.test.ts, GeometryView.test.tsx, DivertorBalanceStatus.test.tsx | same; source unchanged | PASS |
| G12 | TM5h middle-target layer | middleTarget.test.ts, MiddleTargetStatus.test.tsx, GeometryView.test.tsx G12 | same; source unchanged since Run 18 hand recomputation | PASS |
| G13 | Manual seeding lever: disabled with loop on, seeding lowers live TM5h with lag, tau_rad printed, loop-off and restart reset to Off, TM5h live region without °C | SeedingControl.test.tsx, GeometryView.test.tsx G13 (now with the loop-off reset), MiddleTargetStatus.test.tsx G13 | reasoned mutation of ControlLoop.tsx (see G13 reading) | PASS |

### G13 reading
- New assertions (GeometryView.test.tsx:581-587): click At the ceiling and assert aria-checked true; click the real `Control loop` switch twice (on, then off); assert Off is checked.
- Reasoning about the mutation (not executed; code was not edited): ControlLoop.tsx:266-274 shows the switch handler. Turning the loop on only calls play() and does not touch seeding; turning it off calls `sim.setSeeding()` (no argument, target back to fRad) at line 272. The lever reads its state from sim.seeding (SeedingControl.test.tsx asserts aria-checked follows sim.seeding and sim.seeded). If line 272 were removed, nothing in the on or off path would return sim.seeding to fRad after the lever had set fRadMax, so At the ceiling would stay checked and the final `radio('Off')` aria-checked assertion would fail. The assertion therefore depends on the reset. Residual doubt: if the loop's own decision step overwrote sim.seeding with fRad during the brief on interval, the mutation would pass unnoticed; the click pair runs with no advance of the simulation, which makes that unlikely but this was not proven by an executed mutation.
- The rest of the test (restart from cold with a new heating choice and Power off) is unchanged from Run 19.

### Real output
```
$ git status --short      (empty)   HEAD 6d3656c
$ python -X utf8 -m pytest -q main/tests/test_geometry.py     (scratchpad venv, PYTHONUTF8=1)
18 passed in 6.08s
$ python -X utf8 scripts/check_boundaries.py
boundary: OK (280 files scanned)
$ npm --prefix renderer run -s typecheck
(no output)  exit 0
$ cd renderer && npx vitest run src/features/geometry src/features/validation
 Test Files  22 passed (22)
      Tests  127 passed (127)
   Duration  62.15s
```
check_docs.py is run after this run is appended and reported to the caller.

### Findings
- No defect found. Not checked: `verify.sh all` (WSL unavailable), the full renderer suite, a browser or screen reader, an executed mutation of ControlLoop.tsx (reasoned only).

Verdict: PASS

## Run 21 — whole task
Verifier run: 2026-12-18, commit 901c253 plus an uncommitted working tree (15 owned files modified or new; the caller asked for this tree to be verified, so `check_docs.py` will call this run stale until the maintainer commits)
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | `test_vmec_reader_header` | pytest test_geometry.py, 18 passed (main/ unchanged) | PASS |
| G2 | SFL tracer root solve | `test_sfl_root_solve_roundtrip` | same | PASS |
| G3 | Reproduces stella saved bmag to printed precision | `test_reproduces_stella_saved_bmag_to_printed_precision` | same | PASS |
| G4 | Two tubes, 129 samples, centred | `test_artifact_tubes_129_samples_centered` | same | PASS |
| G5 | Surface mesh, boundary, bean outboard R | `test_surface_and_bean_outboard_midplane` | same | PASS |
| G6 | acceptance129 reported | `test_acceptance129_matches_saved_modal_bean_samples` | same | PASS |
| G7 | Scene: gray surface, coloured tube, markers | GeometryView.test.tsx, FluxScene.test.tsx G7 | full vitest 70 files, 1975 tests passed | PASS |
| G8 | Selector switches scene, plot, inset | GeometryView.test.tsx G8 | same | PASS |
| G9 | Inset and chart with units | GeometryView.test.tsx G9 | same | PASS |
| G10 | Validation panel | ValidationView.test.tsx G10 | same | PASS |
| G11 | Heating choice, Full heating limits, balance line, mismatch | scenarioRegime.test.ts, GeometryView.test.tsx, DivertorBalanceStatus.test.tsx | same (the heating choice now has a third option; its test updated) | PASS |
| G12 | TM5h middle-target layer | middleTarget.test.ts, MiddleTargetStatus.test.tsx, GeometryView.test.tsx G12 | same | PASS |
| G13 | Manual seeding lever | SeedingControl.test.tsx, GeometryView.test.tsx G13, MiddleTargetStatus.test.tsx | same | PASS |
| G14 | Control loop protects TM5h by a field change, W7-X ECRH 3.6 MW | tm5hLoop.test.ts (16 G14 tests), Tm5hLoopPanel.test.tsx (7), GeometryView.test.tsx G14 | Python recomputation from the Fig. 7 legend fits (below) and a mutation in a scratch copy | PASS |

### G14 reading
Independent recomputation (scratchpad g14.py, plain Python, from the printed legend fits, eq. 6 at 0, 72, 144, -144, -72 deg):
- .036 shares 1l-5l, 1u-5u: 0.6907 1.2392 0.6032 1.0665 0.9391 / 0.6420 1.2720 1.1413 0.8936 1.5124; hottest 5u 1.5124.
- .051 shares: 0.8636 0.9257 0.8746 0.8464 1.0082 / 0.9411 1.1497 1.1220 1.1072 1.1615; hottest 5u 1.1615. Both match the strings asserted at tm5hLoop.test.ts:41-42.
- Rstd (eq. 7, population std, mean of the two populations): .036 0.2672 (printed 0.27), .051 0.0689 (printed 0.067), .032 0.7501 (printed 0.75); all within Gao's 0.03 error bar. Asserted at tm5hLoop.test.ts:49-56.
- Settled TM5h at 3.6 MW, q = 3.0*(3.6*0.7/10)*s/0.9976, T = 30 + 620 q: loop off 740.59 C, loop on 575.73 C (test asserts '740.59' and '575.73').
- Crossing time, tau 60 s: 60*ln((740.59-30)/(740.59-650)) = 123.58 s (test asserts '123.58').
- Reading band 2.5-3.5 MW/m2: off 622.16-859.03 C (flips under 650 at the low end), on 484.78-666.69 C (flips over at the high end). Onsets of the hottest unit: 3.14 MW (trim only) and 4.09 MW (with coils), matching "above about 4.1 MW the coils alone are not enough".
- n = 2 pattern 480*cos(2*phi - 54 deg): 282, 0, -282, 457, -457 A, sum -1.6e-16 (asserted at tm5hLoop.test.ts:229-240).
- The tests assert behaviours, not only constants: loop off, `tm5hRun` crosses at ≈124 s, every sample before the crossing is under 650 and every sample from it is at or over (overheating only when over), I_cc always 0 and the final forecast 741; loop on from the start, no crossing, max under 650, coils 480 A with no chatter, forecast 576; loop on at 150 s switches at once and settles under; on the live simulation, switching the loop off returns I_cc to 0 A and the main tiles to trim, also while paused.
- Mutation (scratch copy, `decide()` returning 480 A when the loop is off): 5 of 16 tests in tm5hLoop.test.ts failed, including the loop-off headless run, the controller test and the live-simulation test (the loop-off returns 0 A assertions). One of the five (the CC_PATTERN_WORDS string compare) probably failed from my PowerShell rewrite re-encoding the file, so it is not counted as evidence. The copy was deleted.
- Honest mismatch shown: D-061 printed 513 C for the loop-on band's lower end; the formula gives 484.78 C and the test asserts the computed value (tm5hLoop.test.ts:112-113), so the mismatch is visible, not hidden.

### Real output
```
$ PYTHONUTF8=1 python -m pytest -q main/tests/test_geometry.py   (first attempt, system Python)
E   ModuleNotFoundError: No module named 'jsonschema'     (then netCDF4 missing; installed jsonschema, netCDF4, numpy, scipy to a scratch --target dir)
$ PYTHONPATH=<scratch pylib> PYTHONUTF8=1 python -m pytest -q main/tests/test_geometry.py
..................                                                       [100%]
18 passed in 6.58s
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (285 files scanned)
$ cd renderer && npx tsc --noEmit
(no output) exit 0
$ cd renderer && npm run -s build
dist/assets/index-BUr8bSdP.js   984.77 kB   ... ✓ built in 2.29s
$ cd renderer && npx vitest run
 Test Files  70 passed (70)
      Tests  1975 passed (1975)
   Duration  894.73s
$ python scripts/check_docs.py   (before this run was appended)
DOCS ERROR: tasks/01-geometry/TASK.md: Status DONE but ... no result row for outcome(s) G14
DOCS ERROR: ... files owned by the task changed after the verified commit 6d3656c: ... (15 files)
DOCS ERROR: tasks/10-heat-field/TASK.md: ... renderer/src/features/heatfield/ControlLoop.tsx, HeatScene.tsx changed after 73edbc0
```

### Findings
- No defect found in G1-G14 as tested. All G14 numbers reproduce from the legend fits.
- Process, not code: the tree is uncommitted, so this run is by definition not on a committed tree; `check_docs.py` will keep reporting task 01 (and task 10, whose ControlLoop.tsx and HeatScene.tsx also changed) as stale until the maintainer commits and the verified commit is recorded. Re-run `check_docs.py` after committing.
- Not checked: `verify.sh all` (no WSL), a browser or screen reader, the visual look of the coil glow or chart (tests assert the data and text only), task 10's own tests beyond their passing in the full suite.
- Residual doubt: the shares at 3.6 MW are assumed to keep the 1.8 MW pattern; the view states this, and it is a physics assumption, not verifiable here.

Verdict: PASS

## Run 22 — whole task (re-verification at commit 71fbeb1, native Windows)
Verifier run: 2026-12-18, commit 71fbeb1
Environment: native Windows, no WSL, so `verify.sh all` was NOT run. 71fbeb1 is the tree verified in Run 21 plus doc-only edits (checked: `git diff 73edbc0 71fbeb1` code changes are the Run 21 tree).
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader | `test_vmec_reader_header` | test_geometry.py 18 of 76 passed, artifacts byte-identical | PASS |
| G2 | SFL root solve | `test_sfl_root_solve_roundtrip` | test_geometry.py 18 of 76 passed, artifacts byte-identical | PASS |
| G3 | stella bmag | `test_reproduces_stella_saved_bmag_to_printed_precision` | test_geometry.py 18 of 76 passed, artifacts byte-identical | PASS |
| G4 | Two tubes | `test_artifact_tubes_129_samples_centered` | test_geometry.py 18 of 76 passed, artifacts byte-identical | PASS |
| G5 | Surface mesh | `test_surface_and_bean_outboard_midplane` | test_geometry.py 18 of 76 passed, artifacts byte-identical | PASS |
| G6 | acceptance129 | `test_acceptance129_matches_saved_modal_bean_samples` | test_geometry.py 18 of 76 passed, artifacts byte-identical | PASS |
| G7 | Scene | GeometryView.test.tsx, FluxScene.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G8 | Selector | GeometryView.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G9 | Inset and chart | GeometryView.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G10 | Validation panel | ValidationView.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G11 | Heating choice and balance | scenarioRegime.test.ts, GeometryView.test.tsx, DivertorBalanceStatus.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G12 | TM5h middle target | middleTarget.test.ts, MiddleTargetStatus.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G13 | Manual seeding | SeedingControl.test.tsx, GeometryView.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
| G14 | Control loop protects TM5h, 3.6 MW | tm5hLoop.test.ts, Tm5hLoopPanel.test.tsx, GeometryView.test.tsx | full vitest 70 files, 1975 tests passed; tsc and build ok; G14 numbers recomputed in Run 21 | PASS |
### Real output
```
$ git status --short ; git rev-parse --short HEAD
(clean) 71fbeb1
$ PYTHONPATH=<scratch pylib> PYTHONUTF8=1 python -m pytest -q main/tests/test_heatfield.py main/tests/test_geometry.py
76 passed in 172.47s (0:02:52)
$ PYTHONUTF8=1 python scripts/validate_artifacts.py --check-fresh
artifacts: fresh (byte-identical rebuild)
$ PYTHONUTF8=1 python scripts/check_boundaries.py
boundary: OK (285 files scanned)
$ cd renderer && npx tsc --noEmit
(no output) exit 0
$ cd renderer && npm run -s build
dist/assets/plotly.min-CDaxrom7.js 4,651.96 kB ... built in 2.12s
$ cd renderer && npx vitest run
 Test Files  70 passed (70)
      Tests  1975 passed (1975)
   Duration  733.54s
```
### Findings
- No defect found. Counts are identical to Run 21 (70 files, 1975 tests), so the doc-only edits changed no behaviour.
- Not checked: `verify.sh all`, browser rendering, new mutation probes (the Run 21 mutation of decide() stands for G14).

Verdict: PASS

## Run 23 — whole task (re-verification at the D-062 working tree, native Windows)
Verifier run: 2026-12-19, working tree on commit 9099a52 (uncommitted D-062)
Tree state: HEAD 9099a52 plus the uncommitted D-062 change (`git status --short`: decision.md, tasks/09-app-shell/TASK.md, shell routes.ts/App.tsx and four shell tests, GeometryView.test.tsx, HeatFieldView.test.tsx modified; renderer/src/features/demo/ new). `main/`, `artifacts/` and `contracts/` unchanged against HEAD. `check_docs.py` accepts only a committed hash (RUN_COMMIT, then `git diff <commit> -- <owned paths>`), so it will report this run stale until the maintainer commits and the verified commit is re-pointed; no hash was invented. Environment: native Windows, no WSL, so `verify.sh all` was NOT run; native vitest, tsc, pytest and validators stand in.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | See TASK.md G1 | `test_vmec_reader_header` in main/tests/test_geometry.py | test_geometry.py and test_heatfield.py 76 passed; `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| G2 | See TASK.md G2 | `test_sfl_root_solve_roundtrip` in main/tests/test_geometry.py | test_geometry.py and test_heatfield.py 76 passed; `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| G3 | See TASK.md G3 | `test_reproduces_stella_saved_bmag_to_printed_precision` in main/tests/test_geometry.py | test_geometry.py and test_heatfield.py 76 passed; `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| G4 | See TASK.md G4 | `test_artifact_tubes_129_samples_centered` in main/tests/test_geometry.py | test_geometry.py and test_heatfield.py 76 passed; `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| G5 | See TASK.md G5 | `test_surface_and_bean_outboard_midplane` in main/tests/test_geometry.py | test_geometry.py and test_heatfield.py 76 passed; `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| G6 | See TASK.md G6 | `test_acceptance129_matches_saved_modal_bean_samples` in main/tests/test_geometry.py | test_geometry.py and test_heatfield.py 76 passed; `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| G7 | See TASK.md G7 | renderer/src/features/geometry/*.test.ts(x) tests named G7 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| G8 | See TASK.md G8 | renderer/src/features/geometry/*.test.ts(x) tests named G8 | full vitest 74 files, 2021 tests passed; tsc 0. The touched G8 test now sets `#/locate` before render (one line): the edit only selects the old default view, the assertions are unchanged. | PASS |
| G9 | See TASK.md G9 | renderer/src/features/geometry/*.test.ts(x) tests named G9 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| G10 | See TASK.md G10 | renderer/src/features/geometry/*.test.ts(x) tests named G10 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| G11 | See TASK.md G11 | renderer/src/features/geometry/*.test.ts(x) tests named G11 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| G12 | See TASK.md G12 | renderer/src/features/geometry/*.test.ts(x) tests named G12 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| G13 | See TASK.md G13 | renderer/src/features/geometry/*.test.ts(x) tests named G13 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| G14 | See TASK.md G14 | renderer/src/features/geometry/*.test.ts(x) tests named G14 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
### Real output
```
$ npm --prefix renderer run -s test
 Test Files  74 passed (74)
      Tests  2021 passed (2021)
   Duration  676.13s (tests 99%, import 1%)
exit=0
$ npm --prefix renderer run typecheck        -> tsc=0 (no output)
$ python scripts/check_boundaries.py         -> boundary: OK (296 files scanned)   exit 0
$ python -m pytest -q main/tests/test_geometry.py main/tests/test_heatfield.py
76 passed in 163.30s (0:02:43)
$ python scripts/validate_artifacts.py --check-fresh
artifacts: fresh (byte-identical rebuild)
```
### Findings
- The only change under this task's owned paths is one line in GeometryView.test.tsx (`history.replaceState(null, '', '#/locate')` in the G8 test, because the default view is now the Demo); git diff read, no assertion changed. No defect found.
- Not checked: `verify.sh all`, test_server.py, test_live_gx.py (POSIX), WebGL in a browser, new mutation probes for G1 to G14 (the Run 21 mutation stands).

Verdict: PASS

## Run 24 — whole task (re-point to the committed D-062)
Verifier run: 2026-12-19, commit 6ac6cea
Tree state: HEAD is 6ac6cea and `git status --short` printed nothing. `git diff 9099a52 6ac6cea --stat -- main contracts artifacts scripts` printed nothing. The code files changed since 9099a52 are exactly those present in the verified working tree; the only other changes are TASK.md, decision.md and the three VERIFY.md files. Run N-1's gate output stands (full vitest 74 files, 2021 tests; tsc; boundaries; 76 pytest; fresh artifacts).
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | See TASK.md G1 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G2 | See TASK.md G2 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G3 | See TASK.md G3 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G4 | See TASK.md G4 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G5 | See TASK.md G5 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G6 | See TASK.md G6 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G7 | See TASK.md G7 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G8 | See TASK.md G8 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G9 | See TASK.md G9 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G10 | See TASK.md G10 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G11 | See TASK.md G11 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G12 | See TASK.md G12 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G13 | See TASK.md G13 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| G14 | See TASK.md G14 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
### Real output
```
$ git status --short            (no output)
$ git diff 9099a52 6ac6cea --stat -- main contracts artifacts scripts   (no output)
```
### Findings
- No change to the code verified in Run 23.

Verdict: PASS

## Run 25 — whole task (re-verification at e887e47, D-063 newcomer user-testing fixes, native Windows, no WSL)
Verifier run: 2026-12-22, commit e887e47
Tree state: HEAD e887e47 on branch control-loop-hysteresis; `git status --short -- renderer/src/features/geometry renderer/src/features/heatfield main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield tasks/01-geometry` printed nothing before this run. verify.sh was NOT run (no WSL).
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | See TASK.md G1 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| G2 | See TASK.md G2 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| G3 | See TASK.md G3 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| G4 | See TASK.md G4 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| G5 | See TASK.md G5 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| G6 | See TASK.md G6 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| G7 | See TASK.md G7 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G8 | See TASK.md G8 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G9 | See TASK.md G9 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G10 | See TASK.md G10 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G11 | See TASK.md G11 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G12 | See TASK.md G12 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G13 | See TASK.md G13 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| G14 | See TASK.md G14 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
### Real output
```
$ cd renderer; npx vitest run src/features/geometry src/features/heatfield src/design
 Test Files  49 passed (49)
      Tests  1718 passed (1718)
   Duration  839.07s
$ npx tsc --noEmit -p .          -> exit 0
$ npm run -s build              -> built in 2.40s, exit 0
$ PYTHONUTF8=1 python scripts/check_boundaries.py -> boundary: OK (302 files scanned), exit 0
$ python -m pytest -q main/tests/test_geometry.py main/tests/test_heatfield.py   (jsonschema, netCDF4, numpy, scipy installed with pip first)
76 passed in 154.05s (0:02:34)
$ git diff --stat 6b2ea94 e887e47 -- main      -> only live_gx/budget_guard.py, rehearse.py, service.py, test_live_gx.py, test_server.py (no geometry or heatfield backend file)
$ git diff --stat 6b2ea94 e887e47 -- artifacts -> (no output); contracts: only live-status.schema.json
$ git diff 6b2ea94 e887e47 -- renderer/src/features/geometry renderer/src/features/heatfield   (read in full)
  model files in heatfield (model.ts, sim, loopPolicy, params) untouched; geometry/model.ts gains only phiLabel (label text zeta -> phi);
  scene.ts layoutSceneLabels gains a `reserved` boxes argument (labels only); HeatScene.tsx adds surfaceOccludes/plateOcclusion/compact labels/reservedBoxes; css: overlay display:contents.
  No physics parameter, share, limit or computed number changed.
```
Mutation probe (scratch copy outside the repo, node_modules junction, deleted afterwards):
```
HeatScene.tsx surfaceOccludes -> `return false && (...)`; vitest HeatScene.test.tsx UserTesting.test.tsx:
 x H9 a plate behind the torus loses its label and leader ... (HF3-2)
 x W7 plateOcclusion: overhead every plate keeps its label; ... one wholly behind the bean is hidden ...
 Tests  2 failed | 39 passed (41)
geometry/model.ts phiLabel -> returns label unchanged; vitest src/features/geometry:
 x G7 scene: gray closed surface ...
 x G8 the header GPU assignments popup switches the scene ...
 Tests  2 failed | 160 passed (162)
```
UI probe, Edge via Playwright (SwiftShader), http://localhost:5173/#/locate, plasma started, Field change on, each of rotate / overhead / below drags at each width:
```
W 1440 default n 6 labels, 0 under controls, 0 cut, 0 label overlaps, no sideways overflow (sw 1440 cw 1440); full labels "D1 175°C · 1.10 MW · end 0.47×"
W 768 / 390 / 320: compact labels "D1 160°C" (81 px wide), 0 under Reset view/toolbar/lens, 0 cut, 0 label overlaps, scrollWidth == clientWidth in every pose
below view with Field change on: D4 label hidden (its plate behind the 0.94-opacity plasma), 5 labels shown: HF3-2 still hides an occluded plate
Esc on expanded view: Collapse button count 0, Expand count 1 (collapsed)
wheel over canvas: scrollY 281 -> 281 (zoom, page does not scroll); wheel elsewhere: scrollY 281 -> 681
heating after Start: W7-X today disabled, aria-pressed true, white on teal rgb(11,127,128), no line-through; others disabled, muted rgb(86,104,111), no line-through
console/page errors: 0
```
### Findings
- No defect found. The TASK.md heading statuses for geometry and heat-field are updated to DONE.
- Limits: verify.sh not run (no WSL); backend outcomes rest on the 76 native pytest passes plus an empty diff of the backend, artifacts and contracts for these features since 6b2ea94 (artifact hashes unchanged because the artifact files are unchanged); the UI probe used software WebGL, so frame rate is not claimed. Real-GPU frame rate and the drawn pixels of labels were measured by bounding boxes, not by screenshot reading. PRD numbers: claimed-vs-computed fixtures and their Mismatch flags are untouched code and tests (vitest includes the fixture tests).

Verdict: PASS

## Run 26 — whole task at 6d929c0 (D-064 removal of unused code, native Windows, no WSL)
Verifier run: 2026-12-22, commit 6d929c0
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader | `test_geometry.py::test_vmec_reader_header` | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty | PASS |
| G2 | Straight-field-line tracer | `test_geometry.py::test_sfl_root_solve_roundtrip` | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty | PASS |
| G3 | Tracer reproduces stella to printed precision | `test_geometry.py::test_reproduces_stella_saved_bmag_to_printed_precision` | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty | PASS |
| G4 | Artifact tubes 129 samples centred | `test_geometry.py::test_artifact_tubes_129_samples_centered` | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty | PASS |
| G5 | Surface and outboard midplane | `test_geometry.py::test_surface_and_bean_outboard_midplane` | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty | PASS |
| G6 | acceptance129 vs saved samples | `test_geometry.py::test_acceptance129_matches_saved_modal_bean_samples` | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty | PASS |
| G7 | Scene: gray surface, tube by field strength, markers | GeometryView.test.tsx G7 scene test (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; Edge #/locate renders the scene, no console errors | PASS |
| G8 | Bean/triangular selector switches scene and inset | GeometryView.test.tsx G8 (ran: scene, colour bar, inset switch by keyboard) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; the separate field-strength-against-angle plot named in the outcome is not on any page, see G9 and Findings | PASS (scene, colour bar and inset only) |
| G9 | Cross-section inset and field-strength-against-angle Plotly chart with units | GeometryView.test.tsx G9 (inset only now); PlotlyChart.test.tsx G9 tests the chart adapter with a spec the test builds itself | git grep 'Angle from start' in non-test src: no match at 6d929c0, only the unused bmagChartSpec in geometry/model.ts at 880227f; the Locate test asserts no Field strength heading; no live element plots field strength against angle | FAIL (field-strength-against-angle chart not on any page, outcome text stale, see Findings 1) |
| G10 | Validation panel | none | retired by D-064: #/heatfield #/validation redirect to #/demo (route probe), the page files are deleted in 6d929c0 and tsc exit 0 shows nothing imports them | PASS (retired: validation panel removed by D-064; page unreachable) |
| G11 | Heating choice and Full heating scenario figures | GeometryView.test.tsx and scenarioRegime tests (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 diff in geometry touches no number | PASS |
| G12 | TM5h weak spot table and live values | geometry middleTarget tests (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; middleTarget.ts only drops the unused constant TM5H_EMC3_TM5H_KW | PASS |
| G13 | Manual seeding lever | GeometryView and PlasmaExplorer tests (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed | PASS |
| G14 | Control loop protects TM5h | tm5hLoop and Tm5hLoopPanel tests (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; tm5hLoop.ts only drops the unread forecastUnit field; tsc exit 0 | PASS |
### Real output
```
$ git rev-parse --short HEAD ; git status --short -- <owned files of these three tasks>  -> 6d929c0 ; (nothing)
verify.sh NOT run (native Windows, no WSL). probe-copy.sh failed ("Python was not found"), so the mutation probe used a manual robocopy copy of renderer/ artifacts/ contracts/ with a node_modules junction, removed afterwards.
$ cd renderer; npx vitest run --testTimeout=60000 src/features/geometry src/features/spatial src/features/heatfield src/features/demo
 Test Files  41 passed (41)
      Tests  368 passed (368)
$ npx tsc --noEmit -p .   -> exit 0 (nothing reads the dropped fields forecastUnit, seeding, loop, q, label, plate, device, angle)
$ cd main; pytest -q -p winsig tests/test_geometry.py tests/test_spatial.py tests/test_heatfield.py
82 passed in 184.05s (0:03:04)
$ python scripts/check_boundaries.py -> boundary: OK (275 files scanned)
$ git diff --stat 880227f 6d929c0 -- artifacts contracts -> (no output)
$ grep required_current target_loads mnmax_nyq rmajor COMPARISONS in main scripts contracts -> no match (removed backend code has no user)
$ vite --port 5291; Edge (playwright, SwiftShader) #/demo #/locate #/spatial: page and console errors [], headings Demo / W7-X Model / Spatial parallelism, 5 nav links, body font and background tokens applied
$ #/locate, Start the plasma, model clock (.plasma-transport output):
playing: clock 1.140 s -> 2.280 s   (Pause flow button present)
paused (Pause flow clicked): clock 2.880 s -> 2.880 s after 2.5 s   (Play flow button present)
resumed (Play flow clicked): clock 3.246 s -> 4.806 s after 2 s
$ routes heatfield heat validation transport budget gallery -> all land on #/demo, no gallery element
$ H13 mutation in the copy: playback.ts `if (!playing || !active) return;` -> `if (!active) return;`
 FAIL GeometryView.test.tsx > H13 Pause flow freezes the running model and Play flow resumes it: expected '0.080 s' to be '0.040 s'
 Tests  2 failed | 2 passed | 18 skipped (the copy is deleted)
$ style check: every class selector removed from heatfield.css (207 lines), geometry.css, spatial.css, forecast.css, tokens.css at 6d929c0 searched in non-test ts and tsx:
  classes still used by live code (hf-btn, hf-scene*, hf-table*, hf-figure*, hf-details*, hf-loop__caption, calc-log*, auto-feedback*) are all still defined in a css file; hf-loop (bare) and hf-loop__steps and the other removed hf-loop rules, sp-play, sp-lanes--running have no user.
```
### Findings
1. G9 (and the plot named in G8) is not met as TASK.md words it. No page draws a |B|(theta*) chart: `bmagChartSpec` was already unused by any view at 880227f (only its own test called it) and D-064 deleted it and its assertions (`GeometryView.test.tsx` G9). `PlotlyChart.test.tsx:17-24` now builds the spec itself, so it tests the live adapter (used by Tm5hLoopPanel) but not a |B| chart. This is not a regression of D-064 (the chart was not on screen before it), but TASK.md was amended for G10 only. Fix: amend G8/G9 in TASK.md (retire the chart part, state that |B| is shown by the tube colour and the colour bar), then re-verify.
2. Not a defect: H13-style playback, styles and routes of the live pages are intact (see Real output). D-064 left no class used by live code without a rule.
3. Limits: verify.sh not run; software WebGL only; no frame rate claimed.

Verdict: FAIL — G9 (and the plot half of G8) claims a |B|(theta*) chart that no page renders and no live-code test checks; TASK.md needs amending

## Run 27 — whole task at 9ad2222 (amended G8/G9 wording)
Verifier run: 2026-12-22, commit 9ad2222
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | See TASK.md | backend test named in TASK.md | previous run (6d929c0): backend 82 passed, artifacts and contracts diff empty; diff 6d929c0..9ad2222 touches no backend, artifact or contract file | PASS (rests on the run at 6d929c0, files unchanged) |
| G2 | See TASK.md | backend test named in TASK.md | previous run (6d929c0): backend 82 passed, artifacts and contracts diff empty; diff 6d929c0..9ad2222 touches no backend, artifact or contract file | PASS (rests on the run at 6d929c0, files unchanged) |
| G3 | See TASK.md | backend test named in TASK.md | previous run (6d929c0): backend 82 passed, artifacts and contracts diff empty; diff 6d929c0..9ad2222 touches no backend, artifact or contract file | PASS (rests on the run at 6d929c0, files unchanged) |
| G4 | See TASK.md | backend test named in TASK.md | previous run (6d929c0): backend 82 passed, artifacts and contracts diff empty; diff 6d929c0..9ad2222 touches no backend, artifact or contract file | PASS (rests on the run at 6d929c0, files unchanged) |
| G5 | See TASK.md | backend test named in TASK.md | previous run (6d929c0): backend 82 passed, artifacts and contracts diff empty; diff 6d929c0..9ad2222 touches no backend, artifact or contract file | PASS (rests on the run at 6d929c0, files unchanged) |
| G6 | See TASK.md | backend test named in TASK.md | previous run (6d929c0): backend 82 passed, artifacts and contracts diff empty; diff 6d929c0..9ad2222 touches no backend, artifact or contract file | PASS (rests on the run at 6d929c0, files unchanged) |
| G7 | Scene | GeometryView.test.tsx G7 (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0 | PASS |
| G8 | Selector switches scene and inset | GeometryView.test.tsx G8 (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0; wording now matches what the page does | PASS |
| G9 | Cross-section inset with units | GeometryView.test.tsx G9 (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0; no page draws a field-strength-against-angle chart, as TASK.md now says | PASS |
| G10 | Validation panel | none | retired by D-064, unchanged from the previous run | PASS (retired: validation panel removed by D-064) |
| G11 | See TASK.md | renderer tests named in TASK.md (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0; G11-G14 text unchanged in the diff | PASS |
| G12 | See TASK.md | renderer tests named in TASK.md (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0; G11-G14 text unchanged in the diff | PASS |
| G13 | See TASK.md | renderer tests named in TASK.md (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0; G11-G14 text unchanged in the diff | PASS |
| G14 | See TASK.md | renderer tests named in TASK.md (ran) | vitest src/features/geometry: 24 files, 164 tests passed; tsc exit 0; G11-G14 text unchanged in the diff | PASS |
### Real output
```
$ git diff 6d929c0 9ad2222 --stat -> decision.md, status.md, tasks/01-geometry/TASK.md, GeometryView.test.tsx (2 test titles), PlotlyChart.test.tsx (comment and title)
$ cd renderer; npx vitest run --testTimeout=60000 src/features/geometry
 Test Files  24 passed (24)
      Tests  164 passed (164)
$ npx tsc --noEmit -p .   -> exit 0
$ git grep bmagChartSpec 6c4b092 in non-test source: only its definition in geometry/model.ts; at 6c4b092~1 GeometryView.tsx imported and called it. So the retirement claim (no view draws it since 6c4b092) is true.
verify.sh not run (no WSL).
```
### Findings
1. The amended wording is honest: TASK.md retires the chart from G8 and G9 openly, states that |B| is shown by the tube colour and colour bar (G7) and its values stay tested by G3 and G4. Test changes are titles and comments only; `PlotlyChart.test.tsx` now says no view draws its sample chart.
2. Rows G1-G6 and G10 rest on the earlier run at 6d929c0 because the diff touches none of their files.

Verdict: PASS

## Run 28 — whole task at 074c4e2 (D-065, Demo merged into the W7-X Model; native Windows, no WSL)
Verifier run: 2026-12-24, commit 074c4e2
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader | the test_geometry.py test named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| G2 | Straight-field-line tracer | the test_geometry.py test named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| G3 | Tracer reproduces stella geometry | the test_geometry.py test named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| G4 | Artifact tubes, 129 samples | the test_geometry.py test named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| G5 | Surface and outboard midplane | the test_geometry.py test named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| G6 | acceptance129 reported | the test_geometry.py test named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| G7 | Three.js scene | GeometryView.test.tsx (ran) | Edge #/locate: 3D scene with the coloured tube, surface and markers drawn (screenshot) | PASS |
| G8 | Selector switches scene and inset | GeometryView.test.tsx G8 (ran) | test passes through the shell at #/locate with the new panel | PASS |
| G9 | Cross-section inset with units | GeometryView.test.tsx G9 (ran) | renderer tests passed; no change to the inset in the D-065 diff | PASS |
| G10 | Validation panel | none (retired by D-064) | Edge: #/validation and #/demo land on #/locate, no validation panel | PASS (retired: validation panel removed by D-064) |
| G11 | Heating choice beside Start; W7-X today is the default; Full heating statements | GeometryView.test.tsx G11 (ran); it renders GeometryContent without initialScenario, a default the app no longer uses | Edge: the view opens on W7-X ECRH 3.6 MW, running, with no Start button; the choice sits collapsed under Model detail. After switching the heating off, W7-X today and Full heating each Start, run, lock the choice and Power off; back to ECRH starts cold | FAIL: TASK.md still says W7-X today is the default and the choice sits beside Start (Findings 1) |
| G12 | TM5h weak spot, live values and table | MiddleTargetStatus.test.tsx, middleTarget.test.ts, GeometryView.test.tsx (ran) | Edge: today and Full heating run with their balance labels; no edit to the G12 table code in the diff | PASS |
| G13 | Manual seeding lever | SeedingControl.test.tsx, GeometryView.test.tsx G13 (ran) | Edge (ECRH): disabled with the loop on; At the ceiling mid-run took D5 from 739 to 438 °C; Restart returned it to Off | PASS |
| G14 | Control loop protects TM5h with a field change | tm5hLoop.test.ts, tm5hLoopSim.test.ts, Tm5hLoopPanel.test.tsx, guard tests (ran) | own Python from the Gao fits: 5u settles 740.6 °C off and 575.7 °C on, crosses 650 °C at 123.6 s. Edge: countdown 2:04; D1-D5 labels equal the top thermometers in every state read; 741 to 576 °C; coils 0 to 480 A, coil colours on the model match the signs (screenshot); the field-change card rests on FieldChangeCard.test.tsx, not probed in the browser; two mutations fail tm5hLoopSim tests | PASS |
### Real output
```
$ git rev-parse --short HEAD ; git status --short  -> 074c4e2 ; (clean before this record was appended)
verify.sh NOT run (native Windows, no WSL).
$ cd renderer; npx vitest run --testTimeout=60000 --maxWorkers=1 <files>   (three separate runs)
 loopPolicy, ControlLoop, scenarioRegime, loopHeadless:   Test Files 4 passed (4)    Tests 35 passed (35)
 heatfield/model, heatedEdge, flowArrows, particleTracks: Test Files 4 passed (4)    Tests 44 passed (44)
 all other geometry, geometry/guard, heatfield tests and shell/App: Test Files 34 passed (34)   Tests 350 passed (350)
$ npx tsc --noEmit -p .   -> exit 0
$ cd main; python -m pytest -q -p winsig -p no:cacheprovider tests/test_geometry.py tests/test_heatfield.py
76 passed in 161.92s (0:02:41)
$ python scripts/check_boundaries.py -> boundary: OK (277 files scanned)
$ git diff --stat 6d929c0 074c4e2 -- main contracts artifacts -> (no output)
$ python hand.py   (no app code; L = 3.0 x (3.6 x 0.7 / 10) x share / 0.9976, T = 30 + 620 L, t = 60 ln(L/(L-1)))
off settled 1l..5l 1u..5u [355, 612, 313, 531, 471, 332, 628, 566, 450, 741]; crossing only 5u, 123.6 s
on  settled               [436, 465, 441, 428, 504, 472, 570, 557, 550, 576]; no crossing
$ Edge (playwright, SwiftShader, 1440x900), labels read while paused (condensed from the script log)
6:31  loop off  labels D1 331 D2 627 D3 565 D4 449 D5 740, top thermometers the same, banner 'Divertor 5 (top) is overheating!'
6:31  loop on (paused)  'Cooling back down', back under at 7:19, coils 480 A, rings more/less, heat summary shown, gone after 4 s
13:42 settled  D1 472 D2 570 D3 557 D4 550 D5 576, 'Control loop is protecting the divertors'
heating off +200 s: all ten thermometers 42-46 °C, loop 'standing by'; heating on again: protected; pause froze every read-out; page and console errors []
$ mutations in a copy of renderer/ artifacts/ contracts/ (removed afterwards)
guard.advance(TIME_ACCEL * now - t) -> (now - t):   tm5hLoopSim.test.ts  2 failed, 1 passed
heating switch no longer drives the plasma:          tm5hLoopSim + heatedEdge  1 failed, 11 passed
```
### Findings
1. G11 text is stale (tasks/01-geometry/TASK.md, G11): D-065 opens the view on W7-X ECRH 3.6 MW (GeometryView.tsx passes initialScenario="ecrh"), and in that state there is no Start button. The G11 test (GeometryView.test.tsx:503) stays green only through the component's test default 'today'. Fix: amend G11 (the view opens on ECRH; W7-X today and Full heating are chosen under Model detail with the heating off, then Start), then re-verify.
2. Changes of W7-X Model behaviour in the ECRH scenario beyond the drawing, not all named in D-065: the Plasma particles layer now starts off also without reduced motion (PlasmaExplorer.tsx, useState of layers); the Simulation speed selector is absent there (one stated clock).
3. Demo content: switches, banner words, countdown, clock, Pause/Resume, Restart, thermometers, chart, How it works, footnote and heat summary carried over (diffed against ab6238c); HowItWorks sentences changed only to describe the 3D model. Not carried over from the drawing: per-tile hover titles, bottom-divertor temperatures (still on the thermometers), bottom-divertor heat streams, the fading ghost of a stream's old width and the 'Hot plasma, heating on' label in the ring.
4. For the owner: the more/less change cue of the five bottom divertors is no longer visible. Only the 3D labels of the top divertors carry rings (Thermometers takes target, not cues); changes such as 2 and 4 bottom getting less and 1 and 3 bottom getting more are now only in the visually hidden guard-heat-summary (SceneFrame.tsx). The old schematic showed them on all ten tiles.
5. Removed Demo tests: the long-frame and hidden-tab tests moved to playback.test.tsx; the artifact-gate test is replaced by the D-065 tests in GeometryView.test.tsx; the stream, ghost, chevron and tile-label tests went with the schematic.
6. Not run: verify.sh, hardware WebGL; software WebGL only; at 390 px only the absence of horizontal overflow was checked.

Verdict: FAIL — G11 outcome text contradicts the app (the view opens on W7-X ECRH, not W7-X today, with no Start button); TASK.md needs amending

## Run 29 — whole task at 85c6941 (G11 amended, rings on all ten thermometers; native Windows, no WSL)
Verifier run: 2026-12-24, commit 85c6941
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader | test_geometry.py test named in TASK.md | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| G2 | Straight-field-line tracer | test_geometry.py test named in TASK.md | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| G3 | Tracer reproduces stella geometry | test_geometry.py test named in TASK.md | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| G4 | Artifact tubes, 129 samples | test_geometry.py test named in TASK.md | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| G5 | Surface and outboard midplane | test_geometry.py test named in TASK.md | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| G6 | acceptance129 reported | test_geometry.py test named in TASK.md | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| G7 | Three.js scene | GeometryView.test.tsx (ran) | scene screenshots at this commit show the surface, tube and markers | PASS |
| G8 | Selector switches scene and inset | GeometryView.test.tsx G8 (ran) | inset code unchanged since 074c4e2 | PASS |
| G9 | Cross-section inset with units | GeometryView.test.tsx G9 (ran) | inset code unchanged since 074c4e2 | PASS |
| G10 | Validation panel | none (retired by D-064) | files identical between 074c4e2 and 85c6941; rests on the previous run: #/validation lands on #/locate | PASS (retired: validation panel removed by D-064) |
| G11 | View opens on ECRH running; other levels chosen with the heating off, restart from cold, wait for Start; Full heating statements | GeometryView.test.tsx G11 tests and the two G14 view tests (ran); scenarioRegime.test.ts for the Full heating numbers (previous run, unchanged) | Edge, with and without reduced motion: ECRH runs with no click; W7-X today and Full heating stay at 0.000 s for 3 s with a Start button, run after Start, return to 0.000 s on Power off | PASS |
| G12 | TM5h weak spot, live values and table | MiddleTargetStatus.test.tsx and middleTarget.test.ts (previous run), GeometryView.test.tsx (ran) | product code identical between 074c4e2 and 85c6941; the table code rests on the previous run | PASS |
| G13 | Manual seeding lever | GeometryView.test.tsx G13 (ran), SeedingControl.test.tsx (previous run) | product code identical between 074c4e2 and 85c6941; browser result from the previous run: seeding mid-run lowered D5, disabled with the loop on, Off after Restart | PASS |
| G14 | Control loop protects TM5h with a field change | tm5hLoop, tm5hLoopSim, Tm5hLoopPanel tests (previous run), guard tests and GeometryView G14 (ran) | physics unchanged: previous hand values 740.6 and 575.7 °C and 123.6 s stand; Edge at this commit: after loop on every unit whose heat changed is ringed, bottom divertors included (8 of 10, matching the heat summary), rings gone when checked about 5 s after the switch, all ten dashed after heating off | PASS |
### Real output
```
$ git rev-parse --short HEAD ; git status --short  -> 85c6941 ; only the two VERIFY.md records carrying the previous runs
$ git diff --stat 074c4e2 85c6941 (code): GeometryView.test.tsx, flowArrows.test.ts, guard/GuardPanel.tsx, GuardPanel.test.tsx, HowItWorks.tsx, Readouts.tsx, guard.css
verify.sh NOT run (native Windows, no WSL).
$ cd renderer; npx vitest run --testTimeout=60000 --maxWorkers=1 GeometryView.test.tsx guard UserTesting.test.tsx   (at 5b50e2f)
 Test Files  1 failed | 5 passed (6)    Tests  1 failed | 109 passed (110)      (see Findings, the intermittent test)
$ the same G14 test alone, 5 times: 1 passed each; GeometryView.test.tsx whole, 2 times: 24 passed each
$ npx vitest run --testTimeout=60000 --maxWorkers=1 GeometryView.test.tsx flowArrows.test.ts   (at 85c6941, started 14:39:54)
 Test Files  2 passed (2)    Tests  33 passed (33)
$ npx tsc --noEmit -p .   -> exit 0
$ python scripts/check_boundaries.py -> boundary: OK (277 files scanned)
$ Edge (playwright, SwiftShader) #/locate, lines from the script log
loop on cues 1l:more/solid | 2l:less/dashed | 3l:more/solid | 4l:less/dashed | 5l:- | 1u:more/solid | 2u:less/dashed | 3u:- | 4u:more/solid | 5u:less/dashed
summary Heat moved: less now reaches divertor 2 bottom, divertor 4 bottom, divertor 2 top, divertor 5 top; more now reaches divertor 1 bottom, divertor 3 bottom, divertor 1 top, divertor 4 top.
after 5 s: all ten '-' ; heat off (paused): all ten less/dashed
W7-X today 3 s after choosing: clock 0.000 s start button 1 ; after Start 2.776 s ; powered off 0.000 s
Full heating (17 MW): 0.000 s with Start ; after Start 3.076 s ; powered off 0.000 s ; errors []
$ mutation in a copy (removed afterwards): Thermometers without cues -> GuardPanel.test.tsx 1 failed, 36 passed
```
(The cue lines are shortened: each ringed tube also reported a 3px outline, orange solid or blue dashed, and a screenshot shows them.)

### Findings
1. The previous run's G11 and bottom-divertor cue findings are resolved: TASK.md G11 matches the app, and the thermometers ring every unit whose heat changed, bottom divertors included.
2. Intermittent test: in one of the full runs, 'G14 W7-X ECRH 3.6 MW: the control panel round the 3D model' (GeometryView.test.tsx, the D5 output line) read an empty temperature output (expected /^TM5h \d+ °C$/, received ''). It did not recur in 5 single and 3 whole-file runs afterwards. The failing run lasted from 14:37:37 to about 14:38:05, before the brief flowArrows.ts mutation reported at about 14:39, so that does not explain it. Likely cause, from reading the code: the output is filled by a passive effect (PlasmaExplorer.tsx, syncClock) that runs on mount and on every simulation change, and the test can reach the synchronous assertion before React has flushed it after findByRole. That is test timing, not a state the running view can stay in (the outputs are rendered unconditionally). Wrap the assertion in waitFor.
3. D-065 now names the lost streams, stream outline, heating label, particles default and hidden speed choice. Not named there: the per-tile hover titles and the bottom divertors' temperatures on the drawing (both still available on the thermometers).
4. Not run: verify.sh, hardware WebGL; software WebGL only.

Verdict: PASS

## Run 30 — whole task at 058f8f1 (light-theme heat streams, two test fixes; native Windows, no WSL)
Verifier run: 2026-12-24, commit 058f8f1
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader | test_geometry.py test named in TASK.md (Run 28) | backend, artifact and contract files unchanged since 074c4e2; rests on the Run 28 pytest (76 passed) | PASS |
| G2 | Straight-field-line tracer | test_geometry.py test named in TASK.md (Run 28) | backend, artifact and contract files unchanged since 074c4e2; rests on the Run 28 pytest (76 passed) | PASS |
| G3 | Tracer reproduces stella geometry | test_geometry.py test named in TASK.md (Run 28) | backend, artifact and contract files unchanged since 074c4e2; rests on the Run 28 pytest (76 passed) | PASS |
| G4 | Artifact tubes, 129 samples | test_geometry.py test named in TASK.md (Run 28) | backend, artifact and contract files unchanged since 074c4e2; rests on the Run 28 pytest (76 passed) | PASS |
| G5 | Surface and outboard midplane | test_geometry.py test named in TASK.md (Run 28) | backend, artifact and contract files unchanged since 074c4e2; rests on the Run 28 pytest (76 passed) | PASS |
| G6 | acceptance129 reported | test_geometry.py test named in TASK.md (Run 28) | backend, artifact and contract files unchanged since 074c4e2; rests on the Run 28 pytest (76 passed) | PASS |
| G7 | Three.js scene | GeometryView.test.tsx (ran) | light and dark screenshots: surface, tube and markers drawn | PASS |
| G8 | Selector switches scene and inset | GeometryView.test.tsx G8 (ran) | selector code unchanged since 074c4e2 | PASS |
| G9 | Cross-section inset with units | GeometryView.test.tsx G9 (ran) | inset code unchanged since 074c4e2 | PASS |
| G10 | Validation panel | none (retired by D-064) | route files unchanged; rests on the Run 28 browser check | PASS (retired: validation panel removed by D-064) |
| G11 | View opens on ECRH running; other levels chosen with the heating off, restart from cold, wait for Start; Full heating statements | GeometryView.test.tsx G11 and G14 view tests (ran); scenarioRegime.test.ts for the Full heating numbers (Run 28, unchanged) | heating-choice code unchanged since 85c6941; rests on the Run 29 browser check | PASS |
| G12 | TM5h weak spot, live values and table | GeometryView.test.tsx (ran); MiddleTargetStatus and middleTarget tests (Run 28) | table code unchanged since 074c4e2 | PASS |
| G13 | Manual seeding lever | GeometryView.test.tsx G13 (ran); SeedingControl.test.tsx (Run 28) | lever code unchanged since 074c4e2; rests on the Run 28 browser check | PASS |
| G14 | Control loop protects TM5h with a field change; heat streams follow the measured shares | guard tests, flowArrows.test.ts, reducedMotion.test.tsx, GeometryView G14 (ran); tm5hLoop, tm5hLoopSim, Tm5hLoopPanel tests (Run 28) | physics files unchanged: hand values 740.6 and 575.7 °C and 123.6 s of Run 28 stand. Edge at this commit: streams visible on both themes, dark gold on light and glowing on dark, tile colours readable under them, legend ramp follows the theme | PASS |
### Real output
```
$ git rev-parse --short HEAD ; git status --short  -> 058f8f1 ; only VERIFY.md records
$ git diff --stat 85c6941 058f8f1 -- main contracts artifacts tasks -> (no output)
verify.sh NOT run (native Windows, no WSL).
$ cd renderer; npx vitest run --testTimeout=60000 --maxWorkers=1 GeometryView reducedMotion flowArrows plasmaLayers guard UserTesting src/design
 Test Files  20 passed (20)    Tests  1482 passed (1482)
$ npx tsc --noEmit -p .   -> exit 0
$ python scripts/check_boundaries.py -> boundary: OK (278 files scanned)
$ mutations in a copy of renderer/ artifacts/ contracts/ (removed afterwards)
stillRef.current = false                  -> reducedMotion.test.tsx: 1 failed, 1 passed
light streams additive again              -> flowArrows.test.ts: 1 failed, 9 passed
heatPaint back to orange                  -> tempColor.test.ts: 1 failed, 2 passed
$ Edge (playwright, SwiftShader) #/locate, paused
light 1:11  ramp rgb(154, 103, 0) to rgb(107, 68, 0) ; D1 239 D2 445 D3 402 D4 322 D5 523 ; errors []
dark  1:12  ramp rgb(255, 169, 77) to rgb(255, 216, 138) ; D1 241 D2 449 D3 406 D4 324 D5 528 ; errors []
```
### Findings
1. Both test findings of Run 29 are resolved: the D5 output is awaited, and reducedMotion.test.tsx catches the flag no longer reaching the drawing (mutation above).
2. In Runs 28 and 29 the heat streams were barely visible on the light theme and those runs did not report it. At this commit they are clear on both themes (screenshots).
3. D-065 does not name the per-tile hover titles or the bottom divertors' temperatures on the drawing as lost (both still available on the thermometers).
4. Not run: verify.sh, hardware WebGL; software WebGL only. Task 10's record (85c6941) was not revisited.

Verdict: PASS

## Run 31 — whole task after the D-066 cut (native Windows, no WSL)
Verifier run: 2026-12-24, commit 80cacf3

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | run today: test_geometry.py, 18 passed | netCDF4 read of the raw file: nfp 5, ns 99 | PASS |
| G2 | Straight-field-line tracer | run today: test_geometry.py, 18 passed | covered by the G3 recomputation below, which runs the tracer | PASS |
| G3 | Tracer reproduces stella geometry to 4 significant figures | run today: test_geometry.py, 18 passed | own parse of the .geometry file against the tracer, 25 samples: max bmag error 0.000487, zeta 0.00032, both inside half a printed unit | PASS |
| G4 | Bean and triangular tubes, 129 samples | run today: test_geometry.py, 18 passed | artifact: both 129 samples, theta* -3.141593 / 0 / 3.141593, centres at 0 and 36 deg, centre Z 0 | PASS |
| G5 | Gray surface and boundary; bean outboard midplane R | run today: test_geometry.py, 18 passed | artifact: bean centre R 6.1325 m, inside 6.05 to 6.25 | PASS |
| G6 | acceptance129 reported | run today: test_geometry.py, 18 passed | own parse of data/raw/stella-modal-bean: max bmag difference 0.000486 over 129 samples, as the artifact states | PASS |
| G7 | Scene: surface, tube coloured by abs(B), other muted, markers | GeometryView.test.tsx G7 | Edge with a magenta tube and markers in a copy: 0 pixels with Field lines off, 100 to 548 with them on, mainly through the cut in the ring (see Finding 4) | PASS (visible only in part, see Finding 4) |
| G8 | Selector in Details switches scene and slice | GeometryView.test.tsx G8 | Edge, keyboard on Triangular: scene label and key change, slice moves to 35 deg; mutation (selection ignored) caught; magenta triangular tube also shows | PASS |
| G9 | Cross-section in Details, units, one slider, five divertor buttons | GeometryView.test.tsx G9 and the D-066 slice test | Edge: one slider, 0 to 355 deg, D1 to D5 go to 0, 70, 145, 215, 290 deg; axes R (m) and Z (m); mutation (slider ignored) caught | PASS |
| G10 | Validation panel | none | Edge: #/validation lands on the W7-X Model | PASS (retired: validation panel removed by D-064) |
| G11 | Opens on W7-X ECRH, running; the 4 to 5 MW mismatch is stated in Details | GeometryView.test.tsx (G14 view test), Tm5hLoopPanel.test.tsx D-066 Assumptions, scenarioRegime.test.ts | Edge: running at load with no click; Details reads about 4 to 5 MW and stayed near or above their limits despite coils, trim coils and ECCD; mutation (that sentence deleted) caught; no heating-level control | PASS |
| G12 | TM5h share and temperature; three statements | middleTarget.test.ts, Tm5hLoopPanel.test.tsx | Edge: Details states the 2.5 to 3.5 MW/m2 reading, detachment not applied to TM5h, standard against high-mirror with shares not recomputed | PASS |
| G13 | Manual seeding lever | none in the view | Edge: no seeding control on the page or in Details | PASS (retired: D-066) |
| G14 | Loop off crosses 650 and settles near 741; loop on settles near 576; field change visible by coil glow, current, chip, Field change view; statements | tm5hLoop, tm5hLoopSim, Tm5hLoopPanel, GuardPanel, flowArrows tests | Edge: 741, then 576 with all ten under 650; glow, chip and Field change seen; statements read. No current is shown when the loop switches (Finding 3) | FAIL |

### Real output
```
$ cd main; python -m pytest -q -p winsig tests/test_geometry.py -> 18 passed
$ cd renderer; npx vitest run --maxWorkers=1: 28 files of geometry, guard and heatfield view tests -> Tests 229 passed (229)
$ ... flowArrows heatedEdge particleTracks scenarioRegime tm5hLoopSim loopPolicy model -> Test Files 7 passed, Tests 65 passed
$ ... src/shell -> Test Files 6 passed, Tests 82 passed
mutations (copy, removed afterwards)
G8 selection ignored in Details            GeometryView.test.tsx: 1 failed, 11 passed
G9 slider ignored                          GeometryView.test.tsx: 1 failed, 11 passed
G11 overload sentence deleted              Tm5hLoopPanel.test.tsx: 1 failed, 4 passed
trim-only shares taken from discharge .051 tm5hLoop.test.ts: 8 failed, 8 passed
Edge (playwright, SwiftShader, port 5191)
loop off: warning "predicts it passes 650 at 2:04" ; first poll after crossing 663 ; settles 741, divertor 5 top
loop on : recovering -> protected ; hottest 576 ; chip "evened out by the control coils"
Pause: chart and thermometers frozen ; Restart from that pause: runs again, loop off, 135 then 544 three seconds later
slider "0 degrees" .. "355 degrees" ; D1..D5 0, 70, 145, 215, 290
console errors: none (WebGL ReadPixels performance warnings only)
```
verify.sh NOT run: this is native Windows without WSL. Stages of it run one by one on this tree:
```
$ git rev-parse --short HEAD -> 80cacf3 ; git status --short -> empty at the start (later: VERIFY.md records only)
$ python scripts/check_boundaries.py --self-test -> boundary self-test: OK (134 violations caught, 25 clean files passed), exit 0
$ python scripts/check_boundaries.py -> boundary: OK (265 files scanned), exit 0
$ python scripts/validate_artifacts.py -> exit 0 ; --check-fresh -> artifacts: fresh (byte-identical rebuild), exit 0
$ ruff 0.16.9 (the pinned version, repo ruff.toml) check main scripts -> Found 20 errors.
      9 main/labyrinth_main/features/heatfield/artifact.py, 8 heatfield/model.py, 3 main/tests/test_heatfield.py (E501, B023)
$ cd renderer; npx tsc --noEmit -p . -> exit 0 ; npx vite build --outDir <scratch> -> built, exit 0
$ git diff --stat b118bfe 80cacf3 -- main scripts -> (no output)
```
Not run here: scripts:tests, the other tasks' backend tests, the whole renderer suite in one go, CI (no status available).

### Findings
1. The gate stage main:lint reports 20 ruff errors with the pinned ruff and the repo's ruff.toml, so verify.sh all would exit 2 at this commit. None is in this task's owned files and D-066 did not cause it (no change under main/ or scripts/ since b118bfe); they are in task 10's backend. The rows above stand on their own; the verdict follows the rule that the gates must exit 0.
2. The 123.6 s crossing comes from the tests; the browser showed the prediction 2:03 to 2:04 and the settled values 741 and 576.
3. G14, renderer/src/features/geometry/guard/SceneFrame.tsx:23: D-066 changed the chip from 'corrected, control coils 480 A' to 'evened out by the control coils' and removed the per-coil sign line beside the picture. G14 names the current among the visible signs, D-066 does not list it as retired and G14 was not amended. The figures that remain are static text in closed folds (0 to 480 A and the per-coil values in Assumptions). The chart summary under Loop on vs off says 'the control coils go to 480 A' (tm5hChart.ts:24); the chart plots temperature only, and the .ts files were checked too: no view file reads the TM5h coil current live (guardSim.coilCurrentsA has no caller left in a view). The end-tile table's I_cc is another loop's current. Either show the current again or amend G14 with a decision entry.
4. G7, renderer/src/features/geometry/plasmaLayers.ts:209 with RING_DRAWN 0.92: the sampled tubes are drawn only with More, Field lines, and then sit inside the plasma surface; they and the markers show mainly through the 29 degree cut (default and one rotated screenshot; a marker also shows on the inner side away from the cut), and start, centre and end could not be told apart by eye. The GPU plan says to turn on Field lines to see the tube. D-066 records both choices but G7 was not amended.

Verdict: FAIL — G14 no longer shows the control-coil current; main:lint reports 20 ruff errors

## Run 32 — whole task at ff18221 (live current on the chip, wider cut with Field lines; native Windows, no WSL)
Verifier run: 2026-12-24, commit ff18221

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | run today: test_geometry.py, 18 passed | test_geometry.py run again, 18 passed; backend, artifact and contract unchanged since 80cacf3; rests on the Run 31 probe | PASS |
| G2 | Straight-field-line tracer | run today: test_geometry.py, 18 passed | test_geometry.py run again, 18 passed; backend, artifact and contract unchanged since 80cacf3; rests on the Run 31 probe | PASS |
| G3 | Tracer reproduces stella geometry to 4 significant figures | run today: test_geometry.py, 18 passed | test_geometry.py run again, 18 passed; backend, artifact and contract unchanged since 80cacf3; rests on the Run 31 probe | PASS |
| G4 | Bean and triangular tubes, 129 samples | run today: test_geometry.py, 18 passed | test_geometry.py run again, 18 passed; backend, artifact and contract unchanged since 80cacf3; rests on the Run 31 probe | PASS |
| G5 | Gray surface and boundary; bean outboard midplane R | run today: test_geometry.py, 18 passed | test_geometry.py run again, 18 passed; backend, artifact and contract unchanged since 80cacf3; rests on the Run 31 probe | PASS |
| G6 | acceptance129 reported | run today: test_geometry.py, 18 passed | test_geometry.py run again, 18 passed; backend, artifact and contract unchanged since 80cacf3; rests on the Run 31 probe | PASS |
| G7 | Scene: surface, tube coloured by abs(B), other muted, markers; with Field lines on, through a wider cut (amended) | GeometryView.test.tsx G7, plasmaLayers.test.ts | Edge: with Field lines the cut opens and both sampled lines are plain to see; magenta rewrite of the tube and markers: 0 pixels off, 1142 (bean) and 801 (triangular) on, 0 off again; mutation (cut does not open) caught | PASS (markers are small, see Finding 2) |
| G8 | Selector in Details switches scene and slice | GeometryView.test.tsx G8 | geometry view files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 31, tests run again | PASS |
| G9 | Cross-section in Details, units, one slider, five divertor buttons | GeometryView.test.tsx G9 and the D-066 slice test | geometry view files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 31, tests run again | PASS |
| G10 | Validation panel | none | geometry view files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 31, tests run again | PASS (retired: validation panel removed by D-064) |
| G11 | Opens on W7-X ECRH, running; the 4 to 5 MW mismatch is stated in Details | GeometryView.test.tsx (G14 view test), Tm5hLoopPanel.test.tsx D-066 Assumptions, scenarioRegime.test.ts | geometry view files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 31, tests run again | PASS |
| G12 | TM5h share and temperature; three statements | middleTarget.test.ts, Tm5hLoopPanel.test.tsx | geometry view files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 31, tests run again | PASS |
| G13 | Manual seeding lever | none in the view | geometry view files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 31, tests run again | PASS (retired: D-066) |
| G14 | Loop off crosses 650 and settles near 741; loop on settles near 576; field change visible by coil glow, current, chip, Field change view; statements | GuardPanel.test.tsx A7 field chip, tm5hLoop, tm5hLoopSim, Tm5hLoopPanel, flowArrows tests | Edge: 741 then 576; chip reads uneven, then evened out by the control coils (480 A), stays while paused, goes when the loop is switched off; mutation (current dropped) caught; glow, Field change and statements rest on Run 31 | PASS |

### Real output
```
$ npx vitest run --testTimeout=60000 --maxWorkers=2: design apart, 37 files of geometry, guard, heatfield view and shell tests
 Test Files  37 passed (37)
      Tests  347 passed (347)
mutations (copy, removed afterwards)
current dropped from the field chip        GuardPanel.test.tsx: 1 failed, 37 passed
cut does not open with Field lines         plasmaLayers.test.ts: 1 failed
Edge (playwright, SwiftShader, port 5191)
loop off 741, chip "uneven" ; loop on "evened out by the control coils (480 A)" ; settled 576 ; 390 px wide: overflow 0
paused, loop off: chip "uneven" ; Restart from that pause runs again ; page errors: none
```
verify.sh NOT run as a whole: native Windows without WSL. Stages run one by one at this commit:
```
$ git rev-parse --short HEAD -> ff18221 ; git status --short -> empty at the start
$ ruff 0.16.9 check main scripts -> All checks passed! exit 0
$ python scripts/check_boundaries.py --self-test -> OK ; scan -> boundary: OK (265 files scanned)
$ python scripts/validate_artifacts.py -> schema-valid, exit 0 ; --check-fresh -> fresh (byte-identical rebuild), exit 0
$ git diff --stat 80cacf3 ff18221 -- artifacts contracts scripts data -> (no output)
$ AST of 80cacf3 against ff18221: heatfield/artifact.py equal, heatfield/model.py equal (no string or number changed);
  test_heatfield.py differs only by one line wrap and def B(i, j=j)
$ cd main; pytest tests/test_geometry.py -> 18 passed ; tests/test_heatfield.py -> 58 passed
$ cd renderer; npx tsc --noEmit -p . -> exit 0 ; npx vite build --outDir <scratch> -> exit 0
```
Not run here: scripts:tests, the other tasks' backend tests, the whole renderer suite in one go, CI (no status available).

### Findings
1. G14 is answered: guard/SceneFrame.tsx shows the live current on the field chip and the test asserts it.
2. G7 is answered and amended. In the default camera the start, centre and end markers are small and could not all be told apart by eye; their positions and shapes are asserted by the G7 test.
3. The lint gate is clean.

Verdict: PASS

## Run 33 — whole task at 294f75f (GPU plan and 3D view wording; native Windows, no WSL)
Verifier run: 2026-12-24, commit 294f75f

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | test_geometry.py in Run 32 | backend, artifact and contract unchanged since ff18221; rests on Run 32 (test_geometry.py 18 passed there) | PASS |
| G2 | Straight-field-line tracer | test_geometry.py in Run 32 | backend, artifact and contract unchanged since ff18221; rests on Run 32 (test_geometry.py 18 passed there) | PASS |
| G3 | Tracer reproduces stella geometry to 4 significant figures | test_geometry.py in Run 32 | backend, artifact and contract unchanged since ff18221; rests on Run 32 (test_geometry.py 18 passed there) | PASS |
| G4 | Bean and triangular tubes, 129 samples | test_geometry.py in Run 32 | backend, artifact and contract unchanged since ff18221; rests on Run 32 (test_geometry.py 18 passed there) | PASS |
| G5 | Gray surface and boundary; bean outboard midplane R | test_geometry.py in Run 32 | backend, artifact and contract unchanged since ff18221; rests on Run 32 (test_geometry.py 18 passed there) | PASS |
| G6 | acceptance129 reported | test_geometry.py in Run 32 | backend, artifact and contract unchanged since ff18221; rests on Run 32 (test_geometry.py 18 passed there) | PASS |
| G7 | Scene: surface, tube coloured by abs(B), other muted, markers; with Field lines on, through a wider cut (amended) | GeometryView.test.tsx G7, run again | probe of the 3D view name: no field line named with Field lines off, the selected tube named with them on; scene drawing unchanged, browser probe of Run 32 stands | PASS (markers are small, see Run 32) |
| G8 | Selector in Details switches scene and slice, labelled as a plan | GeometryView.test.tsx G8, run again | probe: the fold reads 'GPU plan' and 'A plan, not a live run: ...'; the 3D view name follows the selector to Triangular while Field lines is on | PASS (label reworded, see Finding 1) |
| G9 | Cross-section in Details, units, one slider, five divertor buttons | GeometryView.test.tsx G9 and the D-066 slice test | behaviour unchanged since ff18221; rests on Run 32, GeometryView.test.tsx run again, 12 passed | PASS |
| G10 | Validation panel | none | behaviour unchanged since ff18221; rests on Run 32, GeometryView.test.tsx run again, 12 passed | PASS (retired: validation panel removed by D-064) |
| G11 | Opens on W7-X ECRH, running; the 4 to 5 MW mismatch is stated in Details | GeometryView.test.tsx (G14 view test), Tm5hLoopPanel.test.tsx D-066 Assumptions, scenarioRegime.test.ts | behaviour unchanged since ff18221; rests on Run 32, GeometryView.test.tsx run again, 12 passed | PASS |
| G12 | TM5h share and temperature; three statements | middleTarget.test.ts, Tm5hLoopPanel.test.tsx | behaviour unchanged since ff18221; rests on Run 32, GeometryView.test.tsx run again, 12 passed | PASS |
| G13 | Manual seeding lever | none in the view | behaviour unchanged since ff18221; rests on Run 32, GeometryView.test.tsx run again, 12 passed | PASS (retired: D-066) |
| G14 | Loop off crosses 650 and settles near 741; loop on settles near 576; field change visible by coil glow, current, chip, Field change view; statements | GuardPanel.test.tsx A7 field chip, tm5hLoop, tm5hLoopSim, Tm5hLoopPanel, flowArrows tests | behaviour unchanged since ff18221; rests on Run 32, GeometryView.test.tsx run again, 12 passed | PASS |

### Real output
```
$ npx vitest run --testTimeout=60000 --maxWorkers=1 src/features/geometry/GeometryView.test.tsx
 Test Files  1 passed (1)
      Tests  12 passed (12)
probe test in a copy (HeatScene replaced by its label; removed afterwards), name passed to the 3D view:
bean, lines off        | 3D view of the plasma, divertors and control coils
bean, lines on         | 3D view of the Bean (φ = 0°) field line, with the plasma, divertors and control coils
triangular, lines on   | 3D view of the Triangular (φ = 36°) field line, with the plasma, divertors and control coils
triangular, lines off  | 3D view of the plasma, divertors and control coils
mutations in the copy
previous unconditional name restored          GeometryView.test.tsx: 12 passed (not caught)
'A plan, not a live run' removed from Details GeometryView.test.tsx: 12 passed (not caught)
```
verify.sh NOT run as a whole: native Windows without WSL. At this commit:
```
$ git rev-parse --short HEAD -> 294f75f ; git status --short -> empty at the start
$ git diff --stat ff18221 294f75f -- main contracts artifacts scripts -> (no output)
$ cd renderer; npx tsc --noEmit -p . -> exit 0
$ python scripts/check_boundaries.py -> boundary: OK (265 files scanned)
```
Not rerun since the previous run: ruff, pytest and artifact checks (main, contracts and artifacts unchanged), vite build, other renderer tests, the browser.

### Findings
1. G8 wording: the outcome (TASK.md) and the test title still say 'labelled as a plan with nothing running'. The view now says 'A plan, not a live run', which keeps the meaning that no run is behind it without claiming that nothing runs anywhere. Passed on that reading; rewording G8 would make the two agree.
2. Test gap, renderer/src/features/geometry/GeometryView.test.tsx: nothing asserts the plan sentence (Details.tsx:60) or either form of the 3D view name (PlasmaExplorer.tsx:91); both mutations above pass. The behaviour itself was probed here.

Verdict: PASS

## Run 34 — whole task at d73974c (D-067 polish; native Windows, no WSL)
Verifier run: 2026-12-25, commit d73974c

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| G1 | VMEC reader, nfp 5, ns 99 | test_geometry.py, run today | 18 passed today; backend, artifact and contract unchanged | PASS |
| G2 | Straight-field-line tracer | test_geometry.py, run today | 18 passed today; backend, artifact and contract unchanged | PASS |
| G3 | Tracer reproduces stella geometry to 4 significant figures | test_geometry.py, run today | 18 passed today; backend, artifact and contract unchanged | PASS |
| G4 | Bean and triangular tubes, 129 samples | test_geometry.py, run today | 18 passed today; backend, artifact and contract unchanged | PASS |
| G5 | Surface and boundary; bean outboard midplane R | test_geometry.py, run today | 18 passed today; backend, artifact and contract unchanged | PASS |
| G6 | acceptance129 reported | test_geometry.py, run today | 18 passed today; backend, artifact and contract unchanged | PASS |
| G7 | Scene: surface, tube coloured by abs(B), other muted, markers, through a wider cut with Field lines on | GeometryView.test.tsx, plasmaLayers.test.ts, run today | Edge: Field lines on shows the sampled lines through the wider cut; 3D view name gains the Bean line; screenshot looked at | PASS |
| G8 | Selector in Details switches scene and slice, labelled as a plan | GeometryView.test.tsx, run today | Edge: the Triangular button works by keyboard (Enter), aria-pressed true, 3D view name follows; the text "A plan, not a live run" is present at 390, 768, 1024 and 1440 in both themes | PASS |
| G9 | Cross-section in Details with units, one slider, five divertor buttons | GeometryView.test.tsx, run today | Edge: one range slider in the opened folds; component unchanged by the diff | PASS |
| G10 | Validation panel | none | Edge: #/validation opens the W7-X Model | PASS (retired: validation panel removed by D-064) |
| G11 | Opens on W7-X ECRH, running; the 4 to 5 MW mismatch is stated in Details | GeometryView.test.tsx, Tm5hLoopPanel.test.tsx, run today; scenarioRegime.test.ts not run here | Edge: runs by itself from cold; the 4 to 5 MW text is in the opened page; rests also on unchanged sources and the earlier run | PASS |
| G12 | TM5h share and temperature; three statements | middleTarget.test.ts, Tm5hLoopPanel.test.tsx, run today | Edge: the 2.5 to 3.5 reading is stated; sources unchanged by the diff | PASS |
| G13 | Manual seeding lever | none in the view | the view has two switches, Heating power and Control loop, and no seeding lever | PASS (retired: D-066) |
| G14 | Loop off crosses 650 and settles near 741; loop on settles near 576; field change visible; statements | GuardPanel, tm5hLoop, Tm5hLoopPanel tests run today; tm5hLoopSim.test.ts not run here | Edge: loop off 740 (still settling), loop on 576, chip 480 A, Field change view and coil outline seen; 4.1 MW statement present | PASS |

### Real output
```
$ npx vitest run --testTimeout=60000 --maxWorkers=1 <geometry and heatfield files except the eight slow ones>
 Test Files  28 passed (28)
      Tests  230 passed (230)
$ cd main; pytest -q -p winsig tests/test_geometry.py -> 18 passed
Edge (port 5191): loop off settled  1 331 / 2 627 / 3 566 / 4 449 / 5 740 °C, banner overheating
                  loop on settled   1 472 / 2 570 / 3 557 / 4 550 / 5 576 °C, "evened out by the control coils (480 A)"
mutations in a scratch copy, plasmaLayers.test.ts (2 tests): shading line removed, only red shaded, field map shaded too,
vertex normals removed -> 1 failed each (all caught)
```
verify.sh NOT run: native Windows without WSL. At this commit:
```
$ git rev-parse --short HEAD -> d73974c ; git status --short -> empty at the start
$ git diff --stat 9ea0400 d73974c -- main contracts artifacts scripts data -> (no output)
$ python scripts/check_boundaries.py -> boundary: OK (265 files scanned)
$ cd renderer; npx tsc --noEmit -p . -> exit 0
```
Not run: verify.sh, ruff, artifact freshness and schema scripts, the other backend tests, CI, and the eight slow renderer files (flowArrows, heatedEdge, particleTracks, scenarioRegime, tm5hLoopSim, loopHeadless, loopPolicy, heatfield/model), which the orchestrator is running separately; their sources are unchanged since 9ea0400. No live or Modal run; in the browser every /api/** request was answered or aborted by the probe; the probes that counted non-GET requests saw none, the others aborted or refused them without a count.

### Findings
1. The ring shading multiplies all three channels by one factor, so the hue angle is unchanged; its brightness does change. A node probe of the ramp, assuming a 0 to 40 MK scale and the darkest factor 0.42: from 0 to 3 MK the nearest unshaded ramp colour of the shaded one is still the cold end (0 MK), while near 35 MK it would be the 40 MK dark red. In the browser the ring is a uniform blue at the cold end, so nothing on it reads as hotter. Low, only relevant if an edge temperature ever approached the hot end.
2. Low, cosmetic: in the expanded view, zoomed, two small darker triangles show left of divertor 5, where the see-through ring overlaps itself (renderer/src/features/geometry/plasmaLayers.ts, depthWrite false). They do not look like a temperature feature.

Verdict: PASS
