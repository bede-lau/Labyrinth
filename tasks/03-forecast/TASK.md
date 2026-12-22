# 03 · Forecast replay

PRD: predict the next 50-unit local mean from the previous completed window, reveal the archived observations, update and repeat. Using 1450–1500 for initialization, stella MAE **0.0444** vs **0.0423** for a frozen forecast. Show both scores.

## Owner
backend: backend-engineer (`main/labyrinth_main/features/forecast/`) · frontend: frontend-engineer (`renderer/src/features/forecast/`)

## Expected outcome
- F1. Eight steps over [1500,1550) … [1850,1900) on the stella bean trace, initialised on [1450,1500).
- F2. Persistence forecast (previous completed window mean) and frozen forecast (initialisation mean) with per-step absolute errors and MAE; `method` states the exact window-mean definition.
- F3. Fixtures: claimed 0.0444 / 0.0423 vs computed. Window means use the shared edge-interpolated definition (D-013) → ≈0.0440 / 0.0418 — **expected mismatch**, shown in the artifact. The note must state that a sample-and-hold mean reproduces both PRD scores (0.0444 / 0.0423) but breaks the 2.55 archive fixture (D-016).

- F6. `errorStats` (owner requirement 2026-11-21, D-026): `definition` plus, for persistence and frozen, `n`, `mse`, `rmse`, `squaredErrorRange` ([min, max] of e_k²) and `errorRange` ([min, max] of e_k), with e_k = forecast_k − observed_k (predicted − actual) over the scored steps; equal to a recomputation from `steps`; all null when there are no steps.

Frontend:
- F4. (Amended D-048: the owner's redesign 6c4b092 removed "Show all windows" and "Run to end" disabling at completion.) The view opens on all eight saved windows. "Start replay" begins the keyboard-operable Predict → Reveal observed → Update sequence, revealing one observation at a time; observations stay hidden until Reveal. "Run to end" runs the remaining windows, plotting every prediction before its observation at distinct times; it pauses and resumes, and at completion the same button reads "Play from start" and restarts (label amended D-063).
- F5. (Amended D-048: the owner's redesign replaced the MAE display.) An accuracy panel shows each forecaster's MAPE (mean absolute percentage error) with its 95 % confidence interval and a paired t-test, computed from the revealed window means only and labelled as computed here from the archived window means. In the same panel the PRD scores are shown claimed versus recomputed at printed precision, each mismatch flagged (restored D-048; CLAUDE.md honesty rules).
- F7. (Amended D-048: the owner's redesign removed the forecaster selector, the "Absolute error" toggle, the signed error ranges and the steps table.) The primary chart shows Predicted (persistence) and Actual heat flux (Q_gB,i) as step lines over each 50-unit window against time (a/v_th,i), with a text summary; a percentage-error view scores both forecasters. In replay each prediction appears at Predict and its observation at Reveal; no undrawn value is in the chart data, axes, annotations or hover text. Plotly loads lazily.
- F8. (Amended D-048: the owner's redesign no longer displays these statistics.) The model computes MSE, RMSE, the range of MSE (min–max of the squared errors) and the range of errors (min–max of predicted − actual) for each forecaster, running over the scored windows, and equal to the artifact's `errorStats` within the steps' 7-significant-figure rounding once every window is scored; squared quantities print to 3 significant figures, the others to 4 decimals with a sign.

## Tests
| # | Test |
|---|---|
| F1–F3, F6 | `main/tests/test_forecast.py::test_F1_*` … `test_F3_*`, `test_F6_*` |
| F4–F5, F7–F8 | `renderer/src/features/forecast/*.test.ts(x)` (tests named `F4 …`, `F5 …`, `F7 …`, `F8 …`) |

## Status
DONE — verified on the working tree on 6b2ea94 (D-063)

Independent verification passed at `9e017b6` on 2026-11-22. See the final run in [VERIFY.md](VERIFY.md).

Merged 2026-11-21: the owner's local graph redesign (bbf2fc6: the overview graphs all eight windows; replay reveals archived observations on request; the saved artifact retains its claimed and computed scores) combined with D-026 (predicted vs actual, MSE / RMSE / ranges). Reopened 2026-11-21 for the owner's requirement (D-026: predicted vs actual chart, MSE). Previously DONE: verified at commit 3faed3a (tasks/03-forecast/VERIFY.md, `Verdict: PASS`, external verifier, 2026-11-20).
