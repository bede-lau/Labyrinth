# Task 10 · Heat & field — external verification

External verifier (did not write this code). Spec read: `tasks/10-heat-field/TASK.md` (H1–H16), `MODEL.md`, decision.md D-027 and
D-028, `design-artifacts/requirements-2026-11-21/README.md`. Commands run on the maintainer's machine through
`wsl.exe -e bash scripts/dev.sh ...`; probe scripts kept in the session scratchpad (not in the repo). Mutations ran only in a
`scripts/probe-copy.sh` copy, which was deleted afterwards. `git status --short` was empty and HEAD was `ca1871b` before and after.

## Run 1 — whole task
Verifier run: 2026-11-21, commit ca1871b

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Nine surfaces 48 θ × 72 φ, R, Z, B magnitude from the VMEC reader; axis R, Z independent of θ, axis field spread stated; LCFS agrees with the reader and with geometry.json at ζ 0° and 36° | `test_H1_*` (5 tests) in `main/tests/test_heatfield.py`, incl. a second reader on the raw wout arrays sharing no code with vmec.py | Own script against `features/geometry/vmec.py`: 7 LCFS cells worst dR 4.6e-7 m, dZ 4.4e-8 m, rel dB 1.5e-7; axis R and Z theta-spread exactly 0; axis field spread 0.0293 T of mean 2.693 T, provenance text says 0.029 T (1.1 %); plane j=0 and j=36 equal geometry.json bean and triangular boundary at 16 common θ (difference 0); reader at ζ 36° vs plane j=36 within 4.6e-7 m | PASS |
| H2 | Eight LCFS field lines, one toroidal turn, every point on the LCFS with the reader's field magnitude | `test_H2_*` (2 tests): bisection of θ* = α + ιφ on raw arrays, x/y/z/B to 5e-6 m / 2e-6 rel | 168 sampled points (every 9th of 181 on each line): θ found by nearest point on the reader's LCFS at that φ, not by the tracer: max distance 6.1e-7 m, max rel field difference 2.3e-7; α = 2πm/8 | PASS |
| H3 | Four schematic diverters D1–D4 at 0, π/2, π, 3π/2 with the ten-units note | `test_H3_four_schematic_diverters_at_quarter_turns` | Artifact read: φ 0, 1.570796, 3.141593, 4.712389, thetaCentre 1.570796, note names ten island-divertor units | PASS |
| H4 | Reference model follows MODEL.md; uniform T_ped stays exact without sink/coils; T in [T_t, T_ped]; stability ≤ 1; coil sweep A_s·cos(2πft) and ε at centre; sweeping lowers tile peak; deterministic | `test_H4_*` (9 tests), incl. a literal per-cell loop transcription of steps 1–12 compared to 1e-12 | Own vectorised numpy implementation of MODEL.md (np.roll, written from MODEL.md, not from model.py) run from the on-disk artifact: all 3 golden scenarios reproduced, worst rel diff 3.75e-7; T range over each run within [0.655, 1.000]; own stability number 0.735497 = model.check_stability | PASS |
| H5 | Golden checkpoints for the three scenarios; regime: coils off at 3 s one diverter above and one below the limit, all coils on all below | `test_H5_*` (4 tests) | Own implementation: coils off at 3 s D1 1319.8, D2 1115.5, D3 1105.5, D4 1314.8 °C (D1, D4 above 1200; D2, D3 below); all on from 0 s 574.8, 485.5, 472.7, 572.8 °C (all below). model.py rerun from the on-disk artifact, switch-at-1s step 1500: rel diff 7.3e-8. MODEL.md D-028 figures match at printed precision | PASS |
| H6 | geometryProvenance derived with VMEC sha256, provenance model / not-applicable / illustrative, byte-identical rebuild, schema-valid, in the manifest | `test_H6_*` (3 tests), incl. every other provenance kind rejected only at `<field>.kind` | Contract read: `allOf` pins `kind` const derived / model (heatfield.schema.json:220, :227); verify.sh `artifacts:fresh` = byte-identical rebuild, `artifacts:schema` valid; manifest entry with sha256 present | PASS |
| H7 | Route #/heat loads heatfield.json through the artifact gate with a validator; broken artifact shows an error naming the file | `types.test.ts` H7 (3), `HeatFieldView.test.tsx` H7 (2) | Code read: HeatFieldView.tsx:47-49 `useArtifact('heatfield')` into `ArtifactGate ... validate={checkHeatfield}`; nav link "Heat & field" asserted current in the route test | PASS |
| H8 | TS port reads every value from the artifact and reproduces every golden checkpoint to relativeTolerance | `model.test.ts` H8 (8): 153 golden values compared, literal scan of model.ts | Mutation in a probe copy: swapping the T₊ interpolation weights makes the golden test go red (coils-off step 250 meanT rel error 2.3e-3 against 2e-6); hard-coding tileGain 165 keeps the golden test green but the input and literal-scan tests go red. Code read: model.ts takes every parameter through `p.<name>` | PASS |
| H9 | 3D scene: LCFS by temperature (red hottest, yellow coldest) or field (dark blue strongest, green weakest), black plates, field lines, arrows, colour bars with units, WebGL fallback | `HeatScene.test.tsx` H9 (14) with real three, `HeatFieldView.test.tsx` H9 (2) | Tokens read (tokens.ts:243-244): light heat ramp #fcdf00 yellow to #bc0013 red, field ramp #00a676 green to #1811a2 dark blue; WebGL fallback note names the text equivalents | PASS |
| H10 | Hover read-out (temperature keV labelled model, field T, angles) on 3D and cross-section; keyboard / text path | `HeatFieldView.test.tsx` H10 (5), `HeatScene.test.tsx` pickCell | Code read: HeatFieldView.tsx:253-285 read-outs carry the Model pill on temperature and the VMEC pill (plus Model coil-perturbation pill while a coil is on) on the field row | PASS |
| H11 | Cross-section with 5° slider, keyboard operable, jump-to-diverter, plate drawn at diverter angles | `HeatFieldView.test.tsx` H11 (3) | Code read: native `type=range`, min 0, max 360 − 360/nPhi, step 360/nPhi, `Go to D1`…`D4` buttons with aria-pressed (HeatFieldView.tsx:469-491) | PASS |
| H12 | Diverter panel: peak tile °C, peak heat flux MW/m², status text + icon, aria-pressed toggles, all off | `HeatFieldView.test.tsx` H12 | Code read: DiverterPanel.tsx:25-33 icon plus "Above limit" / "Below limit" words, :75-86 `aria-pressed`, :94 "All adjustments off" | PASS |
| H13 | Play / pause / reset / speed; no autoplay under reduced motion; model time shown; pause freezes all displays | `HeatFieldView.test.tsx` H13 (2) with a hand-driven requestAnimationFrame | Test reads model time, diverter table, chart data and model step before and after 20 s of frames while paused: unchanged | PASS |
| H14 | Field-against-φ graph at strike-line θ, redrawn as coils sweep, slider / diverter / hover markers, Freeze snapshot dashed | `HeatFieldView.test.tsx` H14 (4), `chart.test.ts` H14 (6) | Test compares the plotted curve with `model.field` of the D2 coil at the current step, frame by frame; snapshot trace `dash` and unchanged after the sweep | PASS |
| H15 | Loop current → predict → adjust (over-limit suggested, user may change any) → new heat map; predicted vs achieved side by side | `HeatFieldView.test.tsx` H15 | Test recomputes predicted (coils off, 2 s) and achieved (D1, D2, D4 on, 2 s) peaks with the model and checks both columns; prediction does not move the running state | PASS |
| H16 | Equation and parameter table shown; every model number carries the Model status; not-a-W7-X-simulation and schematic notes; prediction is this reduced model, not GENE-X | `HeatFieldView.test.tsx` H16 (4) and H10 H16 | Code read: callouts HeatFieldView.tsx:323 and :334, GENE-X sentence ControlLoop.tsx:214, Model pill on every model panel header (:601, :648, :667, cross-section :459, scene ProvenanceBadge :353); no live or replay status in the view | PASS |

### Real output

Whole gate (scope all), log tail:
```
$ wsl.exe -e bash scripts/dev.sh bash scripts/verify.sh all
...
━━━ verify.sh summary (scope: all)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  docs:handoff (2s)
  PASS  scripts:tests (22s)
  PASS  main:lint (1s)
  PASS  main:tests (66s)
  PASS  artifacts:schema (1s)
  PASS  artifacts:fresh (3s)
  PASS  renderer:typecheck (16s)
  PASS  renderer:tests (72s)
  PASS  renderer:build (4s)
verify.sh: all stages passed.
EXIT=0
```
Lines from the same log: `artifacts: schema-valid`, `artifacts: fresh (byte-identical rebuild)`, `378 passed in 69.22s (0:01:09)`,
`Test Files  40 passed (40)`, `Tests  1705 passed (1705)`.

Backend tests on their own:
```
$ wsl.exe -e bash scripts/dev.sh python3 -m pytest -v main/tests/test_heatfield.py
collecting ... collected 24 items

main/tests/test_heatfield.py::test_H1_nine_surfaces_on_the_48_by_72_grid PASSED [  4%]
main/tests/test_heatfield.py::test_H1_the_axis_does_not_depend_on_theta PASSED [  8%]
main/tests/test_heatfield.py::test_H1_axis_B_varies_with_theta_by_the_amount_the_provenance_states PASSED [ 12%]
main/tests/test_heatfield.py::test_H1_surfaces_agree_with_an_independent_reader PASSED [ 16%]
main/tests/test_heatfield.py::test_H1_lcfs_agrees_with_geometry_plasma_boundary PASSED [ 20%]
main/tests/test_heatfield.py::test_H2_eight_lcfs_field_lines_one_toroidal_turn PASSED [ 25%]
main/tests/test_heatfield.py::test_H2_every_field_line_point_lies_on_the_lcfs_with_the_readers_B PASSED [ 29%]
main/tests/test_heatfield.py::test_H3_four_schematic_diverters_at_quarter_turns PASSED [ 33%]
main/tests/test_heatfield.py::test_H4_parameters_are_the_model_md_table_except_the_two_tunable_ones PASSED [ 37%]
main/tests/test_heatfield.py::test_H4_the_model_consumes_the_inputs_as_written PASSED [ 41%]
main/tests/test_heatfield.py::test_H4_one_step_is_model_md_transcribed_literally PASSED [ 45%]
main/tests/test_heatfield.py::test_H4_uniform_pedestal_without_sinks_or_coils_stays_exactly_uniform PASSED [ 50%]
main/tests/test_heatfield.py::test_H4_temperature_stays_between_target_and_pedestal PASSED [ 54%]
main/tests/test_heatfield.py::test_H4_stability_condition_holds_for_the_coil_perturbed_field PASSED [ 58%]
main/tests/test_heatfield.py::test_H4_a_coil_moves_the_strike_line_and_changes_B_by_epsilon_at_its_centre PASSED [ 62%]
main/tests/test_heatfield.py::test_H4_sweeping_lowers_the_peak_tile_temperature PASSED [ 66%]
main/tests/test_heatfield.py::test_H4_runs_are_deterministic PASSED      [ 70%]
main/tests/test_heatfield.py::test_H5_golden_scenarios_as_model_md_specifies PASSED [ 75%]
main/tests/test_heatfield.py::test_H5_golden_values_equal_a_fresh_run_on_the_written_inputs PASSED [ 79%]
main/tests/test_heatfield.py::test_H5_regime_requirements_hold PASSED    [ 83%]
main/tests/test_heatfield.py::test_H5_model_text_states_what_the_model_is PASSED [ 87%]
main/tests/test_heatfield.py::test_H6_provenance_geometry_derived_and_model_model PASSED [ 91%]
main/tests/test_heatfield.py::test_H6_artifact_is_schema_valid_and_byte_identical_on_rebuild PASSED [ 95%]
main/tests/test_heatfield.py::test_H6_manifest_lists_heatfield PASSED    [100%]

============================= 24 passed in 15.23s ==============================
```

Renderer heatfield tests on their own (ANSI colour codes stripped, durations kept):
```
$ wsl.exe -e bash scripts/dev.sh npm --prefix renderer run -s test -- --reporter=verbose src/features/heatfield
 RUN  v5.1.1 /mnt/d/Labyrinth/renderer
 ✓ src/features/heatfield/types.test.ts > H7 the committed artifact passes the check: 9 surfaces on 48 × 72, 8 field lines, D1–D4, probes inside the grid 16ms
 ✓ src/features/heatfield/types.test.ts > H7 every broken shape is rejected with a message that names the problem 190ms
 ✓ src/features/heatfield/types.test.ts > H7 the gate holds the provenance kinds the contract pins: model output "model", geometry and |B| "derived" (RV-HF-B1) 58ms
 ✓ src/features/heatfield/model.test.ts > H8 the port reproduces every golden checkpoint of the Python reference to relativeTolerance 1237ms
 ✓ src/features/heatfield/model.test.ts > H8 every input comes from the artifact: grid, |B|, ι, θ_d, φ_k and every parameter as written there 105ms
 ✓ src/features/heatfield/model.test.ts > H8 model.ts holds no duplicated model constant: its only numeric literals are 0, 1, 2 and 0.5 1ms
 ✓ src/features/heatfield/model.test.ts > H8 with no sink and no coils a uniform T_ped stays exactly uniform; the step is deterministic 98ms
 ✓ src/features/heatfield/model.test.ts > H8 T stays within [T_t, T_ped] and the stability condition holds (≤ 1, maximum over every coil state) 1047ms
 ✓ src/features/heatfield/model.test.ts > H8 a coil moves the strike line by A_s·cos(2πft) and changes |B| by ε at its centre; coils follow the schedule convention 6ms
 ✓ src/features/heatfield/model.test.ts > H8 diagnostics: probes, mean, tile peaks and heat-flux peaks of a state; sweeping lowers the tile peak 764ms
 ✓ src/features/heatfield/model.test.ts > H8 heat-flow vector and cross-section fields follow MODEL.md 8ms
 ✓ src/features/heatfield/chart.test.ts > H14 the φ axis is padded past 0° and 360°, so the D1 and slice markers at 0° are not hidden on the y axis line (DZ-5) 3ms
 ✓ src/features/heatfield/chart.test.ts > H14 the slice label moves to the bottom of its line when the slice is at a diverter angle, and stays at the top elsewhere (DZ-5) 4ms
 ✓ src/features/heatfield/chart.test.ts > H14 marker labels are anchored inside the plot: on the right of their line (clear of the y axis at 0°), ending at the top or starting at the bottom (clear of the tick labels) (DZ-5) 1ms
 ✓ src/features/heatfield/chart.test.ts > H14 per model step only the traces change: the layout keeps one uirevision (Plotly keeps the user’s zoom and pan) and the running curve one legend name (HF3-1) 1ms
 ✓ src/features/heatfield/chart.test.ts > H14 a narrow chart (a phone) gets five φ ticks, 0° to 360°, instead of nine (DZ3-6) 1ms
 ✓ src/features/heatfield/chart.test.ts > H14 staggerLabels: the first free position of top, bottom, middle among markers closer than the clash window 0ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H7 the route #/heat renders the view, which loads artifacts/heatfield.json through the artifact gate 673ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H7 a broken or missing artifact shows an error panel naming artifacts/heatfield.json and the problem 50ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H9 the scene starts from the spun-up state, colours by temperature or |B| with labelled colour bars, and toggles field lines and arrows 186ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H10 hovering the 3D surface or a cross-section cell shows temperature (keV, model), |B| (T) and the angles 110ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H10 H16 with a field adjustment on, |B| in the read-outs, the slice summary and the text summary is VMEC plus the model coil perturbation, and says so 208ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H10 without a mouse: the slice is one focusable group whose arrow keys move a cursor over the cells and show and announce the same read-out 450ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H10 without a mouse: every θ of the LCFS at the slider angle is listed with the values the 3D read-out shows there 67ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H8 the cross-section subtitle reads ρ_blend from the artifact, not a copy of it 466ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H11 the toroidal-angle slider (5° steps) and Go to D1–D4 choose the slice; the plate is drawn only at a diverter angle 124ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H11 the slice temperature bar starts at the data floor, so the cold footprint under a coil-off plate shows in the slice and follows the coils (DZ-4) 424ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H11 the cross-section cells and the edge strip are stroked in their own colour, so no hairline seams show between them (DZ3-4) 46ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H12 diverter table: peak tile °C, peak heat flux MW/m², status against the limit in words and icon, field-adjustment toggles 130ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H13 play, pause, reset and speed: model time runs only while playing, and pausing freezes every display 186ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H13 no autoplay under prefers-reduced-motion; otherwise the view plays from the start 63ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H14 |B| against φ at the strike-line θ, redrawn as the coils sweep; diverter, slice and pointer markers; Freeze snapshot keeps a dashed copy 161ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H14 while playing, the |B| curve is redrawn on every frame of a 60 Hz display, not only at the 10 Hz refresh, so the coil sweep is drawn as a sweep 249ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 buildContent: the closed LCFS mesh from the grid, four black plates with an edge, eight casing field lines, arrows and the slice ring 61ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 each black plate is drawn over its light rim from every view: the rim goes first and writes no depth 15ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 each black plate is drawn whole over the cross-section slice where they cross (φ 0° = D1, the default): plates after the slice, which writes no depth 36ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 the D1–D4 labels sit beyond each plate’s outer end along the major radius, joined by a leader line, and never cover the plate (DZ-2) 4ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 every scene label (D1–D4 and "Slice φ …") lies inside the scene box at every slice angle, on a 309 px phone and on desktops, still clear of the plates and each other (DZ4-1) 824ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 the LCFS silhouette is outlined in sceneTheme().outline: an inverted hull (back faces) pushed out along the outward normals (DZ-1) 25ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 applyFrame colours the LCFS by temperature (red hottest, yellow coldest) or |B| (dark blue strongest, green weakest), in place 39ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 field lines are coloured by their |B| with the coil perturbation, so their colour changes as the coils sweep; toggles hide them 8ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 heat-flow arrows follow the model heat-flow vector; the slice ring follows the slider plane 12ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 the cross-section slice is its own marker: a color.text core in a scene-background halo, at least 2 and 5 px wide, never the colour of a field line (DZ3-1) 43ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 heat-flow arrows are a color.text core on a scene-background halo, 1.5 px or wider, readable on every temperature and |B| colour (DZ3-2) 27ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 on a phone an arrow shorter than its head is wide gets a head no wider than it is long and a halo narrowed with it, so none is a blob; every arrow is still drawn (DZ4-2) 16ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H10 pickCell: a ray through a grid point of the LCFS returns that cell 11ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H15 control loop: current heat map → predict → adjust field (over-limit diverters suggested) → new heat map, predicted and achieved side by side 1618ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H16 the equation, the parameter table and the honesty notes are shown; every panel of model numbers carries the Model status 73ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 HeatScene mounts through three, redraws on every model change without rebuilding, answers the keyboard and cleans up 149ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 a plate behind the torus loses its label and leader, the others keep theirs (HF3-2) 32ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 the label boxes take their size from scene.ts LABEL and SLICE_LABEL, the numbers placement clears the plates with; heatfield.css sets none (HF3-4) 2ms
 ✓ src/features/heatfield/HeatScene.test.tsx > H9 when WebGL cannot start, the scene says so and points at the text equivalents 9ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H16 the equations and notes typeset every X_abc as a subscript, and the governing equation’s label is not repeated under it (DZ3-5) 43ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H16 the stability line says ≤ 1 only when the computed number is at most 1; above 1 it says so and warns (HF3-5) 13ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H16 an artifact whose explicit step is unstable is flagged at the top of the view (HF3-5) 48ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H9 the scene key draws field lines as the |B| ramp, and the arrow and the slice as drawn in 3D: a text-coloured core on a scene-ground halo (DZ3-1, DZ3-2) 81ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > DZ3-9 layout inside a Panel follows the Panel body (@container), not the viewport: only the page grid uses @media 5ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H14 the |B| chart leaves no listener behind: unmounted, a chart tick redraws nothing (HF3-3) 3ms
 ✓ src/features/heatfield/HeatFieldView.test.tsx > H14 on a phone the |B| chart takes the narrow layout: five φ ticks and the legend under the plot (DZ3-6) 40ms
 Test Files  5 passed (5)
      Tests  59 passed (59)
```

Independent backend probe (own script; reads `artifacts/heatfield.json` and calls `features/geometry/vmec.py` directly; H4/H5 use an
own numpy implementation of MODEL.md, not `model.py`):
```
$ wsl.exe -e bash scripts/dev.sh python3 .../scratchpad/vf10-probe_backend.py
== H1 grid 48 72 surfaces [0.0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1.0]
  LCFS cell i= 0 j= 0: art R=6.173944 reader 6.17394427; Z=0 reader 0; |B|=2.821221 reader 2.82122143
  LCFS cell i=12 j= 0: art R=5.633485 reader 5.63348535; Z=0.8294309 reader 0.829430887; |B|=3.081536 reader 3.08153615
  LCFS cell i= 5 j= 7: art R=5.716202 reader 5.71620238; Z=0.1898489 reader 0.189848893; |B|=2.631995 reader 2.63199535
  LCFS cell i=31 j=44: art R=5.646187 reader 5.64618654; Z=-0.569647 reader -0.569646956; |B|=3.354979 reader 3.35497939
  LCFS cell i=47 j=71: art R=6.144547 reader 6.14454656; Z=-0.1397029 reader -0.139702861; |B|=2.787504 reader 2.78750407
  LCFS cell i=24 j=36: art R=4.611926 reader 4.61192579; Z=0 reader 2.76616289e-16; |B|=2.396361 reader 2.39636066
  LCFS cell i=40 j=13: art R=5.781282 reader 5.78128236; Z=-0.7510623 reader -0.751062337; |B|=2.780369 reader 2.7803691
  worst |dR| 4.58e-07 m, |dZ| 4.43e-08 m, rel |dB| 1.52e-07
  rho 0.625: art R 4.996031 vs 4.99603149, |B| 2.429377 vs 2.42937703
== H1 axis: max theta-spread of R 0.0 of Z 0.0
  axis |B| theta spread 0.0293 T, mean 2.6930 T (1.09 %)
  geometryProvenance details: ... within one phi plane the axis |B| varies with theta by up to 0.029 T (1.1 % of its mean 2.69 T); ...
  bean: heatfield plane j=0 vs geometry.json boundary at 16 common theta: max|dR| 0.00e+00, max|dZ| 0.00e+00; reader at zeta=0 deg vs heatfield: max|dR| 4.78e-07; n boundary pts 129
  triangular: heatfield plane j=36 vs geometry.json boundary at 16 common theta: max|dR| 0.00e+00, max|dZ| 0.00e+00; reader at zeta=36 deg vs heatfield: max|dR| 4.60e-07; n boundary pts 129
== H2 field lines 8 [0.0, 0.785398, 1.570796, 2.356194, 3.141593, 3.926991, 4.712389, 5.497787]
  168 sampled points: max distance to LCFS 6.12e-07 m, max rel |B| diff vs reader 2.29e-07
== H3 diverters [('D1', 0.0, 'D1 · 0 rad'), ('D2', 1.570796, 'D2 · π/2 rad'), ('D3', 3.141593, 'D3 · π rad'), ('D4', 4.712389, 'D4 · 3π/2 rad')] thetaCentre 1.570796
  note: Schematic positions as specified by the owner (2026-11-21). W7-X has ten island-divertor units, upper and lower in each of its five field periods; these four do not represent them.
== H4/H5 own numpy implementation of MODEL.md vs model.golden (relativeTolerance 2e-06 )
  coils-off: checkpoints [250, 1000, 3000]; worst rel diff 2.38e-07; T range over run [0.655802, 1.000000] (T_t 0.01, T_ped 1.0); step 3000 peakTileC golden [1319.8, 1115.5, 1105.5, 1314.8] mine [1319.8, 1115.5, 1105.5, 1314.8]
  coils-D1-D3: checkpoints [250, 1000, 3000]; worst rel diff 3.75e-07; T range over run [0.655251, 1.000000] (T_t 0.01, T_ped 1.0); step 3000 peakTileC golden [575.4, 1114.7, 473.1, 1313.8] mine [575.4, 1114.7, 473.1, 1313.8]
  switch-at-1s: checkpoints [1000, 1500, 3000]; worst rel diff 7.34e-08; T range over run [0.657287, 1.000000] (T_t 0.01, T_ped 1.0); step 3000 peakTileC golden [594.8, 502.2, 497.8, 592.5] mine [594.8, 502.2, 497.8, 592.5]
  regime: tileLimit 1200.0; coils off @3 s [1319.8, 1115.5, 1105.5, 1314.8] -> above ['D1', 'D4'], below ['D2', 'D3']; all on @3 s [574.8, 485.5, 472.7, 572.8] -> all below: True
  stability number (own) 0.735497; reference model.check_stability 0.735497
  reference model.py from on-disk artifact, switch-at-1s step 1500: worst rel diff vs golden 7.34e-08
== H6 provenance kinds: derived / model verification not-applicable
  provenance details: Illustrative model, not a W7-X simulation: parameters chosen for illustration, not fitted to measurements, and not verified against measurements or a simulation of W7-X (none exist in this repo). Its only check is internal: the renderer's TypeScript port is checked against the golden checkpoints of this Python reference to relativeTolerance 2e-06.
  geometry source sha256 a811669f3eb50e2a7aa006afc591dc7d5b58d6b66b72ba2a5e5933088810fbf6
  manifest entry: [{'id': 'heatfield', 'path': 'heatfield.json', 'schema': 'heatfield.schema.json', 'sha256': 'a99249a2bec9aabd6043df3aaba3cadb734a7241bac2ba7e5b798f6e13d3c8f6'}]
EXIT=0
```
(Two lines shortened with "..." where the provenance text was printed in full; the numpy scalar reprs `np.float64(x)` of the
"mine" and "all on" lists are shown as plain numbers.) Exact artifact values at coils-off step 3000:
`peakTileC [1319.752, 1115.476, 1105.523, 1314.778]`; the artifact's limitations text reads "D1 1320 °C, D2 1115 °C, D3 1106 °C,
D4 1315 °C ... D1 575 °C, D2 486 °C, D3 473 °C, D4 573 °C", the same as MODEL.md's D-028 outcome line.

H8 mutation probe (isolated copy from `scripts/probe-copy.sh vf10-h8`, deleted afterwards; ANSI codes stripped):
```
copy: /home/qqbot/.cache/labyrinth-probes/vf10-h8
242:        const tp = (1 - w) * T[plus0[c]!]! + w * T[plus1[c]!]!; // 7
242:        const tp = w * T[plus0[c]!]! + (1 - w) * T[plus1[c]!]!; // 7
   × H8 the port reproduces every golden checkpoint of the Python reference to relativeTolerance 395ms
 FAIL  src/features/heatfield/model.test.ts > H8 the port reproduces every golden checkpoint of the Python reference to relativeTolerance
AssertionError: coils-off step 250 meanT: got 0.9629080662312696, golden 0.9650856: expected 0.0022563115320862956 to be less than or equal to 0.000002
      Tests  1 failed | 7 skipped (8)
mutation-1 vitest exit: 1
235:      tilesN[x] = tiles[x]! + (p.dt * (p.Tcool + 165 * loads[x]! - tiles[x]!)) / p.tauTile; // 11
   ✓ H8 the port reproduces every golden checkpoint of the Python reference to relativeTolerance 1164ms
   × H8 every input comes from the artifact: grid, |B|, ι, θ_d, φ_k and every parameter as written there 90ms
   × H8 model.ts holds no duplicated model constant: its only numeric literals are 0, 1, 2 and 0.5 3ms
      Tests  2 failed | 6 passed (8)
mutation-2 vitest exit: 1
copy removed: yes
```

Boundary rule and tree state:
```
$ wsl.exe -e bash scripts/dev.sh python3 scripts/check_boundaries.py
boundary: OK (204 files scanned)
EXIT=0
$ wsl.exe -e git status --short
$ wsl.exe -e git rev-parse --short HEAD
ca1871b
```

### Findings
No defect found. Notes, none blocking:
- Honesty: this task holds no PRD numbers. Every temperature, heat flux, tile temperature and prediction in the view carries the
  Model status; |B| carries Derived (VMEC), plus "Model (coil perturbation)" exactly while a coil is on (HeatFieldView.tsx:214-227,
  asserted on and off in the H10 H16 test). The "Illustrative model — not a W7-X simulation" and "Schematic diverter positions"
  callouts are at HeatFieldView.tsx:323 and :334; the GENE-X sentence is at ControlLoop.tsx:214. The tuned numbers MODEL.md and
  D-028 quote (1320 / 1115 / 1106 / 1315 °C off, 575 / 486 / 473 / 573 °C on, 0.7355) reproduce at printed precision.
- Weak spot (H11, minor): the slider test sets the value with `fireEvent.change` after focusing it
  (HeatFieldView.test.tsx:419-421); arrow-key stepping is not simulated (jsdom does not step range inputs). Keyboard operation
  rests on it being a native `type=range` in the tab order (HeatFieldView.tsx:469-478), which is acceptable.
- Weak spot (H8, minor): the literal scan in model.test.ts:79-89 only looks at model.ts; sim.ts, scene.ts and the view could hold
  their own copies of model constants. Spot check: the view's ρ_b subtitle is asserted to follow the artifact
  (HeatFieldView.test.tsx:391-399) and the golden test exercises model.ts only, so the H8 claim as written (the TypeScript model) holds.
- Observation (H9): the owner's colour words are met literally by the light theme (tokens.ts:243-244, yellow #fcdf00 to red
  #bc0013; green #00a676 to dark blue #1811a2). The dark theme's strongest-field stop is a mid blue #4766fe (tokens.ts:327), the
  darkest stop of that ramp; D-027 §7 leaves both themes to the design system.
- Not checked by eye: no browser screenshot was taken (the owner asked for lean checks); the 3D scene was checked through the
  real three.js geometry and materials in HeatScene.test.tsx with only WebGLRenderer replaced.

Verdict: PASS

## Run 2 — whole task (D-043 to D-046, native Windows checks)
Verifier run: 2026-11-29, commit 345572b
Tree state: NOT clean. This run verified the uncommitted working tree on branch control-loop-hysteresis (30 modified files on top of 345572b, including the owned files under `main/labyrinth_main/features/heatfield/`, `renderer/src/features/heatfield/` and `tasks/10-heat-field/MODEL.md`). The caller asked for this explicitly. `scripts/check_docs.py` will treat this run as stale until the tree is committed and the run is repeated at that commit. WSL has no distro on this machine, so `verify.sh` and `wsl.exe` were not used; the checks below are the native equivalents. `check_boundaries.py` was not run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Nine surfaces 48 x 72, R, Z, B from VMEC; LCFS agrees with the reader and geometry.json | `test_H1_*` in `main/tests/test_heatfield.py` (28 of 28 pass) | Not repeated; the VMEC reader and grid code are unchanged in the diff, and the rebuilt artifact is byte-identical to the committed one | PASS |
| H2 | Eight LCFS field lines, one turn, on the LCFS with the reader's field | `test_H2_*` | Same as H1: unchanged code, byte-identical rebuild | PASS |
| H3 | Four schematic diverters with the ten-units note | `test_H3_*` | Same as H1 | PASS |
| H4 | Reference model follows MODEL.md (version 8 now); energy, two-point, ISS04, tile conduction, stability, coil sweep, deterministic | `test_H4_*`, including the updated sweep test (eta 0 leaves unswept diverters unchanged; shareShift 0.3 still moves power) and the parameter table check `MODEL_MD_TABLE` | Parameters read from the artifact: sweepAmplitude 0.02830189 rad, sweepFrequency 5.0 Hz, epsilon 7.2e-4, shareShift (eta) 0.0. Model run natively from the written inputs reproduces the golden values | PASS (TASK.md H4 still says "version 7, D-036" while the model, MODEL.md and tests are version 8; see Findings) |
| H5 | Golden checkpoints for 3 scenarios; regime per the corrected D-046 text: coils off at 3 s one diverter above and one below the limit; all coils on, every peak lower than coils off; sweep does not hold every tile under the limit | `test_H5_regime_requirements_hold`, `test_H5_model_text_states_what_the_model_is` | Own run of `model.run` with ALL_OFF and ALL_ON at step 3000: off 1434/1029/1007/1419, on 1392/1012/991/1378 degC (all four on below off, D1 and D4 above 1200 in both). `model.regime` returns ok True. Artifact golden coils-off step 3000: 1433.685, 1028.601, 1007.027, 1418.611 | PASS |
| H6 | Provenance kinds, deterministic, schema-valid, in the manifest | `test_H6_*` | Rebuilt with `build_artifacts --only heatfield --out <scratch>`: sha256 0786c0034c966c56eff217104a1effe0d9c712aa4dbac57bd69655138f6810dd for both the rebuild and `artifacts/heatfield.json`; the manifest entry carries the same sha256 | PASS |
| H7 | Route loads the artifact through the gate with a validator | `types.test.ts`, `HeatFieldView.test.tsx` | Part of the renderer run below (25 files, 134 tests, all pass) | PASS |
| H8 | TS model reads every value from the artifact and reproduces every golden checkpoint | `model.test.ts` H8 | Goldens in the rebuilt artifact reproduced by the TS port in that run | PASS |
| H9 | 3D scene colouring, plates, lines, arrows, colour bars, WebGL fallback | `HeatScene.test.tsx` H9, `HeatFieldView.test.tsx` | Renderer run below | PASS |
| H10 | Hover and keyboard read-outs | `HeatFieldView.test.tsx` H10 | Renderer run below | PASS |
| H11 | Cross-section slider, jump buttons, plate | `HeatFieldView.test.tsx` H11 | Renderer run below | PASS |
| H12 | Diverter panel with status text, aria-pressed, all off | `HeatFieldView.test.tsx` H12 | Renderer run below | PASS |
| H13 | Playback, reduced motion, pause freezes | `HeatFieldView.test.tsx` H13 | Renderer run below | PASS |
| H14 | Field-against-angle graph, snapshot (two sweep periods at 5 Hz) | `HeatFieldView.test.tsx`, `chart.test.ts` H14 | Renderer run below | PASS |
| H15 | Control loop, predicted against achieved | `ControlLoop.test.tsx`, `loopPolicy.test.ts`, `loopHeadless.test.ts`, `HeatFieldView.test.tsx` H15 | Renderer run below; the loop holds all coils on and never releases (pinned by tests) | PASS |
| H16 | Equation, parameter table, model status, not-a-simulation notes | `HeatFieldView.test.tsx` H16 | Parameter descriptions read in the artifact: sweepAmplitude, sweepFrequency and epsilon each cite "Śleczka et al., EPS 2018 P2.1020"; epsilon says "600 A x 8 turns (the turn count is assumed, not sourced)". The limitations text asserts "assumed 8 turns" and the citation (H5 test) | PASS |

### D-046 claims
- Coils off at 3 s gives 1434 / 1029 / 1007 / 1419 degC: confirmed (artifact and own run).
- All coils on gives 1392 / 1012 / 991 / 1378 degC: confirmed by running `model.run` with ALL_ON (the artifact holds no all-on golden; it is the regime check only; the "switch-at-1s" scenario at 3 s gives 1396/1014/992/1382, a different schedule).
- Parameter descriptions cite the source and state the 8 turns as assumed: confirmed in the artifact text above.

### Real output
```
$ cd main; python -m pytest -q tests/test_heatfield.py
............................                                             [100%]
28 passed in 33.70s

$ cd main; python -m labyrinth_main.build_artifacts --only heatfield --out <scratch>
wrote heatfield.json 0786c0034c96
sha256 artifacts/heatfield.json   0786c0034c966c56eff217104a1effe0d9c712aa4dbac57bd69655138f6810dd
sha256 rebuilt heatfield.json     0786c0034c966c56eff217104a1effe0d9c712aa4dbac57bd69655138f6810dd
manifest.json heatfield entry sha256 0786c0034c966c56eff217104a1effe0d9c712aa4dbac57bd69655138f6810dd

$ cd renderer; npx vitest run src/features/heatfield src/features/geometry
 Test Files  25 passed (25)
      Tests  134 passed (134)
   Duration  369.17s
EXIT=0

$ cd renderer; npx tsc --noEmit -p .
EXIT=0

$ model.run(ALL_OFF / ALL_ON, [3000]) peakTileC, then model.regime
off [1434, 1029, 1007, 1419]   on [1392, 1012, 991, 1378]
regime ok: True (limit 1200.0)
```

### Findings
- Scope gaps: the full renderer suite, `verify.sh`, `check_boundaries.py`, `check_docs.py` and lint were not run (no WSL). Only the heatfield and geometry renderer folders were run. The mutation probes of Run 1 were not repeated.
- The tree is dirty and was still being edited during this run (the coordinator reported further text-only edits and a rebuild of the artifact that will change its sha). The sha256 above is for the artifact as it stood at the time of the checks. Re-verify at the commit.
- TASK.md H4 (line 19) still says "version 7, D-036" while the model is version 8 (MODEL.md line 1, test_H5 `m["version"] == 8`). Wording only; the tested properties still hold.
- H5 was checked against the corrected TASK.md text (line 20). Before that correction the text said all coils on gives all below the limit, which the code and D-046 contradict.
- Honest limit: the physical sweep leaves D1 and D4 above 1200 degC with every coil on; the test asserts this and the limitations text says "NOT all below the limit".

Verdict: PASS

## Run 3 — whole task
Verifier run: 2026-11-29, commit aea338b

Clean tree: `git status --short` printed nothing before the checks (HEAD aea338b, branch control-loop-hysteresis). The only change afterwards is this file.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces rho = m/8 on 48 x 72 with R, Z, B from VMEC; axis R and Z independent of theta; LCFS agrees with the reader and with geometry.json at 0 and 36 degrees | `test_H1_*` in `main/tests/test_heatfield.py` | Backend run below: 28 tests, all pass; rebuilt artifact byte-identical to the committed one | PASS |
| H2 | Eight LCFS field lines, one toroidal turn, on the LCFS with the reader's field | `test_H2_*` | Same run and byte-identical rebuild | PASS |
| H3 | Four schematic diverters at 0, pi/2, pi, 3pi/2 with the ten-units note | `test_H3_*` | Same run and rebuild | PASS |
| H4 | Reference model implements MODEL.md version 8 (D-041, coils D-046); energy, two-point, LCFS temperature, ISS04, tile conduction, stability, coil sweep, determinism | `test_H4_*` including `test_H4_one_step_is_model_md_transcribed_literally` | Same run; TASK.md H4 text now says version 8, matching MODEL.md and the tests (the version 7 wording noted in Run 2 is fixed) | PASS |
| H5 | Golden checkpoints for three scenarios; D-046 regime (coils off at 3 s one diverter above and one below the limit; all coils on, every peak lower; sweep does not hold every tile under the limit) | `test_H5_*` | Same run; the regime text in TASK.md H5 matches the Run 2 own-run numbers (off 1434/1029/1007/1419, on 1392/1012/991/1378 degC, limit 1200) | PASS |
| H6 | Provenance kinds, deterministic byte-identical rebuild, schema-valid, in the manifest | `test_H6_*` | Rebuilt with `build_artifacts --only heatfield`: sha256 equals `artifacts/heatfield.json` and the manifest entry (below) | PASS |
| H7 | Route loads the artifact through the gate with a validator; broken artifact names the file | `types.test.ts`, `HeatFieldView.test.tsx` | Renderer run below: 25 files, 134 tests, all pass; `tsc --noEmit` clean | PASS |
| H8 | TS model reads every value from the artifact and reproduces every golden checkpoint | `model.test.ts` H8 | Same renderer run, against the rebuilt artifact | PASS |
| H9 | 3D scene colouring, plates, lines, arrows, colour bars, WebGL fallback | `HeatScene.test.tsx`, `HeatFieldView.test.tsx` | Same renderer run | PASS |
| H10 | Hover and keyboard read-outs | `HeatFieldView.test.tsx` H10 | Same renderer run | PASS |
| H11 | Cross-section slider, jump buttons, plate at diverter angle | `HeatFieldView.test.tsx` H11 | Same renderer run | PASS |
| H12 | Diverter panel: peak tile temperature, flux, status text and icon, aria-pressed toggle, all off | `HeatFieldView.test.tsx` H12 | Same renderer run | PASS |
| H13 | Playback, reduced motion, pause freezes displays | `HeatFieldView.test.tsx` H13 | Same renderer run | PASS |
| H14 | Field strength against angle graph, markers, frozen snapshot | `HeatFieldView.test.tsx`, `chart.test.ts` H14 | Same renderer run (includes the edited H14 assertion) | PASS |
| H15 | Control loop, predicted against achieved | `ControlLoop.test.tsx`, `loopPolicy.test.ts`, `loopHeadless.test.ts`, `HeatFieldView.test.tsx` | Same renderer run | PASS |
| H16 | Equation, parameter table, model status, not-a-simulation notes | `HeatFieldView.test.tsx` H16 | Same renderer run (includes the edited PlasmaExplorer and limitations text checks) | PASS |

### Real output
```
$ git status --short            (before)
(no output)

$ cd main; <venv>/python -m pytest -q tests/test_heatfield.py
............................                                             [100%]
28 passed in 28.22s

$ cd main; <venv>/python -m labyrinth_main.build_artifacts --only heatfield --out <scratch>/r3
wrote heatfield.json 948334519f58
sha256 rebuilt  heatfield.json          948334519F58F03DFA04857F294A8DC84CA2ABBC7292263AF892EF65FA94F676
sha256 artifacts/heatfield.json         948334519F58F03DFA04857F294A8DC84CA2ABBC7292263AF892EF65FA94F676
manifest.json heatfield entry sha256    948334519f58f03dfa04857f294a8dc84ca2abbc7292263af892ef65fa94f676

$ cd renderer; npx vitest run src/features/heatfield src/features/geometry
 Test Files  25 passed (25)
      Tests  134 passed (134)
   Duration  366.17s
EXIT=0

$ cd renderer; npx tsc --noEmit -p .
TSC EXIT=0

$ PYTHONIOENCODING=utf8 python scripts/check_docs.py        (run before this Run 3 was written)
DOCS ERROR: tasks/10-heat-field/TASK.md: Status DONE but tasks/10-heat-field/VERIFY.md files owned by the task changed after the verified commit 345572b: ... (11 files). Re-verify, or the task is not DONE
DOCS ERROR: tasks/01-geometry ... 628d997; 03-forecast ... 9e017b6; 05-spatial ... 41a506b; 08-design-system ... 9e017b6; 09-app-shell ... 9e017b6 (all stale, known)
EXIT=2
```
(The Windows Python also printed cp1252 decode tracebacks from its subprocess reader threads while reading git output with non-ASCII bytes; these are tooling noise, not task findings.)

### Findings
- The task 10 docs error above was the expected staleness of Run 2 (verified commit 345572b); it refers to the 11 owned files changed since then. This run names aea338b, which should clear it once VERIFY.md is committed; the maintainer should re-run `check_docs.py` after that. I did not re-run it after writing, because the tree then holds an uncommitted VERIFY.md.
- Scope: not run here were `verify.sh`, `check_boundaries.py`, lint and the full renderer suite (no WSL, as instructed to use native checks). The earlier mutation probes were not repeated.
- The artifact sha256 changed from Run 2 (0786c003...) to 948334519f58..., as expected after the provenance and limitations text rebuild; it is deterministic and matches the manifest.
- No defects found in the text-only edits (H4/H5 wording, H14 assertion, PlasmaExplorer story): tests assert them and pass.

Verdict: PASS

## Run 4 — whole task
Verifier run: 2026-11-29, commit 14b1595

The tree is DIRTY: this run verifies uncommitted work (D-047, MODEL.md version 9) on branch control-loop-hysteresis on top of 14b1595. It must be repeated at the commit. `git status --short` at the start of the run listed 37 modified files and no untracked ones (TASK.md, VERIFY.md were modified or added afterwards by the coordinator):
```
 M artifacts/heatfield.json
 M artifacts/manifest.json
 M contracts/heatfield.schema.json
 M decision.md
 M main/labyrinth_main/features/heatfield/artifact.py
 M main/labyrinth_main/features/heatfield/model.py
 M main/tests/test_heatfield.py
 M renderer/src/features/geometry/CalculationLog.tsx
 M renderer/src/features/geometry/GeometryView.test.tsx
 M renderer/src/features/geometry/PlasmaExplorer.tsx
 M renderer/src/features/geometry/PowerFlow.test.tsx
 M renderer/src/features/geometry/PowerFlow.tsx
 M renderer/src/features/geometry/flowArrows.test.ts
 M renderer/src/features/geometry/flowArrows.ts
 M renderer/src/features/geometry/geometry.css
 M renderer/src/features/geometry/heatedEdge.ts
 M renderer/src/features/geometry/particleTracks.ts
 M renderer/src/features/geometry/scenarioRegime.test.ts
 M renderer/src/features/heatfield/ControlLoop.test.tsx
 M renderer/src/features/heatfield/ControlLoop.tsx
 M renderer/src/features/heatfield/HeatFieldView.test.tsx
 M renderer/src/features/heatfield/HeatScene.tsx
 M renderer/src/features/heatfield/SubscriptText.tsx
 M renderer/src/features/heatfield/controlRamp.ts
 M renderer/src/features/heatfield/heatfield.css
 M renderer/src/features/heatfield/loopHeadless.test.ts
 M renderer/src/features/heatfield/loopPolicy.test.ts
 M renderer/src/features/heatfield/loopPolicy.ts
 M renderer/src/features/heatfield/model.test.ts
 M renderer/src/features/heatfield/model.ts
 M renderer/src/features/heatfield/sim.ts
 M renderer/src/features/heatfield/transfer.ts
 M renderer/src/features/heatfield/types.test.ts
 M renderer/src/features/heatfield/types.ts
 M status.md
 M tasks/10-heat-field/MODEL.md
 M tasks/10-heat-field/TASK.md
```

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, grid, VMEC agreement | `test_H1_*` (5 tests) in test_heatfield.py | Part of the 34-test pytest run, unchanged by D-047 | PASS |
| H2 | Eight LCFS field lines | `test_H2_*` (2 tests) | Same run | PASS |
| H3 | Four schematic diverters | `test_H3_*` | Same run | PASS |
| H4 | Reference model implements MODEL.md | `test_H4_*` (incl. literal one-step transcription, energy, two-point, tile, stability) | Own run of the model reproduces the seeding numbers below | PASS (TASK.md H4 text still says version 8, see Findings) |
| H5 | Goldens and regime | `test_H5_*` incl. `test_H5_seeding_golden_and_the_lag_in_the_run` | Rebuilt artifact byte-identical, sha256 below | PASS (H5 text does not name the seeding-at-1s golden, see Findings) |
| H6 | Provenance, determinism, manifest | `test_H6_*` | Rebuild sha256 equals artifacts/heatfield.json and manifest entry | PASS |
| H7 | Artifact gate and validator | `HeatFieldView.test.tsx` / types.test.ts H7 | Renderer vitest run, 25 files 143 tests | PASS |
| H8 | TS model reproduces goldens | model.test.ts H8 | Same run (goldens incl. fRad and seeding-at-1s) | PASS |
| H9 | 3D scene | HeatFieldView.test.tsx H9 | Same run | PASS |
| H10 | Hover and keyboard read-out | HeatFieldView.test.tsx H10 | Same run | PASS |
| H11 | Cross-section panel | HeatFieldView.test.tsx H11 | Same run | PASS |
| H12 | Diverter panel | HeatFieldView.test.tsx H12 | Same run | PASS |
| H13 | Playback | HeatFieldView.test.tsx H13 | Same run | PASS |
| H14 | B against angle | HeatFieldView.test.tsx H14 | Same run | PASS |
| H15 | Control loop | ControlLoop.test.tsx, loopPolicy.test.ts, loopHeadless.test.ts H15 | Same run | PASS |
| H16 | Equation, parameters, notes | HeatFieldView.test.tsx H16 | Same run | PASS |
| H17 | Radiative edge actuator (D-047) | `test_H4_the_radiated_fraction_follows_its_target_with_the_lag_tauRad`, `test_H4_the_seeding_target_is_clamped_to_fRad_fRadMax`, `test_H4_the_build_refuses_a_seeding_ceiling_beyond_the_attached_model`, `test_H5_seeding_golden_and_the_lag_in_the_run`; renderer loopPolicy.test.ts, scenarioRegime.test.ts, ControlLoop.test.tsx | Own Python runs of the model, see Real output: f 0.59877 at 1500 and 0.6 at 3000; every coil on with seeding from 0 s gives 530/399/392/525 C at 3 s (limit 1200); T_t at fRadMax with coils off 9.1 to 13.9 eV; 10-90 % rise 200 ms; fRadMax 0.8 refused | PASS |

### Real output
```
$ cd main; <venv>/python -m pytest -q tests/test_heatfield.py
..................................                                       [100%]
34 passed in 46.19s

$ cd main; <venv>/python -m labyrinth_main.build_artifacts --only heatfield --out <scratch>/r4
wrote heatfield.json dbcb50bcecda
sha256 rebuilt            dbcb50bcecdac22a9aed7f0ae7899e13666dc6cbcc5ad4797e77e8a917a2e149
sha256 artifacts/heatfield.json  dbcb50bcecdac22a9aed7f0ae7899e13666dc6cbcc5ad4797e77e8a917a2e149
manifest.json heatfield sha256   dbcb50bcecdac22a9aed7f0ae7899e13666dc6cbcc5ad4797e77e8a917a2e149

$ cd renderer; npx vitest run src/features/heatfield src/features/geometry
 Test Files  25 passed (25)
      Tests  143 passed (143)
   Duration  374.17s
EXIT=0

$ cd renderer; npx tsc --noEmit -p .
TSC=0

$ probe.py (model loaded from artifacts/heatfield.json inputs; model.step used)
fRadMax 0.6 tau 0.0909 dt 0.001
f1500 0.5987746427677461 f3000 0.5999999999165002 analytic1500 0.5987746427677463
peakTileC [530.0032584900586, 399.42380355689227, 391.9160980998448, 525.2633970988969] limit 1200.0
Tt eV [13.93692336  9.35555937  9.11374824 13.76608687]
rise ms 199.99999999999997 analytic 199.98
refused: fRadMax 0.8 leaves the attached two-point model: T_t 1.95 eV < 8 eV with every coil off (detachment is not modelled, D-047)
check 0.6 ok 0.5189028910303929
```

### Findings
- Seeding in TASK.md: when this run started, TASK.md did not describe the seeding actuator at all (H4 said version 8, no outcome covered it). The coordinator then added H17, which now covers it; H17 names real tests that I ran, and my own model runs agree with every D-047 number (f 0.5988 and 0.6; 530/399/392/525 C; T_t at least 9.1 eV; 200 ms rise; 0.8 refused).
- TASK.md still has stale text: H4 says "MODEL.md version 8, D-041; coil parameters D-046" (now version 9, D-047), and H5 does not mention the seeding-at-1s golden or the seeded regime. The maintainer should update both. The tests cover them regardless.
- My Python probe reuses `Model.step`, so it checks the numbers and the analytic lag formula but is not a separate re-implementation. The independent check of step 6 is the literal transcription test (`test_H4_one_step_is_model_md_transcribed_literally`), which passed. I ran no mutation probes this time.
- Not run: verify.sh, check_boundaries.py, check_docs.py, lint (native checks only, as instructed). The renderer W7-X view at 1.1x claim in H17 rests on the renderer test run; I did not inspect it visually.
- This run is on a dirty tree at 14b1595 and is stale until repeated at the commit.

Verdict: PASS


## Run 5 — whole task
Verifier run: 2026-11-30, commit 1e19c75

Clean tree: `git status --short` printed nothing at commit 1e19c75 (branch control-loop-hysteresis) before the run began. Native checks only (no WSL), no code changed, nothing committed. verify.sh, check_boundaries.py, check_docs.py and lint were not run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_heatfield.py `test_H1_*` | rebuilt artifact byte-identical to the committed one | PASS |
| H2 | Eight LCFS field lines, on LCFS, B-magnitude equals reader | test_heatfield.py `test_H2_*` | as H1 | PASS |
| H3 | Four schematic diverters, ten-unit note | test_heatfield.py `test_H3_*` | as H1 | PASS |
| H4 | Reference model implements MODEL.md v9 and its named properties | test_heatfield.py `test_H4_*` (literal one-step transcription, energy, two-point, LCFS, ISS04, tile, stability) | rebuilt artifact byte-identical (the golden values are model output) | PASS |
| H5 | Four golden scenarios incl. seeding-at-1s; regime requirements | test_heatfield.py `test_H5_*` | renderer model reproduces the goldens (H8 tests) | PASS |
| H6 | Provenance, determinism, schema, manifest | test_heatfield.py `test_H6_*` | sha256 rebuilt = artifact = manifest (9d4ac25f...) | PASS |
| H7 | Artifact gate and validator, error names the file | renderer heatfield tests `H7 ...` | tsc clean | PASS |
| H8 | TS model reads artifact, reproduces goldens | renderer `model.test.ts` `H8 ...` | rebuilt artifact equals the one the tests read | PASS |
| H9 | 3D scene, colour bars, WebGL fallback | renderer scene tests `H9 ...` | none beyond test (no visual check) | PASS |
| H10 | Hover and keyboard read-outs | renderer `H10 ...` | none beyond test | PASS |
| H11 | Cross-section slider, 5 deg steps, jump buttons | renderer `H11 ...` | none beyond test | PASS |
| H12 | Diverter panel, status text+icon, aria-pressed, all off | renderer `H12 ...` | none beyond test | PASS |
| H13 | Playback, reduced motion, snapshot | renderer `H13 ...` | none beyond test | PASS |
| H14 | B-magnitude graph, markers, freeze snapshot | renderer `H14 ...` | none beyond test | PASS |
| H15 | Control loop with predicted vs achieved | renderer `H15 ...`, `ControlLoop.test.tsx` | none beyond test | PASS |
| H16 | Equation, parameter table, model/illustrative statements | renderer `H16 ...` | none beyond test | PASS |
| H17 | Radiative edge actuator (lag, clamp, refusal, golden, loop policy, readout) | backend `test_H4_the_radiated_fraction_*`, `test_H4_the_seeding_target_*`, `test_H4_the_build_refuses_*`, `test_H5_seeding_golden_*`; renderer `loopPolicy.test.ts`, `scenarioRegime.test.ts`, `ControlLoop.test.tsx` | in Run 4 my model probe gave f 0.5988 at 1.5 s, 200 ms rise, 0.8 refused; the seeding code is unchanged in outcome since (artifact rebuilt identically) | PASS |

### Real output
```
$ git status --short
(no output)
$ git rev-parse --short HEAD
1e19c75

$ cd main; <scratchpad>/venv/Scripts/python -m pytest -q tests/test_heatfield.py
..................................                                       [100%]
34 passed in 63.74s (0:01:03)
PYTEST=0

$ cd main; <scratchpad>/venv/Scripts/python -m labyrinth_main.build_artifacts --only heatfield --out <scratchpad>/r5
wrote heatfield.json 9d4ac25fb1a6
BUILD=0
sha256 rebuilt             9D4AC25FB1A6F49785906D77C0F2C111A4125F797D15CC44529AFE328AC65359
sha256 artifacts/heatfield.json  9D4AC25FB1A6F49785906D77C0F2C111A4125F797D15CC44529AFE328AC65359
manifest.json heatfield sha256   9d4ac25fb1a6f49785906d77c0f2c111a4125f797d15cc44529afe328ac65359

$ cd renderer; npx tsc --noEmit -p .
TSC=0

$ cd renderer; npx vitest run src/features/heatfield src/features/geometry
 Test Files  25 passed (25)
      Tests  143 passed (143)
   Duration  539.11s (tests 98%, import 1%)
VITEST=0
```

### Findings
- All four native checks exit 0 and the rebuilt artifact is byte-identical to artifacts/heatfield.json and the manifest entry. The hash differs from Run 4 (dbcb50bc...) as expected, because the tauRad/limitations wording changed and the artifact was rebuilt.
- I did not re-read the tests or mutate this run. Per-outcome test mapping rests on the passing named tests and my Run 4 inspection. The edits since Run 4 are text, a comment and one assertion, and the full suites still pass.
- Vitest prints "Not implemented: HTMLCanvasElement getContext" noise from jsdom. It is harmless and exit is 0. The renderer suite took 539 s on this machine.
- The H17 claim about the W7-X view at 1.1x rests on the renderer tests, not a visual check.

Verdict: PASS

## Run 6 — whole task
Verifier run: 2026-11-30, commit 3d477f0

Clean tree: `git status --short` printed nothing at commit 3d477f0 (branch control-loop-hysteresis) before the run began. Native checks from Git Bash stand in for verify.sh (WSL not available); verify.sh, check_boundaries.py, check_docs.py and lint were not run. No code changed, nothing committed. Python deps were not installed natively, so I made a venv in the scratchpad and installed main/requirements.txt.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_heatfield.py `test_H1_*` | rebuilt artifact byte-identical to the committed one | PASS |
| H2 | Eight LCFS field lines, on LCFS, B-magnitude equals reader | test_heatfield.py `test_H2_*` | as H1 | PASS |
| H3 | Four schematic diverters, ten-unit note | test_heatfield.py `test_H3_*` | as H1 | PASS |
| H4 | Reference model implements MODEL.md v9 and its named properties | test_heatfield.py `test_H4_*` | rebuilt artifact byte-identical (golden values are model output) | PASS |
| H5 | Four golden scenarios incl. seeding-at-1s; regime requirements | test_heatfield.py `test_H5_*` | renderer reproduces the goldens (H8 test passes alone) | PASS |
| H6 | Provenance, determinism, schema, manifest | test_heatfield.py `test_H6_*` | sha256 rebuilt = artifact = manifest (9d4ac25f...) | PASS |
| H7 | Artifact gate and validator, error names the file; route #/heat renders again (D-049) | HeatFieldView.test.tsx `H7 the route #/heat renders the view ...` and `H7 a broken or missing artifact ...` | mutation in a throwaway copy: commented out the heat entry in routes.ts, the route test failed at the main accessible name assertion | PASS |
| H8 | TS model reads artifact, reproduces goldens | model.test.ts `H8 ...` | rebuilt artifact equals the one the tests read | PASS (see Findings: 5 s timeout under load) |
| H9 | 3D scene, colour bars, WebGL fallback | renderer scene tests `H9 ...` | none beyond test (no visual check) | PASS |
| H10 | Hover and keyboard read-outs | renderer `H10 ...` | none beyond test | PASS |
| H11 | Cross-section slider, 5 deg steps, jump buttons | renderer `H11 ...` | none beyond test | PASS |
| H12 | Diverter panel, status text+icon, aria-pressed, all off | renderer `H12 ...` | none beyond test | PASS |
| H13 | Playback, reduced motion, snapshot | renderer `H13 ...` | none beyond test | PASS |
| H14 | B-magnitude graph, markers, freeze snapshot | renderer `H14 ...` | none beyond test | PASS |
| H15 | Control loop with predicted vs achieved | renderer `H15 ...`, `ControlLoop.test.tsx` | none beyond test | PASS |
| H16 | Equation, parameter table, model/illustrative statements | renderer `H16 ...` | none beyond test | PASS |
| H17 | Radiative edge actuator (lag, clamp, refusal, golden, loop policy, readout) | backend seeding tests in test_heatfield.py; renderer `loopPolicy.test.ts`, `scenarioRegime.test.ts`, `ControlLoop.test.tsx` | artifact rebuilt identically to Run 5, whose model probe covered the seeding numbers | PASS |

### Real output
```
$ git rev-parse --short HEAD
3d477f0

$ cd main; <scratchpad>/venv6/Scripts/python -m pytest -q tests/test_heatfield.py
..................................                                       [100%]
34 passed in 49.65s
PYTEST=0

$ cd main; <scratchpad>/venv6/Scripts/python -m labyrinth_main.build_artifacts --only heatfield --out <scratchpad>/r6
wrote heatfield.json 9d4ac25fb1a6
BUILD=0
sha256 rebuilt             9d4ac25fb1a6f49785906d77c0f2c111a4125f797d15cc44529afe328ac65359
sha256 artifacts/heatfield.json  9d4ac25fb1a6f49785906d77c0f2c111a4125f797d15cc44529afe328ac65359
manifest.json heatfield sha256   9d4ac25fb1a6f49785906d77c0f2c111a4125f797d15cc44529afe328ac65359

$ cd renderer; npx tsc --noEmit -p .
TSC=0

$ cd renderer; npx vitest run src/features/heatfield src/features/geometry src/shell      (run concurrently with pytest, tsc and a probe)
 FAIL  src/features/heatfield/model.test.ts > H8 the port reproduces every golden checkpoint ...
TestTimeoutError: Test timed out in 5000ms.
 Test Files  1 failed | 30 passed (31)
      Tests  1 failed | 233 passed (234)
VITEST=1

$ cd renderer; npx vitest run src/features/heatfield/model.test.ts      (alone)
 Test Files  1 passed (1)
      Tests  15 passed (15)

$ mutation probe (copy, routes.ts heat entry commented out):
npx vitest run src/features/heatfield/HeatFieldView.test.tsx -t "H7 the route"
 Test Files  1 failed (1)
      Tests  1 failed | 24 skipped (25)
```

### Findings
- Since Run 5 (1e19c75) the only heatfield-owned change is the H7 route test in HeatFieldView.test.tsx, which now asserts the re-mounted route (main name "Heat & field", loading text, heading, fetch of /artifacts/heatfield.json, nav link aria-current and "illustrative model"). routes.ts and App.tsx changes are the D-049 re-mount. The artifact and manifest are unchanged (same sha256 as Run 5).
- The combined vitest run showed one failure: the H8 golden test hit vitest's default 5000 ms timeout (5071 ms) while pytest, tsc and a probe ran at the same time. Alone it passes (15 of 15, 7.9 s total). This is a load-sensitive timeout, not a wrong value, but the test has no explicit timeout and may flake on a busy machine (renderer/src/features/heatfield/model.test.ts:20).
- Backend tests ran natively from a scratchpad venv, not via verify.sh. H9 to H16 rest on the passing named tests with no visual check.
- Vitest prints harmless jsdom "HTMLCanvasElement getContext" noise.

Verdict: PASS

## Run 7 — whole task
Verifier run: 2026-11-30, commit b6115d2

Tree state: `git status --short` printed only ` M tasks/09-app-shell/VERIFY.md`, which is not owned by task 10 (no heatfield-owned path was dirty). Native checks from Git Bash stand in for verify.sh (WSL not available); verify.sh, check_docs.py and lint were not run. No code changed, nothing committed. `git diff 3d477f0 b6115d2 --stat` touches heatfield-owned files only in `renderer/src/features/heatfield/HeatFieldView.test.tsx` (the H7 route test, D-050); routes.ts, App.tsx and the shell tests changed for the nav removal. Backend heatfield code, artifact and contract are unchanged since Run 6 (carried forward: 34 passed, sha256 9d4ac25f... rebuilt equal to artifact and manifest in Run 6; not re-run).

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_heatfield.py `test_H1_*` | carried forward from Run 6 (backend unchanged) | PASS |
| H2 | Eight LCFS field lines | test_heatfield.py `test_H2_*` | carried forward | PASS |
| H3 | Four schematic diverters, ten-unit note | test_heatfield.py `test_H3_*` | carried forward | PASS |
| H4 | Reference model implements MODEL.md v9 | test_heatfield.py `test_H4_*` | carried forward | PASS |
| H5 | Four golden scenarios, regime requirements | test_heatfield.py `test_H5_*` | renderer H8 test reproduces the goldens (passed on re-runs) | PASS |
| H6 | Provenance, determinism, schema, manifest | test_heatfield.py `test_H6_*` | carried forward (sha256 equal in Run 6) | PASS |
| H7 | Artifact gate and validator, error names the file | HeatFieldView.test.tsx `H7 a broken or missing artifact ...` (renders HeatFieldView directly, passes) | the route clause is superseded: see Findings | PASS (view-level wording met; route and nav wording superseded by D-050, see Findings) |
| H8 | TS model reads artifact, reproduces goldens | model.test.ts `H8 ...` | passed 15 of 15 on two later runs, 12 s | PASS (see Findings: 5 s timeout flake under load) |
| H9 | 3D scene, colour bars, WebGL fallback | renderer `H9 ...` in the 17-file run, 176 of 177 passed | none beyond test | PASS |
| H10 | Hover and keyboard read-outs | renderer `H10 ...` | none beyond test | PASS |
| H11 | Cross-section slider, 5 deg steps, jump buttons | renderer `H11 ...` | none beyond test | PASS |
| H12 | Diverter panel, status text and icon, aria-pressed, all off | renderer `H12 ...` | none beyond test | PASS |
| H13 | Playback, reduced motion, snapshot | renderer `H13 ...` | none beyond test | PASS |
| H14 | B-magnitude graph, markers, freeze snapshot | renderer `H14 ...` | none beyond test | PASS |
| H15 | Control loop, predicted vs achieved | renderer `H15 ...`, `ControlLoop.test.tsx` | none beyond test | PASS |
| H16 | Equation, parameter table, model statements | renderer `H16 ...` | none beyond test | PASS |
| H17 | Radiative edge actuator | backend seeding tests (carried forward); renderer `loopPolicy.test.ts`, `scenarioRegime.test.ts`, `ControlLoop.test.tsx` (passed in the run) | none beyond test | PASS |

### Real output
```
$ git rev-parse --short HEAD
b6115d2

$ cd renderer; npx vitest run src/features/heatfield src/shell      (machine heavily loaded: other node processes at 600+ CPU seconds)
 FAIL  src/features/heatfield/model.test.ts > H8 the port reproduces every golden checkpoint ...
TestTimeoutError: Test timed out in 5000ms.
 Test Files  1 failed | 16 passed (17)
      Tests  1 failed | 176 passed (177)
   Duration  617.16s
VITEST=1

$ npx vitest run src/features/heatfield/model.test.ts      (first re-run)
 Test Files  1 failed (1)
      Tests  1 failed | 14 passed (15)
$ npx vitest run src/features/heatfield/model.test.ts      (second re-run)
      Tests  15 passed (15)   Duration 12.20s
$ npx vitest run src/features/heatfield/model.test.ts --testTimeout=60000
      Tests  15 passed (15)   Duration 12.13s

$ npx vitest run src/features/heatfield/HeatFieldView.test.tsx -t "retired|H7"
 Test Files  1 passed (1)
      Tests  3 passed | 23 skipped (26)

$ npx tsc --noEmit -p .
TSC=0

$ python -I scripts/check_boundaries.py
boundary: OK (260 files scanned)
```

### Findings
- H7 as written. The outcome sentence ("The view loads artifacts/heatfield.json through the artifact gate with a validator ...; a broken artifact shows an error naming the file") is still met and tested at component level, because the test renders HeatFieldView directly. The surrounding header "Frontend (route `#/heat`, nav label "Heat & field")" is no longer true: `#/heat` now redirects to `#/locate` (W7-X Model) and the nav has no Heat & field link. The route test was rewritten to assert exactly that (HeatFieldView.test.tsx:125), so it no longer checks that the view is reachable. HeatFieldView is unreachable in the app. Amendment needed in TASK.md: change the header to "Frontend (view `HeatFieldView`, not routed: `#/heat` opens W7-X Model and the nav label was removed, D-050)" and add to H7 that the route test asserts the retirement. H8 to H17 are tested at component level and are unaffected, but they describe a view users cannot open (the heat model itself runs inside W7-X Model per the test title).
- H8 flake (carried from Run 6): model.test.ts:20 has no explicit timeout. It failed at about 5.2 s in the loaded combined run and in one isolated re-run while the machine was busy, and passed 15 of 15 in two later runs (12 s file time). The value is not wrong, the test is load-sensitive.
- Native checks, not verify.sh; H9 to H16 rest on passing named tests with no visual check.
- Stale-tree caveat: while this run was in progress, uncommitted edits appeared in HeatFieldView.test.tsx, routes.ts and TASK.md (the maintainer working concurrently). The vitest runs may have read some of them, so the run is only valid for b6115d2 if those edits are discarded or re-verified after they are committed.

Verdict: PASS

## Run 8 — whole task
Verifier run: 2026-11-30, commit 7f4273b

Tree state: `git status --short` showed no path owned by task 10 as modified (only other tasks' VERIFY.md files, written by a parallel verifier). Native checks from Git Bash stand in for verify.sh (WSL not available); verify.sh, check_docs.py and lint were not run. No code changed, nothing committed. `git diff --stat 3d477f0 7f4273b -- main artifacts contracts` printed nothing: backend heatfield code, artifact and contract are unchanged since Run 6, so H1 to H6 and the backend half of H17 are carried forward from Run 6 (34 passed, sha256 9d4ac25f... rebuilt equal to artifact and manifest), not re-run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_heatfield.py `test_H1_*` | carried forward from Run 6 (main, artifacts, contracts diff empty) | PASS |
| H2 | Eight LCFS field lines | test_heatfield.py `test_H2_*` | carried forward from Run 6 | PASS |
| H3 | Four schematic diverters, ten-unit note | test_heatfield.py `test_H3_*` | carried forward from Run 6 | PASS |
| H4 | Reference model implements MODEL.md v9 and its named properties | test_heatfield.py `test_H4_*` | carried forward from Run 6 | PASS |
| H5 | Four golden scenarios, regime requirements | test_heatfield.py `test_H5_*` | carried forward; renderer H8 test reproduces the goldens in this run | PASS |
| H6 | Provenance, determinism, schema, manifest | test_heatfield.py `test_H6_*` | carried forward from Run 6 | PASS |
| H7 | Artifact gate and validator, broken artifact names the file (component-level, route retired D-050) | HeatFieldView.test.tsx `H7 the view loads artifacts/heatfield.json through the artifact gate and renders` renders `<HeatFieldView/>` directly and asserts the loading text, the heading and the fetch of /artifacts/heatfield.json; `H7 a broken or missing artifact ...`; `the retired #/heat route opens W7-X Model ...` | read the tests: they assert real outcomes (loading text, heading, fetch URL, hash changes to #/locate, no Heat & field link); `routes.ts` has no heat route | PASS |
| H8 | TS model reads artifact, reproduces goldens | model.test.ts `H8 ...` now has `{ timeout: 60_000 }` (line 21) | passed in the combined run (no timeout) | PASS |
| H9 | 3D scene, colour bars, WebGL fallback | renderer `H9 ...` | none beyond test | PASS |
| H10 | Hover and keyboard read-outs | renderer `H10 ...` | none beyond test | PASS |
| H11 | Cross-section slider, 5 deg steps, jump buttons | renderer `H11 ...` | none beyond test | PASS |
| H12 | Diverter panel, status text+icon, aria-pressed, all off | renderer `H12 ...` | none beyond test | PASS |
| H13 | Playback, reduced motion, snapshot | renderer `H13 ...` | none beyond test | PASS |
| H14 | B-magnitude graph, markers, freeze snapshot | renderer `H14 ...` | none beyond test | PASS |
| H15 | Control loop with predicted vs achieved | renderer `H15 ...`, `ControlLoop.test.tsx` | none beyond test | PASS |
| H16 | Equation, parameter table, model/illustrative statements | renderer `H16 ...` | none beyond test | PASS |
| H17 | Radiative edge actuator | backend seeding tests carried forward from Run 6; renderer `loopPolicy.test.ts`, `scenarioRegime.test.ts`, `ControlLoop.test.tsx` pass in this run | none beyond test | PASS |

### Real output
```
$ git diff --stat 3d477f0 7f4273b -- main artifacts contracts
(empty)
$ cd renderer && npx vitest run src/shell src/lib src/design/Gallery.test.tsx src/features/heatfield
 Test Files  22 passed (22)
      Tests  244 passed (244)
   Duration  430.01s
$ npx tsc --noEmit -p .
tsc=0
$ python scripts/check_boundaries.py
boundary: OK (260 files scanned)
```

### Findings
- H8 timeout: model.test.ts:21 now carries an explicit 60 s timeout and passed in the loaded combined run (about 430 s total, with another verifier running in parallel). The earlier load-sensitivity finding is addressed.
- H7 as written: the header of the Frontend section says the route is retired and the view is tested as a component; the component test and the retired-route test both assert real behaviour. The retired route is covered in the shell tests too.
- Native checks, not verify.sh; backend carried forward, not re-run; H9 to H16 rest on passing named tests with no visual or mutation probe.

Verdict: PASS

## Run 9 — whole task (heat model version 10, D-051)
Verifier run: 2026-11-30, commit fe1c014
Native Windows checks (venv from the scratchpad, Node on PATH) stand in for `verify.sh`; WSL was not available. Owned files were clean at the start (`git status` showed no change under main/, renderer/, tasks/10-heat-field/ except other tasks' VERIFY.md files written by a parallel verifier).

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_heatfield.py `test_H1_*` | artifact rebuilt from a `git archive` copy of fe1c014: sha256 equals the committed one | PASS |
| H2 | Eight LCFS field lines | `test_H2_*` | same rebuild, byte-identical | PASS |
| H3 | Four schematic diverters, ten-unit note | `test_H3_*` | same rebuild | PASS |
| H4 | Reference model implements MODEL.md v10 with the error-field step 6a and named properties | `test_H4_*` incl. `full_correction_is_exactly_version_9`, `power_is_conserved_under_every_correction`, `no_correction_moves_power_as_the_closed_form_says`, `the_correction_belongs_to_its_schedule_entry` | version 9 goldens compared bit-for-bit with the v9 artifact (below) | PASS |
| H5 | Five golden scenarios, regime requirements, share fixtures | `test_H5_*` incl. `share_fixtures_claimed_against_computed`, `uncorrected_golden_and_the_attached_validity` | coils-off, coils-D1-D3, switch-at-1s, seeding-at-1s identical to `git show 7f4273b:artifacts/heatfield.json`; new uncorrected-at-1s differs only as a new scenario (peak tile 1017 C on D1 against the corrected case) | PASS |
| H6 | Provenance, determinism, schema, manifest | `test_H6_*` | rebuild sha256 293fa5c8… equals artifacts/heatfield.json and the manifest entry; `validate_artifacts.py` schema-valid | PASS |
| H7 | Artifact gate and validator | HeatFieldView.test.tsx `H7 …`, types.test.ts `H7 version 10 …` | whole directory run, no failure | PASS |
| H8 | TS model reads artifact, reproduces goldens incl. uncorrected-at-1s, `sim.setCorrection` | model.test.ts `H8 …` | passed in the combined run, no timeout | PASS |
| H9 | 3D scene, colour bars, WebGL fallback | renderer `H9 …` | none beyond test | PASS |
| H10 | Hover and keyboard read-outs | renderer `H10 …` | none beyond test | PASS |
| H11 | Cross-section slider, jump buttons | renderer `H11 …` | none beyond test | PASS |
| H12 | Diverter panel, status text and icon, all off | renderer `H12 …` | none beyond test | PASS |
| H13 | Playback, reduced motion, snapshot | renderer `H13 …` | none beyond test | PASS |
| H14 | B-magnitude graph, markers, freeze | renderer `H14 …` | none beyond test | PASS |
| H15 | Control loop, predicted vs achieved | renderer `H15 …`, `ControlLoop.test.tsx` | none beyond test | PASS |
| H16 | Equation, parameter table, model statements | renderer `H16 …` | none beyond test | PASS |
| H17 | Radiative edge actuator | backend seeding tests, `loopPolicy.test.ts`, `scenarioRegime.test.ts`, `ControlLoop.test.tsx` | seeding-at-1s golden identical to v9 | PASS |
| H18 | Error field and its correction move power between divertors | backend tests listed in TASK.md; renderer `H8 version 10 …`, `H8 sim.setCorrection …`, `H7 version 10 …`, `D-051 …` (ErrorFieldPanel, GeometryView, flowArrows, loopPolicy) | v9 goldens unchanged; shareFixtures read from the artifact: rstd-trim-best claimed 0.27 computed 0.2474874 matches=false, rstd-trim-worst claimed 0.75 computed 0.5426909 matches=false, rstd-full claimed 0.067 computed 0.0 matches=false; ErrorFieldPanel.test.tsx:108 asserts each shows claimed, computed, source and the text Mismatch | PASS |

### Real output
```
$ python -m pytest -q main/tests/test_heatfield.py
40 passed in 66.39s (0:01:06)
$ sha256sum artifacts/heatfield.json
293fa5c878c4998b4e21916e5f4be99bc45eb9cc7bafb1a5fa8a2536bfe99fa9
manifest heatfield sha256: 293fa5c878c4998b4e21916e5f4be99bc45eb9cc7bafb1a5fa8a2536bfe99fa9
$ (git archive fe1c014 copy) cd main && python -m labyrinth_main.build_artifacts --only heatfield
wrote heatfield.json 293fa5c878c4
sha256 of rebuilt copy: 293fa5c878c4998b4e21916e5f4be99bc45eb9cc7bafb1a5fa8a2536bfe99fa9
$ python scripts/validate_artifacts.py
artifacts: schema-valid
$ python scripts/check_boundaries.py
boundary: OK (262 files scanned)
$ golden compare against git show 7f4273b:artifacts/heatfield.json
coils-off IDENT / coils-D1-D3 IDENT / switch-at-1s IDENT / seeding-at-1s IDENT; new: uncorrected-at-1s
$ cd renderer && npx tsc --noEmit -p .
tsc=0
$ npx vitest run src/features/heatfield src/features/geometry src/shell
 Test Files  32 passed (32)
      Tests  235 passed (235)
   Duration  424.65s
```
No test file timed out, so no solo re-run was needed.

### Findings
- The rstd-full fixture computes exactly 0.0 against a claimed 0.067 and is shown as a Mismatch; all three share fixtures mismatch and none is hidden (the artifact's own descriptions explain the clipping caveat). This is honest, not a defect.
- Native checks, not verify.sh; the renderer H9 to H16 outcomes rest on passing named tests with no visual or mutation probe; no mutation probe was run on H18 (probes were artifact-level: v9 golden identity, rebuild hash, fixture values).
- The working tree has modified VERIFY.md files of tasks 01, 02 and 06, written by the parallel verifier, not part of this task's owned files.

Verdict: PASS

## Run 10 — whole task (heat model version 11, D-052)
Verifier run: 2026-12-01, commit f52a2e8
Native Windows checks stand in for verify.sh (WSL is not available): python 3.13 venv in the scratchpad, node via npx. Git status was clean before the run.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS agreement | `test_H1_…` in test_heatfield.py (47 passed) | rebuilt artifact in a git archive copy is byte-identical to the committed one | PASS |
| H2 | Eight LCFS field lines | `test_H2_…` | same rebuild identity | PASS |
| H3 | Four schematic diverters, ten-unit note | `test_H3_…` | same rebuild identity | PASS |
| H4 | Reference model implements MODEL.md (version 11 now) | `test_H4_…` family, all pass | own energy and fold probes below, run against the committed artifact's parameters | PASS |
| H5 | Golden checkpoints and regime requirements | `test_H5_…` family incl. `test_H5_regime_checks_version_11` | rebuilt artifact identical, so goldens identical | PASS |
| H6 | Provenance, determinism, schema, manifest | `test_H6_…` | rebuild sha256 equals artifacts/heatfield.json and the manifest entry; validate_artifacts schema-valid | PASS |
| H7 | View loads artifact through validator | renderer `H7 …` incl. `H7 version 11 …` | tsc clean | PASS |
| H8 | TS model reproduces goldens from artifact | renderer `H8 …` (closure, fold continuity, goldens with detached) | none beyond test | PASS |
| H9 | 3D scene | renderer `H9 …` | none beyond test | PASS |
| H10 | Hover and keyboard read-out | renderer `H10 …` | none beyond test | PASS |
| H11 | Cross-section slider | renderer `H11 …` | none beyond test | PASS |
| H12 | Diverter panel | renderer `H12 …` | none beyond test | PASS |
| H13 | Playback | renderer `H13 …` | none beyond test | PASS |
| H14 | B-magnitude graph | renderer `H14 …` | none beyond test | PASS |
| H15 | Control loop | renderer `H15 …`, `ControlLoop.test.tsx` | none beyond test | PASS |
| H16 | Equation, parameter table, statements | renderer `H16 …` | none beyond test | PASS |
| H17 | Radiative edge actuator, amended by D-052 | `test_H4_the_radiated_fraction_follows_its_target_with_the_lag_tauRad`, `test_H4_the_seeding_target_is_clamped_to_fRad_fRadMax`, `test_H4_the_build_guards_the_target_closure_version_11`, `test_H5_seeding_golden_and_the_lag_in_the_run` (all exist, all pass); loopPolicy, scenarioRegime, ControlLoop tests pass | all four seeded divertors detached at f 0.6 with every coil on (probe below) | PASS |
| H18 | Error field and correction | backend H18 tests, renderer `H8 version 10 …`, `D-051 …` | v10 behaviour is recovered with E_ion = 0 (`test_H4_no_ionisation_cost_reproduces_the_version_10_target_relation` passes) | PASS |
| H19 | Detachment reduced closure | the eight backend tests named in TASK.md (all exist, all pass) and renderer `H7 version 11`, `H8 …`, `D-052 …` | energy accounting, fold continuity, fixture display and D-052 numbers, see Real output | PASS |

### Real output
```
$ python -m pytest -q main/tests/test_heatfield.py
47 passed in 103.28s (0:01:43)
$ (git archive f52a2e8 copy) cd main && python -m labyrinth_main.build_artifacts --only heatfield
wrote heatfield.json 077eb3f630ef
sha256 rebuilt copy: 077eb3f630eff15d4d91fa7779242285ccbc5e788ad5bf8da5084ccf0148cb5e
sha256 artifacts/heatfield.json: 077eb3f630eff15d4d91fa7779242285ccbc5e788ad5bf8da5084ccf0148cb5e
manifest heatfield sha256:      077eb3f630eff15d4d91fa7779242285ccbc5e788ad5bf8da5084ccf0148cb5e
$ python scripts/validate_artifacts.py
artifacts: schema-valid
$ python scripts/check_boundaries.py
boundary: OK (262 files scanned)
$ cd renderer && npx tsc --noEmit -p .
tsc=0
$ npx vitest run src/features/heatfield src/features/geometry src/shell
 Test Files  32 passed (32)
      Tests  242 passed (242)
   Duration  535.10s
```
No test file timed out, so no solo re-run was needed.

Independent probe of H19 (own script against model.Model built from the committed artifact, not the repo's tests): for corrections full/none/trim, f in 0.2, 0.35, 0.5, 0.6, 0.85 and coils off / all on / D1+D4, for every divertor with power, I recomputed from the solve outputs plate = Γ·keV·(γT_t + E_rec), ionisation = Γ·keV·E_ion, recombination = Γ·keV·E_rec, and checked plate + ionisation − recombination = q_par, and that q_plate equals plate.
```
E_ion 0.03 E_rec 0.0136 gamma 7.0 fold keV 0.004285714285714286
full 0.6 (1, 1, 1, 1) D1..D4 det True Tt eV 4.286 relerr 2.9e-16 / 0 / 0 / 1.5e-16
none 0.35 (0, 0, 0, 0) D1 det False Tt eV 45.011; D2 28.113; D3 37.464; D4 det True 4.286
worst relative energy imbalance 3.9598846952525003e-16
fold q_par 2.58e+08 max step in Tt over +-1% of fold: 3.850e-05 keV  T at fold-eps (0.004285714285714286, True) fold+eps (0.00428609762883772, False)
```
Fold continuity: T_t is 4.2857 eV on both sides of the fold (1e-9 relative offset), the branch flag flips, and the discriminant is zero there so the attached root equals E/γ.

Fixtures read from the artifact (model.detachmentFixtures), claimed vs computed, comparison mode, matches: rollover-frad 0.5 vs 0.5611983, equal, false; peak-heat-flux-reduction-085 10 vs 12.60391, atLeast, true; ion-flux-ratio-085 0.3 vs 0.4312509, equal, false; ion-flux-drop-peak-to-09 3–5 vs 4.388017, range, true. These match D-052 (0.56 Mismatch, 12.6 Match, 0.43 Mismatch, 4.4 Match). `D-052 the four detachment fixtures …` (ErrorFieldPanel.test.tsx:202) asserts all four are rendered with claimed, computed, outcome words ("Mismatch", "At or above published bound", "Inside published range"), source, and the artifact's matches flag, and the "W7-X measured the upstream drop in temperature" statement (line 109, PowerFlow.tsx:239). The "detached (reduced closure)" marker is asserted at ErrorFieldPanel.test.tsx:102.

### Findings
- Two of the four detachment fixtures (rollover f_rad 0.56 vs 0.5, ion-flux ratio 0.43 vs 0.30) are Mismatches; both are visible and explained in the artifact and in D-052, none hidden.
- Native checks, not verify.sh. No mutation probe was run; the probes were an independent energy and fold re-computation, a byte-identical rebuild and a fixture read-back. The renderer H9 to H16 outcomes rest on passing named tests without a visual probe.
- The D-052 renderer-consequence numbers (loop cycling timings, scenario peaks) were not independently reproduced; only the artifact fixtures, regime flags and detachment state were.

Verdict: PASS


## Run 11 — whole task (heat model version 12, D-053, native Windows checks)
Verifier run: 2026-12-08, commit 881d2e1

WSL has no distribution on this machine, so scripts/verify.sh could not run; the checks below were run natively (Python with jsonschema, netCDF4 and h5py from the scratchpad site directory; Node via npx). Git status of owned files was clean before the run.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS agreement | test_H1_... (48 passed) | artifact fresh: byte-identical rebuild | PASS |
| H2 | Eight LCFS field lines | test_H2_... | same rebuild identity | PASS |
| H3 | Four schematic diverters, ten-unit note | test_H3_... | same rebuild identity | PASS |
| H4 | Reference model implements MODEL.md (version 12), amended wording | test_H4_... family incl. the_tile_conducts (k_ref 300, kScale, c at 800 C) and the_two_point_solution (all targets detached at T* 4.29 eV) | artifact parameters read back: wettedArea 0.4865109, kRef 300.0, version 12 | PASS |
| H5 | Golden checkpoints and amended regime requirements | test_H5_... family; regime asserts off all below limit, on lower than off, seeded below | TASK/MODEL numbers read from test_H20 asserts reproduce (see H20); five scenarios incl. seeding-at-1s and uncorrected-at-1s present in artifact | PASS |
| H6 | Provenance, determinism, schema, manifest | test_H6_... incl. byte-identical rebuild | validate_artifacts --check-fresh: fresh (byte-identical rebuild), schema-valid | PASS |
| H7 | View loads artifact through validator | renderer H7 tests (types.test.ts, HeatFieldView.test.tsx) | tsc clean; 1621 renderer tests pass | PASS |
| H8 | TS model reproduces goldens from artifact at 2e-6 | renderer H8 tests in model.test.ts (v12 goldens) | none beyond test | PASS |
| H9 | 3D scene | renderer H9 tests | none beyond test | PASS |
| H10 | Hover and keyboard read-out | renderer H10 tests | none beyond test | PASS |
| H11 | Cross-section slider | renderer H11 tests | none beyond test | PASS |
| H12 | Diverter panel | renderer H12 tests | none beyond test | PASS |
| H13 | Playback | renderer H13 tests | none beyond test | PASS |
| H14 | B-magnitude graph | renderer H14 tests | none beyond test | PASS |
| H15 | Control loop | renderer H15 tests, ControlLoop.test.tsx, loopHeadless.test.ts | none beyond test | PASS |
| H16 | Equation, parameter table, statements | renderer H16 tests | none beyond test | PASS |
| H17 | Radiative edge actuator, amended D-053 | test_H4_radiated_fraction_follows..., test_H4_seeding_target_is_clamped..., test_H4_build_guards_target_closure_version_11, test_H5_seeding_golden_and_the_lag_in_the_run; loopPolicy, scenarioRegime, ControlLoop, loopHeadless tests | seeded peaks 100.3/83.2/82.2/99.7 C all below limit (test_H20 asserts, same numbers in MODEL.md) | PASS |
| H18 | Error field and correction | backend H18 tests (full is exactly version 9 etc.); renderer H8 version 10, D-051 tests | uncorrected-at-1s golden present; test_H20 reproduces uncorrected 245.1/193.8/222.6/77.0 | PASS |
| H19 | Detachment reduced closure, amended | the eight backend tests named in TASK.md, all in the 48 passed; renderer H7 version 11, H8, D-052 tests | artifact fixtures: four v11 fixtures notComputable with computed and matches null, never a match | PASS |
| H20 | Version 12: measured wetted area | test_H20_version_12_wetted_area_is_measured_and_its_consequences_are_shown: asserts parameters, re-derivation by derive_wetted_area, machine A_wet 1.5 m2 to 1e-6, build refuses 1.3 m2, peaks 205.6/161.1/158.6/204.0 etc, all four detached at f 0-0.3 full and none, limitations phrases, bisected powers bracket the limit; renderer model.test.ts, scenarioRegime, GeometryView, components, loopHeadless | artifact read back: wettedArea 0.4865109, kRef 300, MACHINE_WETTED_AREA 1.5, TUNED/TUNING_RANGES/MODEL_MD_START absent from heatfield/*.py (grep empty), fixtures rollover/peak/ion-flux x2 notComputable (matches null), anchor-attached state claimed attached computed detached matches False | PASS |

### Real output
```
$ PYTHONUTF8=1 python -m pytest -q main/tests/test_heatfield.py
48 passed in 96.98s (0:01:36)
$ python scripts/validate_artifacts.py --check-fresh
artifacts: fresh (byte-identical rebuild)
$ python scripts/check_boundaries.py
boundary: OK (262 files scanned)
$ npm --prefix renderer run -s typecheck
tsc exit 0
$ cd renderer && npx vitest run src/features/heatfield src/features/geometry src/design src/shell
 Test Files  43 passed (43)
      Tests  1621 passed (1621)
   Duration  601.39s (tests 99%)
```
Artifact read-back: model.version 12, wettedArea 0.4865109, kRef 300.0, model.MACHINE_WETTED_AREA 1.5; detachmentFixtures rollover-frad, peak-heat-flux-reduction-085, ion-flux-ratio-085, ion-flux-drop-peak-to-09 are status notComputable with computed None and matches None; anchor-attached has comparison state, claimed attached, computed detached, matches False (a visible Mismatch). Golden scenarios: coils-off, coils-D1-D3, switch-at-1s, seeding-at-1s, uncorrected-at-1s.

### Findings
- No defect found. The canvas "Not implemented getContext" lines in the vitest output are jsdom notices from WebGL fallback tests, not failures.
- Native checks, not verify.sh. No mutation probe was run; probes were artifact read-backs, a grep for the retired tuning names, and the freshness (byte-identical rebuild) gate. H9 to H16 rest on passing named tests without a visual probe.
- The H20 peak temperatures were checked through test_H20's assertions against the spec numbers and the rebuild-identical artifact; I did not write a separate re-implementation of the model this run (the run 1 numpy re-implementation covered the older version).
- The full renderer suite outside heatfield, geometry, design and shell was not run.

Verdict: PASS

## Run 12 — whole task (heat model version 14, D-056, native Windows checks)
Verifier run: 2026-12-08, commit 86518e6d3695da42577ea5df1352216506aa7db3
Environment: native Windows, WSL has no distribution, so `verify.sh` was NOT run. The backend files `main/tests/test_server.py` and `main/tests/test_live_gx.py` cannot run on Windows and were ignored. Branch control-loop-hysteresis, working tree clean before the run.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_H1_... in test_heatfield.py (144 backend passed) | none beyond test | PASS |
| H2 | Eight field lines on the LCFS | test_H2_... | none beyond test | PASS |
| H3 | Four schematic diverters, ten-unit note | test_H3_... | none beyond test | PASS |
| H4 | Reference model, energy, two-point, ISS04, tile, coils | the named test_H4_... tests | artifact model.version 14, equations include toroidal-current, strike-position, target-footprint, control-loop | PASS |
| H5 | Golden checkpoints, regime checks, v14 limitations text | test_H5_... | artifact golden group listed stillValid in event.priorFixtures | PASS |
| H6 | Provenance, determinism, schema, manifest | test_H6_artifact_is_schema_valid_and_byte_identical_on_rebuild (in the 13 selected passes) | none beyond test | PASS |
| H7 | View loads artifact through validator | renderer H7 tests (1885 passed) | tsc exit 0 | PASS |
| H8 | TS model reproduces goldens | renderer H8 tests in model.test.ts | none beyond test | PASS |
| H9 | 3D scene | renderer H9 tests | none beyond test | PASS |
| H10 | Hover and keyboard read-out | renderer H10 tests | none beyond test | PASS |
| H11 | Cross-section slider | renderer H11 tests | none beyond test | PASS |
| H12 | Diverter panel | renderer H12 tests | none beyond test | PASS |
| H13 | Playback | renderer H13 tests | none beyond test | PASS |
| H14 | B-magnitude graph | renderer H14 tests | none beyond test | PASS |
| H15 | Control loop | renderer H15 tests, ControlLoop.test.tsx, loopHeadless.test.ts | none beyond test | PASS |
| H16 | Equation, parameter table, statements | renderer H16 tests | none beyond test | PASS |
| H17 | Radiative actuator, v14 stress pins | backend test_H4/H5 seeding tests; renderer loopPolicy, scenarioRegime, ControlLoop, loopHeadless | none beyond test | PASS |
| H18 | Error field and correction | backend H18 tests; renderer H8 version 10 and D-051 tests | share fixtures stillValid in artifact | PASS |
| H19 | Detachment closure | the eight backend tests; renderer H7 v11, H8, D-052 | none beyond test | PASS |
| H20 | Measured wetted area, v14 re-derivation | test_H20_... (selected run passed) | artifact parameters: Pheat 7.0, wettedArea 0.4865108, widthRefTu 0.1347278, Tcore0 3.44288 match TASK.md | PASS |
| H21 | v14 parameters sourced or labelled | test_H21_version_14_parameters_are_sourced_or_labelled_estimates | Pheat description cites Geiger 2010 and states v12 was 7.5 MW | PASS |
| H22 | Target footprint conserves power, zone peaks | test_H22_... | artifact targetGrid 299 cells ds 0.001986622 length 0.594; footprint platePower 0.89017 MW each, lambdaInt 0.1, wettedLengthRef 4.865108; zones edge/topEnd/main rated 2/5/10 | PASS |
| H23 | I_tor(t), strike-line shift | test_H23_... | artifact scenario t0 28.66711 s, itorStart 22, tEnd 200 (5 tau) | PASS |
| H24 | Coils off: edge tile over rating at D1 and D4 | test_H24_... asserts firstItor 22, peak 1.187, end43 0.988 not over, gap 0.567, and recomputes a closed form | artifact midpoint.coilsOff maxLoadRatio edge 1.186889/0.8979/0.8816, end43 edge 0.9878, gapFraction atStart 0.5667, required.coilsOffOverRating true | PASS |
| H25 | Loop keeps every zone within rating | test_H25_... asserts rate limit, cap, margin 0.9, just-enough, release, seeding stress | artifact loop maxLoadRatio 0.9, iccMin -0.5317 (D1) and -0.5277 (D4), timeAtCap 0, seedingUsed false | PASS |
| H26 | Build stops if event not produced | test_H26_... raises on broken required and on Pheat 4 MW model | artifact required.pass true | PASS |
| H27 | Eight corners, failures kept | test_H27_... | artifact: 8 corners, all coilsOffOverRating true, 6 pass, two fail at s43 0.03 and kI 0.004 with failureReason text | PASS |
| H28 | Event fixtures claimed vs computed | test_H28_... | artifact fixtures: Holbe/Lore state matches, Lore 5 kA 1.35 matches, transform 3.645 mismatch, Sleczka 14.04 matches | PASS |
| H29 | Limitations and prior fixtures | test_H29_... | artifact limitations ids include predicted, naujoks-2026, baffles, linear-shift, eccd, scraper, preramp, gap, sweep; priorFixtures four groups each with status | PASS |
### Real output
```
$ PYTHONUTF8=1 python -m pytest -q main/tests --ignore=main/tests/test_server.py --ignore=main/tests/test_live_gx.py
144 passed in 196.85s (0:03:16)
$ python -m pytest -q main/tests/test_heatfield.py -k "H21 or ... or H29 or H20 or H6" -v
13 passed, 44 deselected in 111.83s (0:01:51)
$ python scripts/check_boundaries.py
boundary: OK (271 files scanned)
$ npm --prefix renderer run -s typecheck
tsc exit 0
$ npm --prefix renderer run -s test
 Test Files  64 passed (64)
      Tests  1885 passed (1885)
   Duration  697.63s
```
### Findings
- No defect found. Numbers in TASK.md for H20 to H29 reproduce from artifacts/heatfield.json.
- Not run: verify.sh, test_server.py, test_live_gx.py (Windows). No byte-identical rebuild gate was run separately beyond test_H6 inside pytest. No mutation probe was run; H7 to H16 rest on passing named tests without visual probe. The canvas getContext notices in vitest output are jsdom WebGL-fallback notices.

Verdict: PASS

## Run 13 — whole task (display-only edge-tile view change, D-056, native Windows checks)
Verifier run: 2026-12-09, commit 2861ed8
Environment: native Windows, no WSL distribution, so `verify.sh` was NOT run (the owner chose to skip it). Branch control-loop-hysteresis, working tree clean. `git diff 4c97ecd 2861ed8 -- main contracts artifacts` is empty, so every build number (H1 to H6, H17 to H29 backend values, artifact heatfield.json) is unchanged from Run 12; the commit touched renderer/src/features/heatfield/HeatScene.tsx and sim.ts and renderer/src/features/geometry/*. The full renderer suite (1892 tests, 64 files) passed on the same tree shortly before the commit, per the caller; I did not rerun it. `main/tests/test_server.py` and `test_live_gx.py` were not run.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, axis, LCFS vs reader and geometry.json | test_H1_... in test_heatfield.py | pytest test_heatfield.py plus test_geometry.py 75 passed; backend and artifact diff empty | PASS |
| H2 | Eight field lines on the LCFS | test_H2_... | same | PASS |
| H3 | Four schematic diverters, ten-unit note | test_H3_... | same | PASS |
| H4 | Reference model, energy, two-point, ISS04, tile, coils | the named test_H4_... tests | same; artifact unchanged | PASS |
| H5 | Golden checkpoints, regime checks, v14 limitations text | test_H5_... | same | PASS |
| H6 | Provenance, determinism, schema, manifest | test_H6_artifact_is_schema_valid_and_byte_identical_on_rebuild | same; byte-identical rebuild test inside the 75 passed | PASS |
| H7 | View loads artifact through validator | renderer H7 tests | vitest geometry+heatfield+validation 31 files 220 tests passed; tsc exit 0 | PASS |
| H8 | TS model reproduces goldens | model.test.ts H8 tests | same run; model.ts not in the commit, sim.ts adds display-only EventSim.started | PASS |
| H9 | 3D scene | HeatScene and related H9 tests | same run; HeatScene.tsx changed (edge labels, edge tiles) and its tests passed | PASS |
| H10 | Hover and keyboard read-out | renderer H10 tests | same run | PASS |
| H11 | Cross-section slider | renderer H11 tests | same run | PASS |
| H12 | Diverter panel | renderer H12 tests | same run | PASS |
| H13 | Playback | renderer H13 tests | same run | PASS |
| H14 | B-magnitude graph | renderer H14 tests | same run | PASS |
| H15 | Control loop | ControlLoop.test.tsx, loopHeadless.test.ts, EdgeTileEvent.test.tsx | same run | PASS |
| H16 | Equation, parameter table, statements | renderer H16 tests | same run | PASS |
| H17 | Radiative actuator, v14 stress pins | backend seeding tests; renderer loopPolicy, scenarioRegime, ControlLoop | same run | PASS |
| H18 | Error field and correction | backend H18 tests; renderer ErrorFieldPanel and D-051 tests | same run | PASS |
| H19 | Detachment closure | the backend closure tests; renderer D-052 tests | same run | PASS |
| H20 | Measured wetted area, v14 re-derivation | test_H20_... | same; artifact unchanged since Run 12 read-out | PASS |
| H21 | v14 parameters sourced or labelled | test_H21_... | same | PASS |
| H22 | Target footprint conserves power | test_H22_... | same | PASS |
| H23 | I_tor(t), strike-line shift | test_H23_... | same | PASS |
| H24 | Coils off: edge tile over rating at D1 and D4 | test_H24_... | same | PASS |
| H25 | Loop keeps every zone within rating | test_H25_... | same | PASS |
| H26 | Build stops if event not produced | test_H26_... | same | PASS |
| H27 | Eight corners, failures kept | test_H27_... | same | PASS |
| H28 | Event fixtures claimed vs computed | test_H28_... | same | PASS |
| H29 | Limitations and prior fixtures | test_H29_... | same | PASS |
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
- No defect found. The backend numbers are unchanged because main, contracts and artifacts are byte-identical to the commit Run 12 verified; I re-ran the backend tests rather than re-deriving values.
- Not checked: `verify.sh all`, the full renderer suite (cited, not rerun), test_server.py and test_live_gx.py, WebGL in a real browser, mutation probes (none run in this run).

Verdict: PASS

## Run 14 — whole task (D-057: end-tile rating corrected to 5 MW/m2, native Windows checks)
Verifier run: 2026-12-13, commit c8e7128
Environment: native Windows, no WSL, so `verify.sh all` was NOT run. `main/tests/test_server.py` and `main/tests/test_live_gx.py` need POSIX and were NOT run. Branch control-loop-hysteresis, git status clean at the start.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Backend model, artifact, provenance | test_H1_... in test_heatfield.py | main/tests 145 passed; validate_artifacts --check-fresh: byte-identical rebuild | PASS |
| H2 | Backend model, artifact, provenance | test_H2_... in test_heatfield.py | main/tests 145 passed; validate_artifacts --check-fresh: byte-identical rebuild | PASS |
| H3 | Backend model, artifact, provenance | test_H3_... in test_heatfield.py | main/tests 145 passed; validate_artifacts --check-fresh: byte-identical rebuild | PASS |
| H4 | Backend model, artifact, provenance | test_H4_... in test_heatfield.py | main/tests 145 passed; validate_artifacts --check-fresh: byte-identical rebuild | PASS |
| H5 | Backend model, artifact, provenance | test_H5_... in test_heatfield.py | main/tests 145 passed; validate_artifacts --check-fresh: byte-identical rebuild | PASS |
| H6 | Backend model, artifact, provenance | test_H6_... in test_heatfield.py | main/tests 145 passed; validate_artifacts --check-fresh: byte-identical rebuild | PASS |
| H7 | Frontend view behaviour | renderer H7 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H8 | Frontend view behaviour | renderer H8 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H9 | Frontend view behaviour | renderer H9 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H10 | Frontend view behaviour | renderer H10 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H11 | Frontend view behaviour | renderer H11 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H12 | Frontend view behaviour | renderer H12 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H13 | Frontend view behaviour | renderer H13 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H14 | Frontend view behaviour | renderer H14 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H15 | Frontend view behaviour | renderer H15 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H16 | Frontend view behaviour | renderer H16 tests | vitest heatfield+geometry+validation 32 files 243 tests passed; typecheck exit 0 | PASS |
| H17 | Actuator, error field, detachment | backend and renderer tests named in TASK.md | same runs | PASS |
| H18 | Actuator, error field, detachment | backend and renderer tests named in TASK.md | same runs | PASS |
| H19 | Actuator, error field, detachment | backend and renderer tests named in TASK.md | same runs | PASS |
| H20 | Measured wetted area | test_H20_... | same runs; artifact unchanged parameters | PASS |
| H21 | v14 parameters sourced; D-057 rating 5 MW/m2 | test_H21_... | artifact parameters.ratingEdge.value = 5.0, ratingTopEnd 5.0, ratingMain 10.0 read directly | PASS |
| H22 | Target footprint conserves power | test_H22_... | same runs | PASS |
| H23 | I_tor(t) and strike line | test_H23_... | same runs | PASS |
| H24 | Coils off: no zone over rating | test_H24_coils_off_no_zone_is_over_its_rating | artifact: midpoint.coilsOff.anyOverRating false; maxLoadRatio D1 0.4747557, D4 0.4706749, D2 0.3591774, D3 0.3526536; end43 D1 edge 0.3951291; main <= 0.2369 | PASS |
| H25 | Loop within rating, synthetic loads exercise action | test_H25_... | artifact required.loopWithinRating true | PASS |
| H26 | Build requires only computed | test_H26_... | artifact required = coilsOffOverRating false, loopWithinRating true, pass true | PASS |
| H27 | Eight corners reported | test_H27_... | 8 corners read from artifact, each coilsOffMaxLoadRatio 0.4747557 (none over rating) | PASS |
| H28 | Event fixtures claimed vs computed | test_H28_... | fixtures: holbe-lore-edge-overload matches false (computed: not overloaded), lore-shift-5kA true (1.35), lore-shift-transform false (3.645), sleczka-peak-to-peak true (14.04) | PASS |
| H29 | Limitations and prior fixtures | test_H29_... | limitations ids include predicted, rating-corrected, naujoks-2026, baffles, plate-load, sweep | PASS |
### Real output
```
$ PYTHONUTF8=1 python -m pytest -q main/tests --ignore=main/tests/test_server.py --ignore=main/tests/test_live_gx.py
145 passed in 179.94s (0:02:59)
$ python scripts/validate_artifacts.py --check-fresh
artifacts: fresh (byte-identical rebuild)
$ python scripts/check_boundaries.py
boundary: OK (273 files scanned)
$ npx --prefix renderer vitest run --root renderer src/features/heatfield src/features/geometry src/features/validation
 Test Files  32 passed (32)
      Tests  243 passed (243)
   Duration  647.19s (tests 99%)
exit=0
$ npm --prefix renderer run -s typecheck
tc=0
```
### Findings
- No defect found. The D-057 numbers in TASK.md H21 and H24 to H28 reproduce from artifacts/heatfield.json (ratingEdge 5.0, coils-off maximum load/rating 0.4747557, no zone over rating, Holbe/Lore fixture shown as a mismatch).
- Not checked: `verify.sh all`, test_server.py, test_live_gx.py, WebGL in a real browser, the full renderer suite outside the three directories above, mutation probes (none run).

Verdict: PASS

## Run 15 — whole task (docs-only change since c8e7128: MODEL.md Naujoks 2026 line, native Windows checks)
Verifier run: 2026-12-14, commit 73edbc0
Environment: native Windows, no WSL (owner skipped verify.sh), so `verify.sh all` was NOT run. `main/tests/test_server.py` and `main/tests/test_live_gx.py` need POSIX and were NOT run. Branch control-loop-hysteresis. `git status` showed only `tasks/01-geometry/VERIFY.md` modified (task 01, not owned by this task); no file owned by task 10 was dirty.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Backend model, artifact, provenance | test_H1_... in test_heatfield.py | test_heatfield.py 58 passed; validate_artifacts --check-fresh: byte-identical rebuild; main/ and artifacts/ unchanged since c8e7128 | PASS |
| H2 | Backend model, artifact, provenance | test_H2_... in test_heatfield.py | test_heatfield.py 58 passed; validate_artifacts --check-fresh: byte-identical rebuild; main/ and artifacts/ unchanged since c8e7128 | PASS |
| H3 | Backend model, artifact, provenance | test_H3_... in test_heatfield.py | test_heatfield.py 58 passed; validate_artifacts --check-fresh: byte-identical rebuild; main/ and artifacts/ unchanged since c8e7128 | PASS |
| H4 | Backend model, artifact, provenance | test_H4_... in test_heatfield.py | test_heatfield.py 58 passed; validate_artifacts --check-fresh: byte-identical rebuild; main/ and artifacts/ unchanged since c8e7128 | PASS |
| H5 | Backend model, artifact, provenance | test_H5_... in test_heatfield.py | test_heatfield.py 58 passed; validate_artifacts --check-fresh: byte-identical rebuild; main/ and artifacts/ unchanged since c8e7128 | PASS |
| H6 | Backend model, artifact, provenance | test_H6_... in test_heatfield.py | test_heatfield.py 58 passed; validate_artifacts --check-fresh: byte-identical rebuild; main/ and artifacts/ unchanged since c8e7128 | PASS |
| H7 | Frontend view behaviour | renderer H7 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H8 | Frontend view behaviour | renderer H8 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H9 | Frontend view behaviour | renderer H9 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H10 | Frontend view behaviour | renderer H10 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H11 | Frontend view behaviour | renderer H11 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H12 | Frontend view behaviour | renderer H12 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H13 | Frontend view behaviour | renderer H13 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H14 | Frontend view behaviour | renderer H14 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H15 | Frontend view behaviour | renderer H15 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H16 | Frontend view behaviour | renderer H16 tests | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H17 | Actuator, error field, detachment | backend and renderer tests named in TASK.md | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H18 | Actuator, error field, detachment | backend and renderer tests named in TASK.md | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H19 | Actuator, error field, detachment | backend and renderer tests named in TASK.md | vitest heatfield+geometry+validation 32 files 251 tests passed; typecheck exit 0; renderer/src/features/heatfield unchanged since c8e7128 | PASS |
| H20 | Measured wetted area | test_H20_... | test_heatfield.py 58 passed; artifact and contract unchanged since c8e7128 | PASS |
| H21 | v14 parameters sourced; D-057 rating 5 MW/m2 | test_H21_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: ratingEdge 5.0 unchanged (diff empty for artifacts/) | PASS |
| H22 | Target footprint conserves power | test_H22_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: same artifact, unchanged | PASS |
| H23 | I_tor(t) and strike line | test_H23_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: same artifact, unchanged | PASS |
| H24 | Coils off: no zone over rating | test_H24_coils_off_no_zone_is_over_its_rating | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: midpoint, zones in event; required.coilsOffOverRating false | PASS |
| H25 | Loop within rating, synthetic loads exercise action | test_H25_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: required = coilsOffOverRating false, loopWithinRating true, pass true | PASS |
| H26 | Build requires only computed | test_H26_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: required = coilsOffOverRating false, loopWithinRating true, pass true | PASS |
| H27 | Eight corners reported | test_H27_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: same artifact, unchanged | PASS |
| H28 | Event fixtures claimed vs computed | test_H28_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: same artifact, unchanged | PASS |
| H29 | Limitations and prior fixtures | test_H29_... | test_heatfield.py 58 passed; artifacts/heatfield.json unchanged and re-read: limitation ids include predicted, rating-corrected, naujoks-2026, baffles, plate-load, sweep | PASS |
### Real output
```
$ git diff c8e7128 73edbc0 --stat -- main artifacts contracts renderer/src/features/heatfield scripts
(empty: nothing changed)
$ git diff c8e7128 73edbc0 --stat   (whole repo, 19 files)
 decision.md, status.md, tasks/01-geometry/{TASK,VERIFY}.md, tasks/10-heat-field/{MODEL,VERIFY}.md,
 and renderer/src/features/geometry/* (DivertorBalanceStatus, EdgeTileEvent, GeometryView, HeatingChoiceControl,
 PlasmaExplorer, geometry.css, heatedEdge.ts, plasmaLayers.ts, scenarioRegime.test.ts, thermalForecast.worker(.test).ts)
$ PYTHONUTF8=1 python -m pytest -q main/tests/test_heatfield.py
58 passed in 146.68s (0:02:26)
$ python scripts/validate_artifacts.py --check-fresh
artifacts: fresh (byte-identical rebuild)
$ python scripts/check_boundaries.py
boundary: OK (274 files scanned)
$ npx --prefix renderer vitest run --root renderer src/features/heatfield src/features/geometry src/features/validation
 Test Files  32 passed (32)
      Tests  251 passed (251)
exit=0
$ npm --prefix renderer run -s typecheck
tc=0
```
### Findings
- No defect found. The only change under task 10 since c8e7128 is the MODEL.md limitations line (decision.md and status.md aside). It was compared with the source text of Naujoks et al. 2026 (nauj.txt, treated as data): TM5h and TM6h limit 650 C and TM5h loaded to the limit in almost all discharges (lines 109, 137); TM7h hot spot above the 1200 C threshold when TM6h was critical (line 120); overheating at P_ECRH about 4-5 MW (line 27); "despite considerable efforts ... control and trim coils ... ECCD. Only heavy impurity seeding considerably reduced the convective loads" (lines 221-223). The MODEL.md wording matches. It is a text-only clarification and no test reads it.
- The 19-file diff is not docs-only for the repo: renderer/src/features/geometry/* changed (D-058 Full heating scenario, task 01). Task 10 TASK.md H17, H18, H20 name tests in that directory (scenarioRegime.test.ts, GeometryView.test.tsx), so the geometry directory was re-run in full; all 32 files passed. Nothing under main/, artifacts/, contracts/, scripts/ or renderer/src/features/heatfield changed.
- Not checked: `verify.sh all`, test_server.py, test_live_gx.py, the rest of main/tests beyond test_heatfield.py (the backend suite was 145 passed in Run 14 and main/ is unchanged), WebGL in a real browser, the full renderer suite outside the three directories above, mutation probes (none run). Test counts differ from Run 14 (243 renderer tests then, 251 now) because the D-058 commit added geometry tests.

Verdict: PASS

## Run 16 — whole task (re-verification at commit 71fbeb1, native Windows)
Verifier run: 2026-12-18, commit 71fbeb1
Environment: native Windows, no WSL, so `verify.sh all` was NOT run. Branch control-loop-hysteresis, tree clean. Since 73edbc0 only renderer/src/features/heatfield/ControlLoop.tsx and HeatScene.tsx changed in this task (plus geometry files of task 01).
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | test_H1_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H2 | See TASK.md H2 | test_H2_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H3 | See TASK.md H3 | test_H3_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H4 | See TASK.md H4 | test_H4_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H5 | See TASK.md H5 | test_H5_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H6 | See TASK.md H6 | test_H6_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H7 | See TASK.md H7 | renderer H7 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H8 | See TASK.md H8 | renderer H8 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H9 | See TASK.md H9 | renderer H9 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H10 | See TASK.md H10 | renderer H10 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H11 | See TASK.md H11 | renderer H11 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H12 | See TASK.md H12 | renderer H12 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H13 | See TASK.md H13 | renderer H13 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H14 | See TASK.md H14 | renderer H14 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H15 | See TASK.md H15 | renderer H15 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H16 | See TASK.md H16 | renderer H16 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H17 | See TASK.md H17 | renderer H17 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H18 | See TASK.md H18 | renderer H18 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H19 | See TASK.md H19 | renderer H19 tests (heatfield, geometry; named in TASK.md) | full vitest 70 files, 1975 tests passed; tsc exit 0; build ok; heatfield diff since 73edbc0 is only optional props (default path unchanged) | PASS |
| H20 | See TASK.md H20 | test_H20_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H21 | See TASK.md H21 | test_H21_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H22 | See TASK.md H22 | test_H22_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H23 | See TASK.md H23 | test_H23_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H24 | See TASK.md H24 | test_H24_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H25 | See TASK.md H25 | test_H25_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H26 | See TASK.md H26 | test_H26_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H27 | See TASK.md H27 | test_H27_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H28 | See TASK.md H28 | test_H28_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
| H29 | See TASK.md H29 | test_H29_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); validate_artifacts --check-fresh: byte-identical rebuild; main/, contracts/, artifacts/ unchanged since 73edbc0 | PASS |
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
- ControlLoop.tsx diff read: the new props `coilCurrentsOf` and `watchingWords` are optional; without them `useEventCurrents` reads `sim.event?.sample.icc` and the text is the old "Watching the forecast end-tile, top-end and main-area heat flux against rating". HeatScene.tsx: `plateReadings` is optional and inspection-only; `own` is undefined so `overheated`, `hot` and the label (`targetReading`) are as before. The existing heatfield tests pass unchanged.
- Not checked: `verify.sh all`, test_server.py, test_live_gx.py (POSIX), WebGL in a browser, new mutation probes. The new optional props are exercised by the geometry tests (Tm5hLoopPanel, GeometryView), not by a heatfield test of their own.

Verdict: PASS

## Run 17 — whole task (re-verification at the D-062 working tree, native Windows)
Verifier run: 2026-12-19, working tree on commit 9099a52 (uncommitted D-062)
Tree state: HEAD 9099a52 plus the uncommitted D-062 change (`git status --short`: decision.md, tasks/09-app-shell/TASK.md, shell routes.ts/App.tsx and four shell tests, GeometryView.test.tsx, HeatFieldView.test.tsx modified; renderer/src/features/demo/ new). `main/`, `artifacts/` and `contracts/` unchanged against HEAD. `check_docs.py` accepts only a committed hash (RUN_COMMIT, then `git diff <commit> -- <owned paths>`), so it will report this run stale until the maintainer commits and the verified commit is re-pointed; no hash was invented. Environment: native Windows, no WSL, so `verify.sh all` was NOT run; native vitest, tsc, pytest and validators stand in.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | test_H1_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| H2 | See TASK.md H2 | test_H2_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| H3 | See TASK.md H3 | test_H3_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| H4 | See TASK.md H4 | test_H4_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| H5 | See TASK.md H5 | test_H5_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| H6 | See TASK.md H6 | test_H6_... in main/tests/test_heatfield.py | test_heatfield.py 76 passed (with test_geometry.py); `--check-fresh` byte-identical; main/, contracts/, artifacts/ unchanged against HEAD | PASS |
| H7 | See TASK.md H7 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H7 | full vitest 74 files, 2021 tests passed; tsc 0. The touched test (the retired #/heat route) now expects the Demo as the default view and still asserts no Heat & field link; the edit follows the new DEFAULT_ROUTE, read in the diff. | PASS |
| H8 | See TASK.md H8 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H8 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H9 | See TASK.md H9 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H9 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H10 | See TASK.md H10 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H10 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H11 | See TASK.md H11 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H11 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H12 | See TASK.md H12 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H12 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H13 | See TASK.md H13 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H13 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H14 | See TASK.md H14 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H14 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H15 | See TASK.md H15 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H15 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H16 | See TASK.md H16 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H16 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H17 | See TASK.md H17 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H17 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H18 | See TASK.md H18 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H18 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H19 | See TASK.md H19 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H19 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H20 | See TASK.md H20 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H20 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H21 | See TASK.md H21 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H21 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H22 | See TASK.md H22 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H22 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H23 | See TASK.md H23 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H23 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H24 | See TASK.md H24 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H24 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H25 | See TASK.md H25 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H25 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H26 | See TASK.md H26 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H26 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H27 | See TASK.md H27 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H27 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H28 | See TASK.md H28 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H28 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
| H29 | See TASK.md H29 | renderer/src/features/heatfield/*.test.ts(x) and the tests named in TASK.md for H29 | full vitest 74 files, 2021 tests passed; tsc 0. | PASS |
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
- The only change under this task's owned paths is the retired-route test in HeatFieldView.test.tsx: `#/heat` now lands on `#/demo` with main named Demo, where it landed on W7-X Model. This follows D-062's DEFAULT_ROUTE and still proves the nav has no Heat & field link. No defect found.
- Not checked: `verify.sh all`, test_server.py, test_live_gx.py (POSIX), WebGL in a browser, new mutation probes for H1 to H29.

Verdict: PASS

## Run 18 — whole task (re-point to the committed D-062)
Verifier run: 2026-12-19, commit 6ac6cea
Tree state: HEAD is 6ac6cea and `git status --short` printed nothing. `git diff 9099a52 6ac6cea --stat -- main contracts artifacts scripts` printed nothing. The code files changed since 9099a52 are exactly those present in the verified working tree; the only other changes are TASK.md, decision.md and the three VERIFY.md files. Run N-1's gate output stands (full vitest 74 files, 2021 tests; tsc; boundaries; 76 pytest; fresh artifacts).
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H2 | See TASK.md H2 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H3 | See TASK.md H3 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H4 | See TASK.md H4 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H5 | See TASK.md H5 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H6 | See TASK.md H6 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H7 | See TASK.md H7 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H8 | See TASK.md H8 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H9 | See TASK.md H9 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H10 | See TASK.md H10 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H11 | See TASK.md H11 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H12 | See TASK.md H12 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H13 | See TASK.md H13 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H14 | See TASK.md H14 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H15 | See TASK.md H15 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H16 | See TASK.md H16 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H17 | See TASK.md H17 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H18 | See TASK.md H18 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H19 | See TASK.md H19 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H20 | See TASK.md H20 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H21 | See TASK.md H21 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H22 | See TASK.md H22 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H23 | See TASK.md H23 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H24 | See TASK.md H24 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H25 | See TASK.md H25 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H26 | See TASK.md H26 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H27 | See TASK.md H27 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H28 | See TASK.md H28 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
| H29 | See TASK.md H29 | tests named in TASK.md | Run output of the previous run stands; tree identical | PASS |
### Real output
```
$ git status --short            (no output)
$ git diff 9099a52 6ac6cea --stat -- main contracts artifacts scripts   (no output)
```
### Findings
- No change to the code verified in Run 17.

Verdict: PASS

## Run 19 — whole task (re-verification at e887e47, D-063 newcomer user-testing fixes, native Windows, no WSL)
Verifier run: 2026-12-22, commit e887e47
Tree state: HEAD e887e47 on branch control-loop-hysteresis; `git status --short -- renderer/src/features/geometry renderer/src/features/heatfield main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield tasks/10-heat-field` printed nothing before this run. verify.sh was NOT run (no WSL).
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H2 | See TASK.md H2 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H3 | See TASK.md H3 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H4 | See TASK.md H4 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H5 | See TASK.md H5 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H6 | See TASK.md H6 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H7 | See TASK.md H7 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H8 | See TASK.md H8 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H9 | See TASK.md H9 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H10 | See TASK.md H10 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H11 | See TASK.md H11 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H12 | See TASK.md H12 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H13 | See TASK.md H13 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H14 | See TASK.md H14 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H15 | See TASK.md H15 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H16 | See TASK.md H16 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H17 | See TASK.md H17 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H18 | See TASK.md H18 | renderer tests named in TASK.md | vitest 1718 passed; physics/model files unchanged since 6b2ea94 (diff reviewed); Edge/Playwright at 1440/768/390/320 (see Real output) | PASS |
| H19 | See TASK.md H19 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H20 | See TASK.md H20 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H21 | See TASK.md H21 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H22 | See TASK.md H22 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H23 | See TASK.md H23 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H24 | See TASK.md H24 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H25 | See TASK.md H25 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H26 | See TASK.md H26 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H27 | See TASK.md H27 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H28 | See TASK.md H28 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
| H29 | See TASK.md H29 | backend test named in TASK.md | pytest geometry+heatfield 76 passed natively; `git diff 6b2ea94 e887e47 -- main/labyrinth_main/features/geometry main/labyrinth_main/features/heatfield artifacts contracts/geometry* contracts/heatfield*` empty | PASS |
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

## Run 20 — whole task at 6d929c0 (D-064 removal of unused code, native Windows, no WSL)
Verifier run: 2026-12-22, commit 6d929c0
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H2 | See TASK.md H2 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H3 | See TASK.md H3 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H4 | See TASK.md H4 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H5 | See TASK.md H5 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H6 | See TASK.md H6 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H7 | See TASK.md H7 | renderer tests named in TASK.md (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 removes no model or loop code in heatfield (playback, scene, slice, event, HeatScene only lose unread exports); tsc exit 0 | PASS |
| H8 | See TASK.md H8 | renderer tests named in TASK.md (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 removes no model or loop code in heatfield (playback, scene, slice, event, HeatScene only lose unread exports); tsc exit 0 | PASS |
| H9 | See TASK.md H9 | renderer tests named in TASK.md (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 removes no model or loop code in heatfield (playback, scene, slice, event, HeatScene only lose unread exports); tsc exit 0 | PASS |
| H10 | Retired panel of the Heat & field view | none | retired by D-064: #/heatfield #/validation redirect to #/demo (route probe), the page files are deleted in 6d929c0 and tsc exit 0 shows nothing imports them | PASS (retired: panel removed by D-064) |
| H11 | Retired panel of the Heat & field view | none | retired by D-064: #/heatfield #/validation redirect to #/demo (route probe), the page files are deleted in 6d929c0 and tsc exit 0 shows nothing imports them | PASS (retired: panel removed by D-064) |
| H12 | Retired panel of the Heat & field view | none | retired by D-064: #/heatfield #/validation redirect to #/demo (route probe), the page files are deleted in 6d929c0 and tsc exit 0 shows nothing imports them | PASS (retired: panel removed by D-064) |
| H13 | Playback: play, pause, reset, speed; reduced motion | `playback.test.tsx` (new, ran) and `GeometryView.test.tsx` H13 Pause flow / reduced motion (ran) | Edge #/locate: model clock 1.140 s to 2.280 s playing; Pause flow: 2.880 s to 2.880 s over 2.5 s; Play flow: 3.246 s to 4.806 s; mutation (playing guard removed) fails the Pause test | PASS |
| H14 | Retired panel of the Heat & field view | none | retired by D-064: #/heatfield #/validation redirect to #/demo (route probe), the page files are deleted in 6d929c0 and tsc exit 0 shows nothing imports them | PASS (retired: panel removed by D-064) |
| H15 | See TASK.md H15 | renderer tests named in TASK.md (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 removes no model or loop code in heatfield (playback, scene, slice, event, HeatScene only lose unread exports); tsc exit 0 | PASS |
| H16 | Retired panel of the Heat & field view | none | retired by D-064: #/heatfield #/validation redirect to #/demo (route probe), the page files are deleted in 6d929c0 and tsc exit 0 shows nothing imports them | PASS (retired: panel removed by D-064) |
| H17 | See TASK.md H17 | renderer tests named in TASK.md (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 removes no model or loop code in heatfield (playback, scene, slice, event, HeatScene only lose unread exports); tsc exit 0 | PASS |
| H18 | See TASK.md H18 | renderer tests named in TASK.md (ran) | vitest src/features/geometry spatial heatfield demo: 41 files, 368 tests passed; D-064 removes no model or loop code in heatfield (playback, scene, slice, event, HeatScene only lose unread exports); tsc exit 0 | PASS |
| H19 | See TASK.md H19 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H20 | See TASK.md H20 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H21 | See TASK.md H21 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H22 | See TASK.md H22 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H23 | See TASK.md H23 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H24 | See TASK.md H24 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H25 | See TASK.md H25 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H26 | See TASK.md H26 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H27 | See TASK.md H27 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H28 | See TASK.md H28 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
| H29 | See TASK.md H29 | `test_heatfield.py` test(s) named in TASK.md (ran) | pytest test_geometry+test_spatial+test_heatfield: 82 passed; no removed backend symbol has a remaining user; artifacts and contracts diff 880227f..6d929c0 empty; event.py/model.py lose only required_current, target_loads, COMPARISONS (no user) | PASS |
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
1. No defect in the live code. Removed from heatfield: HeatFieldView and its panels (CrossSection, DiverterPanel, EquationPanel, FieldChart, ColorBar), chart.ts, 1006 lines of its tests, and unread exports (FrameTicker, SPEEDS, pickCell, placePlateLabel, EventSample q/seeding/loop). The live colour bar is geometry/ColorBar.tsx. The H10 pickCell test was replaced by a hover test on the live scene (`HeatScene.test.tsx:57` in the diff).
2. H13 was previously asserted only through the retired view's tests. The commit adds `playback.test.tsx` and two H13 tests in `GeometryView.test.tsx`; both were run, and the page probe and mutation above confirm Pause flow stops the model clock and Play flow resumes it.
3. Retired outcomes H10, H11, H12, H14, H16 are not re-tested as live; the pages are gone from the routes (all redirect to #/demo).
4. Limits: verify.sh not run; backend rests on the 82 native passes and an empty artifacts/contracts diff; software WebGL only.

Verdict: PASS

## Run 21 — whole task at 074c4e2 (D-065, Demo merged into the W7-X Model; native Windows, no WSL)
Verifier run: 2026-12-24, commit 074c4e2
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H2 | See TASK.md H2 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H3 | See TASK.md H3 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H4 | See TASK.md H4 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H5 | See TASK.md H5 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H6 | See TASK.md H6 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H7 | Artifact gate with a validator | renderer tests named in TASK.md (ran), including D-065 missing or invalid heat model | the view now names artifacts/heatfield.json in an error above the bare tubes; both cases tested | PASS |
| H8 | Port reads the artifact and reproduces goldens | heatfield/model.test.ts (ran) | 8 slow-file tests passed; model.ts not edited by D-065 | PASS |
| H9 | 3D scene | renderer tests named in TASK.md (ran) | Edge: temperature surface, plates, catcher glows, scene toggles drawn (screenshots) | PASS |
| H10 | Retired panel of the Heat and field view | none | Edge: #/heatfield and #/heat land on #/locate; the panel files stay deleted | PASS (retired: panel removed by D-064) |
| H11 | Retired panel of the Heat and field view | none | Edge: #/heatfield and #/heat land on #/locate; the panel files stay deleted | PASS (retired: panel removed by D-064) |
| H12 | Retired panel of the Heat and field view | none | Edge: #/heatfield and #/heat land on #/locate; the panel files stay deleted | PASS (retired: panel removed by D-064) |
| H13 | Play, pause, reset, speed; no autoplay under reduced motion | playback.test.tsx, GeometryView.test.tsx H13 (ran); the reduced-motion test covers only the W7-X today scenario | Edge with reducedMotion reduce: the view started by itself, clock 0:01 to 0:10 with no click; no Simulation speed selector in the ECRH view. Pause froze every read-out | FAIL: the default view autoplays under reduced motion, which the outcome forbids (Findings 1) |
| H14 | Retired panel of the Heat and field view | none | Edge: #/heatfield and #/heat land on #/locate; the panel files stay deleted | PASS (retired: panel removed by D-064) |
| H15 | Control loop cycle, predicted beside achieved | ControlLoop.test.tsx, loopPolicy.test.ts (ran) | Edge: loop switch changes field, coil currents and forecast; ControlLoop.tsx edit only lets the panel own the switch | PASS |
| H16 | Retired panel of the Heat and field view | none | Edge: #/heatfield and #/heat land on #/locate; the panel files stay deleted | PASS (retired: panel removed by D-064) |
| H17 | Radiative edge actuator | test_H4 and test_H5 seeding tests, loopPolicy, scenarioRegime, ControlLoop tests (ran) | Edge: seeding At the ceiling mid-run lowered TM5h, Off again after Restart | PASS |
| H18 | Error field and its correction | backend and renderer tests named in TASK.md (ran) | Edge: the Full correction was seen checked on W7-X today after the switch from ECRH (not read on Full heating); the ECRH lock on Trim only rests on the G14 unit test in GeometryView.test.tsx | PASS |
| H19 | See TASK.md H19 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H20 | Wetted area and its consequences | test_H20, model.test, scenarioRegime, loopHeadless, GeometryView tests (ran) | components.test.tsx not run (unchanged by D-065) | PASS |
| H21 | See TASK.md H21 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H22 | See TASK.md H22 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H23 | See TASK.md H23 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H24 | See TASK.md H24 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H25 | See TASK.md H25 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H26 | See TASK.md H26 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H27 | See TASK.md H27 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H28 | See TASK.md H28 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
| H29 | See TASK.md H29 | test_heatfield.py test(s) named in TASK.md (ran) | pytest test_geometry and test_heatfield: 76 passed; backend, artifact and contract files unchanged since 6d929c0 | PASS |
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
$ Edge (playwright, SwiftShader) #/locate, reducedMotion: 'reduce'  (condensed from the script log)
first read  Experiment time 0:01, model 0.050 s ; 3 s later, no click: 0:10, 0.530 s ; layers: Plasma particles=false
$ Edge, heating off then W7-X today: Start, clock 3.676 s, D1 147 °C ... ; Power off -> 0.000 s
$ Full heating (17 MW): Start, 4.876 s, D2 660 °C ... ; Power off ; back to W7-X ECRH: cold, running, loop switch works
page and console errors []
```
### Findings
1. H13 (tasks/10-heat-field/TASK.md) says no autoplay under prefers-reduced-motion. D-065 makes the W7-X ECRH panel, now the opening view, start by itself and only hide the moving ions (PlasmaExplorer.tsx: stillRef, usePlayback(sim, tm5h !== undefined)). TASK.md was not amended, and no test asserts either behaviour for this scenario (GeometryView.test.tsx:334 renders the W7-X today default). Fix: amend H13 (and say that speed applies to the other heating levels and Restart is the panel's reset), add a reduced-motion test for the panel, then re-verify; or stop the autoplay.
2. The D-064 retired panels remain absent. Backend rows rest on the pytest run above and unchanged files.
3. Not run: verify.sh; software WebGL only.

Verdict: FAIL — H13 forbids autoplay under reduced motion, but the opening W7-X ECRH view starts by itself (D-065); TASK.md not amended and no test covers it

## Run 22 — whole task at 85c6941 (H13 amended; native Windows, no WSL)
Verifier run: 2026-12-24, commit 85c6941
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | See TASK.md H1 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H2 | See TASK.md H2 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H3 | See TASK.md H3 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H4 | See TASK.md H4 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H5 | See TASK.md H5 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H6 | See TASK.md H6 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H7 | Artifact gate with a validator | GeometryView.test.tsx D-065 missing or invalid heat model (ran), types tests (previous run) | product code of the gate unchanged since 074c4e2 | PASS |
| H8 | Port reads the artifact and reproduces goldens | heatfield/model.test.ts (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run | PASS |
| H9 | 3D scene | heatfield scene tests (previous run), GeometryView.test.tsx (ran) | screenshots at this commit: temperature surface, plates, ion glows | PASS |
| H10 | Retired panel of the Heat and field view | none | files identical between 074c4e2 and 85c6941; rests on the previous run: the old routes land on #/locate | PASS (retired: panel removed by D-064) |
| H11 | Retired panel of the Heat and field view | none | files identical between 074c4e2 and 85c6941; rests on the previous run: the old routes land on #/locate | PASS (retired: panel removed by D-064) |
| H12 | Retired panel of the Heat and field view | none | files identical between 074c4e2 and 85c6941; rests on the previous run: the old routes land on #/locate | PASS (retired: panel removed by D-064) |
| H13 | Play, pause, reset, speed; reduced motion, with the ECRH panel exception | GeometryView.test.tsx H13 tests, flowArrows.test.ts, playback.test.tsx (previous run), guard tests (ran) | Edge with reduced motion: panel runs with no click, Pause holds the clock, no speed selector, Restart starts again; same paused instant has no ion dots under reduced motion and has them without; the user can turn on Plasma particles (tracked particles drawn, screenshot); other levels wait for Start | PASS |
| H14 | Retired panel of the Heat and field view | none | files identical between 074c4e2 and 85c6941; rests on the previous run: the old routes land on #/locate | PASS (retired: panel removed by D-064) |
| H15 | Control loop cycle, predicted beside achieved | ControlLoop.test.tsx, loopPolicy.test.ts (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run | PASS |
| H16 | Retired panel of the Heat and field view | none | files identical between 074c4e2 and 85c6941; rests on the previous run: the old routes land on #/locate | PASS (retired: panel removed by D-064) |
| H17 | Radiative edge actuator | test_H4 and test_H5 seeding tests, loopPolicy, scenarioRegime, ControlLoop tests (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run | PASS |
| H18 | Error field and its correction | backend and renderer tests named in TASK.md (previous run; GeometryView and flowArrows ran) | product code identical between 074c4e2 and 85c6941; rests on the previous run | PASS |
| H19 | See TASK.md H19 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H20 | Wetted area and its consequences | test_H20, model.test, scenarioRegime, loopHeadless tests (previous run), GeometryView (ran) | files identical between 074c4e2 and 85c6941; rests on the previous run; components.test.tsx not run (unchanged) | PASS |
| H21 | See TASK.md H21 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H22 | See TASK.md H22 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H23 | See TASK.md H23 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H24 | See TASK.md H24 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H25 | See TASK.md H25 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H26 | See TASK.md H26 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H27 | See TASK.md H27 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H28 | See TASK.md H28 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
| H29 | See TASK.md H29 | test_heatfield.py test(s) named in TASK.md (previous run) | files identical between 074c4e2 and 85c6941; rests on the previous run (pytest 76 passed) | PASS |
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
$ Edge (playwright, SwiftShader) #/locate, reducedMotion 'reduce', lines from the script log
first Experiment time 0:00 ; no click, later Experiment time 1:01 ; particles false ; speed selector 0
pause Experiment time 2:43 -> Experiment time 2:43 ; particles after user turns on true ; restart Experiment time 0:13
W7-X today 3 s after choosing: clock 0.000 s start button 1 ; Full heating (17 MW) the same ; errors []
paused at 0:45, screenshot under 'reduce' then under 'no-preference' (same clock): bright ion dots at the plates only in the second
$ mutations in a copy of renderer/ artifacts/ contracts/ (removed afterwards)
M1 reduced motion stops the panel        -> H13 reduced-motion test: 1 failed
M2 view never asks for still (PlasmaExplorer stillRef = false) -> H13 tests: 3 passed (not caught)
M3 flowArrows ignores still              -> flowArrows.test.ts: 1 failed, 8 passed
```
### Findings
1. The previous run's H13 finding is resolved: the outcome now states the panel's behaviour and the app matches it.
2. Test gap (PlasmaExplorer.tsx, stillRef): no test fails when the view stops passing the reduced-motion flag to the 3D flow (mutation M2); jsdom has no WebGL. The browser probe above confirms the wiring at this commit. The particles assertion in the reduced-motion test holds with or without reduced motion, since that layer starts off in the panel anyway.
3. Intermittent test: in one of the full runs, 'G14 W7-X ECRH 3.6 MW: the control panel round the 3D model' (GeometryView.test.tsx, the D5 output line) read an empty temperature output (expected /^TM5h \d+ °C$/, received ''). It did not recur in 5 single and 3 whole-file runs afterwards. The failing run lasted from 14:37:37 to about 14:38:05, before the brief flowArrows.ts mutation reported at about 14:39, so that does not explain it. Likely cause, from reading the code: the output is filled by a passive effect (PlasmaExplorer.tsx, syncClock) that runs on mount and on every simulation change, and the test can reach the synchronous assertion before React has flushed it after findByRole. That is test timing, not a state the running view can stay in (the outputs are rendered unconditionally). Wrap the assertion in waitFor.
4. Not run: verify.sh, hardware WebGL; software WebGL only.

Verdict: PASS

## Run 23 — whole task after the D-066 cut (native Windows, no WSL)
Verifier run: 2026-12-24, commit 80cacf3

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, grid and abs(B) | run today: test_heatfield.py, 58 passed | artifact: 9 surfaces on 48 by 72; artifact rebuild byte-identical | PASS |
| H2 | Eight field lines on the LCFS | run today: test_heatfield.py, 58 passed | artifact rebuild byte-identical | PASS |
| H3 | Four schematic diverters | run today: test_heatfield.py, 58 passed | artifact: D1 to D4 at 0, 1.5708, 3.1416, 4.7124 rad | PASS |
| H4 | Reference model implements MODEL.md | run today: test_heatfield.py, 58 passed | artifact rebuild byte-identical | PASS |
| H5 | Golden checkpoints and regime checks | run today: test_heatfield.py, 58 passed | artifact rebuild byte-identical | PASS |
| H6 | Provenance, determinism, schema, manifest | run today: test_heatfield.py, 58 passed | validate_artifacts.py: schema-valid and byte-identical rebuild | PASS |
| H7 | Artifact gate with a validator | types.test.ts, GeometryView.test.tsx (missing or invalid heat model), shell tests | Edge: the view loads; error path not exercised in the browser | PASS |
| H8 | Port reads the artifact and reproduces goldens | heatfield/model.test.ts, run today | loopHeadless.test.ts runs the same port end to end, 5 passed | PASS |
| H9 | 3D scene, colours, plates, field lines, colour bars with units | HeatScene.test.tsx, GeometryView.test.tsx | Edge: temperature surface, plates, field lines; the temperature bar with units is now only beside the slice in Details, same range 0 to 30.8 MK (see Finding 2) | PASS (bar is in Details, see Finding 2) |
| H10 | Hover read-out panel | none for the panel | Edge: retired routes land on the W7-X Model; a plasma reading still follows the pointer | PASS (retired: removed by D-064) |
| H11 | Cross-section panel | none for the panel | Edge: retired routes land on the W7-X Model | PASS (retired: removed by D-064) |
| H12 | Diverter table | none for the panel | Edge: retired routes land on the W7-X Model | PASS (retired: removed by D-064) |
| H13 | Playback; Pause and Restart only; runs by itself | playback.test.tsx, GeometryView.test.tsx H13, GuardPanel.test.tsx | Edge: runs with no click, Pause froze chart and thermometers, Restart from that pause ran again from cold, no speed control; mutation (Restart stays paused) caught | PASS |
| H14 | Moving field chart | none for the panel | Edge: retired routes land on the W7-X Model | PASS (retired: removed by D-064) |
| H15 | Main-target control loop panel | loopPolicy.test.ts, loopHeadless.test.ts (model only) | Edge: no panel; ControlLoop.tsx and its test are gone, so predicted beside achieved is shown nowhere | PASS (retired: panel removed by D-066, model stays tested) |
| H16 | Equation and parameter table | none for the panel | Edge: retired routes land on the W7-X Model | PASS (retired: removed by D-064) |
| H17 | Radiative edge actuator (model; read-out retired) | test_H4 and test_H5 seeding tests, loopPolicy, scenarioRegime, loopHeadless, all run today | Edge: no seeding lever or read-out | PASS |
| H18 | Error field; three Rstd fixtures with Mismatch (control retired) | backend H4 and H5 tests, FixtureChecks D-051, model, types, flowArrows, loopPolicy | Edge, Details: 0.27 vs 0.25, 0.75 vs 0.54, 0.067 vs 0.000, each Mismatch; no correction control | PASS |
| H19 | Detachment closure; fixtures; drop in temperature not density (live marks retired) | backend H4 and H5 tests, model, types, FixtureChecks D-052, flowArrows | Edge, Details: anchor attached vs detached Mismatch; four not computable; the temperature-against-density sentence is there | PASS |
| H20 | Measured wetted area and its consequences | test_H20, model, scenarioRegime, loopHeadless, FixtureChecks | artifact: wettedArea 0.4865108, Pheat 7; Edge: four fixtures read Not computable with the reason, none as a match | PASS |
| H21 | Version-14 parameters sourced or labelled estimates | run today: test_heatfield.py, 58 passed | artifact: Pheat 7, fRad 0.3 | PASS |
| H22 | Target coordinate and footprint power | run today: test_heatfield.py, 58 passed | artifact rebuild byte-identical | PASS |
| H23 | Toroidal current and strike line | run today: test_heatfield.py, 58 passed | artifact t0 28.66711 s; own formula -40 ln(1 - 22/43) = 28.66711 | PASS |
| H24 | Coils off: no zone over rating | run today: test_heatfield.py, 58 passed | Edge: Details reads no end tile over, highest 0.47 of 5 MW/m2 | PASS |
| H25 | Loop action and seeding backup | run today: test_heatfield.py, 58 passed | artifact rebuild byte-identical | PASS |
| H26 | Build stops only if the event cannot be computed | run today: test_heatfield.py, 58 passed | artifact: event.required pass true, both booleans reported | PASS |
| H27 | Band corners reported | run today: test_heatfield.py, 58 passed | artifact rebuild byte-identical | PASS |
| H28 | Event fixtures claimed vs computed | test_H28, FixtureChecks D-057 | Edge: overload claim and 13.5 kA shift (3.65 cm) read as mismatch or outside range, 1.35 cm inside, 14 cm match; mutation (event fixtures not counted) caught | PASS |
| H29 | Limitations and prior fixtures stated | test_H29, EdgeTileEvent.test.tsx event notes | Edge, Details: all 14 artifact limitations shown verbatim | PASS |

### Real output
```
$ cd main; python -m pytest -q -p winsig tests/test_heatfield.py -> 58 passed in 114.60s
$ cd renderer; npx vitest run --maxWorkers=1
  flowArrows heatedEdge particleTracks scenarioRegime tm5hLoopSim loopPolicy model -> Test Files 7 passed, Tests 65 passed
  heatfield/loopHeadless.test.ts -> Test Files 1 passed, Tests 5 passed, 623.11s
  geometry, guard and heatfield view tests (28 files) -> Tests 229 passed ; src/shell -> Tests 82 passed
mutations (copy, removed afterwards)
M1 event fixtures left out of the mismatch count  FixtureChecks + GeometryView: 3 failed, 14 passed
M2 'This is a model.' removed from How it works    GuardPanel.test.tsx: 1 failed, 37 passed
M3 Restart no longer resumes from a pause          GuardPanel.test.tsx: 1 failed, 37 passed
also: heat streams back to additive blending on light (flowArrows.test.ts: 1 failed, 9 passed)
Edge: "Details for experts 6 mismatches"; How it works: "This is a model. Real W7-X operation has not shown this yet (Naujoks et al. 2026)."
      loop off settles 741, loop on 576; console errors none (WebGL performance warnings only)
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
1. Gate: ruff 0.16.9 with the repo's ruff.toml reports 20 errors, 17 in this task's owned files (heatfield/artifact.py 9, heatfield/model.py 8; E501 lines up to 380 characters) and 3 in main/tests/test_heatfield.py (two are B023, lines 364 and 366). verify.sh all would exit 2. D-066 did not cause it (no change under main/ or scripts/ since b118bfe).
2. H9, renderer/src/features/geometry/SceneViews.tsx and SliceFold.tsx: beside the 3D scene there is no temperature scale with units any more (it is in Details, under the slice), and the field-change key reads 'weaker / stronger' without the former percent range and (model) tag (the ring card in Details still has percent). D-066 lists neither and H9 was not amended.
3. H15: heavy.txt still lists the deleted ControlLoop.test.tsx; loopPolicy.ts changed since b118bfe in comments only.
4. renderer/src/features/geometry/guard/GuardPanel.test.tsx:142 is still named 'reads the live coil current' but asserts no current (the chip no longer shows one; recorded under task 01, G14).
5. Rows whose probe is the byte-identical rebuild (H2, H4, H5, H21, H22, H25 and the like) rest on today's pytest run for the physics: the rebuild shows determinism and freshness, and no separate physics probe was made this time.

Verdict: FAIL — main:lint reports 20 ruff errors, 17 of them in this task's owned files

## Run 24 — whole task at ff18221 (lint fixed, H9 amended; native Windows, no WSL)
Verifier run: 2026-12-24, commit ff18221

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, grid and abs(B) | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H2 | Eight field lines on the LCFS | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H3 | Four schematic diverters | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H4 | Reference model implements MODEL.md | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H5 | Golden checkpoints and regime checks | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H6 | Provenance, determinism, schema, manifest | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H7 | Artifact gate with a validator | types.test.ts, GeometryView.test.tsx (missing or invalid heat model), shell tests | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS |
| H8 | Port reads the artifact and reproduces goldens | heatfield/model.test.ts, run today | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS |
| H9 | 3D scene, colours, plates, field lines, colour bars with units; where the scale sits (amended D-066) | HeatScene.test.tsx, GeometryView.test.tsx | Edge: temperature surface, plates and field lines at this commit; labels and thermometers in deg C; slice scale in MK and the key wording rest on Run 23 (files unchanged) | PASS |
| H10 | Hover read-out panel | none for the panel | shell unchanged for these routes except App.test.tsx; rests on the Run 23 browser check, shell tests run again | PASS (retired: removed by D-064) |
| H11 | Cross-section panel | none for the panel | shell unchanged for these routes except App.test.tsx; rests on the Run 23 browser check, shell tests run again | PASS (retired: removed by D-064) |
| H12 | Diverter table | none for the panel | shell unchanged for these routes except App.test.tsx; rests on the Run 23 browser check, shell tests run again | PASS (retired: removed by D-064) |
| H13 | Playback; Pause and Restart only; runs by itself | playback.test.tsx, GeometryView.test.tsx H13, GuardPanel.test.tsx | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS |
| H14 | Moving field chart | none for the panel | shell unchanged for these routes except App.test.tsx; rests on the Run 23 browser check, shell tests run again | PASS (retired: removed by D-064) |
| H15 | Main-target control loop panel | loopPolicy.test.ts, loopHeadless.test.ts (model only) | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS (retired: panel removed by D-066, model stays tested) |
| H16 | Equation and parameter table | none for the panel | shell unchanged for these routes except App.test.tsx; rests on the Run 23 browser check, shell tests run again | PASS (retired: removed by D-064) |
| H17 | Radiative edge actuator (model; read-out retired) | test_H4 and test_H5 seeding tests, loopPolicy, scenarioRegime, loopHeadless, all run today | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS |
| H18 | Error field; three Rstd fixtures with Mismatch (control retired) | backend H4 and H5 tests, FixtureChecks D-051, model, types, flowArrows, loopPolicy | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS |
| H19 | Detachment closure; fixtures; drop in temperature not density (live marks retired) | backend H4 and H5 tests, model, types, FixtureChecks D-052, flowArrows | owned renderer files unchanged except SceneFrame.tsx and plasmaLayers.ts; rests on Run 23, tests run again (loopHeadless not rerun, sources unchanged) | PASS |
| H20 | Measured wetted area and its consequences | test_H20, model, scenarioRegime, loopHeadless, FixtureChecks | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H21 | Version-14 parameters sourced or labelled estimates | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H22 | Target coordinate and footprint power | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H23 | Toroidal current and strike line | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H24 | Coils off: no zone over rating | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H25 | Loop action and seeding backup | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H26 | Build stops only if the event cannot be computed | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H27 | Band corners reported | run today: test_heatfield.py, 58 passed | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H28 | Event fixtures claimed vs computed | test_H28, FixtureChecks D-057 | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |
| H29 | Limitations and prior fixtures stated | test_H29, EdgeTileEvent.test.tsx event notes | test_heatfield.py run again, 58 passed; heatfield Python has the same AST apart from its test, artifacts byte-identical; rests on the Run 23 probe | PASS |

### Real output
```
$ npx vitest run --testTimeout=60000 --maxWorkers=2: design apart, 37 files of geometry, guard, heatfield view and shell tests
 Test Files  37 passed (37)
      Tests  347 passed (347)   (includes heatfield/model.test.ts and flowArrows)
not rerun: loopHeadless, loopPolicy, scenarioRegime, tm5hLoopSim, heatedEdge (sources unchanged; passed in Run 23)
Edge: 741 loop off, 576 loop on, field chip with 480 A, Restart from a pause runs again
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
1. The lint gate that failed Run 23 is clean; the AST of artifact.py and model.py is unchanged and the artifact rebuild is byte-identical.
2. H9 is answered by the amendment in TASK.md and D-066.

Verdict: PASS

## Run 25 — whole task at d73974c (ring shading, camera; native Windows, no WSL)
Verifier run: 2026-12-25, commit d73974c

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| H1 | Surfaces, grid and abs(B) | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H2 | Eight field lines on the LCFS | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H3 | Four schematic diverters | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H4 | Reference model implements MODEL.md | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H5 | Golden checkpoints and regime checks | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H6 | Provenance, determinism, schema, manifest | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H7 | Artifact gate with a validator | types.test.ts, GeometryView.test.tsx, run today | sources unchanged by the diff | PASS |
| H8 | Port reads the artifact and reproduces goldens | heatfield/model.test.ts, not run here | sources unchanged by the diff; rests on the earlier recorded run | PASS (unchanged files plus the earlier run) |
| H9 | 3D scene, temperature and field colours, plates, field lines, colour bars with units | HeatScene.test.tsx, plasmaLayers.test.ts, GeometryView.test.tsx, run today | Edge: shaded ring keeps its hue, field-change map flat grey with its two colours, labels and plates seen at the new camera, key present | PASS |
| H10 | Hover read-out panel | none for the panel | Edge: #/heat opens the W7-X Model | PASS (retired: removed by D-064) |
| H11 | Cross-section panel | none for the panel | Edge: #/heat opens the W7-X Model | PASS (retired: removed by D-064) |
| H12 | Diverter table | none for the panel | Edge: #/heat opens the W7-X Model | PASS (retired: removed by D-064) |
| H13 | Playback; Pause and Restart only; runs by itself | playback.test.tsx, GeometryView.test.tsx, GuardPanel.test.tsx, run today | Edge under reduced motion: runs by itself, Pause freezes the labels, Resume continues | PASS |
| H14 | Moving field chart | none for the panel | Edge: #/heat opens the W7-X Model | PASS (retired: removed by D-064) |
| H15 | Main-target control loop panel | loopPolicy and loopHeadless tests, not run here | sources unchanged by the diff | PASS (retired: panel removed by D-066, model unchanged) |
| H16 | Equation and parameter table | none for the panel | Edge: #/heat opens the W7-X Model | PASS (retired: removed by D-064) |
| H17 | Radiative edge actuator | seeding tests in test_heatfield.py run today; loopPolicy, scenarioRegime, loopHeadless not run here | sources unchanged by the diff; slow files rest on the earlier recorded run | PASS |
| H18 | Error field; three Rstd fixtures with Mismatch | test_heatfield.py, FixtureChecks and types tests run today | sources unchanged by the diff; slow files rest on the earlier recorded run | PASS |
| H19 | Detachment closure and its fixtures | test_heatfield.py, FixtureChecks and types tests run today | sources unchanged by the diff; slow files rest on the earlier recorded run | PASS |
| H20 | Measured wetted area and its consequences | test_heatfield.py, FixtureChecks and components tests run today | sources unchanged by the diff; slow files rest on the earlier recorded run; mismatch flags still in Details | PASS |
| H21 | Version-14 parameters sourced or labelled estimates | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H22 | Target coordinate and footprint power | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H23 | Toroidal current and strike line | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H24 | Coils off: no zone over rating | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H25 | Loop action and seeding backup | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H26 | Build stops only if the event cannot be computed | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H27 | Band corners reported | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H28 | Event fixtures claimed vs computed | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |
| H29 | Limitations and prior fixtures stated | test_heatfield.py, run today | 58 passed today; backend, artifact and contract unchanged | PASS |

### Real output
```
$ cd main; pytest -q -p winsig tests/test_heatfield.py -> 58 passed
$ npx vitest run --testTimeout=60000 --maxWorkers=1 <geometry and heatfield files except the eight slow ones>
 Test Files  28 passed (28)
      Tests  230 passed (230)
mutations in a scratch copy, plasmaLayers.test.ts: shading removed, one channel only, field map shaded, normals removed -> all caught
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
1. Low: renderer/src/features/heatfield/HeatScene.test.tsx repeats the W7-X start orbit (W7_ORBITS and two more places) instead of reading ORBIT from renderer/src/features/geometry/PlasmaExplorer.tsx, so a later camera change would leave the label-overlap tests on the old view.
2. The ring shading is display only; see finding 1 of task 01 run 34 on brightness.

Verdict: PASS
