# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Labyrinth — agent operating rules

**Start every session by reading `status.md` (state + next steps), then `interface.md` (every contract), `architecture.md` and `decision.md`.**
`status.md` is the single source of truth for what is done, in flight, and blocked. Update it when
you finish anything. If you run out of budget mid-task, write where you stopped in `status.md` first.

## Maintainer
The code is kept and updated by Claude Code working in the owner's checkout. The maintainer orchestrates the agents below, owns
`contracts/`, `scripts/`, the docs and every commit. Engineers, verifiers and reviewers never commit.
- Current work is on the branch `control-loop-hysteresis` of `github.com/bede-lau/Labyrinth`: **push there, not to `main`**.
  Push only when the reviewer agent has approved the change and the tasks it touches are verified again.
- Merging into `main` is the owner's call.

## Commands
Run from the repo root in Git Bash (the Bash tool), with `PYTHONUTF8=1`. Everything runs natively on the owner's Windows PC; there is no CI (D-068).
In PowerShell a bare `bash` is a different program.
```
pip install -r main/requirements.txt && npm --prefix renderer ci
bash scripts/verify.sh [all|main|renderer|boundary|artifacts|docs]   # the gate; PYTHON=<path> picks the Python
npm --prefix renderer run dev                        # UI on :5173 (replay, no backend needed)
npm --prefix renderer run typecheck                  # also: build, test
npm --prefix renderer run -s tokens                  # regenerate tokens.css after editing design/tokens.ts
python -m ruff check main scripts                    # lint
python scripts/check_boundaries.py && python scripts/check_docs.py
cd main && python -m labyrinth_main.build_artifacts  # regenerate artifacts/
cd main && python -m labyrinth_main.server           # API on :8787 (live status)
```
One test:
```
cd renderer && npx vitest run src/shell/App.test.tsx -t "Research menu"
cd main && python -m pytest -q tests/test_heatfield.py -k golden
```
- **Known failures on this PC** are listed by name in `scripts/known-failures-windows.txt`, so `verify.sh main`, `boundary` and `all` exit 2 here.
  Compare by name, not by count: any other failing test is new. Never report a listed one as passed.
  - The hooks in `.claude/settings.json` start with `python3`, which this PC does not have, so they do not run: run the checks yourself.
  - No paid live run from this PC unless the owner says so (D-070). Stop the server or a rehearsal with Ctrl+Break: Ctrl+C can be switched off by
    the shell that started it. Closing its window ends it before it can stop the paid workers.
- Eight renderer test files integrate the physics and take minutes (`loopHeadless.test.ts` alone about 10): `flowArrows`, `heatedEdge`,
  `particleTracks`, `scenarioRegime`, `tm5hLoopSim` in `features/geometry/`; `loopHeadless`, `loopPolicy`, `model` in `features/heatfield/`.
  Run them apart from the rest with `--testTimeout=60000`. The PC has little free memory: at most 2 vitest workers, no browser run alongside.
- Line endings are LF on every OS (`.gitattributes`). Never save a tracked file with CRLF.

## Layout
- `main/` — backend ("main process"): Python. `renderer/` — frontend ("renderer process"): React/TS.
- **Imports between `main/` and `renderer/` are banned.** They communicate only through
  `artifacts/*.json` (validated by `contracts/*.schema.json`) and the HTTP API (`/api/...`).
  Enforced by `scripts/check_boundaries.py` (verify stage + PostToolUse hook, exit 2). The hook needs `python3`; without it, run the script.
- One folder per feature on each side, plus `tasks/<NN-feature>/` holding TASK.md (expected outcomes,
  one test each) and VERIFY.md (external verifier's real output and verdict).
- `contracts/` is owned by the orchestrator. Changing it requires a decision.md entry and updating both sides.

## How the main screen works
The app opens on the W7-X Model (`#/locate`); the other routes are in `renderer/src/shell/routes.ts`. It shows a divertor overheating and the
control coils preventing it, to people who do not know physics: few words, visual cues.
- `features/geometry/GeometryView.tsx` loads `geometry.json` and `heatfield.json`, builds the plasma simulation (`features/heatfield/sim.ts`)
  and attaches the divertor loop (`tm5hLoopSim.ts`). `PlasmaExplorer.tsx` joins the 3D scene (`heatfield/HeatScene.tsx`, `plasmaLayers.ts`)
  to the dashboard (`guard/GuardPanel.tsx`).
- **One simulation drives everything shown.** `guard/guardSim.ts` holds the divertor temperatures, the controller and the banner's state;
  switches, thermometers, chart and 3D labels all read it. Never add a second clock or a second temperature.
- The heat model exists twice: `main/.../heatfield/model.py` is the reference and writes golden checkpoints into `heatfield.json`;
  `features/heatfield/model.ts` is a port that must reproduce them. Change both, and `tasks/10-heat-field/MODEL.md`.
- Parameters come from W7-X literature. Never tune one to make the demo overheat or recover.
- Live runs: `server/` → `features/live_gx/service.py` → `budget_guard.py` + `orchestrator.py` → `modal_backend.py`. The safety invariants are in
  `architecture.md`. In the renderer all `/api/live/*` calls go through `lib/liveStatus.ts`.

## The loop
build → `bash scripts/verify.sh [scope]` → fix → repeat. verify.sh exits **2** on any failure;
where `python3` exists, the Stop hook runs it and blocks with exit 2 until it is green (safety valve after 6 attempts).
A task is DONE only when a separate verifier agent writes `Verdict: PASS` in its VERIFY.md and a
reviewer agent has approved the diff. `scripts/check_docs.py` enforces the VERIFY.md rule: editing any file a DONE task owns
(tests and CSS included) makes that task stale until a new verifier run names the commit, so finish all edits before verifying.

## Agents (`.claude/agents/`)
backend-engineer (main/), frontend-engineer (renderer/), design-lead (renderer/src/design/ + design
review), verifier (external verification, writes VERIFY.md), reviewer (read-only code review).

## Working style
One focused reviewer per area and one verifier per task — no multi-round adversarial panels. What is done and open: `status.md`.

## Honesty rules (non-negotiable)
- Never present replayed or PRD-reported numbers as live or as recomputed.
- Every PRD number is a fixture: claimed vs computed at printed precision; mismatches are displayed.
- Live GX spend is gated by the budget guard against the $40 ceiling; nothing launches implicitly.
