# 04 · Budget and presentation figures

## Owner
backend: backend-engineer (`main/labyrinth_main/features/budget/`) · frontend: frontend-engineer (`renderer/src/features/budget/`)

## Expected outcome
- B1. Live demo: 15 min at $6.10/h → $1.53; two 1-h rehearsals + one slot → $13.73; + $8.10 posted → $21.83 planned; remaining $18.17 of $40 (all recomputed, fixtures).
- B2. Published stella bean: 161 h × 288 processors = 46,368 CPU-h.
- B3. Full-grid stella on Modal: 65,700 steps × 19 s/step at $9.15/h → days and dollars inside the PRD ranges (14–15 d, $3,100–3,200); halved timestep inside (28–30 d, $6,200–6,400).
- B4. GX published benchmark (28 min 1 GPU 4×8; 90 min 4 GPUs 8×16) as `prd-reported` context only.
- B5. Pricing constants exported for the live budget guard (`features/budget/pricing.py`).

Frontend:
- B6. Ledger bar to the $40 ceiling: posted, planned, remaining.
- B7. Scenario cards with headline, derivation and interpretation; prd-reported vs derived distinguished.

> **D-050:** BudgetView is not reachable in the app since D-050 (the owner's decision of 2026-11-30); its outcomes are tested on the component.

## Tests
| # | Test |
|---|---|
| B1–B5 | `main/tests/test_budget.py` |
| B6–B7 | `renderer/src/features/budget/*.test.tsx` |

## Status
DONE (verified on the working tree on 6b2ea94 (D-063), 2026-12-22)

Independent verification passed at `a9b12b2` on 2026-11-22. See the final run in [VERIFY.md](VERIFY.md).

The owner's 2026-11-21 local update (bbf2fc6, D-029) changed the budget label to "PRD base estimate" and the view; reopened 2026-11-21 also by the D-027 integration: the new provenance kind `model` (common.schema.json) widened `ProvenanceKind`, so the B7 test's kind-to-label map in `renderer/src/features/budget/BudgetView.test.tsx` gained `model: 'Model'` (typecheck failed without it; no production code changed, `budget.json` unchanged). Needs re-verification of the owned files. Previously DONE: verified at commit 3faed3a (tasks/04-budget/VERIFY.md, `Verdict: PASS`, external verifier, 2026-11-20).
