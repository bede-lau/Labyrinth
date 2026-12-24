# Verify: 03-forecast
Runs 1–2 (below) cover outcomes F1–F3 (`main/`). **Runs 3 and 4 cover the whole task, F1–F5; Run 4 is at the
end of this file and its verdict is the last line of the file.** Editorial note from Run 3: the text of Runs 1–2 is kept as
written, except that the title and the scope paragraph were reworded, because `scripts/check_docs.py:46` reads
their original wording as a partial verification. Nothing else in Runs 1–2 was changed.

Verifier run (Run 2): 2026-11-20, commit 4696675 + working tree. The forecast files are uncommitted:
`main/labyrinth_main/features/forecast/{model,artifact}.py`, `main/tests/test_forecast.py`,
`artifacts/forecast.json`, and the shared `main/labyrinth_main/features/transport/stats.py`. None of them changed
while the probes ran (byte-compared at the end). Every mutation ran on a copy under
`/tmp/claude-0/-home-user-Labyrinth/7ab7c93d-a99a-5137-bbf3-e77ff0f80ade/scratchpad/v03/repo`. The verifier
wrote only this file. `git status` changed during the run only in other agents' `renderer/src/features/{live-gx,spatial,transport}` files.

**Scope of Runs 1–2.** These runs cover outcomes F1–F3 (`main/`). Frontend outcomes F4–F5 were **outside
their scope**: files existed in `renderer/src/features/forecast/`, but another engineer was still building
them. **Task 03 stayed not-DONE until F4–F5 were verified as well, whatever the Run 2 verdict said.** They
are verified in Run 3 below.

## History
- **Run 1 (2026-11-19, 76b1908 → fcf812d): FAIL.**
  - (a) `verify.sh all` exited 2. The cause was `renderer/src/design` (typecheck, then 2 tests), not forecast.
  - (b) A reproduction hunt over 4,765 definitions refuted the F3/D-008 premise ("no tested definition
    reproduces both"). A time-weighted sample-and-hold mean gives 0.044418 / 0.042332 → 0.0444 / 0.0423, but
    stella 300–400 = 2.5569 → "2.56" ≠ PRD 2.55.
  - (c) There was a small look-ahead: the forecaster's window mean interpolated Q at b using the first sample after b.
- **Fix round:** D-016 added and TASK.md F3 reworded. The fixture note was rewritten. Forecasts now use
  `window_mean(..., right_edge="hold")`. `METHOD` states that the persistence forecast can differ from the
  previous revealed observation by about 1e-4. A test documents the sample-and-hold result.
- **Run 2 (this run): PASS.** Every Run 1 finding is resolved. Details below.

## Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps over [1500,1550) … [1850,1900), stella bean, initialised on [1450,1500) | `test_F1_eight_50_unit_steps_…`: checks the exact window list, the init window, the trace id, provenance coverage 1450–1900 and the partition of the integrals | Own h5py read (1441 raw → 1433 after dropping 8 duplicate (t,Q) pairs). The artifact has 8 windows at the right edges and init [1450,1500] | PASS |
| F2 | Persistence (previous completed window) and frozen (init mean) forecasts, with per-step absolute errors, MAE and an exact `method` | `test_F2_…`: recomputes each step (observed = interpolated edges, forecasts = held right edge), pins MAE 0.043968 / 0.041794 (±5e-7), checks `method` phrases including "last sample <= b", checks that changing the first sample after a window leaves that window's forecast alone, and that a constant signal gives MAE 0 | Own implementation gives MAE **0.04396792 / 0.04179437**, the same as the artifact (largest per-step difference 4.9e-7, from 7-significant-figure storage). Causality on the real trace: randomly scrambling **all** samples t > b (±100σ) leaves every forecast for steps ≤ k bit-identical, for all 8 window ends, while the observed mean of step k does change. The forecast differs from the previous revealed observation by at most 1.331e-4, matching METHOD's "about 1e-4". Mutations: observed shift → fail; edge back to interpolate → fail; persistence = previous observation → fail; persistence = current window → fail | PASS |
| F3 | Claimed 0.0444 / 0.0423 vs computed (D-013) ≈0.0440 / 0.0418, expected mismatch shown; note states that sample-and-hold reproduces both but breaks 2.55 (D-016) | `test_F3_prd_mae_fixtures_reported_as_mismatch` (claimed values, `matches is False` ×2, outcome `failed`, note contents and values); `test_F3_sample_and_hold_reproduces_…` (0.044418 / 0.042332, round-trip to the PRD values, stella 300–400 → 2.56, only that fixture misses) | Artifact: `matches:false` ×2, `verification.outcome: "failed"`. The note says the sample-and-hold mean "reproduces BOTH PRD scores (persistence 0.044418 → 0.0444, frozen 0.042332 → 0.0423) but gives stella 300–400 = 2.5569 (prints 2.56, PRD 2.55)". It also lists the half-open, sample-span and look-ahead alternates. My own sample-and-hold implementation gives 0.044418 / 0.042332 and stella 300–400 = 2.5569, which agrees. Mutations: claimed set to computed → fail; the 2.55 miss removed from the note → fail | PASS |
| gate | `bash scripts/verify.sh all` exits 0 | — | First run exit 2: 1 test in `renderer/src/features/spatial/SpatialView.test.tsx`, a concurrent spatial frontend edit, not forecast. Re-run: **exit 0**, all 11 stages pass | PASS |
| boundary | `scripts/check_boundaries.py` | — | `boundary: OK (139 files scanned)` | PASS |

## Real output
```
$ python3 -m pytest -v -p no:cacheprovider main/tests/test_forecast.py
main/tests/test_forecast.py::test_F1_eight_50_unit_steps_from_1500_to_1900_initialised_on_1450_1500 PASSED [ 25%]
main/tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae PASSED [ 50%]
main/tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch PASSED [ 75%]
main/tests/test_forecast.py::test_F3_sample_and_hold_reproduces_prd_mae_but_not_stella_300_400 PASSED [100%]
============================== 4 passed in 0.08s ===============================

$ bash scripts/verify.sh all        # first attempt
 FAIL  src/features/spatial/SpatialView.test.tsx > S5 ring of 6 toroidal planes coloured by rank, exchange arrows both ways, CPU field-solve node, "Dommaschk geometry — not W7-X"
      Tests  1 failed | 575 passed (576)
  FAIL  renderer:tests (8s)          (all other 10 stages PASS)
verify.sh: FAILED — fix the stages above and re-run. Exiting 2.
EXIT=2

$ bash scripts/verify.sh all        # re-run, HEAD 4696675
105 passed in 27.86s
      Tests  576 passed (576)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (0s)
  PASS  docs:handoff (0s)
  PASS  scripts:tests (1s)
  PASS  main:lint (0s)
  PASS  main:tests (29s)
  PASS  artifacts:schema (0s)
  PASS  artifacts:fresh (0s)
  PASS  renderer:typecheck (4s)
  PASS  renderer:tests (7s)
  PASS  renderer:build (2s)
verify.sh: all stages passed.
EXIT=0

$ python3 scripts/check_boundaries.py
boundary: OK (139 files scanned)

$ python3 probe2.py      # own h5py read, own dedupe, own integrals
raw 1441 dedup 1433
one-sided: init(hold) 2.2296875  MAE pers 0.04396792 frozen 0.04179437
max |forecast_k - observed_{k-1}| = 1.331e-04  |init hold - init interp| = 1.150e-04
artifact mae {'frozen': 0.04179437, 'persistence': 0.04396792}
max|obs-art| 4.643460500552976e-07 max|pers-art| 4.887642091055966e-07 max|frozen-art| 4.6477261728128383e-07
mae-persistence 0.0444 0.04396792 matches False
mae-frozen 0.0423 0.04179437 matches False
outcome failed
NOTE: Computed with the stated method and the time-weighted edge-interpolated window mean (D-013), forecasts held at the right edge (no look-ahead); not tuned to the PRD (D-008); the MAE fixtures do not match. A time-weighted sample-and-hold (zero-order hold, edge-clipped) window mean reproduces BOTH PRD scores (persistence 0.044418 → 0.0444, frozen 0.042332 → 0.0423) but gives stella 300–400 = 2.5569 (prints 2.56, PRD 2.55) for the transport fixtures, so no single tested definition reproduces all six PRD numbers. D-013 is kept for every window mean. Other definitions (persistence / frozen MAE): sample mean, half-open windows a<=t<b: 0.044667 / 0.041857; sample-span trapezoid (samples a<=t<=b, divided by t_last-t_first): 0.044037 / 0.041556; edge-interpolated for forecasts too (one-sample look-ahead): 0.043998 / 0.041794. Removing the look-ahead changes the MAE from 0.043998 / 0.041794 to 0.043968 / 0.041794.
same note both: True
ZOH (own impl): pers 0.044418 frozen 0.042332; stella 300-400 2.5569
perturb Q at t=1500.3 (+100): forecasts for steps 0..0 unchanged: True; observed step 0 changes: True
perturb Q at t=1550.9 (+100): forecasts for steps 0..1 unchanged: True; observed step 1 changes: True
...
perturb Q at t=1850.4 (+100): forecasts for steps 0..7 unchanged: True; observed step 7 changes: True

$ python3 probe3.py      # scramble ALL samples after each window end
all samples t>1500 scrambled: forecasts for steps 0..0 bit-identical: True
all samples t>1550 scrambled: forecasts for steps 0..1 bit-identical: True
...
all samples t>1850 scrambled: forecasts for steps 0..7 bit-identical: True
ALL CAUSAL: True

# Mutations (copy only; each reverted; baseline and restored both "4 passed")
=== M1 observed mean of [1650,1700] +0.01
FAILED tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae
FAILED tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch
FAILED tests/test_forecast.py::test_F3_sample_and_hold_reproduces_prd_mae_but_not_stella_300_400
3 failed, 1 passed in 0.12s
=== M2 forecaster edge back to interpolate (look-ahead)
FAILED tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae
1 failed, 3 passed in 0.13s
=== M3 persistence = previous revealed observation (interpolated)
FAILED tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae
1 failed, 3 passed in 0.15s
=== M4 persistence = current window (gross look-ahead)
FAILED tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae
1 failed, 3 passed in 0.19s
=== M5 claimed set to computed (hide mismatch)
FAILED tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch
1 failed, 3 passed in 0.11s
=== M6 note drops the 2.55 break
FAILED tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch
1 failed, 3 passed in 0.12s
=== restored
4 passed in 0.11s
```
For Run 1's reproduction-hunt tables (4,765 definitions) and its two-implementation sample-and-hold check, see
the History section and D-016. The scripts are `hunt.py` and `zoh.py` in the scratch folder above.

## Findings
1. **Resolved (Run 1 b).** D-016, TASK.md F3 and the fixture note now state the sample-and-hold result, with
   values, and its 2.55 miss. The computed values stay `matches:false` and the outcome stays `failed`, so
   nothing is hidden or tuned. The product-owner question (switch the forecast alone to sample-and-hold?)
   stays open in D-016.
2. **Resolved (Run 1 c).** Forecasts use only samples ≤ b. This is shown on the real trace by scrambling all
   later samples, and the test (`main/tests/test_forecast.py`, F2 causality block) catches the look-ahead
   coming back (M2).
3. **Info: frozen MAE did not change when the init edge became held.** It is 0.04179437 both ways, even
   though the init mean moved by 1.15e-4. This is a coincidence of the data, not a bug: 4 of the 8 observed
   means lie above the init mean and 4 below, so a small shift of the init mean cancels in the MAE.
4. **Info: test independence.** F1 and F2 recompute expected values with the shared `window_mean`. The pinned
   anchors (0.043968 / 0.041794 at ±5e-7) and this verifier's own implementation cover a shared bug.
   Mutations M1–M6 all fail, so the tests are not tautological.
5. **Info: the gate went red once** because of `renderer/src/features/spatial/SpatialView.test.tsx`, which
   another agent was editing at the time. It was green on the re-run. No forecast file was involved.

Verdict: PASS

(The line above is the Run 2 verdict and covers F1–F3. The verdict for the whole task is the last line of this file.)

## Run 3 — whole task (2026-11-20, commit 2b1607e)
Verifier run: 2026-11-20, commit 2b1607e. `git status --porcelain` was empty at the start, so the tree under
test equals the commit. By the end other agents had modified `main/labyrinth_main/features/live_gx/*`,
`main/labyrinth_main/server/__main__.py`, `scripts/*`, `status.md` and other tasks' VERIFY.md files. No file
of task 03 changed: the sha256 of every task file is the same at the start, at the end, and in the probe copy.

Where each thing ran:
- **Shared tree** `/mnt/d/Labyrinth` (read-only use): the task's own tests, `verify.sh renderer`,
  `check_boundaries.py`, the backend probe, read-only git.
- **Isolated copy** `/home/qqbot/.cache/labyrinth-probes/v0304` (from `scripts/probe-copy.sh v0304`, taken at
  the start): `verify.sh all`, every mutation, and the verifier's own probe tests. Deleted at the end.
- **Built app** at `http://127.0.0.1:4173` (vite preview of `renderer/dist`): headless Edge screenshots at
  1440 px and 800 px, and a keyboard run in a real browser.

The verifier wrote only this file and `tasks/04-budget/VERIFY.md`.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps over [1500,1550) … [1850,1900), stella bean, initialised on [1450,1500) | `test_F1_eight_50_unit_steps_…` (re-run, passed) | Own h5py read of the pinned h5: 1433 samples after dropping duplicate (t,Q) pairs, strictly increasing. The artifact has 8 windows [1500,1550] … [1850,1900] and init [1450,1500]. `git log` on `main/labyrinth_main/features/forecast`, `main/tests/test_forecast.py`, `artifacts/forecast.json` and `transport/stats.py`: last change is 80888d4, the commit that recorded the tree Run 2 verified; `git diff 80888d4 HEAD` on those paths is empty; `artifacts:fresh` rebuilds byte-identically | PASS |
| F2 | Persistence and frozen forecasts, per-step absolute errors, MAE, exact `method` | `test_F2_…` (re-run, passed) | Own integrals, no project import: MAE **0.04396792 / 0.04179437**, equal to the artifact; largest difference to any artifact step value 4.89e-7 (7-significant-figure storage). Mean of the artifact's own `absErr*` columns gives the same two numbers. Mutations BE-F1 (persistence = previous revealed observation) and BE-F2 (observed + 0.01) both go red | PASS |
| F3 | Claimed 0.0444 / 0.0423 vs computed ≈ 0.0440 / 0.0418, expected mismatch shown; D-016 note | `test_F3_prd_mae_fixtures_reported_as_mismatch`, `test_F3_sample_and_hold_…` (re-run, passed) | Artifact: claimed 0.0444 / 0.0423, computed 0.04396792 / 0.04179437, `matches:false` ×2, verification `failed`. My own values print 0.0440 / 0.0418 at 4 decimals, not the PRD's. The note carries the sample-and-hold statement (0.044418 → 0.0444, 0.042332 → 0.0423, stella 300–400 = 2.5569, prints 2.56, PRD 2.55) | PASS |
| F4 | Step-through replay Predict → Reveal → Update, keyboard operable, with a reset; observed values hidden until revealed | `renderer/src/features/forecast/ForecastView.test.tsx` › "F4 step-through Predict → Reveal → Update is keyboard operable, hides observed until revealed, and resets". It renders the real component with the real artifact through a stubbed `fetch` and drives it with `userEvent` Tab / Enter / Space. Not tautological, nothing under test is mocked. Passed alone | Verifier's walk of the real component through all 25 states (8 windows × ready / predicted / revealed, plus done): every table cell equals the verifier's own visibility rule, and no unrevealed observed value or absolute error occurs anywhere in the page text or in any attribute. An observation appears only in the state after its window's two forecasts were shown. Reset after 1, 2, 3, 10, 11 and 24 activations hides everything again and disables Reset. Past the end: the button is disabled, three more activations leave the DOM unchanged, and `advance` is a no-op at index 8. A one-step artifact (first step = last step) works. Built app in a real browser: Enter then Space on the focused button go Predict → Reveal → Update label, and the row reads `2.230, 2.230, hidden` before Reveal. Mutations: FM1, FM3, FM4, FM5, FM12, FM14 red; **FM2, FM2b, FM15 stay green** | PASS. The implementation is correct; the test has a hole (finding 1) |
| F5 | Running MAE for both forecasters, plus final claimed vs computed scores with mismatch flag | same file › "F5 running MAE for both forecasters and final computed vs claimed scores with mismatch flag". Passed alone | Running MAE compared with the verifier's own mean of the scored windows' errors in all 24 states before completion ("Not scored yet" before the first Update); the test pins the final 0.0440 / 0.0418. Final panel as rendered: "Mismatch. Claimed 0.0444 Q gB,i, computed 0.0440 Q gB,i, difference minus 0.0004" and "Mismatch. Claimed 0.0423 Q gB,i, computed 0.0418 Q gB,i, difference minus 0.0005". Header badge "Derived, Failed". D-016 callout shows 0.044418 → 0.0444, 0.042332 → 0.0423 and 2.5569 / 2.56 vs 2.55. Eight mutated artifacts: the rendering follows the data, and a `matches:true` flag over differing printed values is still shown as Mismatch and flagged. Screenshots at 1440 px and 800 px agree. Mutations FM6, FM7, FM8, FM9, FM10, FM16 red; **FM11, FM11b, FM13 stay green** | PASS (findings 2, 3) |
| wording | The UI never says the forecast literally equals the previous observed value (interface.md §2 item 6) | none | Grep of `renderer/src` and a scan of the rendered text and attributes: no such wording. The only sentence is `ForecastView.tsx:256-259` ("… so it can differ from that window's revealed observed mean in the last digits"), and the artifact's `method` ("it is not literally 'the previous observed value'") is shown under "Method (from the artifact)". In the artifact the persistence forecast of step k and the observation of step k−1 differ by up to 1.34e-4; at the 3 printed decimals all 7 pairs print the same digits | PASS (no test, finding 3) |
| later milestone | The PRD's "simulated magnetic corrections" are not presented as implemented | none | "magnetic", "coil", "divertor" and "later milestone" occur nowhere in `renderer/src` or in the rendered page. The sentence exists only in `PRD.md:18` | PASS |
| provenance | Provenance kind, units and verification outcome shown next to the numbers | none in this folder (FM11 / FM11b green) | Rendered: pills "Replay · $0", "Derived", "Failed" in the replay panel header; every Stat carries `Q gB,i` and its window `t 1500–1550 a/v th,i`; fixtures carry the unit on the computed value. FM16 (units dropped) goes red | PASS (finding 2) |
| gate | `verify.sh` exits 0 | — | `verify.sh all` in the copy: first attempt exit 2, because vitest could not start 14 of 19 worker processes while the machine's load average was 27.9; no assertion failed, and the forecast and budget files were among the 5 that ran and passed. Re-run: **exit 0**, 11 stages PASS, 582 renderer tests, 105 backend tests. `verify.sh renderer` on the shared tree: **exit 0**, 19 files, 582 tests | PASS |
| boundary | `scripts/check_boundaries.py` | — | `boundary: OK (142 files scanned)` | PASS |

### Real output
```
$ wsl.exe -e bash scripts/dev.sh python3 --version
Python 3.12.3

# read-only git, shared tree (scratch script gitinfo.sh)
$ git rev-parse --short HEAD
2b1607e
$ git log --oneline -- main/labyrinth_main/features/forecast main/tests/test_forecast.py artifacts/forecast.json
80888d4 Backend data features: geometry, transport, forecast, budget, spatial (verified)
ecf14d5 Scaffold Labyrinth: process boundary, exit-2 verify loop, contracts, agents
$ git log --oneline -- main/labyrinth_main/features/transport/stats.py
80888d4 Backend data features: geometry, transport, forecast, budget, spatial (verified)
$ git log --oneline -- renderer/src/features/forecast
407827f Frontend WIP: app shell and six feature views (UNVERIFIED, incomplete)
ecf14d5 Scaffold Labyrinth: process boundary, exit-2 verify loop, contracts, agents
$ git diff --stat 80888d4 HEAD -- main/labyrinth_main/features/forecast main/labyrinth_main/features/budget main/tests/test_forecast.py main/tests/test_budget.py artifacts/forecast.json artifacts/budget.json main/labyrinth_main/features/transport/stats.py
(no output)
$ git status --porcelain      (at the start)
(no output)

$ wsl.exe -e bash scripts/dev.sh python3 -m pytest -v -p no:cacheprovider main/tests/test_forecast.py main/tests/test_budget.py      (shared tree)
main/tests/test_forecast.py::test_F1_eight_50_unit_steps_from_1500_to_1900_initialised_on_1450_1500 PASSED [ 11%]
main/tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae PASSED [ 22%]
main/tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch PASSED [ 33%]
main/tests/test_forecast.py::test_F3_sample_and_hold_reproduces_prd_mae_but_not_stella_300_400 PASSED [ 44%]
main/tests/test_budget.py::test_B1_live_demo_ledger_recomputed_with_half_up_cents PASSED [ 55%]
main/tests/test_budget.py::test_B2_published_stella_cpu_hours PASSED     [ 66%]
main/tests/test_budget.py::test_B3_full_grid_days_and_dollars_inside_prd_ranges PASSED [ 77%]
main/tests/test_budget.py::test_B4_gx_benchmark_is_prd_reported_context_only PASSED [ 88%]
main/tests/test_budget.py::test_B5_pricing_constants_exported_for_budget_guard PASSED [100%]
============================== 9 passed in 0.60s ===============================
EXIT=0

$ wsl.exe -e bash scripts/dev.sh npm --prefix renderer run -s test -- src/features/forecast src/features/budget --reporter=verbose      (shared tree; colour codes removed)
 ✓ src/features/budget/BudgetView.test.tsx > B6 ledger bar to the $40 ceiling: posted, planned, remaining; live guard estimate distinguished from PRD GPU-only 458ms
 ✓ src/features/budget/BudgetView.test.tsx > B7 scenario cards show headline, derivation and interpretation; PRD-reported vs derived; ranges never midpoints 129ms
 ✓ src/features/forecast/ForecastView.test.tsx > F4 step-through Predict → Reveal → Update is keyboard operable, hides observed until revealed, and resets 301ms
 ✓ src/features/forecast/ForecastView.test.tsx > F5 running MAE for both forecasters and final computed vs claimed scores with mismatch flag 300ms
 Test Files  2 passed (2)
      Tests  4 passed (4)
EXIT=0

$ wsl.exe -e bash scripts/dev.sh python3 <scratch>/probe_backend.py      (own h5py read, own integrals, no labyrinth_main import)
=== 03 forecast: from the artifact's own steps
n steps 8 windows [1500.0, 1550.0] ... [1850.0, 1900.0] init [1450.0, 1500.0]
MAE persistence from |obs-pers| : 0.04396788   from absErrPersistence: 0.04396792   artifact mae: 0.04396792
MAE frozen      from |obs-frozen|: 0.04179450   from absErrFrozen:      0.04179437   artifact mae: 0.04179437
max |absErr - |obs-forecast||: pers 4.60e-07 frozen 9.20e-07
printed 4dp: persistence 0.0440 (PRD 0.0444)  frozen 0.0418 (PRD 0.0423)
frozen constant across steps: True | step0 persistence == frozen: True
|persistence_k - observed_{k-1}| per step: ['7.00e-06', '3.10e-05', '7.00e-05', '0.00e+00', '1.12e-04', '4.00e-06', '1.34e-04'] max 1.340e-04
same at 3 dp? [True, True, True, True, True, True, True]
 fixture mae-persistence claimed 0.0444 computed 0.04396792 matches False dp 4
 fixture mae-frozen claimed 0.0423 computed 0.04179437 matches False dp 4
 verification: failed | kind: derived | units: Q_i/Q_gB,i vs t v_th,i/a
=== 03 forecast: own recomputation from the raw h5 (own dedupe, own integrals)
samples after dropping duplicate (t,Q): 1433 strictly increasing: True
own MAE persistence 0.04396792  frozen 0.04179437   | max abs diff vs artifact steps 4.89e-07
own printed 4dp: 0.0440 / 0.0418  -> equals PRD 0.0444/0.0423? False / False

$ python3 <scratch>/mutate_backend.py      (copy only; __pycache__ cleared and PYTHONDONTWRITEBYTECODE=1 for every run)
### control: (0, '4 passed in 0.11s') (0, '5 passed in 0.03s')
### BE-F1 persistence = previous revealed observation (interpolated edge) -> exit=1 RED (killed)
    FAILED main/tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae
    1 failed, 3 passed in 0.12s
### BE-F2 observed means shifted by +0.01 -> exit=1 RED (killed)
    FAILED main/tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae
    FAILED main/tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch
    FAILED main/tests/test_forecast.py::test_F3_sample_and_hold_reproduces_prd_mae_but_not_stella_300_400
    3 failed, 1 passed in 0.13s
restore check main/labyrinth_main/features/forecast/model.py: copy 52db915aaee6 shared 52db915aaee6 same=True
### control after restore: (0, '4 passed in 0.11s') (0, '5 passed in 0.04s')

# Verifier's probe test (copied into the copy as renderer/src/features/forecast/zz_probe.test.tsx, run, removed)
$ npm --prefix renderer run -s test -- src/features/forecast/zz_probe.test.tsx src/features/budget/zz_probe.test.tsx --reporter=verbose
PROBE-F4 states checked: 25 | button labels: ["Predict 1500–1550","Reveal observed 1500–1550","Update forecasts → 1550–1600","Predict 1550–1600", ... ,"Predict 1850–1900","Reveal observed 1850–1900","Update forecasts (score last window)"]
PROBE-F4 past-the-end: DOM unchanged after 3 extra activations: true
PROBE-F4 state machine: 0r:predict 0p:reveal 0r:update 1r:predict 1p:reveal 1r:update 2r:predict 2p:reveal 2r:update 3r:predict 3p:reveal 3r:update 4r:predict 4p:reveal 4r:update 5r:predict 5p:reveal 5r:update 6r:predict 6p:reveal 6r:update 7r:predict 7p:reveal 7r:update 8r:done 8r:done 8r:done 8r:done 8r:done
 ✓ src/features/forecast/zz_probe.test.tsx > PROBE-F4 no peeking in any of the 25 states; first step, last step, past the end 584ms
PROBE-F4 reset after 1,2,3,10,11,24 activations: all values hidden again, Reset disabled
 ✓ src/features/forecast/zz_probe.test.tsx > PROBE-F4 reset from every phase hides everything again 620ms
PROBE-F5 fixture group: stella MAE, persistence forecast: Mismatch. Claimed 0.0444 Q gB,i, computed 0.0440 Q gB,i, difference minus 0.0004
PROBE-F5 fixture group: stella MAE, frozen forecast: Mismatch. Claimed 0.0423 Q gB,i, computed 0.0418 Q gB,i, difference minus 0.0005
PROBE-F5 fixture outcome attr: mismatch | claimed 0.0444 | computed 0.0440QgB,i
PROBE-F5 fixture outcome attr: mismatch | claimed 0.0423 | computed 0.0418QgB,i
PROBE-F5 callout: Warning: The PRD scores reproduce only under a different window-mean definitionA time-weighted sample-and-hold window mean gives persistence 0.044418 → 0.0444 and frozen 0.042332 → 0.0423, matching the PRD, but it breaks the archive fixture (stella 300–400 = 2.5569, prints 2.56 vs PRD 2.55). Labyrinth keeps one edge-interpolated definition everywhere (D-013, D-016), so these scores are shown as mismatches rather than tuned to the claim.
PROBE-F5 provenance badge name: Provenance of forecast replay: Derived, Failed | visible text: DerivedFailed
PROBE-F5 note under table: Means in QgB,i. Persistence forecasts the mean of the previous completed window, computed without look-ahead (its right edge is held at the last sample inside the window), so it can differ from that window's revealed observed mean in the last digits. Frozen keeps the 1450–1500 initialisation mean for every window.
PROBE-F5 banned pattern /forecast\s*(=|equals|is)\s*(the\s*)?previous(ly)?\s*(revealed\s*)?observ/i present: false
PROBE-F5 banned pattern /same as the previous(ly)? (revealed )?observ/i present: false
PROBE-F5 banned pattern /identical to the previous/i present: false
PROBE-F5 banned pattern /magnetic/i present: false
PROBE-F5 banned pattern /coil/i present: false
PROBE-F5 banned pattern /divertor/i present: false
PROBE-F5 banned pattern /later milestone/i present: false
PROBE-F5 0.0444 shown: true | 0.0440 shown: true | 0.0423 shown: true | 0.0418 shown: true
PROBE-F5 units on stats (first panel text has Q gB,i): true
PROBE-F5 [matches:true but computed still 0.04396792] -> ["stella MAE, persistence forecast: Mismatch. Claimed 0.0444 Q gB,i, computed 0.0440 Q gB,i, difference minus 0.0004. The match flag disagrees with the printed values.", ...] | badge: Provenance of forecast replay: Derived, Failed
PROBE-F5 [computed 0.04441 and matches:true] -> ["stella MAE, persistence forecast: Match. Claimed 0.0444 Q gB,i, computed 0.0444 Q gB,i, difference 0.0000", ...]
PROBE-F5 [computed 0.04441 and matches:false] -> ["stella MAE, persistence forecast: Mismatch. Claimed 0.0444 Q gB,i, computed 0.0444 Q gB,i, difference 0.0000. The match flag disagrees with the printed values.", ...]
PROBE-F5 [computed null, matches null] -> ["stella MAE, persistence forecast: Not recomputable. Claimed 0.0444 Q gB,i, computed value not available", ...]
PROBE-F5 [computed 0.05 matches false] -> [..., "stella MAE, frozen forecast: Mismatch. Claimed 0.0423 Q gB,i, computed 0.0500 Q gB,i, difference +0.0077"]
PROBE-F5 [verification passed] -> [...] | badge: Provenance of forecast replay: Derived, Verified
PROBE-F5 [note without sample-and-hold numbers] -> [...] | callout: Warning: The PRD scores reproduce only under a different window-mean definitionNo single tested window-mean definition reproduces every PRD number; one definition is kept everywhere (D-013, D-016).
PROBE-F5 [step 0 observed 9.999, errors 7.7777/6.6666] -> [...] | before reveal 9.999 present: false | after predict 9.999 present: false 7.7777 present: false | after reveal row0: ["2.230","2.230","9.999","7.7777","6.6666"] | running: Running MAE · persistence7.7777QgB,iafter 1 of 8 windowsRunning MAE · frozen6.6666QgB,iafter 1 of 8 windows
 Test Files  2 passed (2)
      Tests  9 passed (9)

# second probe file, schema-valid edge artifacts (copy only)
PROBE2-F4 one step labels: ["Predict 1500–1550","Reveal observed 1500–1550","Update forecasts (score last window)","Replay complete [disabled]","Replay complete [disabled]"] | announce: Replay complete. All 1 windows scored.
PROBE2-F4 zero steps -> thrown: "" | console.error count: 0 | first: "" | body text length: 0
TypeError: Cannot read properties of undefined (reading 'window')
 ❯ ForecastBody src/features/forecast/ForecastView.tsx:112:112

# Built app, real browser (Browser pane, http://127.0.0.1:4173/#/forecast, 1440 px), focus on the primary button
[key Return] {"announce":"Window 1 of 8, t 1500–1550: persistence forecast 2.230, frozen forecast 2.230; observed hidden.","btn":"Reveal observed 1500–1550","current":"Persistence forecast\n2.230\nQgB,i\nt 1500–1550 a/vth,i\nFrozen forecast\n2.230\nQgB,i\nt 1500–1550 a/vth,i\nObserved (archive)\nHidden until revealed","row0":["2.230","2.230","hidden","—","—"],"row1":["—","—","—","—","—"]}
[key space]  {"announce":"Window 1 of 8, t 1500–1550: observed 2.216; absolute errors 0.0140 persistence, 0.0140 frozen.","btn":"Update forecasts → 1550–1600","mae":"Running MAE · persistence\nNot scored yet (first Update)\nRunning MAE · frozen\nNot scored yet (first Update)","row0":["2.230","2.230","2.216","0.0140","0.0140"],"row1":["—","—","—","—","—"]}

# Mutations of the implementation (copy only). Each: apply, run ForecastView.test.tsx alone, restore.
$ python3 <scratch>/mutate.py forecast
### control (unmutated copy) renderer/src/features/forecast/ForecastView.test.tsx
exit=0
    ✓ src/features/forecast/ForecastView.test.tsx > F4 step-through Predict → Reveal → Update is keyboard operable, hides observed until revealed, and resets 245ms
    ✓ src/features/forecast/ForecastView.test.tsx > F5 running MAE for both forecasters and final computed vs claimed scores with mismatch flag 267ms
### FM1 observed visible already in the predicted phase (peek) [renderer/src/features/forecast/model.ts:66] -> exit=1 RED (killed)
    × F4 …   TestingLibraryElementError: Unable to find an element with the text: hidden.
### FM2 future windows show observed + errors [renderer/src/features/forecast/model.ts:65] -> exit=0 GREEN (SURVIVED)
### FM2b future windows show their forecasts (persistence k+1 ~ observed k) [renderer/src/features/forecast/model.ts:65] -> exit=0 GREEN (SURVIVED)
### FM3 Predict skips straight to revealed [renderer/src/features/forecast/model.ts:45] -> exit=1 RED (killed)
### FM4 advance can step past the end [renderer/src/features/forecast/model.ts:44] -> exit=1 RED (killed)
    AssertionError: expected { index: 8, phase: 'predicted' } to be { index: 8, phase: 'ready' } // Object.is equality
### FM5 Reset is a no-op [renderer/src/features/forecast/ForecastView.tsx:151] -> exit=1 RED (killed)
### FM6 running MAE includes the current, unscored window [renderer/src/features/forecast/model.ts:71] -> exit=1 RED (killed)
    × F5 …   Unable to find an accessible element with the role "group" and name `/^Running MAE · persistence: not scored yet/`
### FM7 running MAE persistence/frozen swapped [renderer/src/features/forecast/model.ts:74] -> exit=1 RED (killed)
### FM8 persistence fixture forced into agreement with the PRD [renderer/src/features/forecast/ForecastView.tsx:270] -> exit=1 RED (killed)
    × F5 …   Unable to find an accessible element with the role "group" and name `/^stella MAE, persistence forecast: Mismatch\. Claimed 0\.0444.*computed 0\.0440/`
### FM9 frozen fixture not rendered [renderer/src/features/forecast/ForecastView.tsx:271] -> exit=1 RED (killed)
### FM10 D-016 sample-and-hold numbers dropped from the callout [renderer/src/features/forecast/ForecastView.tsx:81] -> exit=1 RED (killed)
### FM11 provenance badge (kind + verification outcome) removed [renderer/src/features/forecast/ForecastView.tsx:116] -> exit=0 GREEN (SURVIVED)
### FM11b verification outcome shown as passed [renderer/src/features/forecast/ForecastView.tsx:116] -> exit=0 GREEN (SURVIVED)
### FM12 primary control removed from the tab order [renderer/src/features/forecast/ForecastView.tsx:141] -> exit=1 RED (killed)
    × F4 …   TestTimeoutError: Test timed out in 5000ms.
### FM13 copy says forecast = previous observed value [renderer/src/features/forecast/ForecastView.tsx:256] -> exit=0 GREEN (SURVIVED)
### FM14 current-window block shows observed as soon as forecasts are shown [renderer/src/features/forecast/ForecastView.tsx:191] -> exit=1 RED (killed)
### FM15 live region speaks the observed value in the predicted phase [renderer/src/features/forecast/ForecastView.tsx:102] -> exit=0 GREEN (SURVIVED)
### FM16 units dropped from the table note and MAE stats [renderer/src/features/forecast/ForecastView.tsx:30] -> exit=1 RED (killed)
### restore check (copy vs shared tree)
    renderer/src/features/forecast/ForecastView.tsx: copy 42fea3938156 shared 42fea3938156 same=True
    renderer/src/features/forecast/model.ts: copy 4785b5da0a49 shared 4785b5da0a49 same=True
### control after restore: exit=0
(12 of 18 red, 6 green: FM2, FM2b, FM11, FM11b, FM13, FM15. Lines marked "× F4 …" / "× F5 …" are shortened; the mutation lines are verbatim.)

# Gates
$ cd /home/qqbot/.cache/labyrinth-probes/v0304 && bash scripts/verify.sh all      (copy, first attempt, load average 27.88)
Error: [vitest-pool]: Failed to start forks worker for test files /home/qqbot/.cache/labyrinth-probes/v0304/renderer/src/features/live-gx/LiveView.test.tsx.
Caused by: Error: [vitest-pool-runner]: Timeout waiting for worker to respond
   (the same for App, components, SpatialView, GeometryView, contracts, ArtifactGate, lib, noHardcodedColors, contrast, palette, themes, color, designDoc)
 ✓ src/features/budget/BudgetView.test.tsx (2 tests) 476ms
 ✓ src/features/forecast/ForecastView.test.tsx (2 tests) 645ms
 Test Files  5 passed (5)
      Tests  15 passed (15)
  PASS  main:tests (27s)
  PASS  artifacts:fresh (0s)
  PASS  renderer:typecheck (12s)
  FAIL  renderer:tests (135s)
  PASS  renderer:build (7s)
verify.sh: FAILED — fix the stages above and re-run. Exiting 2.
EXIT=2

$ cd /home/qqbot/.cache/labyrinth-probes/v0304 && bash scripts/verify.sh all      (copy, re-run, files identical)
boundary: OK (142 files scanned)
docs: OK (10 task folders)
19 passed in 0.94s
All checks passed!
105 passed in 26.69s
artifacts: schema-valid
artifacts: fresh (byte-identical rebuild)
 Test Files  19 passed (19)
      Tests  582 passed (582)
━━━ verify.sh summary (scope: all)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (1s)
  PASS  docs:handoff (0s)
  PASS  scripts:tests (1s)
  PASS  main:lint (0s)
  PASS  main:tests (27s)
  PASS  artifacts:schema (0s)
  PASS  artifacts:fresh (0s)
  PASS  renderer:typecheck (25s)
  PASS  renderer:tests (208s)
  PASS  renderer:build (3s)
verify.sh: all stages passed.
EXIT=0

$ cd /mnt/d/Labyrinth && bash scripts/verify.sh renderer      (shared tree, HEAD=2b1607e)
boundary: OK (142 files scanned)
 Test Files  19 passed (19)
      Tests  582 passed (582)
━━━ verify.sh summary (scope: renderer)
  PASS  boundary:self-test (0s)
  PASS  boundary:scan (23s)
  PASS  renderer:typecheck (12s)
  PASS  renderer:tests (145s)
  PASS  renderer:build (4s)
verify.sh: all stages passed.
EXIT=0

$ wsl.exe -e bash scripts/dev.sh python3 scripts/check_boundaries.py
boundary: OK (142 files scanned)
EXIT=0
```

### Findings
1. **Major — the F4 test does not protect "no peeking" outside the current row.**
   `renderer/src/features/forecast/ForecastView.test.tsx:30-31, 39-42, 54-56, 63` assert hidden-until-revealed
   only for the row being worked on (`step-0`, then `step-1`). Three peeking mutations leave both tests green:
   - FM2, `model.ts:65`: future windows return `observed: true`. Seven of the eight archive observations and
     their errors are on screen before the first Predict.
   - FM2b, `model.ts:65`: future windows show their forecasts. The persistence forecast of window k+1 prints
     the same three decimals as the observation of window k, so this leaks it as well.
   - FM15, `ForecastView.tsx:102`: the `aria-live` region speaks the observed value in the predicted phase.

   The implementation is correct today (25-state probe above), so this is a hole in the gate, not a defect in
   the product. Fix: assert every row in every phase, or unit-test `visibility(s, i)` for i below, at and above
   the index in all three phases, and assert that the page text holds no unrevealed observed value.
2. **Minor — "verification failed" is displayed but not pinned by a test.** Removing the provenance badge
   (FM11, `ForecastView.tsx:116`) or forcing its outcome to `passed` (FM11b) leaves both tests green. Fix:
   assert `getByRole('button', { name: 'Provenance of forecast replay: Derived, Failed' })` in F5.
3. **Minor — the wording rule of interface.md §2 item 6 has no test.** FM13 replaces the caveat at
   `ForecastView.tsx:256` with "Persistence forecast = the previous observed value" and both tests stay
   green. Fix: assert the note contains "can differ" and that the page does not match `/=\s*the previous observed/i`.
4. **Minor — a schema-valid artifact can blank the view.** `contracts/forecast.schema.json:14` has no
   `minItems`; with `steps: []`, `ForecastView.tsx:112` (`a.steps[0]!.window[0]`) throws
   `TypeError: Cannot read properties of undefined (reading 'window')` and nothing is rendered. The committed
   artifact cannot trigger it (backend F1 pins 8 steps). Fix: an empty-state branch, or `minItems: 1` in the
   contract (needs a decision.md entry).
5. **Info — the final scores are visible before the replay starts.** The "Final scores" panel shows the
   8-window MAE (0.0440 / 0.0418) from the first render. That is an aggregate, not any window's observation,
   and it keeps the mismatch permanently visible, which the honesty rules require. Recorded so that it is a
   decision and not an accident.
6. **Info — the "Failed" pill sits in the replay panel's header; the "Final scores" panel carries only
   "Derived"** (`ForecastView.tsx:267`). The two Mismatch rows are in that panel, so the failure is not hidden.
7. **Info — the D-016 numbers are parsed out of the fixture note's prose** (`model.ts:84-94`). If the backend
   rewords the note, the callout falls back to a sentence without numbers (probe "note without sample-and-hold
   numbers"). F5 reads the real artifact and goes red in that case, so the coupling is guarded.
8. **Info — gate.** The first `verify.sh all` in the copy exited 2 because vitest worker processes timed out
   at start-up under a load average of 27.9 (seven other agents were running suites). No assertion failed.
   The re-run on byte-identical files exited 0, and `verify.sh renderer` on the shared tree exited 0. The
   maintainer's `verify.sh all` on the integrated tree remains the final word.

Could not check: the view in a screen reader (the live region was read through the DOM only), and widths
below 800 px.

Verdict: PASS

## Run 4 — whole task
Verifier run: 2026-11-20, commit 3faed3a
Scope, kept short at the owner's request: the task's own tests, one independent probe per side, and five
targeted mutations aimed at the holes Run 3 found. `verify.sh all` was **not** re-run here; the maintainer ran it
at 3faed3a on this tree (quoted below). `git status --short` at the start and at the end shows no change under
`main/labyrinth_main/features/forecast/` or `renderer/src/features/forecast/` (only `status.md` and other tasks'
VERIFY.md files, edited by other agents). Since Run 3 (2b1607e) only the four frontend files changed; the
backend, `main/tests/test_forecast.py`, `artifacts/forecast.json` and `contracts/forecast.schema.json` are
unchanged. Mutations ran in `/home/qqbot/.cache/labyrinth-probes/vt-03-forecast` (from `scripts/probe-copy.sh`),
deleted at the end. Besides appending this run, the verifier changed only the pointer sentence at the top of this
file (Run 3 to Runs 3 and 4).

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps [1500,1550) … [1850,1900), stella bean, init [1450,1500) | `test_F1_eight_50_unit_steps_…` (re-run, passed); it pins the window list, the init window, the trace id and the provenance coverage | Own h5py read of the pinned h5 (sha256 equals the provenance), own dedupe 1441 to 1433 strictly increasing samples; artifact windows, init [1450,1500], traceId `stella-bean`, 8 steps all agree | PASS |
| F2 | Persistence and frozen forecasts, per-step abs errors, MAE, exact `method` | `test_F2_…` (re-run, passed): recomputes every step, pins MAE 0.043968 / 0.041794, checks causality and the `method` phrases | Own integrals (edge-interpolated observed, right edge held at the last sample at or before b for forecasts): MAE 0.04396792 / 0.04179437, equal to the artifact; largest per-step difference 4.89e-7 (7 significant figures in storage). `method` states the held edge and the time-weighted mean. Backend mutations not repeated: code unchanged since Runs 2–3, whose 8 backend mutations were all red | PASS |
| F3 | Claimed 0.0444 / 0.0423 vs computed ≈0.0440 / 0.0418 shown as mismatch; note on sample-and-hold and the 2.55 break (D-016) | `test_F3_prd_mae_fixtures_reported_as_mismatch`, `test_F3_sample_and_hold_…` (re-run, passed) | Artifact: `matches:false` twice, verification `failed`, own values print 0.0440 / 0.0418. Own sample-and-hold implementation gives 0.044418 / 0.042332 and stella 300–400 = 2.5569, the numbers the note states | PASS |
| F4 | Predict, Reveal, Update; keyboard operable; reset; observed hidden until revealed | `ForecastView.test.tsx:51` (keyboard Tab / Enter / Space, reset), `:99` (`visibility()` for rows below, at and above the index in all phases), `:122` (every row, the current-window block and the live region in all 25 states), `:330` (no steps). Real component, real artifact, only `fetch` stubbed. All passed | Own probe test in the copy, with its own state rule and own number formatting and no import of `model.ts`: drives all 24 activations by keyboard alone (Enter and Space alternating, focus stays on the primary button), and in all 25 states finds no unrevealed observed value or abs error anywhere in the document text or any attribute; a keyboard Reset after 13 activations hides every value again and disables Reset. Mutations MU1 (future observed shown), MU2 (live region speaks the observed value early) both red; these are the two leak kinds that survived in Run 3 | PASS |
| F5 | Running MAE for both forecasters; final claimed vs computed with mismatch flag | `ForecastView.test.tsx:188` (running MAE after 1 and 8 windows, both Mismatch rows, D-016 note), `:222` (Failed pill, Mismatch rows first, wording rule), `:276`, `:357`, `:371`, `:385` (the mismatch follows the data). All passed | Own running MAE in every state (scored windows only) equals the rendered value: 0.0140/0.0140, 0.0160/0.0230, … 0.0440/0.0418 after 8. Final panel shows claimed 0.0444 / 0.0423, computed 0.0440 / 0.0418, Mismatch, Failed, 2.56 vs 2.55. Mutations MU3 (verification pill forced to passed), MU4 (note says forecast = previous observed value), MU5 (computed set to the claim) all red | PASS |
| gate | `verify.sh all` exits 0 | — | Quoted from the maintainer at 3faed3a, not re-run here: exit 0, 11 of 11 stages (boundary self-test 134 shapes, scripts 71 passed, ruff clean, main 331 passed, artifacts schema and fresh, tsc clean, vitest 1350 passed, vite build OK) | PASS (quoted) |

### Real output
```
$ wsl.exe -e bash scripts/dev.sh python3 --version
Python 3.12.3

$ wsl.exe -e git status --short; git rev-parse --short HEAD      (start)
 M status.md
3faed3a
$ wsl.exe -e git diff --stat 2b1607e 3faed3a -- main/labyrinth_main/features/forecast renderer/src/features/forecast main/tests/test_forecast.py artifacts/forecast.json contracts/forecast.schema.json main/labyrinth_main/features/transport/stats.py
 .../src/features/forecast/ForecastView.test.tsx    | 396 ++++++++++++++++-
 renderer/src/features/forecast/ForecastView.tsx    | 469 ++++++++++++---------
 renderer/src/features/forecast/forecast.css        |   6 +-
 renderer/src/features/forecast/model.ts            |  36 +-
 4 files changed, 705 insertions(+), 202 deletions(-)

$ wsl.exe -e bash scripts/dev.sh python3 -m pytest -v -p no:cacheprovider main/tests/test_forecast.py
main/tests/test_forecast.py::test_F1_eight_50_unit_steps_from_1500_to_1900_initialised_on_1450_1500 PASSED [ 25%]
main/tests/test_forecast.py::test_F2_persistence_and_frozen_forecasts_errors_and_mae PASSED [ 50%]
main/tests/test_forecast.py::test_F3_prd_mae_fixtures_reported_as_mismatch PASSED [ 75%]
main/tests/test_forecast.py::test_F3_sample_and_hold_reproduces_prd_mae_but_not_stella_300_400 PASSED [100%]
============================== 4 passed in 0.82s ===============================
EXIT=0

$ wsl.exe -e bash scripts/dev.sh npm --prefix renderer run -s test -- src/features/forecast --reporter=verbose --no-color
 ✓ src/features/forecast/ForecastView.test.tsx > F4 step-through Predict → Reveal → Update is keyboard operable, hides observed until revealed, and resets 310ms
 ✓ src/features/forecast/ForecastView.test.tsx > F4 no peeking: visibility() for every window below, at and above the current one, in all three phases 4ms
 ✓ src/features/forecast/ForecastView.test.tsx > F4 no peeking in the view: every row, the current-window block and the live region, in all 25 states 395ms
 ✓ src/features/forecast/ForecastView.test.tsx > F5 running MAE for both forecasters and final computed vs claimed scores with mismatch flag 267ms
 ✓ src/features/forecast/ForecastView.test.tsx > F5 the failed verification and the mismatch are the first thing on the page, and the wording never equates forecast and observation 21ms
 ✓ src/features/forecast/ForecastView.test.tsx > FB-3 what a score match is backed by is the fixture basis (D-023): arithmetic reads as such, never softens a mismatch 19ms
 ✓ src/features/forecast/ForecastView.test.tsx > F5 the mismatch narrative follows the artifact: it goes away when both scores match and stays when one does not 59ms
 ✓ src/features/forecast/ForecastView.test.tsx > F5 an artifact whose provenance kind is "live" is shown as a recorded run: replayed scores never earn the LIVE pill 16ms
 ✓ src/features/forecast/ForecastView.test.tsx > F4 an artifact with no steps shows an empty state instead of crashing 13ms
 ✓ src/features/forecast/ForecastView.test.tsx > A3 forecast: a missing or invalid artifact shows an error naming the file, never a blank view 12ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-14 the mismatch count follows the rows: a flag that disagrees with the printed values counts as a mismatch 14ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-7 a score that cannot be recomputed (matches null) is not a mismatch: no callout, a "Not recomputable" row 12ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-9 the sample-and-hold callout says "matching the PRD" only when its printed values are the PRD claims 29ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for mode live with two running workers, as the header does 17ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for a fallback with TERMINATE FAILED, as the header does 14ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for a fallback with TERMINATION PENDING, as the header does 13ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for a stop that is not confirmed, as the header does 18ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for mode idle with workers listed, as the header does 19ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for mode launching, as the header does 17ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 / cross-RX-1 the forecast replay pill withholds the zero-cost label for a connection lost after mode live, as the header does 116ms
 ✓ src/features/forecast/ForecastView.test.tsx > FF-1 the forecast replay pill keeps "$0" where the header does, and drops it once a launch from this page is accepted 39ms
 ✓ src/features/forecast/ForecastView.test.tsx > DS-2 the steps table keeps its visually hidden caption inside the scrolling well 6ms
 Test Files  1 passed (1)
      Tests  22 passed (22)
EXIT=0

$ wsl.exe -e bash scripts/dev.sh python3 -I <scratch>/probe_backend.py      (own h5py read, own dedupe and integrals, no labyrinth_main import)
h5 sha256 matches provenance: True
raw 1441 kept 1433 strictly increasing True
F1 artifact windows True | init [1450.0, 1500.0] | traceId stella-bean | n 8
F2 own MAE persistence 0.04396792 frozen 0.04179437 | artifact 0.04396792 0.04179437 | max |own - artifact| per step 4.89e-07
F2 method mentions 'last sample <= b': True | 'time-weighted mean': True
F3 mae-persistence claimed 0.0444 computed 0.04396792 matches False | own printed 0.0440
F3 mae-frozen claimed 0.0423 computed 0.04179437 matches False | own printed 0.0418
F3 note has sample-and-hold 0.044418 -> 0.0444, 0.042332 -> 0.0423, 2.5569 / PRD 2.55: True
F3 verification outcome: failed
F3 own sample-and-hold MAE persistence 0.044418 frozen 0.042332 | stella 300-400 2.5569
EXIT=0

$ python3 <scratch>/mutate.py probe      (verifier's zz_probe.test.tsx copied into the probe copy, run, removed)
PROBE states 25 | running MAE (scored/phase:pers,frozen)  1/0:0.0140,0.0140 2/0:0.0160,0.0230 3/0:0.0530,0.0469 4/0:0.0500,0.0486 5/0:0.0405,0.0501 6/0:0.0410,0.0438 7/0:0.0448,0.0454 8/0:0.0440,0.0418
PROBE final panel text: Forecast replayFinal scores: recomputed vs PRD claimMAE over all 8 windows, at the PRD's printed precision.DerivedFailedstella MAE, persistence forecastClaimed (PRD)0.0444Computed0.0440QgB,iΔ−0.0004MismatchComputed with the stated method and the time-weighted edge-interpolated window mean (D-013), forecasts held at the right edge (no look-ahead); not tuned to the PRD (D-008); the MAE fixtures do n
 ✓ src/features/forecast/zz_probe.test.tsx > PROBE whole-document no-peek, running MAE and keyboard over every state; keyboard reset mid-run 680ms
PROBE after keyboard reset: observed values on page 0 | Reset disabled true
 ✓ src/features/forecast/zz_probe.test.tsx > PROBE keyboard reset after 13 activations hides everything again 205ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
exit=0

$ python3 <scratch>/mutate.py mutate      (copy only; each mutation applied, ForecastView.test.tsx run alone, original restored)
### MU1 future windows' observed values shown in the table (view only) [renderer/src/features/forecast/ForecastView.tsx:378] -> exit=1 RED (killed)
    × F4 no peeking in the view: every row, the current-window block and the live region, in all 25 states 37ms
    Tests  1 failed | 21 passed (22)
### MU2 live region speaks the observed value in the predicted phase [renderer/src/features/forecast/ForecastView.tsx:234] -> exit=1 RED (killed)
    × F4 no peeking in the view: every row, the current-window block and the live region, in all 25 states 57ms
    Tests  1 failed | 21 passed (22)
### MU3 final-scores verification pill forced to passed [renderer/src/features/forecast/ForecastView.tsx:120] -> exit=1 RED (killed)
    × F5 the failed verification and the mismatch are the first thing on the page, and the wording never equates forecast and observation 29ms
    Tests  1 failed | 21 passed (22)
### MU4 note says the forecast equals the previous observed value [renderer/src/features/forecast/ForecastView.tsx:388] -> exit=1 RED (killed)
    × F5 the failed verification and the mismatch are the first thing on the page, and the wording never equates forecast and observation 34ms
    Tests  1 failed | 21 passed (22)
### MU5 final scores rendered as the PRD claim (computed := claimed, matches := true) [renderer/src/features/forecast/ForecastView.tsx:126] -> exit=1 RED (killed)
    × F5 running MAE for both forecasters and final computed vs claimed scores with mismatch flag 265ms
    × F5 the failed verification and the mismatch are the first thing on the page, and the wording never equates forecast and observation 25ms
    × FB-3 what a score match is backed by is the fixture basis (D-023): arithmetic reads as such, never softens a mismatch 20ms
    × F5 the mismatch narrative follows the artifact: it goes away when both scores match and stays when one does not 39ms
    × FF-14 the mismatch count follows the rows: a flag that disagrees with the printed values counts as a mismatch 18ms
    × FF-7 a score that cannot be recomputed (matches null) is not a mismatch: no callout, a "Not recomputable" row 32ms
    Tests  6 failed | 16 passed (22)
### restore check (copy vs shared tree)
    renderer/src/features/forecast/ForecastView.tsx: copy 18331d36181d shared 18331d36181d same=True
    renderer/src/features/forecast/model.ts: copy 366945ed3761 shared 366945ed3761 same=True
    renderer/src/features/forecast/ForecastView.test.tsx: copy 2b193bf6c544 shared 2b193bf6c544 same=True
### 5 of 5 red
(The "FAIL src/..." summary lines vitest repeats under each mutation are left out; the lines shown are verbatim.)

$ rm -rf /home/qqbot/.cache/labyrinth-probes/vt-03-forecast      (after checking its marker file)
deleted
$ wsl.exe -e git status --short; git rev-parse --short HEAD      (end)
 M status.md
 M tasks/00-scaffold/VERIFY.md
 M tasks/04-budget/VERIFY.md
 M tasks/07-server/VERIFY.md
 M tasks/08-design-system/VERIFY.md
3faed3a

# Gate: not re-run (owner's instruction). Maintainer's bash scripts/verify.sh all at 3faed3a, as reported to
# this verifier: exit 0, 11/11 stages (boundary self-test 134 shapes, scripts 71 passed, ruff clean,
# main 331 passed, artifacts schema + fresh, tsc clean, vitest 1350 passed, vite build OK).
```

### Findings
1. **Resolved since Run 3: the four test holes.**
   - Run 3 finding 1 (no-peek only checked on the current row): now covered by `ForecastView.test.tsx:99-120`
     (unit test of `visibility()`) and `:122-186` (every row, the current-window block and the live region in
     all 25 states). MU1 and MU2 go red. These are the leak kinds of the earlier FM2 and FM15.
   - Run 3 finding 2 (verification outcome not pinned): `:232-236` pins the Failed pill and the badge name. MU3 goes red.
   - Run 3 finding 3 (wording rule untested): `:249-257`. MU4 goes red.
   - Run 3 finding 4 (`steps: []` blanked the view): `ForecastView.tsx:69` now renders `NoSteps`, tested at
     `:330-341`. The contract still has no `minItems` (`contracts/forecast.schema.json` unchanged), so the view
     handles that case instead.
2. **Info: shared state rule in the 25-state test.** `ForecastView.test.tsx:138,180` takes the next expected
   state from `nextAction` / `advance` in `model.ts`, the code under test, but codes the expected cell contents
   on its own and also checks the button labels. The verifier's probe used its own state rule and its own
   formatting, and scanned all text and attributes in the document, and it agrees.
3. **Info: the final scores are shown before the replay starts.** This is now deliberate and tested
   (`ForecastView.test.tsx:222-247`, DS-4). It is the 8-window aggregate, not any window's observation.
4. **Info: not checked in this run.** The built app in a real browser, a screen reader and narrow widths. Run 3
   covered the browser at 1440 px and 800 px on the earlier frontend. The keyboard was checked here in jsdom
   only, with `userEvent`. The backend was not mutation-tested again because its code is unchanged since the
   runs that did.

Verdict: PASS

## Run 6 — whole task
Verifier run: 2026-11-22, commit 9e017b6
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight forecast windows and initialization interval | `main/tests/test_forecast.py` | Parsed eight contiguous 1500–1900 windows | PASS |
| F2 | Two forecasters, errors and mean method | Backend and forecast view tests | Recomputed signed errors from artifact steps | PASS |
| F3 | Claimed versus computed MAE mismatch | F3 and F5 tests | Parsed both `matches: false` fixture rows and observed pointer in Chromium | PASS |
| F4 | Overview, accessible sequence and reset | F4 tests | Chromium observed hidden then revealed data, Run to end and reset at three widths | PASS |
| F5 | Running MAE and linked scores | F5 tests | Browser reset restored eight-window summary | PASS |
| F6 | Artifact error statistics | `test_F6_*` | Recomputed n, MSE and RMSE, with ranges agreeing at seven-significant-figure precision | PASS |
| F7 | Chart lines, error toggle and visibility | F7 tests | Browser checked overview, hidden observation, reveal, error view and final state | PASS |
| F8 | Scored-window MSE and ranges | F8 tests | Browser completed replay with eight windows scored | PASS |
### Real output
`PATH=/Users/bedelau/Desktop/Labyrinth/app-checkout/.venv/bin:$PATH VITEST_MAX_WORKERS=2 bash scripts/dev.sh bash scripts/verify.sh all` exited 0. Summary: 71 script tests, 378 backend tests, renderer typecheck, 1736 renderer tests and build passed.

`PATH=/Users/bedelau/Desktop/Labyrinth/app-checkout/.venv/bin:$PATH VITEST_MAX_WORKERS=2 bash scripts/dev.sh npm --prefix renderer run -s test -- src/features/forecast src/design src/shell src/lib` exited 0. 26 files and 1529 tests passed.

`PATH=/Users/bedelau/Desktop/Labyrinth/app-checkout/.venv/bin:$PATH bash scripts/dev.sh python3 -m pytest -q main/tests/test_forecast.py` exited 0. 8 tests passed.

`PATH=/Users/bedelau/Desktop/Labyrinth/app-checkout/.venv/bin:$PATH bash scripts/dev.sh python3 scripts/check_boundaries.py` exited 0. `boundary: OK (208 files scanned)`.
### Findings
The static browser replay intercepted live API requests with 404 responses. It made no API writes and recorded no page errors.

Verdict: PASS

## Run 7 — whole task
Verifier run: 2026-11-30, commit 1595603
Tree state: `git status --short` showed status.md and the VERIFY.md files of tasks 00, 04, 07 and 08 modified (other verifiers, expected for the VERIFY.md files; status.md is not owned by task 03). No owned file of task 03 is modified.
Changed since 9e017b6 (`git diff --stat 9e017b6 1595603 -- <owned paths>`): 13 renderer files, 563 insertions, 2276 deletions. No backend file, test_forecast.py or artifact changed. The changes come from 6c4b092 and 899359b: ForecastView.tsx went from about 570 to 76 lines, ForecastView.test.tsx from about 1500 to 116 lines, and AccuracyPanel.tsx and accuracy.ts were added.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps over 1500-1900, init 1450-1500 | `test_forecast.py` (8 passed) | Artifact has 8 steps and rebuilds byte-identically | PASS |
| F2 | Persistence and frozen forecasts, per-step errors, MAE, method text | `test_forecast.py` | Recomputed MAE from steps: 0.043967875 and 0.0417945, equal to the artifact | PASS |
| F3 | Claimed 0.0444 / 0.0423 versus computed, mismatch shown, sample-and-hold note | `test_forecast.py` | Fixtures: computed 0.04396792 and 0.04179437, both matches false | PASS |
| F4 | Overview on all windows, keyboard Predict, Reveal, Update, Run to end, Show all windows returns to overview and focuses Start replay | `ForecastView.test.tsx` (4 view tests passed) | Grep of `renderer/src/features/forecast` finds no "Show all windows"; the test asserts it is absent (line 65). `Run to end` is now a Pause/Run toggle, not disabled at completion (test line 96 expects it enabled) | FAIL |
| F5 | MAE of both forecasters in overview and replay; PRD scores claimed versus recomputed panel with mismatch flag and link | `ForecastView.test.tsx` | The view shows MAPE tiles and a t-test; the test asserts that no "PRD scores" or "MAE" text exists (line 46). No claimed-versus-recomputed section | FAIL |
| F6 | `errorStats` equals recomputation from steps | `test_F6_*` | Recomputed n, MSE, RMSE and error ranges; they agree with the artifact at 7 significant figures (for example persistence mse 0.0032762952 against 0.003276294) | PASS |
| F7 | Predicted selector (persistence or frozen), Absolute error toggle with signed ranges, text summary, table under a disclosure | `ForecastView.test.tsx` | The selector is absent (test line 48 asserts no Frozen radio). The toggle is now "Percentage error". There is no table and no signed-range display (test line 46 asserts none). The chart still has Predicted and Actual lines and a text description | FAIL |
| F8 | MSE, RMSE, range of MSE and range of errors for the selected forecaster, running over scored windows | none | Grep finds no RMSE or range display in any `.tsx` of the feature; the only matches are in model.ts and tests | FAIL |
### Real output
`main` `python -m pytest -q tests/test_forecast.py`: `8 passed in 0.92s`.
`renderer` `npx vitest run src/features/forecast`: `Test Files 6 passed (6)`, `Tests 32 passed (32)`.
`renderer` `npx tsc --noEmit -p .`: no output, exit 0.
`python scripts/check_boundaries.py`: `boundary: OK (259 files scanned)`.
`python -m labyrinth_main.build_artifacts --only forecast --out <scratch>`: `wrote forecast.json 88f753423da1`. sha256 of the rebuilt file, of `artifacts/forecast.json` and of the manifest entry are all `88f753423da163b4bf50717fa42146e50a7b3e705fa6ddf00892f83f04fa658c`.
Not run: `verify.sh all` (no WSL), test_live_gx and test_server (need POSIX signals), the full renderer suite (other verifiers running).
### Findings
1. The frontend was redesigned after the last verified run (899359b, 6c4b092), and TASK.md and the tests were not updated. The 32 passing tests pass because they were rewritten to the new design, and some assert the absence of what TASK.md requires (`ForecastView.test.tsx:46,48,65`). F4 (Show all windows, Run to end disabling at completion), F5 (PRD scores panel), F7 (selector, Absolute error toggle, table) and F8 (MSE, RMSE, ranges) are not implemented in the renderer. The owner or maintainer must either restore the features or amend TASK.md with a decision.
2. The backend (F1 to F3, F6) is unchanged and still reproduces. The mismatch with the PRD (0.0440 / 0.0418 against 0.0444 / 0.0423) stays visible in the artifact, but the renderer no longer shows it.
3. Info: the former tests for the removed behaviour (hidden-observation checks over 25 states, wording rules) no longer exist.

Verdict: FAIL — F4, F5, F7 and F8 no longer match the code after the renderer redesign (no Show all windows, no PRD claimed-versus-recomputed panel, no frozen selector or Absolute error toggle, no MSE/RMSE/range display); backend F1-F3, F6 pass

## Run 8 — whole task
Verifier run: 2026-11-30, commit cd3d7e7
Tree state: `git status --short` showed only `tasks/09-app-shell/VERIFY.md` modified (another verifier, expected). No owned file of task 03 is modified.
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps over 1500-1900, init 1450-1500 | `test_forecast.py` (8 passed) | Artifact has 8 steps; rebuilt forecast.json is byte-identical | PASS |
| F2 | Persistence and frozen forecasts, per-step errors, MAE, method text | `test_forecast.py` | Recomputed MAE from steps: 0.043967875 and 0.0417945, equal to the artifact | PASS |
| F3 | Claimed 0.0444 / 0.0423 versus computed, mismatch kept, sample-and-hold note | `test_forecast.py` | Fixtures: computed 0.04396792 and 0.04179437, both matches false | PASS |
| F4 | Opens on all windows; Start replay keyboard sequence Predict, Reveal observed, Update; Run to end pauses, resumes, restarts at completion | `ForecastView.test.tsx` F4 tests (manual replay; Run to end with fake timers) | Read ForecastView.tsx: Run to end/Pause toggle, restart at done calls step(); test asserts the observation is absent until Reveal, prediction plotted 420 ms before the observation, pause holds, and button enabled and focused at the end; no Show all windows by design (D-048) | PASS |
| F5 | MAPE with 95 % CI and paired t-test from revealed means, labelled computed here; PRD scores claimed vs recomputed with mismatch flagged | `ForecastView.test.tsx` F4 F5 F7 and F5 tests, `accuracy.test.ts` | AccuracyPanel.tsx renders source label and PrdFixtures via FixtureCheck, including in the empty state; test asserts rows data-outcome mismatch, claimed 0.0444/0.0423, computed 0.0440/0.0418, text Mismatch. Raw artifact agrees (matches false for both) | PASS |
| F6 | `errorStats` equals recomputation from steps | `test_F6_*` | Persistence mse recomputed 0.0032762952 against artifact 0.003276294 (7 s.f.) | PASS |
| F7 | Predicted (persistence) and Actual step lines, text summary, percentage-error view, no undrawn values, lazy Plotly | `ForecastView.test.tsx`, `chart.test.ts`, `lazyLoad.test.ts` | Test reads the plotted traces: only Predicted after Predict, Actual after Reveal; percentage view values equal 100*abs(p-o)/o; chart.test asserts no undrawn value in data, axes, annotations, hover; lazy import test passes | PASS |
| F8 | Model computes MSE, RMSE, ranges per forecaster, running, equal to errorStats | `model.test.ts` F8 tests (4) | Same recomputation as F6; no display is required after the amendment | PASS |
### Real output
`main` `python -m pytest -q tests/test_forecast.py`: `8 passed in 1.08s`.
`renderer` `npx vitest run src/features/forecast`: `Test Files 6 passed (6)`, `Tests 33 passed (33)`.
`renderer` `npx tsc --noEmit -p .`: no output, exit 0.
`python scripts/check_boundaries.py`: `boundary: OK (259 files scanned)`.
`python -m labyrinth_main.build_artifacts --only forecast --out <scratch>`: `wrote forecast.json 88f753423da1`. sha256 of the rebuilt file, of `artifacts/forecast.json` and of the manifest entry are all `88f753423da163b4bf50717fa42146e50a7b3e705fa6ddf00892f83f04fa658c`.
Not run: `verify.sh all` (no WSL), test_live_gx and test_server, the full renderer suite.
### Findings
1. The four amended outcomes (F4, F5, F7, F8) match the code and tests. The F5 honesty requirement is met: the PRD fixtures are rendered claimed versus recomputed with Mismatch flagged, in both the overview and the empty state.
2. Not checked in a browser (jsdom with mocked Plotly only), so the visual layout is unverified.
3. Info: F5 claims "computed from revealed window means only"; accuracy.test.ts covers that (test name at line 14).

Verdict: PASS


## Run 9 — whole task
Verifier run: 2026-12-22, commit 6b2ea94 (working tree on base; uncommitted D-063 edits to renderer/src/features/forecast/*)
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps over 1500-1900, init 1450-1500 | `test_forecast.py::test_F1_*` (not runnable here, see Findings) | artifacts/forecast.json has 8 steps; sha256 equals the manifest entry (88f753423da1); backend files unmodified | PASS |
| F2 | Persistence and frozen forecasts, errors, MAE, method text | `test_forecast.py` (not runnable here) | Artifact unchanged since Run 8, which recomputed MAE from steps | PASS |
| F3 | Claimed 0.0444 / 0.0423 vs computed, mismatch kept | `test_forecast.py` (not runnable here) | Artifact fixtures: computed 0.04396792 and 0.04179437, matches false for both; browser shows Mismatch with 0.0440 / 0.0418 | PASS |
| F4 | Opens on all windows; Start replay Predict / Reveal / Update; Run to end pauses, resumes, label "Play from start" at completion | `ForecastView.test.tsx` F4 tests | Browser: opens 8 / 8 with "Play from start" and "Start replay"; click gives 1 / 8 with Pause shown; step button cycled Reveal observed, Update, Predict. Mutation in a scratch copy (label back to "Run to end") failed 2 ForecastView tests | PASS |
| F5 | MAPE, 95 % CI, paired t-test labelled computed here; PRD claimed vs recomputed with mismatch flagged | `ForecastView.test.tsx`, `accuracy.test.ts` | Browser text: "computed here from the archived window means · 8 of 8 windows", claimed 0.0444 / 0.0423, recomputed 0.0440 / 0.0418, Mismatch | PASS |
| F6 | `errorStats` equals recomputation from steps | `test_F6_*` (not runnable here) | Artifact hash equals manifest, unchanged since Run 8 | PASS |
| F7 | Predicted and Actual as step lines, window means as flat segments, no undrawn values, lazy Plotly | `chart.test.ts`, `ForecastView.test.tsx`, `lazyLoad.test.ts` | Read chart.ts windowSegments: three points per window at the mean, null break between windows, shape linear. Mutation (shape back to spline) failed 3 chart.test.ts tests | PASS |
| F8 | Model MSE, RMSE, ranges equal errorStats | `model.test.ts` F8 tests | Part of the 1497 passing renderer tests | PASS |
### Real output
`renderer` `npx vitest run src/features/forecast src/features/spatial src/lib src/design`: `Test Files 23 passed (23)`, `Tests 1497 passed (1497)`.
`npx tsc --noEmit -p .`: exit 0. `npm run -s build`: `built in 2.56s`, exit 0.
`python scripts/check_boundaries.py`: `boundary: OK (302 files scanned)`. `python scripts/check_docs.py`: `docs: OK (11 task folders)`.
Scratch-copy mutation run: `Tests 6 failed` across chart.test.ts (3), ForecastView.test.tsx (2) and SpatialView.test.tsx (1) with the three mutations applied together. The copy was deleted.
Browser (Edge, Playwright, dev server :5173): no page or console errors on #/forecast and #/spatial.
### Findings
1. `python -m pytest main/tests/test_forecast.py` fails at collection here: `ModuleNotFoundError: No module named 'netCDF4'` (environment, not code). Backend files and artifacts are unmodified in the working tree and artifacts/forecast.json matches its manifest hash, so backend outcomes rest on the Run 8 result plus that check. verify.sh was not run (no WSL). API :8787 was down; the forecast view uses the saved artifact and worked.
2. V4 and V7 of BUGS.md are fixed as intended: flat segments, hover shows the window range, label "Play from start".
3. Honesty labels intact: replay wording, computed-here label, and PRD mismatches visible.

Verdict: PASS

## Run 10 — whole task at the committed tree (D-063)
Verifier run: 2026-12-22, commit e887e47
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps, init 1450-1500 | `test_forecast.py::test_F1_*` (not runnable here: netCDF4 missing) | Backend files and artifacts/*.json unchanged between 6b2ea94 and e887e47 (empty git diff --stat); artifact unchanged so Run 9 hash check stands | PASS |
| F2 | Persistence and frozen forecasts, MAE, method | `test_forecast.py` (not runnable here) | Backend files and artifacts/*.json unchanged between 6b2ea94 and e887e47 (empty git diff --stat) | PASS |
| F3 | Claimed 0.0444/0.0423 vs computed, mismatch kept | `test_forecast.py`; `ForecastView.test.tsx` | Edge #/forecast shows Mismatch with 0.0440 and 0.0418 | PASS |
| F4 | Replay controls, Run to end, Play from start | `ForecastView.test.tsx` F4 | Edge #/forecast has Start replay and Play from start; no errors | PASS |
| F5 | MAPE, CI, t-test labelled computed; PRD vs recomputed | `ForecastView.test.tsx`, `accuracy.test.ts` | Edge text shows Mismatch and recomputed values | PASS |
| F6 | errorStats equals recomputation | `test_F6_*` (not runnable here) | Backend files and artifacts/*.json unchanged between 6b2ea94 and e887e47 (empty git diff --stat) | PASS |
| F7 | Step lines, flat window means, lazy Plotly | `chart.test.ts`, `lazyLoad.test.ts` | In the committed diff chart.ts changed 49 lines after Run 9 was recorded; chart.test.ts (41 lines) passes in the 1758 | PASS |
| F8 | Model MSE/RMSE/ranges equal errorStats | `model.test.ts` | Part of the 1758 passing | PASS |
### Real output
```
$ git rev-parse --short HEAD ; git status --short   -> e887e47 ; (clean)
$ cd renderer; npx vitest run src/features/forecast src/features/spatial src/features/live-gx src/features/budget src/features/demo src/shell src/lib src/design
 Test Files  37 passed (37)
      Tests  1758 passed (1758)
$ npx tsc --noEmit -p .   -> exit 0
$ npm run -s build        -> built in 2.40s, exit 0
$ PYTHONUTF8=1 python -m pytest -q -p winsig main/tests/test_budget.py main/tests/test_contracts.py -> 25 passed in 1.93s
$ PYTHONUTF8=1 python -m pytest -q -p winsig main/tests/test_live_gx.py -k L1 -> 99 passed, 134 deselected in 9.63s
$ PYTHONUTF8=1 python scripts/check_boundaries.py -> boundary: OK (302 files scanned)
$ Edge (playwright, channel msedge) http://localhost:5173, scratchpad qa-shell/e887.cjs and e887b.cjs
#/demo/ -> #/demo ; #/bogus -> #/demo ; theme Dark survives reload (attr=dark), Auto reload -> attr=null, localStorage empty
5 nav links on each route; non-GET requests: []; page or console errors: []
#/forecast: Start replay, Play from start, Mismatch, 0.0440, 0.0418 all present
#/spatial: 184.69, 145.44, 1.27, "not W7-X", "GPU exchange" present
#/advance: "Replay · $0", "Budget guard", Launch present, Launch button disabled
```
`git diff 6b2ea94 e887e47 --stat` on main/labyrinth_main/features/{forecast,spatial,budget}, artifacts/ and their tests: empty (no change). `verify.sh` NOT run (no WSL).

### Findings
1. Owned files forecast/{AccuracyPanel,ForecastView,PlotlyChart,chart}.ts(x) differ between 6b2ea94 and e887e47 only by the D-063 edits already described in Run 9; tests green at the commit.
2. Backend tests could not run here (netCDF4 missing), unchanged from Run 9; backend untouched.

Verdict: PASS

## Run 11 — whole task at the D-064 removal of unused code
Verifier run: 2026-12-22, commit 6d929c0
### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps 1500-1900 initialised on 1450-1500 | test_F1 in test_forecast.py | 8 passed; git diff 880227f 6d929c0 on main/labyrinth_main/features/forecast, test_forecast.py and artifacts/: empty | PASS (backend and artifacts unchanged by D-064) |
| F2 | Persistence and frozen forecasts, errors, MAE, method | test_F2 | as F1 | PASS (as F1) |
| F3 | Fixtures claimed vs computed, expected mismatch, sample-and-hold note | test_F3 (two tests) | as F1; Edge #/forecast shows Mismatch, 0.0440, 0.0418 | PASS |
| F4 | Replay controls, Run to end, Play from start | ForecastView.test.tsx "F4 manual replay", "F4 Run to end" | Edge #/forecast has Start replay and Play from start, 0 errors in light and dark | PASS |
| F5 | MAPE, CI, t-test labelled computed; PRD vs recomputed | ForecastView.test.tsx F5, accuracy tests | Edge text has MAPE, "computed here from the archived window means", Mismatch; screenshot dark-forecast.png shows the accuracy panel styled | PASS (accuracy.ts lost only the unread fields n and worst; MAPE, ci, bias, biasP kept) |
| F6 | errorStats equals recomputation, null without steps | test_F6 (three tests) plus contract validation | as F1; backend still computes them | PASS |
| F7 | Step lines, no undrawn value, lazy Plotly | chart.test.ts, lazyLoad.test.ts, ForecastView.test.tsx F7 | Edge chart shows Predicted and Actual step lines in both themes; grep finds no remaining reader of the removed absErrorRange, errorLineStyle, runToEnd, runningMae, mismatchedScores, parseSampleAndHold | PASS |
| F8 | Renderer running MSE/RMSE/ranges | none | model.ts no longer has runningErrorStat or errorStatDisagreements; no view imported them (grep) | PASS (retired by D-064: not re-tested; the code and its F8 tests are removed, the backend keeps F6) |
### Real output
```
$ git rev-parse --short HEAD ; git status --short   -> 6d929c0 ; (clean)
$ cd renderer; npx vitest run --testTimeout=60000 src/features/forecast src/design src/shell src/lib
 Test Files  27 passed (27)
      Tests  1525 passed (1525)
$ npx tsc --noEmit -p .   -> exit 0
$ python -m pytest -q -p winsig tests/test_forecast.py (from main/) -> 8 passed in 0.71s
$ npx vite build --outDir <scratch>/dist --emptyOutDir -> built in 2.48s; dist/artifacts: budget, forecast, geometry, heatfield, manifest, spatial, transport (.json); no gallery chunk in dist/assets
$ python scripts/check_boundaries.py -> boundary: OK (275 files scanned), exit 0
$ Edge (playwright, msedge) vite --port 5293 --strictPort, light and dark, 1440x900, scratchpad 5293/run.cjs
#/demo #/locate #/advance #/forecast #/spatial: hash stays, 5 nav links, themed background (light rgb(243,245,246), dark rgb(11,19,23)), page or console errors: 0
#/heat #/transport #/budget #/validation #gallery: all land on #/demo, h1 Demo, 0 errors
#/forecast text: Start replay, Play from start, Mismatch, 0.0440, 0.0418, MAPE all present
#/advance text: Replay, Launch present; the Launch button is disabled (never clicked)
Mutation (copy of renderer in scratchpad, node_modules junction): DESIGN.md decision sentence replaced -> designDoc.test.ts "A4 the user decision ..." fails (1 failed, 113 passed); copy deleted
```
verify.sh was NOT run (native Windows, no WSL).

### Findings
1. Removed forecast tests (model.test.ts, chart.test.ts) all belong to functions with no remaining caller (F8 statistics, absErrorRange, plottedErrors, windowMidpoints); the "Run to end" and "predicted vs actual" behaviours kept their view-level tests, and two model tests were rewritten to the surviving API (three presses per window, completeState).
2. 15 test_server.py failures on native Windows were not part of this scope and were not run.

Verdict: PASS

## Run 12 — whole task at D-066 (app cut down for newcomers)
Verifier run: 2026-12-24, commit 80cacf3

Windows without WSL: `verify.sh` was NOT run. No browser: the page's look was not viewed. `main/`, `artifacts/` and `contracts/` are identical to 6d929c0 and b118bfe (`git diff --stat` empty).

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps initialised on 1450-1500 | `test_F1_*` | test_forecast in a 42-test batch, all passing; artifact has 8 steps | PASS |
| F2 | Persistence and frozen, errors, MAE, method | `test_F2_*` | own MAE from artifact steps: 0.0440 and 0.0418 | PASS |
| F3 | Claimed vs computed, expected mismatch, note | `test_F3_*` | artifact fixtures: 0.0444 vs 0.04397 and 0.0423 vs 0.04179, matches false | PASS |
| F4 | All windows, one Play button, step in Details, observation hidden until its step, result hidden in replay | `ForecastView.test.tsx` F4 | mutation F-1 (result shown in replay) caught | PASS |
| F5 | PRD scores always visible with mismatch; MAPE, CI, t-test from revealed windows | `ForecastView.test.tsx` F5, `accuracy.test.ts` | own MAPE 1.95 and 1.85 agree with the sentence; mutations F-2 and F-7 caught; own probe: Statistics after one reveal says 1 of 8 (Finding 1) | PASS |
| F6 | errorStats equals recomputation | `test_F6_*` | backend and artifact unchanged | PASS (unchanged files plus the green run) |
| F7 | Step lines, no undrawn value, lazy Plotly | `chart.test.ts`, `lazyLoad.test.ts`, `PlotlyChart.test.tsx` | mutation F-4 (all observations drawn) caught by 7 tests | PASS |
| F8 | Renderer running MSE / RMSE / ranges | none (retired) | no running statistics in the view source; the backend keeps F6 | PASS (retired: D-064) |

### Real output
```
$ python -m pytest -q -p winsig tests/test_contracts.py tests/test_transport.py tests/test_forecast.py tests/test_spatial.py -> 42 passed
$ npx vitest run --testTimeout=60000 --maxWorkers=1 src/features/forecast  -> 6 files, 30 tests passed
$ npx tsc --noEmit -p . -> 0
$ python -I <scratch>/f.py artifacts/forecast.json
persistence MAE 0.044 MAPE 1.95 / frozen MAE 0.0418 MAPE 1.85
Result sentence on the saved data: "Two simple guesses both miss by about 2%, no more than the signal's own wobble. No clear winner in 8 tests." (variability 2.29 %, paired p 0.83)

Mutations in a scratch copy, src/features/forecast (30 tests)
  F-1 result shown during a replay             1 failed
  F-2 claimed-vs-recomputed block removed      1 failed
  F-3 matches flag forced true                30 passed (expected: FixtureCheck also compares the printed values)
  F-4 chart draws every observed value         7 failed
  F-5 Statistics computed from all windows    30 passed (not caught)
  F-7 computed replaced by claimed             1 failed
```

### Findings
1. `renderer/src/features/forecast/AccuracyPanel.tsx` (`StatisticsBody`): no view test opens Statistics during a replay, so passing all windows instead of the revealed ones goes unnoticed (F-5). `accuracy()` itself is tested and the product passes the replay state (own probe). Weak wiring test.
2. The glossary defines "Wobble" as the change "from one stretch to the next", but `accuracy.ts` computes the spread (standard deviation over mean, 2.29 %) of the window means. The mean step-to-step change is 2.16 %; the sentence holds either way. Low.
3. D-066 weakened some wording, none of it required by F4, F5 or F7: the caveat "Only N windows are scored, so the confidence intervals are wide; treat these as indicative" is gone (left: "Few tests make it wide" in the CI tip and glossary, and the test count); the claimed-vs-recomputed block no longer says its MAE is over all 8 windows, which matters while a replay is part way; an insignificant bias is no longer printed as a number.
4. Not checked: `verify.sh`, the page in a browser.

Verdict: PASS

## Run 13 — whole task after the wobble wording change
Verifier run: 2026-12-24, commit ee02e9f

Windows without WSL: `verify.sh` was NOT run. No browser. Since 80cacf3 the only forecast change is three strings in `AccuracyPanel.tsx` and `accuracy.ts` (wobble wording); no logic, test, backend or artifact change.

### Outcomes
| # | Expected outcome | Test | Independent probe | Result |
|---|---|---|---|---|
| F1 | Eight steps initialised on 1450-1500 | `test_F1_*` | test_forecast rerun: 8 passed; backend unchanged, probe of run 12 | PASS (unchanged files plus the green rerun) |
| F2 | Persistence and frozen, errors, MAE, method | `test_F2_*` | as F1 | PASS (unchanged files plus the green rerun) |
| F3 | Claimed vs computed, expected mismatch, note | `test_F3_*` | as F1 | PASS (unchanged files plus the green rerun) |
| F4 | All windows, one Play button, step in Details, result hidden in replay | `ForecastView.test.tsx` F4 | 30 forecast tests passed; view unchanged, mutation F-1 of run 12 | PASS (view unchanged plus the green rerun) |
| F5 | PRD scores visible with mismatch; MAPE, CI, t-test from revealed windows | `ForecastView.test.tsx` F5, `accuracy.test.ts` | 30 passed; diff read: new wobble wording matches the computed standard deviation over mean; mutation F-5 repeated (Finding 1) | PASS |
| F6 | errorStats equals recomputation | `test_F6_*` | as F1 | PASS (unchanged files plus the green rerun) |
| F7 | Step lines, no undrawn value, lazy Plotly | `chart.test.ts`, `lazyLoad.test.ts`, `PlotlyChart.test.tsx` | 30 passed; chart files unchanged, mutation F-4 of run 12 | PASS (unchanged files plus the green rerun) |
| F8 | Renderer running MSE / RMSE / ranges | none (retired) | unchanged since run 12 | PASS (retired: D-064) |

### Real output
```
$ git rev-parse --short HEAD -> ee02e9f ; git status --short -> only VERIFY.md records
$ git diff --stat 80cacf3..HEAD -> AccuracyPanel.tsx, accuracy.ts, LiveView.test.tsx, App.test.tsx (20 insertions, 3 deletions)
$ npx vitest run --testTimeout=60000 --maxWorkers=1 src/features/forecast -> 6 files, 30 tests passed
$ python -m pytest -q -p winsig tests/test_forecast.py -> 8 passed
$ npx tsc --noEmit -p . -> 0 ; python scripts/check_boundaries.py -> boundary: OK (265 files scanned)
Mutation F-5 (Statistics computed from all windows), scratch copy -> 30 passed (not caught)
```

### Findings
1. Still open from run 12: no view test opens Statistics during a replay (F-5). The product passes the replay state; `accuracy()` is tested.
2. The wobble wording finding of run 12 is resolved.
3. The weakened wording listed in run 12 (window-count caveat, "all 8 windows" label, insignificant bias figure) is unchanged.

Verdict: PASS
