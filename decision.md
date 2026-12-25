# Labyrinth · decision log

Append-only. Each entry: context, decision, consequences. Reverse a decision with a new entry.

## D-001 · "main" and "renderer" are process names, not Electron
**Context.** The user asked for top-level `main/` and `renderer/` directories with imports banned
between them. The PRD specifies React/TS/Three.js/Plotly UI, Python data prep and Modal workers; it
never mentions a desktop shell. Electron would add a ~100 MB runtime and a download from GitHub
releases that this sandbox may not reach, for zero PRD value.
**Decision.** `main/` = backend process (Python: data pipeline, verification, live orchestration, HTTP
API). `renderer/` = browser UI (Vite + React). The boundary is a process boundary: JSON artifacts + HTTP.
**Consequences.** Replay ships as a static site ($0). If a desktop app is later required, an Electron
`main` would wrap `labyrinth_main.server` as a child process without changing either tree.

## D-002 · Contracts are JSON Schema in a neutral `contracts/` directory
**Decision.** The only shared thing is data: `contracts/*.schema.json`. Renderer may import those JSON
files; nothing else outside `renderer/`. Orchestrator owns `contracts/`.
**Consequences.** Both sides test against the same schema (jsonschema / ajv). No generated code to drift.

## D-003 · Exit code 2 for every gate
**Context.** User requirement: failures exit 2 so the invoking agent is forced back to fix them.
Claude Code hooks treat exit 2 as a blocking error and feed stderr to the agent.
**Decision.** `verify.sh`, `check_boundaries.py`, `validate_artifacts.py`, `check_docs.py` and both hooks
exit 2 on failure or bad invocation; 0 on success. No other non-zero codes.
**Consequences.** CI also fails on 2. The Stop hook has a safety valve (6 consecutive blocks) so an
external blocker cannot trap a session forever; it tells the agent to record the blocker in status.md.

## D-004 · Stop hook, not SubagentStop
**Context.** Backend and frontend agents run concurrently in one working tree. A SubagentStop hook
running the full suite would block agent A on agent B's half-finished work.
**Decision.** Hook the top-level Stop only. Subagents run scoped `verify.sh main|renderer` as their own
loop; the orchestrator runs `verify.sh all` and is blocked by the Stop hook until green.

## D-005 · Commit pinned raw data
**Decision.** Commit the 3 MB of upstream inputs in `data/raw/` with sha256 tests rather than fetching at
build time. Replay must be $0 and offline-capable; the upstream URLs are pinned to a commit anyway.

## D-006 · Deterministic artifacts are committed
**Decision.** Commit `artifacts/*.json`; `verify.sh` regenerates and requires byte equality.
**Consequences.** Renderer development and static deploys never need Python; drift is caught in CI.

## D-007 · The "129 saved stella samples" acceptance test is BLOCKED, not faked
**Context.** PRD acceptance for "Locate the tubes": bean |B| agrees with all 129 saved stella samples to
their printed precision. At the cited stella commit `6f60964d` the only saved W7-X VMEC geometry
outputs are at ρ = 0.7 (torflux 0.49) with 13–25 samples (test_2, test_5, test_7). No 129-sample ρ = 0.8
file exists there.
**Decision.** Validate the field-line tracer against the saved ρ = 0.7 stella geometry (25 samples,
4 significant figures). Record acceptance-129 as `blocked` in the artifact and show it as BLOCKED in UI.
**Unblock.** Provide the stella `.geometry` / `.out.nc` file holding the 129 samples; add it to
`data/raw/` and turn the blocked check into a real comparison.

## D-008 · Forecast fixture does not reproduce; show both
**Context.** Orchestrator pre-check on the pinned archive: the PRD's stated method (persistence forecast
of 50-unit local means, init 1450–1500, 8 windows to 1900) gives MAE ≈ 0.0447 (persistence) and
≈ 0.0419 (frozen) with sample means on half-open windows; trapezoidal means give 0.0443/0.0414. The PRD
claims 0.0444/0.0423. An expanding-mean forecaster happens to hit 0.0444 but its frozen score is still
0.0419 — no single tested definition reproduces both numbers.
**Decision.** Implement the method the PRD *describes* (persistence). Display computed and claimed
MAE side by side with a mismatch flag. Do not tune the method to hit the number.

## D-009 · Archive 300–400 GENE mean is 2.67, PRD says 2.68 — SUPERSEDED by D-013
**Context.** Trapezoidal 300–400 mean of the GENE trace = 2.674 (sample mean 2.675); the PRD prints 2.68.
stella 300–400 = 2.552 → "2.55" matches.
**Decision.** Show computed values with a fixture mismatch flag on the 2.68 claim. Do not round up.

## D-010 · Bean and triangular tube definitions at ρ = 0.8
**Context.** PRD names the tubes by their central cross-section (bean ζ = 0°, triangular ζ = 36°) and
the attached images. The exact stella inputs for the 129-sample run are not in the repo.
**Decision.** Each tube is centred on the outboard midplane (θ* = 0) at ζc, spans one poloidal turn
θ* ∈ [−π, π] (Δζ = 2π/ι), 129 samples. α = −ι·ζc. Revisit when the original stella inputs are provided.

## D-011 · Live GX is code-complete but UNREHEARSED
**Context.** No Modal credentials in this environment; GX must be built for CUDA; the PRD says
feasibility, runtime and accuracy await rehearsal.
**Decision.** Ship orchestrator + budget guard + Modal app definition with a fake backend for tests.
Without credentials the API reports `unavailable` and the UI plays replay. There is no saved GX
rehearsal run, so the fallback label says so and plays the archived stella/GENE evidence instead.
**Unblock.** Modal token + one rehearsal under the budget guard; record its run as the saved run.

## D-012 · PR review
**Decision.** Every task's diff is reviewed by the `reviewer` agent before it is marked DONE. CI runs
`verify.sh` on every push and PR. `.github/workflows/claude-review.yml` adds an automated Claude review
on every PR once the repo owner adds an `ANTHROPIC_API_KEY` secret (not available to this session).

## D-013 · Window means are edge-interpolated time integrals (supersedes D-009)
**Context.** D-009 was based on the orchestrator's pre-check, which averaged with a trapezoid over only
the samples inside [a, b] and divided by their span. The transport agent showed that the proper
time-weighted mean, ∫_a^b Q dt / (b − a) with Q linearly interpolated at the window edges, gives
GENE 300–400 = 2.675 → "2.68", and reproduces all four PRD archive means (2.242, 2.474, 2.55, 2.68).
The PRD was right; the pre-check definition was wrong.
**Decision.** One shared window-mean definition, edge-interpolated, for transport windows, fixtures,
live comparison and forecast. The sample-span value is kept in the fixture note so the sensitivity
(0.0008, ~25× below that window's stderr) stays visible.
**Consequences.** The 2.68 fixture matches. The forecast MAE fixtures (D-008) still do not reproduce
under any tested definition (edge-interpolated ≈ 0.0440 / 0.0418 vs claimed 0.0444 / 0.0423).

## D-015 · Live budget guard prices setup, idle and storage on top of GPU time
**Context.** PRD: "$1.53 for 15 minutes" and "two one-hour rehearsals plus one live slot cost about
$13.73" price GPU time only; the same PRD requires allowing "for setup, idle time, storage and egress"
before each allocation.
**Decision.** The guard estimates rate × (slot + 5 min setup per launch + 5 min idle margin) + $0.10
storage/egress, rounded up to the cent: live slot **$2.65** (hard timeout 1500 s), rehearsal **$7.73**
(4500 s). The allowances are assumptions, not PRD numbers. Worker resources are 4 CPU / 16 GiB each so
the pair matches the priced 8 cores / 32 GiB. Mode stays `unavailable` until a rehearsal is recorded.
Ledger lives outside the repo (`~/.labyrinth/ledger.json`); every launch marks it unreconciled.
**Consequences.** Planned total with the guard: 8.10 + 2 × 7.73 + 2.65 = **$26.21** (PRD's GPU-only plan:
$21.83). Still inside $40. Replace the assumptions with measured values after the first rehearsal.

## D-016 · The PRD used two different window-mean definitions; we keep one (refines D-008, D-013)
**Context.** The 03 forecast verifier tested 4,765 definitions. A time-weighted *sample-and-hold*
(zero-order hold, edge-clipped) window mean reproduces both PRD forecast scores on the stated windows
(persistence 0.044418 → 0.0444, frozen 0.042332 → 0.0423; frozen is only 1.8e-5 from the rounding
edge), but gives stella 300–400 = 2.557 → "2.56" ≠ PRD "2.55". The edge-interpolated mean (D-013)
reproduces all four archive means but neither forecast score. No single definition reproduces all
six PRD numbers. D-008's statement "no tested definition reproduces both" was wrong.
**Decision.** Keep one definition everywhere (edge-interpolated, D-013): consistency across the app beats
matching one number. The forecast fixtures stay `matches: false`, and the fixture note states that the
PRD scores reproduce under sample-and-hold, with values. A test documents the sample-and-hold result.
**Open for the product owner.** If the forecast scores are the acceptance criterion, switch the forecast
feature alone to sample-and-hold and accept that the forecast and transport views then average differently.

## D-017 · Stricter claim gate: no archive window currently permits a saturated-agreement claim
**Context.** Data review found the original gate allowed claims at N_eff ≈ 5, where the stderr is ~40%
low and the stationarity test falsely rejects ~27% of stationary windows. Fixed: Sokal τ with
mean-subtraction bias correction, N_eff evaluated at the one-sigma upper bound of τ, claims need
N_eff ≥ 20, Student-t intervals, stationarity via max(τ_full, τ_residual), and `compare_window` is a
TOST equivalence test (agree only if the 90% CI of the difference lies within ±10% of the archive mean;
otherwise disagree / inconclusive / no claim).
**Consequence.** The archive's autocorrelation time is ~10–20 time units, so even 400-unit windows hold
~12–14 effective samples: every archive window shows "saturated claim: not allowed", and stella vs
GENE on 1500–1893.765 is "no claim". This is the honest answer for these trace lengths, and it is what
the PRD's "claim saturated agreement only for a covered stationary window with sampling uncertainty"
implies. A live GX run would need a longer covered window than the archive's 100-unit PRD windows.
**Why not lower the N_eff threshold.** Reviewer Monte-Carlo: at N=277/τ=11 samples the gate opens in ~6.7%
of runs, and coverage *given* a claim is only 62.5% — the estimator opens exactly when it has underestimated
τ. Conditional coverage reaches 88% at N≈600 and 94% at N≈1000, so a live run needs roughly 3–5× the archive's
τ-normalised window length before any saturated-agreement claim. Indicative stationarity verdicts are
serialised as `null` (undecidable), never `true`.

## D-018 · Saved rehearsal runs have a contract
`contracts/live-run.schema.json` describes `GET /api/live/runs/<savedRunId>`; phases are live-status
snapshots. The "playing saved GX run" label is only used when such a run exists and qualified.

## D-020 · The maintainer's machine is Windows; every gate runs inside WSL, line endings are LF
**Superseded by D-068**, except the LF line endings.
**Context.** The build moved from a Linux container to the owner's Windows 11 checkout (2026-11-20). Findings on arrival:
(1) git's `core.autocrlf=true` checked every text file out as CRLF, which breaks the bash gates, the byte-equality check
`artifacts:fresh` and anything sha256-pinned; (2) Windows had no Node, no Python deps, no native `bash`, and `git` only inside
GitHub Desktop; (3) the hook commands used `$CLAUDE_PROJECT_DIR`, which PowerShell expands to nothing, so the PostToolUse hook
failed on every edit and the Stop hook silently did nothing; (4) the live-GX safety tests send real SIGINT/SIGTERM, which Windows
cannot deliver to a handler. Porting the gates to Windows would have meant skipping exactly the money-safety tests.
**Decision.** Keep one execution environment, the same as CI (Ubuntu): WSL. `.gitattributes` forces LF on every OS.
`scripts/setup-dev.sh` installs a user-local toolchain in WSL (uv, venv with the pinned deps, Node 22, sha256-checked, no sudo,
nothing on Windows). `scripts/dev.sh <cmd>` puts it on PATH and is a transparent wrapper elsewhere. Hooks are launched through
`python3 -c` (valid in bash and PowerShell); `scripts/hooks/stop_launcher.py` runs `stop_verify.sh` in WSL on Windows and maps every
failure to exit 2 (D-003). The PostToolUse hook also matches `PowerShell`. `scripts/probe-copy.sh <name>` gives verifiers an isolated
copy for mutation tests, so parallel agents never mutate the shared tree (this replaces the unadopted D-014 idea).
**Consequences.** Commands are prefixed `wsl.exe -e bash scripts/dev.sh …` on this machine and unchanged on Linux/CI. Hook edits
in `.claude/settings.json` only load in a new session; a session started before the fix still sees the old PostToolUse error
("can't open file …post_edit_boundary.py") — ignore it and run `scripts/check_boundaries.py` through the wrapper instead.
Python is 3.12 in WSL vs 3.13 in CI (both ≥ the required 3.11); Node is 22 in both.

## D-021 · Commits go straight to `main`, after green gates and reviewer approval
**Amended:** work goes to the branch named in `CLAUDE.md`, not to `main`; what counts as green there is in D-068.
**Context.** The first push (owner's GitHub sign-in, 2026-11-20) published the hand-over branch and fast-forwarded `main`.
The owner chose "straight to main" over branch-then-main and over GitHub pull requests (no `gh` CLI on this machine).
**Decision.** The maintainer commits and pushes to `main` only. Before each push: `verify.sh all` exits 0 and the `reviewer`
agent has approved that change (D-012 still holds; the review happens on the working tree / local commits instead of on a PR).
Engineers, verifiers and reviewers never commit. `claude/focused-cori-6s5ucw` stays on GitHub as the hand-over snapshot.
**Consequences.** `main` can carry tasks that are not `DONE`; `status.md` §2, not the branch, says what is verified.

## D-022 · A task is DONE only on a genuine, whole-task, current PASS (replaces the phrase list in `check_docs.py`)
**Context.** Scaffold review SC-5: the DONE gate accepted a final `Verdict: FAILED` / `**Verdict: FAIL**` / `Verdict: PARTIAL` after an older PASS,
accepted verdicts that predated later fix rounds, and its "partial verification" phrase list was trivially dodged.
**Decision.** `scripts/check_docs.py` requires, for a task whose Status is DONE:
1. *Verdict.* The last line with "verdict" among its first three words must be exactly `Verdict: PASS` and must be the last non-blank line of `VERIFY.md`.
2. *Coverage.* The final run (everything after the last `Verifier run` line) has an outcome table (header ending `| Result |`) with a row for every outcome ID
   under TASK.md "## Expected outcome", each Result cell starting with `PASS`.
3. *Currency.* The last `Verifier run: <date>, commit <sha>` line names the verified commit; the files the task owns (backticked paths under TASK.md `## Owner`,
   at least one, each must exist) are identical in that commit and in the working tree, with no untracked file under them. So the final run is always on a committed tree.
4. *No history.* `.git` present but git cannot answer (missing, shallow, unknown sha) → exit 2 (`ci.yml` now checks out with `fetch-depth: 0`). No `.git` in a
   `scripts/probe-copy.sh` copy (marker `.labyrinth-probe-copy`) → stderr warning, rules 1–2 still decide. No `.git` anywhere else → exit 2.
**Consequences.** Any change to a task's owned files after its verified commit reopens the task until a verifier runs again: a passing task that a later fix round
touches is no longer DONE-able (01, 03, 05 after wave 2). Every TASK.md needs backticked owned paths under `## Owner`. Verifiers follow the format in `.claude/agents/verifier.md`.

## D-023 · Contract tightenings: ranges, check basis, spatial fixtures, blocked acceptance, float64 check, guard plan
**Context.** `interface.md` §10 listed known contract gaps, and the wave-2 frontend engineers had to work around them with constants and
prose parsing: budget range fixtures overloaded `claimed` with a midpoint the PRD never printed (a renderer could show it as a PRD figure);
spatial had no `fixtures` array, so its pills and "4/4" tally were hard-coded; the geometry schema *permitted* `acceptance129: passed`;
the float64 stella comparison existed only as prose (the UI regex-scraped it); the live guard's plan (D-015: $2.65 / $7.73 / $26.21) was
duplicated as renderer constants; which fixtures are arithmetic-only re-checks of PRD-reported inputs was hard-coded at call sites; and
`live-run.schema.json` had no top-level `additionalProperties: false`.
**Decision.** One coordinated contract change (both sides and the artifacts in the same commit; `schemaVersion` stays `1` because no
deployed consumer exists and the renderer and artifacts always ship together):
1. `common.fixtureCheck` gains optional `claimedRange: [lo, hi]` (the `window` shape) and optional `basis: "data" | "arithmetic"`.
   `claimed` becomes `number | null`; **when `claimedRange` is present `claimed` must be `null`** (schema `if/then`), and `matches` means
   `lo ≤ computed ≤ hi`. `basis: "arithmetic"` marks a check that only re-does arithmetic on PRD-reported inputs (no data in the repo);
   absent means `"data"`. The renderer renders the range when present and takes the basis from the artifact, never from a call-site list.
2. `spatial` gains a required `fixtures` array (`common.fixtureCheck`): at least the 1.27× speedup (basis arithmetic) and the 4-of-4
   controlled runs (`matches: null`: not recomputable here). Pills and tallies in the spatial view come from these and from `runs`.
3. `geometry.validation.acceptance129.outcome` is `const "blocked"` until the 129 stella samples exist (D-007). Unblocking it is a
   schema change with its own decision entry.
4. `geometry.validation` gains a required `float64Reference` object: `samplesCompared`, `tolerance`, `maxAbsError`, `maxRelError`,
   `allWithinTolerance`, `source` — the float64 `EXPECTED_OUTPUT…out.nc` comparison that the backend already performs.
5. `budget` gains a required `guardPlan` object produced by the backend from the live budget guard (single source, D-015):
   `slotEstimateUsd`, `rehearsalEstimateUsd`, `slotHardTimeoutS`, `rehearsalHardTimeoutS`, `plannedTotalUsd`, `assumptions` (string).
   The renderer drops its D-015 constants and still compares against the live snapshot's estimate when a backend is reachable.
6. `live-run.schema.json` gets top-level `additionalProperties: false`.
7. (Follow-up, review round.) Saved-run ids in `live-run.schema.json` and `live-status.schema.json` `fallback.savedRunId` match what the
   server creates and serves: `^(rehearsal|live)-[0-9a-f]{12}$` (was `^[A-Za-z0-9_.-]{1,80}$` and unchecked).
**Consequences.** `interface.md` §10's list becomes empty except the known PRD-side mismatches. Every producer and consumer test changes
with the contract (interface.md §9). The 129-sample acceptance can no longer be marked passed by an artifact alone.

## D-024 · The live comparison with the archive is computed by the backend and carried in live-status `comparison` (closes cross-RX-2)
**Context.** PRD "Check transport": "Compare time-weighted means on 200–300 and 300–400 when covered. Claim saturated agreement only for a
covered stationary window with sampling uncertainty." New GX bean samples were converted to archive units and overlaid, but nothing compared
them with the archive; the live provenance said "Live comparison NOT computed". The statistics already exist and are verified (D-013 window
mean, D-017 gate: Sokal stderr, half-split stationarity, N_eff ≥ 20 at the τ upper bound, TOST `compare_window`).
**Decision.**
1. `contracts/live-status.schema.json` gains an optional, closed `comparison` object. Every snapshot of a session (the orchestrator's) carries it;
   the gate's snapshot with no session omits it. Fields: `tube` (`"bean"`), `nSamples`, `tStart`/`tEnd` (the bean samples' span in archive units,
   null without samples), `marginFraction` (0.10, the TOST margin as a fraction of |archive mean|), `method`, `saturatedClaimAllowed`, `reason`, `windows`.
2. `windows` holds exactly the two PRD windows, 200–300 then 300–400, or is empty when the comparison could not be computed (`reason` says why;
   a status answer never fails because of it). Each window: `window`, `covered`, `nSamples`, `mean`, `stderr`, `stderrApproximate`, `nEff`,
   `nEffLower` (N_eff at the one-sigma τ upper bound: the gate's value), `stationary` (`true | false | null`, null = undecidable, as in
   transport `windows[]`), `saturatedClaimAllowed` (the live trace's own gate on that window: covered ∧ stationary ∧ finite stderr ∧ nEffLower ≥ 20,
   the same meaning as transport `windows[].saturatedClaimAllowed`), `detail` (the `window_stats` text) and `archive`: exactly two entries,
   `stella` then `GENE`, each `{code, mean, stderr, delta, verdict, reason}` where `delta` = live mean − archive mean (null when either is missing)
   and `verdict` ∈ `agree | disagree | inconclusive | no claim` is `transport.compare.compare_window(live, archive, window)` unchanged.
   Schema `if/then`: a window with `covered: false` has `mean`, `stderr`, `nEff`, `nEffLower`, `stationary` null and `saturatedClaimAllowed` false.
3. Top-level `saturatedClaimAllowed` is true **only** when at least one window has verdict `agree` against at least one archive trace (`agree` already
   requires both sides to pass the gate). Consumers show a claim only when the flag is true **and** an `agree` verdict is present; a flag that
   disagrees with the verdicts is shown as an inconsistency, never as a claim.
4. The backend computes it from every bean sample received in the session (already converted, t×√2, Q÷2√2), against the committed archive
   traces (`transport.archive.load_trace`), with `transport.stats` and `transport.compare` only — no second definition. It is recomputed when the
   bean sample count changes and cached otherwise. The provenance's "Live comparison NOT computed" sentence is removed.
5. The renderer shows the comparison only when `isLive` (a valid, fresh snapshot with `mode === "live"`), with the archive table's honesty rules:
   "undecidable" for null stationarity, "not covered" and "—" for nulls, approximate stderr marked as a lower bound, the claim "not allowed" with its
   reason, signed deltas, and stella and GENE never shown as agreeing with each other.
**Consequences.** With the committed archive no verdict can be `agree`: every archive 200–300 / 300–400 window is undecidable and its N_eff is not
established (the bias-corrected Sokal estimate does not converge; GENE's uncorrected fallback gives only N_eff ≈ 6 and 10), so the ≥ 20 gate is
not met (D-017): `compare_window` answers "no claim" whatever the live trace does, and `saturatedClaimAllowed` stays false. That is the honest answer
for 100-unit archive windows, and the reason is shown. The live mean, its uncertainty, its own gate and the deltas to both archive means are still
shown. Tests drive the other verdicts with injected synthetic archive traces. `schemaVersion` stays 1 (optional field; saved runs written before
this decision stay valid). The renderer's validator in `renderer/src/lib/liveContract.ts` changes, so tasks 02, 06 and 09 are re-verified.

## D-025 · N_eff never exceeds the samples in the window: τ_int is floored at half a sample (refines D-017)
**Context.** The 06 verifier (finding F4-1, 2026-11-21) showed that with a few noisy samples the bias-corrected Sokal estimate can
converge at lag 1 with a negative lag-1 autocorrelation, giving τ_int below the white-noise value of ½ sample. N_eff = (N − 1)/(2 τ_int)
then exceeded the number of samples in the window (up to ~250×), the stderr fell below s/√(N − 1), and the N_eff ≥ 20 claim gate opened on
12–25 white-noise samples in 13–38 of 200 seeds; 14 live samples gave "agree" against an archive at the live mean in 19 of 200 seeds. The
archive never showed it (its 200–400 windows never establish N_eff), but D-024 made it reachable: a sparse live GX trace could claim
saturated agreement.
**Decision.** `transport.stats.sampling_error` floors τ_int at `TAU_INT_MIN` = ½ sample once the Sokal window is accepted (bias-corrected path
and uncorrected fallback; a converged estimate ≤ 0, i.e. lag-1 correlation ≤ −0.5, is floored too instead of being reported as "window not
reached"). So N_eff ≤ N − 1 and the stderr is never below the independent-samples value. For a floored τ the Madras–Sokal upper bound uses the
window the floor itself needs (M = ⌈5 × ½⌉ = 3), not the raw lag. The gate (N_eff at the τ upper bound ≥ 20) then needs ≈ 34+ white-noise samples.
`half_split_test` caps only its reported N_eff (and the df taken from it) at N − 1; its se keeps the unfloored τ, because flooring it widened se
and dropped the white-noise false-rejection rate from ≈ 5 % to ≈ 1 % at N = 40, letting more drifting windows pass as stationary (review R1).
A floored estimate is named in the window's detail text ("raised to the floor of 0.5 sample … D-025") and in `METHOD_SUMMARY`. Anti-correlated
traces whose true N_eff exceeds N are treated conservatively; heat-flux turbulence gives no reason to credit that.
**Consequences.** No archive number, fixture or verdict changes (every archive estimate is above the floor): only text in the seven
`stationarityDetail` strings of `transport.json` changes (METHOD clause; "no usable full-window Sokal tau … not converged, or not positive").
Positively correlated large-N traces are unchanged (the AR(1) N = 1000 / 2000 rows are bit-identical; the calibration test still claims).
Large-N white noise hits the floor in about half of the seeds (N = 1000: 106 of 200), raising its stderr by up to 16 %, the safe direction; its
claims (185 of 185) and coverage (0.940) are unchanged (02 verifier run 6). Tests: `test_T3_n_eff_never_exceeds_…`
(1000 white-noise windows of 12–25 samples, the alternating case, the M = 3 bound), `test_T3_half_split_keeps_its_level_on_short_white_noise`
(3000 windows, false rejection 0.039) and `test_L11_a_sparse_live_trace_never_claims_…`; 7/7 mutants caught. Task 02 is re-verified (its owned
`transport/stats.py` changed); task 06's owned files are unchanged. Still open (D-017 limit, unchanged): positively correlated sparse traces can
open the gate below 20 true effective samples (AR(1) τ = 2 samples, N = 60: ≈ 11 % of runs).

## D-026 · Forecast replay draws predicted vs actual heat flux and reports MSE (owner requirement 2026-11-21)
**Context.** The owner's requirement (`design-artifacts/requirements-2026-11-21/`, page 4 and the typed text): "Replace the current graph on the
forecast replay tab with this graph of predicted heat flux and actual heat flux (2 lines) against time. Show MSE, and range of MSE (mean square
error). Give range of errors against predicted and actual heat flux difference." The tab's main display was the steps table.
**Decision.**
1. `forecast.json` gains a required `errorStats` object: `definition`, and for `persistence` and `frozen` each `n`, `mse`, `rmse`,
   `squaredErrorRange` = [min, max] of e_k², `errorRange` = [min, max] of e_k, with e_k = forecast_k − observed_k (predicted − actual) over the
   scored steps (all null when there are none). main/ computes it from the same `steps` (no new window-mean definition, D-013/D-016 unchanged;
   the MAE fixtures are unchanged).
2. Interpretation, recorded so the owner can correct it: "range of MSE" = the spread of the per-window squared errors the MSE averages
   (min–max of e_k²); "range of errors" = min–max of the signed predicted − actual differences. RMSE is added so the error has the flux's units.
3. The renderer replaces the steps table, as the primary display, by a Plotly chart: heat flux (Q_gB,i) against time (a/v_th,i), two step lines
   over each 50-unit window, **Predicted** (persistence by default, a selector offers frozen) and **Actual** (the archived observed window mean).
   The Predict → Reveal → Update replay (F4) drives it: a value is plotted only once predicted or revealed. MSE, RMSE and both ranges are shown
   for the selected forecaster, running over the scored windows (a window counts at its Update, like the running MAE); once every window is
   scored they equal `errorStats`. The table stays under a disclosure (keyboard
   and screen-reader users, exact values).
**Consequences.** Contract change → task 03 reopened (outcomes F6–F8) and re-verified. No other artifact changes.

## D-027 · Heat & field: real VMEC geometry and |B|, an illustrative edge heat model, schematic diverters (owner requirement 2026-11-21)
**Context.** The owner asks for a 3D interactive W7-X model: a temperature heat map (red hottest → yellow coldest), hover read-outs of temperature
and |B|, a cross-section with an angle slider, four diverters at 0, π/2, π, 3π/2 with a temperature side panel, magnetic-field adjustment toggles
that show the heat flow moving, a moving |B|-against-angle graph linked to the 3D model with a frozen snapshot, |B| colour-coded dark blue
(strongest) → green (weakest), the loop "heat map → predict → change the field → new heat map", and the equation used to predict heat movement
(`design-artifacts/requirements-2026-11-21/`). This repo holds no measured or simulated W7-X temperature, divertor-load or coil-response data,
and the PRD says simulated magnetic corrections need a validated coil response, state transfer across equilibria and matched divertor and
core-energy measurements — that remains true.
**Decision.**
1. A new view **Heat & field** (route `#/heat`) and feature `heatfield` on both sides (task 10). "Locate the tubes" is unchanged: its PRD rule
   "unsampled regions stay gray" forbids painting the whole torus with data there.
2. Real data, provenance kind `derived`: R, Z and |B| (tesla) on surfaces ρ = 0, 0.125 … 1 × 48 θ × 72 φ from `wout_w7x_kjm.nc` with the
   existing VMEC reader, and eight LCFS field lines from the existing straight-field-line tracer.
3. Temperatures, heat fluxes and tile temperatures come from an **illustrative reduced edge heat model** (`tasks/10-heat-field/MODEL.md`):
   explicit anisotropic diffusion on the LCFS along the field-line pitch ι and across it with D⊥ ∝ (B0/B)², relaxation to a pedestal
   temperature, sinks at Gaussian diverter footprints, a control-coil perturbation ε·B that sweeps the strike line, and lumped tile temperatures.
   A new provenance kind **`model`** (common.schema.json): parameters chosen for illustration, not fitted to measurements; not a simulation of
   W7-X. The view labels every model number with it; |B| is labelled VMEC, with the illustrative coil perturbation added while a coil is on.
4. Diverters as the owner drew them: four, at φ = 0, π/2, π, 3π/2, black, with the note "schematic positions — W7-X has ten divertor units
   (upper and lower in each of its five field periods)".
5. Interactivity (toggle a coil at any moment, play/pause, predict from the current state) needs the model in the browser. main/ owns the
   reference implementation (Python), the grids and golden checkpoints in `artifacts/heatfield.json`; the renderer's TypeScript port reads all
   grids and parameters from the artifact (no duplicated constants) and must reproduce every golden checkpoint to `relativeTolerance` (2e-6:
   the artifact rounds to 7 significant figures and the reference consumes the rounded inputs). MODEL.md, both implementations and the golden
   values change together. This is no import between main/ and renderer/: the artifact is the only channel (D-001).
6. "Parallelism predicts future heat flux movements" (page 1): the Predict step runs this reduced model ahead from the current state. The
   GENE-X spatial-parallel run cannot predict anything here (no checkpoints in the repo, task 05); the view says so.
7. Colours as the owner specified: temperature yellow (coldest) → red (hottest), |B| green (weakest) → dark blue (strongest); the design system
   owns both ramps (tokens, both themes, lightness monotonic). Gray stays reserved for unsampled/context.
**Consequences.** New contract `heatfield.schema.json`, manifest id `heatfield`, provenance kind `model` (design-system status, app-shell legend),
a seventh route. Tasks 08 (D6) and 09 (A1, A6) reopened and re-verified; task 10 new. The PRD's later-milestone sentence still stands: this is an
illustration of the loop, not a validated magnetic correction.

## D-028 · Build clarifications for D-026 and D-027 (2026-11-21)
**Context.** Building and reviewing D-026/D-027 settled points MODEL.md and the contracts had left open.
**Decision.**
1. Tuning (MODEL.md "Tuning"): only `tileGain` changed, 100 → 165 °C per MW m⁻² (`heatFluxScale` stays 0.2). At 3 s with coils off D1 and D4
   are above the 1200 °C limit and D2, D3 below; with all coils on from 0 s all four are below. Stability number 0.7355 (≤ 1).
2. Coil state at step n = the coil-schedule entry with the largest `fromStep` ≤ n; it drives step n → n+1 and the diagnostics of the state after
   n steps. Both implementations take φ_k from `diverters.items[k].phi` and θ_d from `diverters.thetaCentre` as written (7 significant figures).
3. Contracts tightened: `heatfield.provenance.kind` is pinned to `model` and `geometryProvenance.kind` to `derived` (model output can never be
   labelled as data); a forecast `errorStat` has all-null values exactly when n = 0.
4. Axis |B| in `heatfield.surfaces[0]` varies with θ by up to 0.03 T (1.1 %, stella's half-grid extrapolation); stated in
   `geometryProvenance.verification.details`. The model uses only the LCFS.
5. Task 08 D6: temperature vs the frozen Locate-the-tubes |B| ramp cannot be separated under protanopia/deuteranopia in the light theme (its ochre
   strongest end has the lightness of the orange any yellow → red ramp passes through). D6 now asks ΔE00 ≥ 8 in normal vision, the yellow ends
   ≥ 8 apart for every viewer, and separate views with separate colour bars.
6. Forecast statistics run over the scored windows (a window counts at its Update, as the running MAE does). The owner's two-line chart
   must not hide behind 24 clicks: a "Run to end" control steps every remaining window in the Predict → Reveal → Update order, and the
   replay panel moves above the final scores (DOM order); a one-line pointer at the top of the replay keeps the PRD MAE mismatch visible.
**Consequences.** MODEL.md, tasks 03 and 08 wording updated; no artifact values change except the text fields named above.

## D-030 · Merge pushed to main before its review and verifiers, at the owner's request (2026-11-21)
**Context.** The owner chose "Combine both, merge": the owner's redesign bbf2fc6 plus branch `heat-field`. While the two frontend engineers were finishing
the forecast and shell conflict resolution, the owner said: "wrap up and push and commit the code anyways others will take over and write the handover
file". At that point every conflict was resolved and `verify.sh all` passed apart from one gate self-test that flaked once (it passed alone and on a rerun).
**Decision.** Commit the merge and push it to `main` as is. Not done: the one review of the merge resolution, and the verifiers for 00, 01, 03, 04, 05,
06, 08 and 09 (all VERIFYING). This follows D-019: the commit is labelled, status.md HANDOVER lists exactly what is unverified, and no task is marked
DONE that was not verified (task 10 was verified at ca1871b; its files are unchanged by the merge).
**Consequence.** The next maintainer starts from status.md HANDOVER, items 1–3.

## D-014 · (not adopted) "Wave mode" for the orchestrator's Stop hook
**Context.** With parallel agents editing one working tree, the Stop hook (`verify.sh all` on the shared tree)
repeatedly blocked the orchestrator on files it must not touch. A proposal to verify committed HEAD in a clean
temporary worktree while a wave was in flight was **declined by the permission system and not applied**; the number
D-014 was never used for a real change. Workaround used: wait in-turn for agents' loops to go green.
**Open.** Options for the next orchestrator: run agents sequentially, give each agent its own `git worktree`, or adopt wave mode with the owner's approval.

## D-019 · Build stage ended early at the owner's request; unverified work committed with labels
**Context.** After repeated usage-limit interruptions the owner asked to wrap up, write `interface.md` and hand over
(2026-11-20). Until then the rule was "commit only after verifier PASS + reviewer APPROVE".
**Decision.** Everything was committed, in separate, explicitly labelled commits (verified backends / live GX UNVERIFIED /
design system pending / frontend WIP UNVERIFIED). `status.md` §2 is the truth about what is verified. No task is marked `DONE`.
**Consequence.** Do not read the presence of code in `main/` or `renderer/` as verification: check the VERIFY.md and status table.


## D-029 · Use the saved local stella and GENE-X verification evidence
(Written as D-026 on the owner's other machine, commit bbf2fc6. Renumbered at the 2026-11-21 merge because branch `heat-field` had already used D-026..D-028.)

The bundled Modal stella bean geometry and input are the 129-sample reference at ρ 0.8. Recompute the printed-field and toroidal-angle comparison alongside the existing ρ 0.7 checks. The acceptance contract still reads blocked records from earlier replays.

Read the saved checkpoint bounds and traced GPU mapping for the Dommaschk replay. Recompute the means and 39-value reference check for each controlled run. Timing and kernel activity come from separate recorded experiments. Spatial fixture contracts accept both derived and earlier PRD-reported figures.

The budget uses “PRD base estimate” for the GPU, CPU and RAM calculation. The guard estimate includes additional allowances.

## D-031 · Heat model version 2: a sheath heat-flux law, physical edge temperatures, no heat transfers (owner, 2026-11-25)
**Context.** Asked whether the Heat & field / W7-X model "obeys physics", the maintainer found that it does in its geometry
and |B| (VMEC) and in the shape of its transport equation, but not in its numbers: a 1 keV LCFS (W7-X: ~0.1 keV), a free
heat-flux scale W_q, and "heat transfers" that moved a fraction of one diverter's load onto another, which nothing in a
stellarator divertor can do. The owner chose: remove the transfers; a physical retune, not a mere rescale.
**Decision.**
1. MODEL.md version 2. The edge temperatures and sheath-law inputs are physical orders of magnitude; the transport,
   footprint, coil and tile parameters remain illustrative. Step 10 becomes the sheath heat-transmission law with two-point pressure balance,
   q_k = (γ/2)·n_u·e·T·c_s(T_t)·sin α·(B/B_0)·g_k, c_s = √(2eT_t/m_i); T_ped 0.1 keV, T_t 0.02 keV, γ 7, hydrogen.
   The unit conversions (keV, amu, MW) are artifact parameters, so neither implementation holds a numeric constant (H8).
   `heatFluxScale` is gone; `tileGain` returns to MODEL.md's 100. Contract `heatfield.schema.json` lists the new
   parameters (sheathGamma, nSep, ionMass, incidence, keV, amu, MW).
2. Tuning: only `nSep` (1e19–6e19 m⁻³) and `incidence` (1°–4°), within those ranges. At the starting values (4e19, 2°)
   no tile reaches the 1200 °C limit (~4.4 MW/m², ~450 °C). Only a narrow band near the top of both ranges
   (n_u·sin α ≳ 0.93× the top value; tiles are linear in it) gives the regime the view needs; the corner (6e19, 4°) was taken (coils off: D1/D4 ~1290 °C at ~13 MW/m², above the 10 MW/m² W7-X target design load). The owner did not
   pick an operating point when asked; the maintainer chose this high-power case, which the summary, the limitations
   and MODEL.md state plainly. It is two parameter values to change.
3. Heat transfers are removed from the renderer: load balancer, transfer dashes, tracer routes, label endpoints, the
   loop's transfer weighing and the "Demo transfer" button. The coils' strike-line sweep is the only control.
4. Known and stated, not fixed: the deposited heat flux is not energy-coupled to the plasma's exhaust term (as in
   version 1), the sheath/two-point/lumped-tile pieces are textbook simplifications, the four diverters stay schematic,
   and the coil response stays unvalidated.
**Consequences.** `artifacts/heatfield.json` regenerated (geometry bytes unchanged; the model block and goldens new) and
its manifest digest updated. Tasks 08, 09 and 10 are reopened until re-verified. The artifact was rebuilt natively on
Windows with the pinned requirements; the unchanged model rebuilt byte-identically there first, so the build is the
reference build, but `verify.sh` (WSL, D-020) has not run on it.

## D-032 · Heat model version 3: two-point scrape-off layer, energy conserved (owner, 2026-11-25/26)
**Context.** The owner's goal is a model "as physics accurate as possible" and chose energy conservation as the next
gap to close. Checking it showed that version 2 could not conserve energy as built: its edge temperature relaxed to a
fixed T_ped (no heat flows once it is reached) and a physical edge layer drains on microsecond time scales, far below
the 1 ms step, so honest rates would need ~1000× smaller steps. Options put to the owner: the two-point model
(quasi-steady edge), a quasi-steady 2D map, or explicit tiny steps. The owner chose the two-point model and then the
operating point 6 MW heating, 30 % radiated, 0.10 m² wetted area per divertor. From then on the owner asked the
maintainer to decide without asking.
**Decision.**
1. MODEL.md version 3. A fixed heating power P_heat crosses the LCFS; each divertor takes its toroidal sector's share
   less the radiated fraction; the peak target load is that power, compressed with |B| at the strike line, over the
   wetted area. Energy is conserved by construction. Each divertor's scrape-off layer is the two-point model: Spitzer
   conduction (κ_0 = 2000 W m⁻¹ eV⁻⁷ᐟ², ν = 7/2) over a 200 m connection length, sheath (γ = 7) and pressure balance
   with n_u = 4e19 m⁻³ and α = 2°, solved by a fixed 20-iteration fixed point. The edge is quasi-steady; only the
   tiles evolve. The LCFS map draws the two-point drop into each footprint (an illustration, not a 2D transport
   solution); the cross-section's edge reference is the plane's upstream temperature.
2. Removed parameters: Tped, tauE, Dpar, Dperp0, tauDiv, Ttarget. Added: Pheat, fRad, wettedArea, connectionLength,
   kappa0, conductionExponent, twoPointIterations (Spitzer's exponent and the iteration count are data, so neither
   implementation holds a numeric constant, H8). Contract `heatfield.schema.json` updated.
3. The W7-X view's heating scenario (`heatedEdge.ts`) becomes a relative heating power density (same start-up ramp,
   heating sector and core modulation as before; the rotating θ pattern is dropped, since only the toroidal
   distribution reaches the divertors). Its power is SCENARIO_POWER = 1.25 × P_heat: 7.5 MW mean, 6.6–8.4 MW. At the
   nominal 6 MW its five divertors peak at ~1110–1160 °C and the control loop would never act; the maintainer chose
   the factor so the coils are needed. The view states it in a line computed from the code ("Heating scenario
   (model): …; chosen so the field coils are needed."). The colour ranges come from the start state's coldest and
   hottest values; the stability notice is the tile update's Δt/τ_tile.
4. Known and stated: no volume losses other than one radiated fraction, no detachment, electrons-only conduction,
   T_e = T_i at the sheath; four schematic divertors carry about 2.5× a real unit's power; footprint, coil and tile
   parameters illustrative; lumped tile.
**Consequences.** Artifact and goldens regenerated natively (as in D-031); tasks 08, 09 and 10 stay reopened until
re-verified; `verify.sh` is not run (the owner chose to skip WSL).

## D-033 · Heat model version 4: conducting CFC tiles with a water-cooled heat sink (maintainer, 2026-11-26)
**Context.** The owner asked to make the tiles physical ("do that and continue until most of the things are
physical") and to decide without asking. Version 3's tile was lumped: T relaxed to T_cool + K·Q with τ_tile = 1 s,
two tuned numbers with no material behind them.
**Decision.**
1. MODEL.md version 4, step 11: every strip cell of every divertor holds N_z = 6 finite-volume cells through a 6 mm CFC
   armour (the machined NB31 thickness of the W7-X target elements). ρ c(T) ∂T/∂t = ∂_z(k(T) ∂_z T); the load enters
   the surface, the back loses (T − T_cool)/(dz/2k + R_sink) to the water. k(T) = k_ref/(1 + (T − T_ref)/T_k) with
   350 W m⁻¹ K⁻¹ at 20 °C and ~170 at 800 °C; c(T) = c_∞ − (c_∞ − c_ref) exp(−(T − T_ref)/T_c), 710 → ~1600 J kg⁻¹ K⁻¹ at
   800 °C; ρ = 1900 kg m⁻³ (approximate NB31/graphite fits). R_sink = 4.5e-5 m² K W⁻¹ is an effective lumped resistance
   of the Cu interlayer, CuCrZr heat sink and water film, not calibrated: it puts the CFC/Cu interface at ~1000 °C at
   22 MW/m², consistent with element tests in which the interlayer approached its ~1100 °C melting point above
   22 MW/m². Cooling water 30 °C (the design inlet). The reported tile temperature is the
   surface, S[0] + q dz/(2k).
2. Removed parameters: tileGain, tauTile. Added: tileThickness, tileCells, tileDensity, kRef, kScale, cpRef, cpHigh,
   cpScale, Tref, sinkResistance. Contract and both implementations updated; the renderer state carries the tile
   cells (`slab`) besides the surface temperatures (`tiles`). The stability number is Δt·G_max/(ρ c_ref dz), G_max the larger outflow conductance of an inner (2k/dz) or the
   back cell (k/dz + 1/(dz/2k + R_sink)): 0.519 (review: the back cell was first left out).
3. Operating point: with the physical tile 6 MW no longer passes the 1200 °C limit (D1 1035 °C at 3 s), so P_heat
   becomes 7.5 MW (inside its 2–8 MW range): coils off at 3 s D1 1346, D2 1089, D3 1074, D4 1337 °C
   (16.2/13.5/13.4/16.1 MW/m²); all on 549/451/427/545 °C. The W7-X view keeps SCENARIO_POWER = 1.25 (now 9.4 MW mean,
   8.2–10.5 MW): at 1.0 its five targets never reach the limit. The view's footprint colour scale uses the load whose
   steady surface temperature is the limit (closed form with k(T)).
4. Known and stated: 1D through the thickness (no lateral conduction along the strip, no erosion or surface
   radiation); the heat sink is a resistance without heat capacity; the material fits are approximate.
**Consequences.** Artifact and goldens regenerated natively; tasks 08, 09 and 10 stay reopened until re-verified;
`verify.sh` not run (WSL skipped by the owner).

## D-034 · Heat model version 5: the target strip deposits exactly its divertor's power (maintainer, 2026-11-26)
**Context.** Versions 3–4 conserved energy up to the target load q_t but drew the strip profile with a fixed width σ_θ,
so the strip's integral was not the divertor's power (a stated caveat). The owner asked for most of the model to become
physical.
**Decision.** Step 9 becomes Q_k[i] = q_t,k·g(wrap(θ_i − θ_s,k), σ_θ/b_k): a flux tube's cross-section shrinks as 1/B, so
the footprint narrows with the compression b_k. With each radian of strip A_wet/(√(2π)·σ_θ) of target area, the strip
deposits exactly P_k (tested to the θ grid's sum accuracy, ~4e-5). No parameter changes. Coils off at 3 s is unchanged
(the peak load is the same); all coils on from 0 s: D1 499, D2 443, D3 425, D4 497 °C (narrower strips are spread better
by the sweep). Remaining illustrative inputs, stated in the artifact: footprint widths σ_θ, σ_φ; the coil perturbation
ε, sweep amplitude, frequency and envelopes (no validated coil response, PRD later milestone); the LCFS map and the
cross-section core profile (illustrations).
**Consequences.** Artifact regenerated natively; verify.sh not run (WSL skipped).

## D-035 · Heat model version 6: coils move power between divertors; one temperature colour scale (maintainer, 2026-11-26)
**Context.** The owner asked why heat never moves between divertors and then "do that"; and that the heat maps be
logical and physical (the edge drawn orange on the 3D surface but cool on the cross-section).
**Decision.**
1. MODEL.md step 6: u_k = mean(w·s_k), f_k = 1 − η·c_k, P_k = P_heat(1 − f_rad)·u_k·f_k·(Σu)/(Σu·f). A coil that is on
   moves its island (its static field) and lowers its divertor's weight by 1 − η (η = `shareShift` = 0.3); the shares
   are renormalised, so the others gain in proportion to their shares (D1 alone sheds ~24 %, review); the total is unchanged for any coils, and with every coil off or every
   coil on nothing moves (so the regime checks are unchanged). η is illustrative, like the rest of the coil response
   (no field-line tracing with the coil fields, no measured W7-X data in this repo). With no heating the shares are 0.
   Consequence, now tested: D1 and D3 on heats D2 and D4 (D2 1089 → ~1319 °C at 3 s); a coil helps its own divertor
   at its neighbours' expense, which the control loop's look-ahead already sees.
2. Display: within each view every temperature map (3D edge, cross-section and its edge strip; explorer surface and
   core slice) uses ONE logarithmic scale from T_FLOOR = 20 eV to that view's hottest core (T_0, or the explorer
   scenario's modulated peak), so a temperature has one colour across the view's maps. The edge
   (~0.2 keV) sits mid-scale, the targets (~0.03–0.045 keV) low, the core (3 keV) at the top. The edge footprint is
   less contrasted than on the old edge-only scale (view test threshold 12 → 5 ΔE00, still clearly visible).
**Consequences.** Contract, both implementations, artifact regenerated; verify.sh not run (WSL skipped).

## D-036 · Heat model version 7: core temperature from energy confinement; the LCFS at the upstream temperature (maintainer, 2026-11-26)
**Context.** The owner asked what is still unphysical and to change it.
**Decision.**
1. T_0 is no longer set by hand (3 keV): the ISS04 scaling gives τ_E at P_heat (W7-X R 5.5 m, a 0.53 m, B 2.5 T,
   ι_2/3 0.896 from the written surfaces, n̄ 6e19 m⁻³), the stored energy W = τ_E·P_heat, the volume-mean temperature
   with a flat density, and the axis temperature from the fixed profile: 3.38 keV at 7.5 MW. The build refuses a
   written Tcore0 that is not this value. The W7-X view's scenario scales its core as ⟨T⟩ ∝ P^(1 + α_P).
2. The LCFS temperature is its plane's upstream temperature (no drawn footprints): the island divertor's targets lie
   outside the LCFS, so the two-point drop belongs to the scrape-off layer. The 3D view colours each diverter plate by
   its target temperature T_t on the shared scale. sigmaPhi (the LCFS footprint width) is removed.
3. Still illustrative, stated: the coil response (ε, A_s, f, envelopes, η), the strip width σ_θ, a single radiated
   fraction, the profile shape and flat density, 1D tiles. They need field-line tracing with the coil fields or
   measured W7-X data, which this repo does not have.
**Consequences.** Contract, both implementations, artifact regenerated; verify.sh not run (WSL skipped).

## D-037 · W7-X view: 0-D core energy balance replaces the hand-made heating timing (maintainer, 2026-11-26)
**Context.** The owner asked to keep making the model more physical. The plasma explorer's scenario used hand-made
timing: a core lag of 0.7 s, heating "crossing the LCFS" from 0.4 s, a 2 s edge ramp and a 5 s spread from the D1 sector.
**Decision.** The heaters switch on at 0.2 s (0.3 s ramp) at 1.25 × P_heat, modulated ±12 % at 0.2 Hz (display
choices, stated in the view). The core obeys dW/dt = P_in − W/τ_E with τ_E the ISS04 time at the scenario's mean
power (0.13 s; `confinementTime` added to model.ts, the same formula as the reference), integrated exactly per step.
The power crossing the LCFS is W/τ_E (energy conserved: while the core fills, part of the heating is stored), spread
toroidally uniformly (fast parallel transport); the axis temperature follows from W (flat density, T_e = T_i, the
MODEL.md profile) and the edge temperature from the two-point law T_u ∝ P^(1/ν). The view's scenario line states τ_E.
**Consequences.** The D1-first sector spread is gone (it had no physical basis). τ_E is held at its mean-power value
(no P-dependence during the ramp), stated in the code.

## D-038 · Temperature maps: more hues, read in kelvin (maintainer, 2026-11-26)
**Context.** The owner asked for the cross-section heat map to show more colours and to read in Celsius or kelvin. The
W7-X explorer's ramp had 6 stops (navy → cyan → yellow → crimson) interpolated in sRGB; Heat & field's had 9 stops from
yellow to red. Both scales were labelled in keV.
**Decision.** (1) The explorer's temperature ramp (`plasmaMaterials.temperature`, used by the 3D edge, the core slice,
the cross-section and the strike monitor) is 17 samples of the Turbo map: blue → cyan → green → yellow → orange → red.
On the way the owner tried RdYlBu (blue → pale yellow → red) and blue → violet → red, then chose the full spectrum back
("red to yellow to green to blue", the coldest blue on the edge; see the D-039 addendum for the linear scale). The divertor
target's warm band keeps the old yellow as its own token (`targetWarm`). Turbo is not monotonic in lightness (both ends
are dark), so it is read by hue through its colour bar; it has no colour-blind gate. (2) Heat & field's `scene.heat`
widens D-027 to 11 stops, yellow → orange → red → crimson → magenta → plum, taken at equal CIEDE2000 arc length (step sizes vary by
< 20 %, the ramps.test.ts gate) with lightness still falling. It still clears every ramps.test.ts gate: 14.3 / 15.8 ΔE00 from the |B| ramp, every step visible under
protanopia and deuteranopia. (3) Every temperature colour bar reads in megakelvin (1 keV / k_B = 11.6045 MK, CODATA 2018)
with 1-2-5 ticks placed on the logarithmic bar; hover read-outs give keV and MK. Kelvin, not Celsius: at 0.2–50 MK the
273 K offset is invisible, and kelvin is the absolute scale. The tiles stay in °C, the engineering unit.
**Consequences.** The model and the artifact are unchanged (keV inside). The temperature ramps no longer end in red;
DESIGN.md §7 states the new rule and the measured separations.

## D-039 · W7-X view: power moved between divertors (maintainer, 2026-11-26)
**Context.** The owner asked for a way to show heat transfer from one divertor to another. The plates are not connected:
the coils move strike lines, and the power one divertor sheds lands on the others through the scrape-off layer.
**Decision.** `heatfield/transfer.ts` computes each divertor's change ΔP_k against the same heating with every coil off,
from the model's own shares (MODEL.md v6). ΣΔP = 0. The flow from loser k to gainer j is L_k·G_j/ΣG: exact for one coil,
a proportional attribution (not unique) for several. Every row sums to the loss and every column to the gain. The explorer shows it twice:
- a "Power between divertors" panel (`PowerFlow.tsx`): a top view of the torus with arrows round the edge, and a
  ledger of power and change per divertor;
- (superseded by addendum 2) magenta 3D arrows round the outboard side of the torus (`flowArrows.ts`), as thick as the MW moved.
Both are labelled model, and both say that the path is schematic.
**Consequences.** No new physics and no new parameters; the artifact and the Python reference are unchanged. Which
divertor receives the power follows the model's illustrative coil response, not traced W7-X field lines (stated in the
panel). Also fixed here, regressions from D-038 found while wiring this: the explorer's edge shader still assumed a
6-stop palette, and the core glow picked stops 3 and 4 by index (now by place on the ramp).
**Addendum (owner, 2026-11-26: "red to blue", "make it very obvious how the heat is flowing").**
- **Temperature ramp:** after trying blue → violet → red, the owner chose the full spectrum back: 17 Turbo stops, blue → cyan → green → yellow → red. The arrows are magenta again (superseded by addendum 2: gold heat comets).
- **Linear scale:** the explorer reads it on a LINEAR scale from 0 to the hottest core. On the old log scale the edge (~2 MK) fell mid-ramp, which is why it looked yellow; on the linear scale the edge is blue and the core red.
- **Core-to-divertor streams:** the 3D view adds white streams from the core to every divertor, each as thick as that divertor's share. Beads run outward along them.
- **Transfer arrows:** these are thicker. Both the streams and the arrows draw over the plasma (no depth test), so they are never hidden.
- **What stays schematic:** the streams' path; the heat crosses the LCFS everywhere and follows field lines to the plates.
**Addendum 2 (owner, 2026-11-26: "make the heat flow pleasing, so a five-year-old can follow it"; "are the field lines physical?").**
- **Heat comets:** heat is shown one way only, as glowing gold comets: soft additive glows, a fixed size on screen, fading tails, faint guide lines.
  - They fly from the core to each divertor, more of them where more power lands.
  - They run round the ring from a coil's divertor to the others, with a soft arrowhead.
  - Each divertor plate ("catcher") glows as brightly as the power it catches.
  - The thick tubes and the magenta are gone.
- **Plain-words key:** a four-line "How the heat moves" key under the 3D view tells the same story.
- **Field lines:** they were already physical: the VMEC equilibrium's own field lines (the PEST tracer, checked against stella). One approximation is fixed: their coil colouring placed the model envelope at θ ≈ α + ι·φ, dropping λ. Each sample now reads h_k at its VMEC θ, found from its position, so a line takes the colour of the surface under it.
- **Field-line limitation, stated:** the lines do not move when a coil switches on, because the model's coils modulate |B| and are not real coil currents. Showing that motion needs the W7-X coil geometry.
**Addendum 3 (owner: "why can't I see the heat flow").**
- **The problem:** at the default zoom the core-to-plate streams of addendum 2 were a few pixels long, hidden under the plate labels. With every coil sweeping together, no transfer showed either.
- **Streams now run along the edge.** They follow the LCFS's outer edge round the torus into each divertor from both sides: heat that crosses the LCFS follows the field to the nearest plate, and each divertor drains the edge halfway to its neighbours.
  - There are 1–3 well-spaced comets per side, more where the share is larger.
  - The path stays schematic: real field lines also wind round poloidally.
- **Glows are bigger** (22 px heads), and the key's wording is updated to match.

## D-040 · W7-X view: the coils' field change on the 3D surface (maintainer, 2026-11-26)
**Context.** The owner asked to see the change in the magnetic field on the display itself, not only in the
"Magnetic field change" card.

**Decision.** A "Field change" layer colours the LCFS by ΔB/B_VMEC = (B − B_VMEC)/B_VMEC per cell (`fieldChange.ts`). These
are the model's own |B| with the coil drive, the same numbers the card plots along the strike line (tested).
- **Colours:** a diverging map, purple (weaker) → neutral grey (no change) → orange (stronger), token
  `plasmaMaterials.fieldChange`. While the layer is on, this map replaces the temperature colours on the surface.
- **Scale:** symmetric, the smallest tidy bound (0.1 %, 0.2 %, 0.5 %, 1 %, 2 %, 5 %, 10 %) at or above the largest change
  the coils that are on can make, ε·max Σ c_k h_k. It is fitted to the applied coils, not to the instantaneous drive, so
  it holds steady while the coils hold and the patches visibly pulse. The bar and the paragraph say "model".
- **Key:** a plain-words line says that the patches pulse because the coil drive oscillates.
- **One map at a time:** the heat map and the field change both colour the surface, so turning one on turns the other
  off (`toggleLayer`, tested). The owner asked for this: the two overlapped.

**Consequences.** The change is the model's illustrative coil perturbation (ε, Gaussian envelopes around each divertor),
not a field from real coil currents; the field lines still do not move (D-039 addendum 2).

## D-041 · Heat model v8: footprint width follows the edge; τ_E follows the heating power (maintainer, 2026-11-26)
**Context.** The owner asked for the next two physics fixes from the list of what is still not physical: (1) τ_E held at
the mean power, and (2) the strike-line width as a fixed input.

**Decision.**
- **(1) τ_E follows the heating power.** In the W7-X view's 0-D core balance, τ_E is ISS04 at the heating power of the
  moment (τ ∝ P^−0.61), integrated with τ frozen over a step (`scenarioCoreEnergy`).
  - Below 1 % of the mean power, τ is held at that floor, since ISS04 diverges at zero power and nothing is stored there.
  - The modulation's quoted range still uses τ at the mean power.
- **(2) The footprint width follows the edge temperature (MODEL.md step 8b, version 8).**
  - λ_q = (χ_⊥τ_∥)^½: how far heat diffuses across the field while it drains along it. This scrape-off layer is
    conduction-limited (T_t ≪ T_u), so τ_∥ is Spitzer conduction, ∝ L_c²n/(κ_0T_u^(5/2)). With χ_⊥ and n fixed,
    λ_q ∝ T_u^(−5/4) (e_λ = −1.25).
  - A first version used the sheath-limited estimate (−1/4). The reviewer pointed out it is the wrong regime for this
    model.
  - Measured (Eich-type) widths depend mainly on the poloidal field, not on power, so the exponent is a modelling choice,
    stated as such.
  - σ_θ and A_wet both scale by w_k = (T_u,k/T_λ)^e_λ, so the strip still deposits exactly P_k.
  - T_λ = 0.216125 keV, the self-consistent mean coils-off T_u. Tcore0 is updated to the new ISS04 value,
    3.381326 keV.
  - Steps 8, 8b and 10 run in one fixed-point loop of N_2pt passes (the width part contracts by 5/14 per pass). The cost
    matches the old two-point solve.
  - New parameters: `widthExponent` and `widthRefTu`. Contract, Python reference, TS port, goldens and MODEL.md are all
    updated.

**Consequences.**
- **Size of the width effect:** the nominal widths differ by about ±5 % between divertors (w 0.949–1.057, the hotter ones
  narrower). As the power changes, w ∝ P^(e_λ·2/7) = P^(−5/14): about −40 % across the 2–8 MW tuning range, so the peak
  load rises faster than the power.
- **v8 operating point** (coils off at 3 s, MODEL.md "Outcome"):
  - peak loads 17.0 / 12.9 / 12.6 / 16.9 MW/m²;
  - tiles 1434 / 1029 / 1007 / 1419 °C;
  - all coils on: 526 / 436 / 409 / 522 °C;
  - at 6 MW the hottest tile is 951 °C, still below the limit.
  - (v5 was 1346 / 1089 / 1074 / 1337 and 499 / 443 / 425 / 497 °C.)
- **The loop-policy test now steps in 0.05 s:** with τ_E following the power, every divertor crosses the limit within
  one 0.25 s step, so the mixed case (some hot, some not) is caught with finer steps.
- **Still illustrative:** χ_⊥ and n are held fixed, there is no island flux expansion, and σ_θ at T_λ remains an input.

## D-042 · W7-X view: plasma tracers stream along the field into their divertor (maintainer, 2026-11-27)
**Context.** The owner asked whether the plasma particles' movement is physical. It was not: each tracer looped in a
small ellipse round its divertor (φ_k + 0.13·sin 1.9t, θ_c + 0.48·cos 1.9t). Only its readings came from the model.

**Decision.** Charged particles stream along the magnetic field. In the scrape-off layer they run from upstream to the
targets at about the sound speed. So now:
- **Path:** each tracer follows the field line through its divertor's strike line, the model's own, swept by the coils.
  - It starts 0.9·π/N toroidally upstream, inside its own sector, reaches the plate, and starts again with a fresh trail.
  - Field lines at any label α are interpolated in α between the 8 lines traced on the VMEC equilibrium, using each
    sample's VMEC θ found from its position, so the equilibrium's λ is kept (`fieldLineAtlas`).
- **Timing:** what is drawn is only the last ~3 m of a ~200 m connection length that winds many times round the island.
  - Real ions move at up to c_s; Mach 1 is reached only at the target, and upstream the flow is subsonic. So the whole
    transit takes at least L_c/c_s(T_u) ≈ 1 ms.
  - On screen the drawn piece takes FLIGHT_SECONDS = 1.2 s, about 2.5 m/s.
  - The panel states the drawn length, the lower bound on the real transit, and the slow motion against the sound speed
    (about 80,000×), and it names the simplifications below.

**Consequences.**
- **Still drawn for clarity:** the tracers run on the LCFS (the SOL lies just outside it) and only in +φ; real SOL flows
  run from a stagnation point toward both targets. There is one tracer per divertor and no gyration or drifts.
- **Continuity test:** it now allows the jump when a tracer lands and starts again upstream, and checks that the trail
  restarts there.

**Addendum (owner, 2026-11-27: "why are the particles going in and repeating, it looks weird").**
- **Restarting was the wrong picture for these tracers.** They are drawn on the LCFS, a closed flux surface, where a field
  line never ends. A particle there keeps streaming round the torus on its own field line.
- **Now:** each tracer keeps one fixed field line, the one through its divertor's nominal strike line θ_d at φ_k, and
  streams continuously in +φ.
  - It makes one toroidal turn per TURN_SECONDS = 15 s, crossing φ = 0 smoothly; the label shifts by 2πι per turn.
  - It never restarts. The readout's "Near" column is the divertor it is passing.
- **Slow motion:** the panel states the screen speed along the field line (a few m/s) against the ion sound speed
  (~200 km/s).
- **Heat to the plates:** it reaches them in the scrape-off layer just outside the LCFS, which the heat comets show. The
  earlier landing description above is superseded.

## D-043 · W7-X view: the heat comets become the scrape-off layer's flow (maintainer, 2026-11-28)
**Context.** The owner: "why are the particles going in and repeating the animation, it looks so weird", and asked for
the unphysical parts to be fixed. The gold heat comets (D-039) ran into every plate along the outboard edge and all
restarted together every 1.2 s, a visible loop. Their path was toroidal only, not a field line. The "transfer" comets
ran from plate to plate round the outside of the torus, but heat never travels between divertors.

**Decision.** `flowArrows.ts` now draws the scrape-off layer (SOL) flow:
- **Path:** each divertor's SOL field line, the equilibrium field line through its current strike point (swept by the
  coils), lifted 6 cm outside the LCFS. It runs both ways to stagnation planes halfway to the neighbouring divertors.
- **Speed:** the 1-D isothermal SOL with a uniform source, M(x) = (1 − √(1 − x²))/x. Ions are at rest at stagnation and
  reach the sound speed at the plate (Bohm). The closed form t = (L/c_s)(−F(x₀)) is inverted from a table. Each plate's
  clock runs at c_s(T_t).
- **Births:** uniform along the leg, at hashed random moments. No two ions share a cycle, so the stream is steady; an
  ion vanishes at the plate (recycled).
- **Amount:** the number of ions per leg follows Γ_t = q_∥/(γ e T_t), and the brightness follows the heat per ion,
  γ e T_t. A plate that catches less power has a colder target and therefore more ions, each carrying less heat
  (two-point model at fixed n_u). This is physical, and it is tested.
- **Removed:** the plate-to-plate transfer comets and their arrowheads. The "Power between divertors" panel keeps the
  numbers, and the heat story now says the heat never travels between catchers.

**Consequences.**
- **Still simplified:** each leg is a few metres long, not the model's 200 m L_c, and φ is linear in the parallel
  distance. Only ions are drawn, with no gyration or drifts. The view is slowed about 600× (1.6 s per L/c_s).
- **Not changed (needs W7-X coil data, not code):** the coil response (ε 3 %, η 0.3, sweep 0.30 rad), the strip width
  σ_θ, the five schematic divertors and the 1.25× power scenario. W7-X's control coils (≤ 2.5 kA × 8 turns) give
  ΔB/B ~ 10⁻³ at the edge, so ε 3 % is likely about 10× too large. Fixing it needs a rebuilt artifact and retuned
  goldens; this is proposed as the next step.

## D-044 · Coil strength ε from W7-X's control coils (maintainer, 2026-11-29)
**Context.** D-043 found ε = 3 % (the relative |B| change of one control coil at its centre) about 10× too large. The
owner said "Yes, fix coils".

**Decision.** ε = 0.003 (MODEL.md, `model.py`, artifact rebuilt; superseded by D-045/D-046: 7.2·10⁻⁴ at 600 A,
and the "≤ 2.5 kA" below is not in D-046's source). The estimate:
- W7-X's control coils carry at most 2.5 kA × 8 turns.
- A loop of ~0.35 m radius gives μ₀NI/2r ≈ 36 mT in its plane, and ~15 mT at the edge ~0.3 m away.
- Only part of that is along B, so ΔB/B ≈ 3·10⁻³ at 2.5 T.

This is an order-of-magnitude estimate, not a field calculation, and the artifact's limitations say so.

**Consequences.**
- **Goldens:** they move by a few percent, and the regime check still holds. All coils on at 3 s now gives
  497/415/396/494 °C (was 509/426/400/506); coils off is unchanged.
- **What the coils now do:** almost all of their effect comes from the sweep (A_s 0.30 rad) and the power share
  (η 0.3), not from compression. Neither is tied to ε: a coil with a 0.3 % field still sweeps the strike line by 0.30 rad
  and sheds ~24 % of its divertor's power. These two are now the least consistent part of the coil model and remain
  illustrative. Scaling them with the coil field needs a field-line calculation of the island response.
- **Field-change card:** it now reads in percent (±0.30 %), since two decimals of a fraction showed 0.00.
- **Still illustrative:** η, the sweep amplitude and frequency, and the coil envelope.

## D-045 · Coil sweep from W7-X's AC sweep experiment; no power moved between divertors (maintainer, 2026-11-29)
> **Superseded in part by D-046:** the source attribution ("Rack et al."), the 14–20 cm and 625 A figures, the ±5 cm sweep
> and every result that follows from it (the regime numbers, "≤ 1037 °C", the 1.1× reasoning) are corrected there. η = 0
> and the reasoning for it stand.
**Context.** The owner: "fix everything that is unphysical". After D-044 the coils acted almost only through two
parameters not tied to the coil field. The sweep A_s was 0.30 rad, ~16 cm on the LCFS. The share shift η was 0.3, so
one coil sheds ~24 % of its divertor's power.

**Sources.** Rack et al., EPS 2018 P2.1020, on W7-X control coils:
- **Current:** up to 2.5 kA DC, or 625 A AC at up to 20 Hz.
- **DC shift:** ±2 kA moved the strike lines by 14–20 cm.
- **AC sweep:** 600 A at 5 Hz moved them a few cm.

**Decision.**
- **Sweep:** A_s = 0.05 m / a = 0.0943 rad (5 cm), at f = 5 Hz.
- **Coil field:** ε = 7.5·10⁻⁴, the D-044 estimate scaled to the 625 A AC limit.
- **Share shift:** η = 0. The coils drive a zero-mean cosine, which moves the strike line back and forth but no power
  between divertors on average. A DC island shift would move power; it needs a field-line calculation, so it is not
  modelled. The η equation stays, and its tests run it with η = 0.3.
- **Envelope widths:** σ_cφ and σ_cθ are now described as estimates from the coil size.

**Result.** The regime still holds with the sweep alone (the advisor's test: no parameter was tuned to pass):
- coils off: 1434 °C peak;
- all coils on from 1 s: 1091 / 879 / 865 / 1084 °C;
- D1 + D3 swept: those two cool, and D2 and D4 are unchanged.

**Display.**
- **Power between divertors:** the panel now shows that nothing moves, and why. Its arrows are tested with η = 0.3 as
  a mechanism.
- **Text:** the heat story and the field-change text describe the AC sweep.
- **Surface fill:** the explorer's surface fills in with the core's stored energy, W/W_ss from dW/dt = P − W/τ_E,
  instead of a hand-set 0.45–3.6 s ramp.
- **H14:** the test covers two sweep periods, since one period at 5 Hz is only 6 frames at 2×.

**Still not physical (needs data or a field-line code):**
- the target-to-LCFS mapping of the sweep (one to one);
- the strip width σ_θ;
- four (artifact) or five (view) schematic divertors, against W7-X's ten (five modules, upper and lower);
- fixed f_rad and n_u;
- the 1.25× power scenario (9.4 MW, reachable with ECRH plus NBI).

**Addendum (same day): the W7-X view's power, and the reviewer's findings on D-043.**
- **Scenario power.** SCENARIO_POWER changed from 1.25× to 1.1×: 8.25 MW mean, 7.3–9.2 MW modulated. It was measured
  in the view's five-divertor simulation, with tile peaks taken over 4–12 s:
  - 1.0×: coils off 1085–1177 °C, under the limit, so the loop has nothing to do.
  - 1.1×: coils off 1302–1416 °C, every divertor over the limit; every coil on ≤ 1037 °C.
  - 1.25×: every coil on 1196–1266 °C. The physical sweep alone cannot hold the limit, so the loop visibly failed.

  The scenario power is an operating-point choice and the view states it. Above ~1.2× W7-X would need a radiating,
  detached edge, which is not modelled; the view says so.
- **SOL flow (reviewer, CHANGES REQUESTED on D-043/D-044):**
  - **Births:** ions born below x = 0.1 now start at 0.1, so the drawn density is the fluid's, 1 + √(1 − x²), and is
    densest near stagnation (tested by binning).
  - **Count:** the number of ions on a leg is its inventory Γ/c_s(T_t), so arrivals are ∝ Γ, and the brightness is
    ∝ T_t, with no floors.
  - **Clocks and slowdown:** they are tested against c_s(T_t) and the stated ~600×.
  - **Slots:** the last slot fades by its fraction (no popping).
  - **Smaller fixes:** the glow texture is disposed; the clocks keep their phase while hidden; the reference
    temperature is a named constant; the text says "the model's ~200 m connection length".
- **Provenance paths:** `provenance.source` writes paths with `as_posix()`, so a native Windows build gives "/"
  paths. The rebuilt artifact is byte-identical with no manual step, and the backend passes 28/28 natively.

## D-046 · Coil sweep from the primary source: a few cm, not enough on its own (maintainer, 2026-11-29)
**Context.** The second review of D-045 (CHANGES REQUESTED) found that its ±5 cm sweep took the generous reading of a
search summary, not of the source. The primary text was then read in the built-in browser (the PDF links refused a
plain fetch). It is Śleczka, Ali, Drewelow, Gao, Jakubowski, Niemann, Puig Sitjes, Wurden and the W7-X team,
"Modulation of the strike line position using control coils in Wendelstein 7-X", EPS 2018 P2.1020
(https://indico.ipp.cas.cz/event/13/contributions/110/). The abstract gives only two things:
- DC control-coil currents "from -2000 A to 2000 A";
- "AC current of 600 A and frequency of 5 Hz was used to sweep the strike line and caused its movement by a few
  centimeters".

**What D-045 got wrong.**
- **Author:** it was "Rack et al.".
- **Unsourced figures:** the 14–20 cm DC shift and the 625 A / 20 Hz supply limits are not in this source. They came
  from a search summary of other material.
- **Turn count:** the coil's 8 turns are not sourced.

**Decision.**
- **Sweep:** A_s = 1.5 cm / a = 0.0283 rad. "A few centimeters" is read as ~3 cm peak to peak, so the amplitude is
  ±1.5 cm. f stays 5 Hz.
- **Coil field:** ε = 7.2·10⁻⁴, from 600 A with an assumed 8 turns, stated as assumed. η stays 0.
- **Citation:** the sweep amplitude and frequency texts and the artifact's sources cite Śleczka et al. (ε and the
  envelope widths are estimates and say so).
- **Regime check:** "every coil on keeps every tile below the limit" asserted what the physical sweep cannot do. The
  check (`model.regime`, MODEL.md "Tuning", `build()`, H5) now requires:
  - with the coils off, some divertors pass the limit and some do not;
  - with every coil on, every divertor's peak is lower than with them off.

**Result.**
- **Artifact:** coils off at 3 s give 1434 / 1029 / 1007 / 1419 °C; every coil on gives 1392 / 1012 / 991 / 1378 °C.
  The sweep lowers each peak by 16–42 °C, a few percent, and D1 and D4 stay over the limit.
- **W7-X view (1.1×, pinned by `scenarioRegime.test.ts`):** with the coils off every divertor passes the limit. With
  every coil on, each peak is lower by under 10 %, and some are still over the limit.
- **The control loop:** it holds every coil on and never tries a release, which a test pins. The release and
  hysteresis mechanics are tested on a copy with a strong illustrative sweep (0.30 rad, ε 3 %), as the transfer
  bookkeeping is tested with η 0.3.
- **The view says so:** the sweep cools the hottest spot only a little; at this power the catchers stay too hot, and
  W7-X then makes the edge radiate (a detached edge), which the model does not include yet.

**Consequences.**
- **The real exhaust control is missing.** At high power, W7-X controls exhaust with radiation and detachment through
  impurity seeding, not with the coils. The next step is a radiated-fraction actuator: f_rad driven by a seeding
  command with a response time, and the loop acting on it. It changes equations (MODEL.md version 9, both ports, the
  contract and the loop), so it gets its own decision and its own review.
- **D-045's "Still not physical" list:** it named "the 1.25× power scenario". That is superseded by the 1.1× addendum
  and by this entry.

## D-047 · Radiative edge actuator (seeding), attached; MODEL.md version 9 (maintainer, 2026-11-29)
**Context.** With the physical coils (D-046), the sweep cannot hold the tiles at high power. On W7-X the power exhaust
at high power is radiative: impurity seeding with feedback on the radiated power. The owner asked for everything
unphysical to be fixed.

**Sources (primary abstracts, read in the browser).**
- **Effenberg et al., Nucl. Fusion 59 (2019), doi:10.1088/1741-4326/ab32c4:**
  - "High radiative power losses (≥ 80%) were found to reduce the divertor heat loads globally by 2/3".
  - Detachment came "for the price of a loss of (≥ -15%) in the stored energy".
  - Divertor particle fluxes drop under Ne and N2 seeding.
- **IAEA Technical Meeting on Divertor Concepts 2025, contribution 37601** (https://conferences.iaea.org/event/394/contributions/37601):
  - W7-X's radiated-power feedback (piezo valves, bolometer proxy, N2 and Ne) reaches "a rise time of less than
    200 ms" with ~10 % overshoot;
  - stable detachment at f_rad ≈ 85 %.

**Validity.** I measured it with the v8 model at 7.5 MW. T_t falls as the radiated fraction rises:

| f_rad | T_t | Particle flux Γ_t | Tile peak |
|---|---|---|---|
| 0.5 | 15–23 eV | ×1.25 | 780 °C |
| 0.6 | 9–14 eV | ×1.45 | 535 °C |
| 0.8 | 2–3 eV | ×2.3 | — |

- **Below ~10 eV the attached two-point model fails.** It neglects the volume power and momentum losses of detachment.
  Its Γ_t rises where W7-X measures a fall, and it over-predicts the load cut (86 % at 0.8, against the measured 2/3).
- **So the actuator is radiative and attached.** The seeding target is capped at fRadMax = 0.6, where T_t stays
  ≥ ~9 eV. Detachment is out of scope, and the view and the artifact say so. The cap comes from validity, not from the
  regime.

**Decision (MODEL.md version 9).**
- **Parameters:**
  - fRadMax = 0.6, the attached ceiling of the seeding target;
  - tauRad = 0.0909 s: f follows its target as a first-order lag, so the 10–90 % rise 2.2·τ = 200 ms is W7-X's
    closed-loop controller;
  - fRad = 0.3 stays the intrinsic radiated fraction with no seeding.
- **Control input:** the seeding target r ∈ [fRad, fRadMax], default fRad. It sits beside the coils.
- **State:** f_n with f_0 = fRad, updated each step as f_{n+1} = f_n + (r_n − f_n)(1 − exp(−Δt/τ_rad)).
- **Step 6** uses the state's f_n where it used the parameter fRad.
- **Not modelled:** the core's stored-energy cost; the core keeps ISS04 at P_heat, and the text says so.
- **check_stability:**
  - the sheath-residual (two-point convergence) guard also runs at the fRadMax loads;
  - a validity guard fails the build if T_t at fRadMax with every coil off is below 8 eV (raised from the first draft's 5 eV to sit closer to the ~10 eV validity limit; 0.6 gives ~9 eV).
- **Contract** (contracts/heatfield.schema.json, done):
  - parameters fRadMax and tauRad;
  - coilSchedule items gain an optional `seeding`;
  - checkpoints gain a required `fRad`.
- **Goldens:** a new scenario "seeding-at-1s" (coils off, seeding at fRadMax from step 1000; checkpoints 1000, 1500
  and 3000).
- **Regime (D-046, plus one):** all coils on with seeding at fRadMax from 0 s keeps every peak below the limit.
- **Renderer:**
  - Port step 6 and the f state exactly (goldens to 2e-6), with a seeding target in Simulation and AppliedControls.
  - The loop escalates coils first. If the guard forecast with every coil on is still over the limit, it raises the
    seeding target, up to fRadMax.
  - The guard forecast includes the lag.
  - Seeding is released before the coils, with hysteresis.
  - The view shows f_rad and its target.
  - The loop tests move back from the strong-sweep copies onto the physical artifact where seeding now holds the tiles.

## D-048 · Re-verification after the owner's redesign: restore the honesty labels, accept the rest (maintainer, 2026-11-30)
**Context.** The owner asked for the five stale tasks to be re-verified. At 1595603 task 08 passed. Tasks 01, 03, 05
and 09 failed: their TASK.md outcomes still described features that later commits removed, and some tests had been
rewritten to assert the removals. The commits are:
- **6c4b092** (2026-11-22, "Finalize Labyrinth replay and W7-X model", 76 files), authored by the repository owner;
- **899359b** (2026-11-24, forecast accuracy statistics);
- **ceb0689** (2026-11-26, the Validation route).

No decision recorded them.

**Rule applied (per removed item, on evidence).**
- **Owner's choice:** a removal made by the owner's redesign is accepted, and TASK.md is amended to what ships.
- **Honesty exception:** where the screen now shows a number or a geometry whose source would be misread, or a PRD
  mismatch that is no longer displayed, the label comes back. CLAUDE.md's honesty rules are non-negotiable, and no
  owner waiver of them is recorded.
- **What was checked:** the views as they render now. A second review found two cases the first pass missed (the
  W7-X Model label and the forecast PRD mismatch); both are restored below.

**Restored (honesty).**
- **The W7-X Model view (task 09):**
  - **Why:** it shows the illustrative heat model's numbers (heatfield.json, provenance kind `model`). Its route was
    declared `replay`, so the nav printed nothing, and the old "Heat & field · illustrative model" label and the
    global legend that explained `model` were both gone.
  - **What:** the route is now `source: 'model'`, so the nav prints "illustrative model" under "W7-X Model", and it
    names heatfield.json among its files. The divertor footprint and the tracer table, which had no label, are
    labelled as model output.
- **The forecast PRD scores (task 03, F5):** the artifact's fixtures are shown again in the accuracy panel, claimed vs
  computed at printed precision, with each mismatch flagged:
  - mae-persistence: claimed 0.0444, computed 0.0440;
  - mae-frozen: claimed 0.0423, computed 0.0418.

  The claimed-versus-recomputed panel had been their only display.
- **The spatial view (task 05):**
  - **Why:** it showed CPU and GPU runtimes and a speedup with no source at all, and a Dommaschk-geometry ring with no
    visible "not W7-X".
  - **What, from 41a506b:** the subtitle "GENE-X · Dommaschk geometry — not W7-X", the timings footer (recorded or
    reported means, with human words for the other backings, and the run tally), and the timings' provenance badge.
  - **Tests:** S5 and S6 assert them again; they had been inverted.
- **Task 01, G10:** the validation panel ships on the Validation route (ceb0689), but its G10 test was deleted with the
  move. New G10 tests in `renderer/src/features/validation/ValidationView.test.tsx` cover:
  - the stella reference: samples, max |Δ|, max relative Δ, a Verified pill, and a Failed pill for a failing
    reference;
  - acceptance-129, read from validation.acceptance129 and not from the provenance record, including a blocked case.

**Accepted and amended in TASK.md (the owner's redesign; nothing left on screen is misread).**
- **Task 03, forecast** (6c4b092, 899359b):
  - **F4:** removed "Show all windows" (and the focus move to "Start replay") and "Run to end" disabling at
    completion. The view still opens on all saved windows and "Start replay" still begins the sequence. Run to end now
    pauses, resumes, and restarts at completion.
  - **F5:** the MAE display was removed and replaced by MAPE (mean absolute percentage error) with 95 % CIs and a
    paired t-test, labelled as computed from the archived window means. The PRD fixtures are restored (above).
  - **F7:** removed the forecaster selector, the "Absolute error" toggle with signed error ranges, and the steps table.
    Replaced by a percentage-error view.
  - **F8:** MSE, RMSE and ranges are no longer displayed. They are still computed, and tested against errorStats.
- **Task 09, app shell** (6c4b092, ceb0689):
  - **A1:** seven views became four (W7-X Model, Validation, Forecast replay, Spatial parallelism).
  - **A2:** the global REPLAY/LIVE pill was removed. The session alert driven by /api/live/status remains, and the
    Validation view's transport panel still shows its live comparison when a session is live (task 02 T13).
  - **A4:** the decision question left the header; it is in the design gallery and DESIGN.md.
  - **A6:** the global provenance legend was removed. Each route declares its data source and the nav prints the
    non-replay one.
- **Task 05:** the "$0 replay" and "Saved run" captions named by the verifier are not TASK.md outcomes; their removal
  is accepted.
- **Task 08, D6:** the wording is updated to the 11-stop heat ramp of D-038 (the code, DESIGN.md and test already
  agreed).

**Not resolved here (owner decision).** Since 6c4b092 three views are mounted nowhere in the app:
- BudgetView (task 04, for example B7 scenario cards);
- LiveView (task 06, for example L9 live panel and L10 launch confirmation);
- HeatFieldView (task 10's view outcomes H7–H16; the W7-X Model view now carries the heat model).

Their outcomes are still tested on the components, so those tasks stay green, but a user cannot reach them. Re-mount
or retire each view: the owner's call. It is recorded in status.md.

**Consequences.**
- The owner can reverse any accepted removal: restore it from 9e017b6 or 628d997 and revert its TASK.md amendment.
- A verifier round re-checks tasks 01, 03, 05, 08 and 09 after this commit.

## D-049 · Re-mount Advance plasma, Budget and Heat & field (maintainer, on the owner's decision, 2026-11-30)
**Context.** D-048 left open whether to re-mount or retire three views that 6c4b092 mounted nowhere: BudgetView
(task 04), LiveView (task 06) and HeatFieldView (task 10's view outcomes H7–H16). The owner answered "Re-mount them".

**Decision.**
- `renderer/src/shell/routes.ts` gains the three routes as they were before 6c4b092, with the same labels, sources and
  files:
  - `advance`, "Advance plasma", source `live` (the nav prints "GX run · gated"), files `/api/live/status` and
    transport.json. It sits after Validation, as it did after Locate before.
  - `budget`, "Budget", source `replay`, budget.json.
  - `heat`, "Heat & field", source `model` (the nav prints "illustrative model"), heatfield.json.
- `App.tsx` mounts them with their pre-redesign glyphs. LiveView gets `shellAnnouncesDanger`, because the shell's
  session alert already announces a billing danger.
- The views are unchanged except for one fix: the shell now keeps a visited view mounted while it is hidden
  (ViewActive), which these three views never did before 6c4b092. LiveView's replay clock now holds while its tab is
  hidden, as the forecast, spatial and heat players already do. Budget's route also names `/api/live/status`, which it
  polls. Their task outcomes (04, 06, 10) were tested on the components throughout and are now reachable again.
- Task 09 A1 and A2 are amended to seven views. The W7-X Model view keeps the heat model as well, so the model is
  shown in two places: W7-X Model (the owner's redesign) and Heat & field (task 10).

**Consequences.**
- Live GX spend is still gated: LiveView launches only after its cost confirmation and the budget guard.
- The verifiers re-check tasks 04, 06, 09 and 10 at the commit that re-mounts them.

## D-050 · Remove Validation, Budget and Heat & field from the nav (maintainer, on the owner's decision, 2026-11-30)
**Context.** After D-049 the owner looked at the seven views and asked to remove Budget, Heat & field and Validation
("not important"). Heat & field duplicates the heat model that W7-X Model already runs, with four schematic divertors
against W7-X Model's five.

**Decision.**
- `routes.ts` and `App.tsx` keep four views: W7-X Model, Advance plasma, Forecast replay, Spatial parallelism. The
  hashes #/validation, #/budget and #/heat open W7-X Model, like #/transport.
- The components and their tests are kept. Task 01's G10 panel and task 02's transport view (both on the Validation
  route), task 04's BudgetView and task 10's HeatFieldView outcomes are tested on the components but cannot be reached
  in the app. Task 09 A1 is amended.

**Honesty.**
- The transport PRD fixtures (task 02 T10, claimed vs computed) are no longer displayed anywhere; they stay in the
  artifact and its tests.
- No PRD number is left on screen without a label: Forecast shows its PRD fixtures claimed vs computed, and Spatial's
  timings stay labelled as reported (D-048).
- **The live comparison (task 02 T13, D-024) moves to Advance plasma.** Validation held the only full display of it.
  Advance plasma linked to the retired #/transport, and its one-line summary dropped the "flag without an agree"
  inconsistency. The review caught this. The full LiveComparisonPanel now renders under the live chart whenever a
  live snapshot carries `comparison`, inconsistency warning included, and the dead link is gone.
- The live GX spend gate is unchanged: Advance plasma still launches only after its cost confirmation.

**Consequences.**
- The owner can restore any of the three by re-adding its route (D-049 lists them).
- Tasks 01, 02, 04 and 10 carry a one-line D-050 note in TASK.md.
- Tasks 02, 06, 09 and 10 are re-verified at the commit that completes D-050.


## D-051 · Heat model v10: the error field and its correction move power between divertors (maintainer, 2026-11-30)
**Context.** The owner: "i want to see the heat transfer from 1 divertor to another, and change unphysical things
still".
- **Why nothing moved:** the power panel showed 0.00 MW moved. Since D-045 the coils' AC sweep moves no power on
  average (η = 0), and nothing else in the model moved power between divertors.
- **Physics:** heat never passes from one plate to another. What decides each W7-X divertor unit's share of the edge
  power is the non-axisymmetric error field (n = 1 and n = 2) and how well the trim and control coils correct it.

**Sources (primary, read in full text).**
- **Gao et al., Nucl. Fusion 66 (2026) 076015** (doi:10.1088/1741-4326/ae738e), standard configuration, 1.8 MW, all ten
  units by IR:
  - intrinsic |b11| ≈ |b22| ≈ 0.5·10⁻⁴;
  - trim coils at 109 A and an n = 2 control-coil pattern at 480 A correct it;
  - the relative standard deviation of unit power was 0.27 with the best trim phase, 0.75 with the worst, and 0.067
    with trim plus control coils;
  - in an EMC3-Lite example, A1/a0 ≈ 0.36 and A2/a0 ≈ 0.35 at 0.5·10⁻⁴, with the cosine fit failing above 10⁻⁴;
  - in the worst reversed-field case, two units took more than 500 kW each against about 50 kW for the other eight.
- **Lazerson et al., PPCF 60 (2018) 124002:** uncorrected, the module-2 upper unit was the hottest, and the trim coils
  brought the largest thermocouple ratio from about 4 to below 2.

**Decision (MODEL.md version 10).**
- **Weights:** step 6a gives each divertor e_k = max(0, 1 + Σₙ κₙ(βₙ/10⁻⁴)cos(n(φ_k + δ) − ψₙ)), where βₙ is the field
  left after correction. Step 6 renormalises, so the total power is unchanged.
- **Correction setting:** each schedule entry has a correction, not inherited, defaulting to "full":
  - **full:** e ≡ 1, so every version-9 golden is bit-identical;
  - **trim:** n = 2 is left;
  - **none:** both modes are left.
- **Parameters:**
  - κ₁ = 0.72 and κ₂ = 0.70 per 10⁻⁴, from the EMC3-Lite example;
  - ψ₁ = 117°, from the intrinsic b11 phase and the example's offset. Checked against GAO26's worst-trim pattern, the
    module-2 upper unit is the hottest, as measured. The cold units do not match: GAO26 found 4u significantly low,
    the model puts it near the mean, and the model drives 5u to zero, which GAO26 does not list as low. The hot-unit
    agreement also rests on δ = +15° and on the illustrative ψ₂, so it is a partial check, not a validation of the
    pattern;
  - ψ₂ = 84°, illustrative;
  - δ = 15°: each target stands for a module's upper unit, an inference.
- **Fixtures,** claimed vs computed:
  - Rstd best trim: 0.27 vs 0.25;
  - worst trim: 0.75 vs 0.54, at the edge of the linear range, with b11 about doubled (the worst scanned phase); κ was
    not tuned to hit it;
  - full: 0.067 vs 0. The model has no residual.

  The view shows all three with a Mismatch flag. No forward-field uncorrected measurement exists. GAO26's Rstd is the
  mean of the upper and lower halves; the model evaluates the upper half only.
- **Validity floor:** `tTargetMin` (8 eV) is now in the artifact. Uncorrected, the coldest divertor's target falls to
  about 2–8 eV, outside the attached two-point model. It is labelled, never clamped.
- **The view:** an "Error-field correction" control (Full / Trim only / None) sits in the W7-X Model view. The power
  panel measures change against the symmetric split and shows who sends power to whom, through the plasma edge.

**Still not physical (stated in the limitations).**
- **Transfer to 8 MW is an assumption:** the asymmetry was measured at 1.8 MW and low density.
- **Half the units:** five targets stand for one half of the ten units, and the drift asymmetry between upper and lower
  is not modelled.
- **No upper/lower power split:** the sources give no integrated split.
- **Unchanged from before:** the strip width σ_θ, the one-to-one mapping from target to LCFS, and detachment still need
  a field-line or momentum-loss code.

## D-052 · Heat model v11: detachment as a reduced target closure (maintainer, 2026-12-01)
**Context.** The owner chose to add detachment ("Yes, add detachment"; "continue to change until everything is
physical"). Under version 10 the cold divertor (uncorrected error field) and the seeded edge fell below the attached
two-point model's validity, and the model only labelled them.

**Sources.**
- **Krasheninnikov & Kukushkin, JPP 2017 (eq. 4.7), Feng et al. NF 61 (2021) 086012 (eq. 1):** each ion that reaches
  the target costs an ionisation energy E_ion ≈ 30 eV. Feng: particle-flux rollover at f_rad ≳ 0.5 (0.43 in
  EMC3-EIRENE), and on W7-X momentum loss "plays a subordinate role"; the drop comes from falling upstream pressure.
- **Schmitz et al. NF 61 (2021) 016026:** detachment at f_rad 0.8–0.9 lowers the peak heat flux ~10× and the ion flux
  to ~30 %; n_sep stays near 4·10¹⁹ while the edge temperature falls.
- **Stangeby, PPCF 60 (2018) 044022:** abstract only; the tokamak momentum-loss fits were not used (secondary sources
  disagree on the constants, and Feng's W7-X result says momentum loss is subordinate).

**Decision (MODEL.md version 11).**
- Target balance q∥ = Γ_t·e(γT_t + E_ion) with fixed n_u (attached branch). With no momentum loss there is no
  solution once T_t would fall below T* = E_ion/γ ≈ 4.3 eV: past that fold the closure holds T_t = T*, gives
  Γ_t = q∥/(2E_ion·e), and makes the upstream density n_u,out the output. Continuous across the fold (√ approach).
- Tiles get the plate fraction (γT_t + E_rec)/(γT_t + E_ion), E_rec = 13.6 eV (surface recombination).
- The ionisation cost acts on the attached branch too (coils-off T_t 48 → 39 eV), so every golden changed. The
  frozen consistency values widthRefTu and Tcore0 were re-derived by their existing definitions, not retuned. Pheat,
  wettedArea, fRad and fRadMax are unchanged. The D-047 attached guard is replaced by a target-closure guard.
- Regime checks hold: coils off 1341/929/907/1326 °C (D1, D4 above the limit); every coil on lower; every coil on +
  seeding at 0.6: 382/292/287/379 °C, every divertor detached.
- Fixtures, claimed vs computed, each compared as the paper states it (equal, at least, or range; review of
  59fddfb), all shown:
  - rollover of the total target particle flux: Feng 0.5 (EMC3-EIRENE 0.43) vs 0.56: Mismatch. The per-divertor folds
    are 0.47–0.56; the total flux peaks when the hottest divertors fold;
  - peak heat-flux reduction at 0.85 vs 0.35: Schmitz "an order of magnitude" (≥ 10) vs 12.6: Match;
  - ion flux at 0.85 relative to 0.35, at the strike point like Schmitz's probe: 0.30 vs 0.43: Mismatch;
  - total particle-flux drop from its peak to 0.9: Feng 3–5 vs 4.4: Match.
  The model's f excludes the hydrogen ionisation loss Γ(E_ion − E_rec), about 5 % of P, which a bolometer counts; the
  total radiated fractions are given next to the fixtures (0.41 at f 0.35, 0.89 at 0.85).

**Stated mismatches and limits.**
- The closure puts the upstream drop in density; W7-X measured density roughly constant with temperature falling.
- The footprint widening w ∝ T_u^−5/4 assumes fixed density, while the detached closure lowers n_u (λ_q ∝ √n would
  narrow it again). The hottest divertor's local flux density falls 10× from its fold to 0.9 through that widening;
  the total flux, in which the width cancels, follows the power alone (4.4×, inside Feng's 3–5).
- T_t below T* is not computed (held there); E_rec omits the ~2.2 eV molecular part; cross-field transport in the
  islands (Feng's mechanism) is not modelled.
- fRadMax = 0.6 was the attached-validity ceiling; every divertor now detaches at it. Kept unchanged; its rationale
  is now D-047's history, not a validity bound.

**Renderer consequences (measured in the W7-X view, not retuned).**
- **Scenario regime:** at SCENARIO_POWER 1.1, coils off and full correction, the 4–12 s peaks are D1 1195, D2 1309,
  D3 1246, D4 1295, D5 1214 °C. Four of five pass the limit (version 10: all five). The scenario sentence and
  `scenarioRegime.test.ts` say so; every coil on plus seeding still keeps every tile below the limit.
- **Loop cycling:** with about 5 % less heat on the plates, the loop's 3 s release look-ahead now passes. Measured
  (LOOP_REPORT, 60 s runs): in the live view, seeding is first released 18–23 s after it is raised, then the loop
  settles into a 9.9–10.1 s cycle, released for 2.3–2.6 s while the tiles climb from about 270 °C to about 1150 °C.
  Headless at the live cadence it cycles every ~20 s or once a minute; at the exact 250-step horizon from a cold start
  it never releases. No sample went over the limit; the hottest was 1173.4 °C (live, 68 steps a frame). The tests
  bound the counts at the measured values plus one and assert a 25 °C margin, which that run passes by 1.6 °C. This
  is the policy reacting to the physics, kept as is.
- **Fixture display:** FixtureCheck (design system) gained a published lower bound ("≥ 10", "At or above published
  bound") and "published" source wording, next to its existing range.
- **Ions:** a detached leg holds about as many ions as before. They are about 3× slower and each is faint (γT* + E_rec),
  and they arrive less often once Γ has rolled over. The model's Γ is drawn as computed.


## D-053 · Heat model v12: W7-X's measured wetted area (maintainer, on the owner's decision, 2026-12-01)
**Context.** The demo wetted area of 0.1 m² per divertor was tuned (D-033/D-034) so that the view shows both regimes.
It is about 4× smaller than W7-X's measured area, which is why the tiles reached 1300–1450 °C at normal power. Offered
the choice, the owner answered "Use W7-X's real area". The owner accepted, before the build, that the tiles would no
longer overheat at normal power and that the simple closure would detach where W7-X stays attached (shown as a
stated mismatch).

**Decision (MODEL.md version 12).**
- **wettedArea 0.4865109 m² per modelled divertor:** chosen so that the machine-wide A_wet = P_div/q_peak (coils off,
  full correction, f = fRad) equals 1.5 m². Source: Jakubowski et al., NF 61 (2021) 106003, standard configuration
  "up to 1.5 m²". A_wet saturates at P_SOL ≥ 4 MW, and the model's P_div is 5.25 MW. The anchor #20180814.024 (4.5 MW,
  ≈ 3.5 MW/m²) would give ≈ 1.3 m² and is not used. q_peak follows from this choice, so it is an input, not a
  validation.
- **widthRefTu 0.1374099 keV and Tcore0 3.538761 keV:** re-derived by their existing definitions.
- **kRef 300 W/m/K:** NB31 at room temperature (Hildebrandt EPS 2005); T_ref is 20 °C. kScale is kept, so
  k(800 °C) ≈ 142 W/m/K.
- **Source text** for tileLimit (Puig Sitjes 2021), the control coils (Füllenbach SOFE 2017), α (Endler), n_u
  (Jakubowski arXiv:2001.02067) and L_c (upstream to target, about half the published target-to-target length).
- **Retired:** wettedArea is no longer tuned (TUNED, TUNING_RANGES and MODEL_MD_START are removed); Pheat 7.5 MW is the
  only operating-point choice.
- **Regime check redefined to what the physics supports:**
  - coils off, every tile is below the limit (205.6/161.1/158.6/204.0 °C at 3 s);
  - every coil on is lower;
  - seeding at 0.6 is lower still (100.3/83.2/82.2/99.7 °C).
  - The old "some above, some below" check retires with the owner's decision.
- **Reported, not required:**
  - powerAtLimit (coils off, 10 s): full 18.33 MW, none 16.21 MW;
  - attachedAbove: full 15.73 MW, none 29.55 MW.
  - W7-X's heating capability is about 16 MW (≈ 8.5 ECRH in the torus + 7 NBI, whose hydrogen pulses last about 5 s,
    + > 0.8 ICRH target). That is a sum of system figures, not a published total.
- **Fixtures:**
  - The four v11 detachment fixtures are not computable: every divertor is already detached at the model's f = 0
    (a total radiated fraction of about 0.27, below W7-X's bolometric 0.5), so there is no attached reference. No ratios between two detached states are given, and the scan is not moved to another
    power.
  - New fixture anchor-attached: #20180814.024 was attached; the model at P_div ≈ 4.5 MW is detached. Mismatch.

- **Contract (`contracts/heatfield.schema.json`):** each detachment fixture gains `status` ("computed" | "notComputable") and an optional `reason`. `claimed` may be a number or a string; `computed` may be a number, a string or null; `matches` may be a boolean or null; the comparison enum gains `"state"` (categorical). `allOf` if/then rules require `computed` and `matches` to be null and `reason` to be present when not computable, non-null values when computed, and strings for `state`. MODEL_VERSION is 12. The renderer's validator (`heatfield/types.ts`) mirrors these rules, and FixtureCheck shows a "Not computable" outcome and a state comparison; counts leave not-computable fixtures out.

**Stated mismatches and limits.**
- **Attached vs detached:** the one-dimensional closure detaches where W7-X stays attached; the likely cause is
  cross-field transport in the islands (Feng 2021). No momentum-loss factor was added, because tuning one to the anchor
  would fit a fixture. If wanted, that is a separate decision.
- **Tile limit and the control loop:** at the operating point no tile nears the limit, and the control loop is a
  safety net that stays idle. Real W7-X overloads come from local hot spots (leading edges, strike-line shifts from
  toroidal current), which are not modelled.
- **No measured target temperature is quoted:** none was found in the sources.
- **fRadMax = 0.6:** still has no physical basis (open owner decision).

## D-056 · Heat model v14: W7-X's predicted toroidal-current overload of the edge tiles, and the control coils as the fix (maintainer, on the owner's decision, 2026-12-08)

**Context.** The owner wants the view to show a divertor overheating and a magnetic field change preventing it. At v12
(W7-X, 7.5 MW, measured wetted area) nothing overheats. A reactor-scale version (v13, D-054/D-055) was built, then
parked unreviewed on the local branch `v13-reactor-scale` at the owner's choice ("yes separate branch"): the main line
stays W7-X in look and in physics. Research (sources below) found W7-X's own field-driven overload mechanism: the net
toroidal (bootstrap) current evolves on the L/R time, moves the island chain and the strike line toward the pumping
gap, and transiently overloads the low-rated edge tiles of the target elements; scraper elements were designed against
it. A probe at sourced values (scratchpad, `w7x_drift_probe2.py`) gave: at q_peak 3.5 MW/m² (v12) the edge tile
(2 MW/m²) is over its rating in the 22–32 kA window for every sourced combination, and 0.2–0.7 kA of control-coil
current moves the load off it. The owner: "do that".

**Decision (model version 14).**
- **Scenario (predicted, not a measured event).** Standard configuration, 2.5 T. Net toroidal current
  I_tor(t) = I∞(1 − e^(−t/τ)), I∞ = 43 kA, τ = L/R = 40 s, at 7 MW ECRH and n_e0 = 1.5·10²⁰ m⁻³ (Geiger et al.,
  IAEA FEC 2010 THC/P2-02). Pheat becomes 7 MW (the scenario's power; v12's 7.5 MW was a different source). The
  view's run starts at I_tor = 22 kA (t ≈ 29 s into the pulse; below ~22 kA the configuration is limited, not
  diverted, and is not modelled — Lore et al. 2019) and runs to 43 kA and beyond; time is shown as time in the pulse.
- **Target coordinate s** (m), the distance from the pumping gap along the target element, s ≥ 0 on the target;
  load beyond the edge (s < 0) enters the pumping gap and is reported as a fraction of the divertor's power (the gap
  panels, steel, 0.2 MW/m² and 200 °C, Puig Sitjes et al. 2019, are not modelled as a load). Footprint: a Gaussian in
  s with integral width λ_int = 10 cm (Gao et al., NF 63 (2023) 026031), σ = λ_int/√(2π), peak from the v12 edge
  closure (power conserved).
- **Strike-line position** s_k = s43 − k_I·(I∞ − I_tor) − k_cc·I_cc,k, linear (estimate) over 22–43 kA:
  s43 = 5 cm (midpoint of the sourced 3–7 cm at 43 kA), k_I = 0.27 cm/kA (midpoint of 0.14–0.40 cm/kA), both Lore et
  al., NF 59 (2019), doi:10.1088/1741-4326/ab18d1; k_cc = 11.7 cm/kA (7 cm at 600 A on the vertical target, Śleczka
  et al., EPS 2018 P2.1020, full paper; sign: more I_cc, larger island, closer to the gap, Gao 2023). Midpoints are
  used, never values picked to produce an overload; the view and the build show the result over the whole sourced
  range (s43 ∈ {3, 7} cm, k_I ∈ {0.14, 0.40} cm/kA, k_cc ∈ {11.7, 17} cm/kA) as a band.
- **Zones and ratings** (Boscary et al., WPS1-CP(16)16491): edge tile 2 MW/m² (one tile, length 0.594 m / 23 tiles
  ≈ 2.6 cm: an estimate from Table 1); top end 5 MW/m² (the next tile, same estimate); main area 10 MW/m². The 3 MW/m²
  qualification of element ends (Hölbe et al., WPS1-PR(16)16074) is shown beside the 2 MW/m² design value, not
  resolved. **Pass/fail is heat flux against rating** (no published temperature limit for the edge tile); the v12 tile
  temperature stays computed and shown for the main area.
- **Actuator.** Each divertor's control coil carries a DC current I_cc,k, |I_cc| ≤ 2.5 kA (Śleczka 2018), ramped at
  an estimated rate (labelled; no DC step time is published). The loop: forecast the edge-zone loads along I_tor(t);
  when a zone would exceed its rating, command negative I_cc (shrinks the island, moves the strike line away from the
  gap) just enough to restore a stated margin; release when the forecast clears. Seeding stays the backup (v12 rule)
  but is not needed for the edge in the base case. ECCD is not offered: at 1.5·10²⁰ m⁻³ X2 ECCD cannot cancel the
  current (Geiger 2010). The v12 AC sweep is retired as the protection; its `sweepAmplitude` source error is corrected
  in the record (the full Śleczka paper gives 14 cm peak to peak on the vertical target and up to 20 cm on the
  horizontal at 600 A, not ~3 cm).
- **Event report (build, required).** From the start of the window, coils off: some edge zone must exceed its rating;
  with the loop: every zone must stay within rating. Computed, not tuned; if either fails, the build stops and the
  owner is told.
- **Fixtures (claimed vs computed, mismatches displayed).** (1) Hölbe 2016 / Lore 2019: edge overloaded at 22–32 kA,
  acceptable at 43 kA. The probe predicts the model stays overloaded at 43 kA for most of the sourced range (its 4 cm
  Gaussian is coarse against a few-cm geometry): expected mismatch, shown. (2) Lore 2019: the shift slope. (3) Śleczka
  2018: 14 cm peak to peak at 600 A.
- **Stated in the view.** A predicted W7-X scenario, never measured as an event. W7-X's measured OP2 overloads at
  4–5 MW (middle divertor, first finger of TM7h, baffles) were not fixed by control coils, trim coils or ECCD; only
  heavy seeding reduced them (Naujoks et al., Contrib. Plasma Phys. 2026, doi:10.1002/ctpp.70122). Moving the strike
  line with negative I_cc raised the simulated baffle load (0.6 → 1.5 MW/m² for +1 → −1 kA, both above the 0.5 rating,
  high-mirror; Gao 2023); the model has no baffles. The scraper element was W7-X's designed answer.
- **Renderer.** Carry over from `v13-reactor-scale` the schematic control coils (lit by |I_cc|) and the
  browser-computed comparison chart, now: edge-tile heat flux / rating over pulse time, coils off vs the loop, with the
  rating lines and the I_tor curve. The look stays W7-X.

**D-056 amendment (backend result, 2026-12-08).**
- **What the tiles receive.** The tiles get the deposited plate load, about 2.37 MW/m² at D1/D4, not the conducted 3.5 MW/m² the probe used. So the coils-off overload is marginal: peak load/rating is 1.187.
- **Hölbe/Lore fixture.** The model gives "over at 22–32 kA, acceptable at 43 kA" (0.988 at 43 kA). That **matches** the fixture, contrary to the mismatch expected above. It holds only against the 2 MW/m² design value; against 3 or 5 MW/m² nothing is ever over.
- **Loop policy.** Its first form could drive the strike line into the edge zone, so it was corrected to use the least negative safe I_cc. This was a correctness fix, not a fit: the midpoint result is unchanged.
- **Pre-ramp.** The loop passes only by pre-setting I_cc before the window, in the limited phase the model does not cover. Started from 0 at 22 kA, the edge is over rating for 0.5 s. Stated in the view.
- **Band corners.** Two corners of the sourced band (s43 = 3 cm with k_I = 0.40 cm/kA, at either k_cc) fail with the loop. Shown, not hidden.
- **Sign assumption.** The sign of the coil shift comes from the vertical target, applied to the horizontal one. This is a stated limitation.

## D-057 · The v14 edge rating corrected; the error-field demo brought forward (maintainer, on the owner's decision, 2026-12-12)

**Context.** The owner wants to see a W7-X divertor take too much heat and a magnetic field change from the coils share
it with the other divertors. Re-reading D-056's rating source in full text (Boscary et al., "Power load limits of the
W7-X target elements", pure.mpg.de item 2142866, §3) showed that D-056 applied the wrong rating:
- "The end of the top part of the element is designed to withstand a heat flux of 5 MW/m²"; "the side facing the pumping
  gap is designed for 2 MW/m²", and that side "will be loaded with mainly radiation and neutral particles fluxes".
- So the convective strike-line load on the top surface of the last tile is rated **5 MW/m²**, not 2. The 2 MW/m² gap
  tile (the side face) takes no strike-line load in the model.
- Against 5 MW/m² the v14 coils-off peak (~2.37 MW/m², load/rating ≈ 0.47) is never over: **v14 shows no real
  overload at W7-X power.** The "edge flux 1.17–1.19× ⚠" the view showed (D-056 display, 2026-12-09) was false.
- The same paper (Fig. 8, GLADIS, inlet at room temperature, 8 m/s, 1 MPa) measured the side of the end top tile at
  about 2000 °C for 7.5 MW/m², where the interlayer partly melted and ~3 mm de-bonded. That is the damage point, not a
  rating, and is recorded, not modelled.

**Decision.**
1. **Ratings (model version 14, values only; parameter names kept; the contract change is in the amendment below).** `ratingEdge` = 5 MW/m², now
   "the end top tile's top surface" (Boscary §3); `ratingTopEnd` = 5 MW/m², "the next tile, still the end of the top
   part" (estimate, as before); `ratingMain` = 10. `qualificationEdge` (3 MW/m², Hölbe 2016) stays shown beside it, now
   below the design value it accompanies (stated, not resolved). The zone label "edge tile" becomes "end tile".
2. **Build requirement.** D-056's required report (coils off some zone over its rating, with the loop every zone within
   it) is retired: requiring an overload would mean choosing the rating to produce one. The event is still computed and
   reported (load/rating per zone, coils off and with the loop); the build stops only if the event cannot be computed.
   The Hölbe/Lore fixture ("over at 22–32 kA") becomes a displayed **mismatch** against the 5 MW/m² design value.
3. **View.** No edge-tile warning unless a zone is computed over its rating. Labels read "end tile X.XX× of 5 MW/m²";
   the status line says the end tiles are within their rating at W7-X power, and why the earlier warning was removed.
4. **The demo the owner asked for is D-051's error field, brought forward (display only, no physics change).**
   - The error-field correction switch moves next to Start and the Control loop switch.
   - Each divertor label adds its share of the edge power (MW) beside its temperature.
   - A status line names the hottest and coolest divertor (MW, MW/m² plate load, °C), the Rstd of the shares, and the
     trim/control coil currents of the setting in force (0 / 109 A / 109 A + 480 A).
   - Stated: the correction is a per-discharge DC setting on W7-X (Lazerson 2018, Gao 2026); it is switched here while
     the model runs for illustration and is not part of the control loop. No source read shows it changed within a
     discharge, so the loop does not actuate it.
   - Model numbers (headless, t = 60 s, coils off): uncorrected 74–231 °C (plate 0.66–2.87 MW/m²), trim only
     114–254 °C, trim + control 150–194 °C. Everything is far inside 10 MW/m² and 1200 °C; the view says "uneven,
     within rating", never "overheating".
   - Measured fixtures (claimed vs computed, mismatch shown): Lazerson et al. PPCF 60 (2018) 124002, hottest/coldest
     thermocouple rise "almost 4" uncorrected, "below 2" corrected; Gao 2026 Rstd 0.27 trim only, 0.067 trim + control
     (already in D-051's shareFixtures).
5. **Not done.** No sourced W7-X case puts one divertor over its rating through the error field at the model's load;
   W7-X's highest measured peak (up to 8 MW/m², Pedersen et al. 2019) times the measured asymmetry would, but whether
   that peak already includes the error field is unknown (Naujoks et al. 2026, read in full on 2026-12-14, does not
   settle it: its criticality analysis leaves out the control- and trim-coil settings).

**D-057 amendment (build result, 2026-12-12).**
- The view's simulation is the five-target scenario (`fiveTargetScenario`), so its error-field shares cover five
  divertors; the headless numbers above were the base artifact's four. The status line and labels use all five; D5 has
  no end-tile reading (the event models four).
- Live in the app (~30 s after Start, varying with the heating scenario): **none** 52–269 °C (hottest D2, 1.54–1.59 MW,
  3.64 MW/m²; coolest D5, 0.36 MW), Rstd 0.36; **full** 136–151 °C, 0.94–0.97 MW each, Rstd 0.01. All within rating.
- With the 5 MW/m² end-tile rating the v14 loop never energises (I_cc stays 0 at the midpoint and every corner). The
  backend tests exercise the loop on labelled synthetic plate loads (4.8 and 12 MW/m²; 6 MW/m² for the overload state)
  and the computed texts on a labelled 2 MW/m² copy (H28b);
  the renderer tests that show the loop acting use a labelled STRESS copy of the artifact with `ratingEdge` = 2 MW/m².
  No test reproduces the D-056 numbers (−0.53 kA pre-ramp, failing corners, the "equal" Hölbe/Lore row): history only.
- Contract: `event.required.coilsOffOverRating`/`loopWithinRating` are computed booleans; `pass` (const true) means
  computed (maintainer edit of contracts/heatfield.schema.json).

## D-058 · A full-heating scenario (17 MW) in the W7-X view: the uncorrected error field overheats a divertor and the correction coils prevent it (maintainer, on the owner's decision, 2026-12-13)

**Why.** The owner's goal is to show a divertor overheating through the model's physics and the coils' change of the
magnetic field preventing it. At the view's heating (7.7 MW mean, D-053/D-056) nothing nears the 1200 °C tile limit
(D-057). The build already reports the power envelope (D-053): the hottest coils-off tile (four divertors, 10 s)
reaches 1200 °C at P_heat ≈ 15.8 MW uncorrected and ≈ 17.9 MW with full correction; at 17 MW it is 1417 °C uncorrected
and 1070 °C corrected. The owner chose (2026-12-13) to show that case in the view at 17 MW.

**Decision.**
1. **A heating choice beside Start** (display scenario, renderer only, no physics or contract change): *W7-X today*
   (the existing scenario, 1.1 × P_heat = 7.7 MW mean, ±12 % modulation; the default) and *Full heating* (17 MW,
   steady, no modulation: a modulation experiment above the heating capability is not meaningful). Chosen before Start
   (a per-discharge choice); changing it restarts the simulation from cold. Every parameter other than the heating
   power is as written; nothing is tuned.
2. **Stated with it, in the view:** 17 MW is above W7-X's heating capability (about 16 MW, a sum of system figures,
   not a published total: ECRH 8.5 + NBI 7 + ICRH > 0.8 MW), NBI's hydrogen pulses are limited to about 5 s while the
   scenario holds 17 MW steady, so this is a what-if at and slightly beyond full heating, not a W7-X discharge. The
   error-field correction remains a per-discharge DC setting (D-057), switched here for illustration.
3. **What the view's five-target simulation gives** (headless probe, every coil off, loop off, steady by ~8 s):
   - Full heating, **none**: D2 crosses 1200 °C at t ≈ 3.7 s and settles at 1278 °C (D1 798, D3 729, D4 991, D5 98 °C).
   - Full heating, **trim only** (109 A): the hot spot moves to D4, which still crosses (≈ 3.7 s, 1276 °C).
   - Full heating, **full** (trim 109 A + control 480 A): every divertor 592–665 °C, about half the limit.
   - At 16 MW steady (the capability), uncorrected: hottest 1112 °C, under the limit; this view's threshold lies between
     16 and 17 MW (the four-divertor envelope's 15.8 MW differs: five schematic targets share the error field differently).
   The view prints these as model results; a test recomputes them at printed precision and fails if they change.
4. **Overheating** is said only when a tile is computed at or above tileLimit (the existing `data-hot` flag); the
   divertor balance line names the divertor over the limit and its temperature, live.
5. **Not changed:** the v14 end-tile event stays computed at the artifact's 7 MW and is labelled so under Full heating;
   the control loop and seeding behave as before (whatever they do at 17 MW is shown as computed, not claimed).

**D-058 amendment (2026-12-14): Naujoks et al. 2026 read in full; the mismatch is shown.**
- Naujoks et al., Contrib. Plasma Phys. 2026, e70122 (doi:10.1002/ctpp.70122), full text: in OP2.2/2.3 components
  reached their limits at about 4–5 MW of ECRH: above all the middle target TM5h (limited cooling, < 1 MW/m², 650 °C
  limit; "loaded to the limit in almost all plasma discharges" in the standard configuration; TM6h's high readings are
  likely partly TM7h emission mis-assigned by the IR mapping) and, where TM6h read critical, hot spots above 1200 °C on
  the first element of TM7h (incidence 7–8°), plus baffles (specified 0.5 MW/m²). Section 5: TM5h and TM7h "were
  affected … despite considerable efforts to mitigate the loads by using the control and trim coils, as well as
  adjusting the plasma toroidal current via ECCD"; "only heavy impurity seeding considerably reduced the convective
  loads". (ECCD did counter the current-driven strike-line drift, enabling a ~300 s attached discharge, §1.) The
  abstract: substantial mitigation under attached conditions needs design changes.
  OP2.4/2.5 aim at 15 MW combined heating. Its criticality analysis leaves out coil settings, so the 8 MW/m² question
  of D-057 stays open.
- Consequence: the model's overheating (error-field imbalance at 16–17 MW on uniform 1200 °C targets) is not the way
  W7-X overheats; the correction coils do even out the divertors (Gao et al., NF 66 (2026) 076015, the share
  fixtures: Rstd ≈ 0.75 at the worst trim phase, 0.067 with trim + control), but W7-X's real overloads are local and
  persisted despite the coils. Discrepancy, not resolved: the IAEA FEC pre-print of Gao's work (gao.txt, read in full)
  gives ≈ 0.85 for the largest Rstd and ≈ 0.1 corrected; the NF worst-phase 0.75 came from a summary (status.md), 0.067
  was read; the view
  quotes the NF values the fixtures use. The Full heating
  paragraph now states this as a mismatch (stated, not fitted; GeometryView G11 pins the text).
- Not built: a loop that applies the control-coil n = 2 correction during the discharge. The actuator can change
  within a discharge (sweep modes, Naujoks §1; DC, Śleczka 2018), but the correction was set by a phase scan over a
  sequence of discharges (Gao 2026) and nothing read shows it used as in-discharge protection; presenting it as the
  protection would contradict Naujoks. Left to the owner.
- Live check, loop on, Full heating, correction None: the coils switch on and the illustrative AC sweep holds D2 at
  ≈ 1170 °C (47 s); the balance line never latched a crossing. Not claimed in the view beyond "shown live, as computed".

## D-059 · W7-X's weak spot in the W7-X view: the middle target TM5h (650 °C, < 1 MW/m²), loaded from a sourced EMC3-Lite share, so TM5h goes over its limit at W7-X's own power (maintainer, on the owner's decision "(c) Model weak spot", 2026-12-14)
- Why: D-058's overheating (error-field imbalance at 16–17 MW on uniform 1200 °C targets) is not how W7-X overheats
  (D-058 amendment). Naujoks et al., Contrib. Plasma Phys. 2026, e70122 (doi:10.1002/ctpp.70122): TM5h, the
  baffle-like middle target, has limited cooling, a heat-load capability "of less than 1 MW/m2" and a 650 °C limit, and
  "is loaded to the limit in almost all plasma discharges"; components reach their limits at about 4–5 MW of ECRH.
- Source of TM5h's share (read from the figure, not fitted): Naujoks Fig. 5, EMC3-Lite, standard configuration
  (β = 2 %, I_tor = 0), heating 10 MW, one of the 10 divertor units (load symmetry assumed), current geometry: TM5h
  22.54 kW, max. load 3.0 MW/m²; the listed components sum to 997.6 kW (no radiation in EMC3-Lite). EMC3-Lite here has fixed transport coefficients, so loads scale linearly with the unit's power. The
  max. loads are printed to whole MW/m² (7.0, 18.0, 3.0 …): 3.0 is read as 2.5–3.5. The uncertainties pull both ways:
  Naujoks l.153 says the EMC3-Lite parameter set "was chosen because it is conservative" (the figure may be high),
  while transport into the target-shadowed regions was higher than predicted and loads the start of TM5h more (it may
  be low). Fig. 5 is the standard configuration (EIM000+2520); this view's equilibrium is high-mirror (KJM), where
  Naujoks also finds TM5h loaded by the strike-line extension; the share is not recomputed for it (stated in the view).
  Normalised by the listed modules' sum (0.9976 MW; 1 MW = 10 MW/10 differs by 0.24 %).
- Model (renderer-only layer in features/geometry, as D-058; no model.ts/model.py/contract change, so task 10's
  artifact and parity are untouched): each modelled divertor k's TM5h is loaded as a W7-X unit carrying that divertor's
  relative share of the machine's convective power: P_unit,k = (Σ_j P_j / 10)·(P_k / mean_j P_j), P_k the divertor's
  convective power (EdgeSolution.shares: after the radiated fraction, before the target closure; Naujoks' P_SOL =
  P_heat − P_rad); q_5,k = 3.0 MW/m² × P_unit,k / 0.9976 MW. Temperature: steady, linear, T_5,k = T_cool + q_5,k·R_5
  with R_5 = (650 − 30) °C / 1 MW/m² = 6.2e-4 m²K/W, from the two sourced specs (limit reached at the rated load). The
  capability is "less than" 1 MW/m², so R_5 is a lower bound (T_5 is not: the load reading pulls both ways). No
  thermal inertia and no invented time constant: the view gives T_5 as the steady value at the current power and says
  a TM5h "would overheat if this power were sustained", never that it is overheating at that instant (review, D-059);
  above the rating the linear response is an extrapolation.
- Deliberately not used: the model's target closure. The model is detached at 4–8 MW (D-053) while W7-X's TM5h
  overloads are attached-plasma results; TM5h follows the convective power, so the model's detachment does not relieve
  it. Stated in the view as a mismatch.
- What the levers can do in this layer: TM5h depends only on each divertor's total convective power, and the sweep
  moves the footprint without changing it (the artifact's share shift η is 0), so in the model the sweep cannot
  relieve TM5h (structural, stated). The error-field correction redistributes power between divertors (changes P_k / mean P);
  seeding raises f_rad (lowers Σ P). The control loop is unchanged: it acts on the 1200 °C tiles and does not watch
  TM5h (stated).
- Expected (probe, mean power, f_rad 0.3 / fRadMax 0.6 as D-047, not changed; the build's tests pin the exact values):
  onset of q_5 = 1 MW/m² at P_heat ≈ 4.75 MW for the mean unit (≈ 3.6 MW for the hottest uncorrected, ≈ 4.7 MW
  full-corrected), against Naujoks' "about 4–5 MW" (ECRH, not P_SOL): consistent, computed. At W7-X today (7.7 MW):
  hottest TM5h ≈ 1365 °C uncorrected, ≈ 1040 °C fully corrected, ≈ 790 °C uncorrected with seeding at 0.6, ≈ 607 °C
  corrected and seeded — under 650 °C only inside the input uncertainty (3.0 read as 2.5–3.5 MW/m² spans the limit), so
  the view must not call it prevented; it says what each lever does and that the combination reaches the limit's
  neighbourhood. Naujoks l.32: radiation begins to creep into the confined region above f_rad ≈ 0.6.
- Words: a TM5h "would overheat if this power were sustained" only when its computed steady T_5 ≥ 650 °C; the 1200 °C wording of D-058 is kept
  for the main tiles. Tests: task 01 G12.
- Built (2026-12-14), computed (meanPowerModel, coils off; pinned by middleTarget.test G12): W7-X today, hottest TM5h
  none 1365 / trim 1375 / full 1042 °C without seeding, 793 / 799 / 608 °C at f_rad 0.6; full + seeded across the
  2.5–3.5 MW/m² reading: 512–705 °C (straddles 650). Full heating (17 MW): 2977 / 3000 / 2264 and 1714 / 1727 / 1307 °C,
  band 1094–1519 °C (wholly over). Onset of 1 MW/m² (P_heat): none 3.6, trim 3.5, full 4.7, mean unit 4.8 MW.
  Amendments to the expectation above: trim alone moves the hot spot (D2 → D4) and raises it slightly, so only full
  correction lowers the hottest TM5h; the "limit's neighbourhood, not a margin" sentence is printed only when the
  computed band straddles 650 °C, otherwise "still over the limit across the input uncertainty"; cells far above the
  rating are linear extrapolation and the view says they measure how far over the load is, not a temperature the part
  would reach; the artifact's shareShift η is 0, so the sweep leaves TM5h exactly unchanged (asserted).

## D-060 · A manual seeding lever in the W7-X view, so the TM5h levers can be tried live (maintainer, continuing the owner's choice (c), 2026-12-14)
- Why: D-059's lever table shows what the error-field correction and seeding each do to TM5h, but only as a table; the
  correction can already be changed live, seeding cannot (only the control loop commands it, and the loop watches the
  1200 °C main tiles, not TM5h). A manual lever lets the user combine the two and watch TM5h respond.
- What: a "Seeding (model)" choice beside the correction control: *Off* (target f_rad = fRad, 0.3) or *At the ceiling*
  (target fRadMax, 0.6, D-047, unchanged). It calls the existing `sim.setSeeding` mid-run; the radiated fraction follows
  with the model's τ_rad lag (D-047; τ_rad = 0.09 s, 95 % of the step in ≈ 0.3 s), so TM5h falls within a
  fraction of a second; the view prints the lag from the parameter. Seeding mid-discharge is how W7-X uses it
  (feedback-controlled impurity seeding), so the lever is not per-discharge like the heating choice.
- While the control loop is on, the loop owns seeding: the manual lever is disabled and says so (no hidden fight
  between two commanders). Switching the loop off returns seeding to Off (existing behaviour of heatfield/ControlLoop,
  not changed here); the lever reads the sim, so it always shows the target in force, and the note says so.
- Nothing new is claimed: the numbers are D-059's (table at the mean power); the live TM5h line shows the steady value
  at the current power and f. Wording stays "would overheat if this power were sustained".
- Also (D-059 review, minor): the TM5h aria-live region carries only the state words and divertor ids, not the °C
  values. Tests: task 01 G13.
- Built (2026-12-14), measured live (W7-X today, full correction, same heating phase): hottest TM5h 1004 °C at 10 s
  unseeded; seeding at the ceiling from 10 s: 586 °C at 20 s; over one 5 s heating cycle 922–1140 °C unseeded and
  ≈ 540–677 °C seeded, so with full correction and seeding TM5h sits around the limit and is over it for part of each
  cycle (D-059's "not a margin"). Pinned by SeedingControl.test G13.

## D-061 · The control loop protects TM5h by switching on the control coils' error-field correction, at a W7-X ECRH power, from measured unit shares (maintainer, on the owner's goal restated 2026-12-17: "loop off → a divertor overheats; loop on → the field change, seen, keeps it under; physics accurate")
- Why: D-058 shows the correction preventing an overheating only at 17 MW (above W7-X's capability) and set by hand;
  D-059/D-060 at 7.7 MW show the coils are not enough (as Naujoks 2026 reports). The owner's goal needs a case where
  a magnetic field change is, by measurement, enough, at a power W7-X runs, with the loop doing it.
- Physics basis (measured, not fitted): Gao et al., Nucl. Fusion 66 (2026) 076015, Fig. 7 legend fits (a0, A1, φ1, A2,
  φ2, eq. 6), evaluated at the module centres φ_g = 0, 72, 144, −144, −72°, upper and lower. Checked: they reproduce
  the printed Rstd (0.750, 0.267, 0.069). Two forward-field discharges of the same day: 20240918.036 (trim coils at
  their best, b22 left: "loop off") and .051 (trim + control coils 480 A at 54°: "loop on"). Shares over the ten-unit
  mean, lower 1l–5l then upper 1u–5u: .036 [0.6907, 1.2392, 0.6032, 1.0665, 0.9391, 0.6420, 1.2720, 1.1413, 0.8936,
  1.5124]; .051 [0.8636, 0.9257, 0.8746, 0.8464, 1.0082, 0.9411, 1.1497, 1.1220, 1.1072, 1.1615] (the build recomputes
  them from the legend numbers). Hottest: 5u in both, 1.512 → 1.162. The shares include the drift up-down asymmetry
  (not removed; the coils cannot fix it). Measured at 1.8 MW ECRH: assumed to keep their pattern at 3.6 MW (stated).
- Load and temperature: D-059's TM5h layer unchanged (3.0 MW/m² per 0.9976 MW unit, Naujoks Fig. 5; R_5 = 620 °C per
  MW/m²), per unit u: q_u = 3.0 × (P_heat (1 − f)/10) × s_u / 0.9976. New: thermal lag dT/dt = (T_ss − T)/τ_5,
  τ_5 = 60 s from Naujoks l.88 (TM5h/TM6h reach equilibrium "within about 3 min", read as 3τ = 95 %; the 3 s of the CFC
  targets for contrast). The settled value and so the verdict over/under do not depend on τ_5; only the time does.
- Scenario: a third heating choice "W7-X ECRH 3.6 MW" (steady, no modulation): the geometric middle of the measured
  window [3.14 MW trim only, 4.09 MW trim + cc] at the 3.0 MW/m² reading, below Naujoks' ~4–5 MW where TM5h reaches its
  limit with the coils in use (consistent with the 4.09 MW onset). Settled: loop off 741 °C (crosses 650 °C at ≈ 124 s
  from 30 °C), loop on 576 °C. Across the 2.5–3.5 MW/m² reading: 622–859 and 485–667 °C, so at the reading's ends
  the verdict can flip (stated in the view, never hidden).
- Control: in this scenario the control loop watches TM5h. Its forecast is the settled T_ss of every unit with the
  coils in force; when the hottest forecast is ≥ 650 °C it commands the control coils 0 → 480 A (n = 2 pattern, Gao
  Fig. 3). Ramp limited by the coils' demonstrated slope, 2π × 5 Hz × 600 A ≈ 18.8 kA/s (Śleczka et al., EPS 2018,
  600 A AC at 5 Hz), so ≈ 25 ms. Between 0 and 480 A the shares are interpolated linearly in I/480 (linear response to
  the residual b22, as the model's step 6a; stated assumption). The main-tile model follows with its own correction
  ("trim" off, "full" on). Switching the loop off returns the control coils to 0 A.
- Honesty: switching the correction on mid-discharge from a forecast is this project's proposal; on W7-X it was set
  per discharge after phase scans (Gao 2026). Above ≈ 4.1 MW the coils alone do not keep TM5h under 650 °C (the
  existing W7-X today and Full heating choices show this, and Naujoks reports it). The view's equilibrium is high-mirror
  (KJM) while Gao's and Naujoks' numbers are standard configuration (stated, as D-059).
- Display: the five drawn divertors D1–D5 are modules 1–5, each showing its upper unit (the model's convention, δ);
  the hottest of all ten is always an upper unit here (5u). Visible: control-coil glow and current, the field-change
  card, TM5h °C per divertor rising in time, a loop-off/loop-on time chart computed in the browser, and the
  hottest-unit balance line. Time can be shown accelerated (labelled). Tests: task 01 G14.
- Amendments at build (2026-12-18): loop-on band at the 2.5–3.5 reading is 485–667 °C (the spec's 513 was copied from
  D-059's 512 by mistake; the build recomputes 484.78). Release rule (not in the spec): the loop releases the control
  coils only when the settled value at 0 A is under 650 °C, so it latches instead of chattering. Main tiles use the
  model's "trim" below 240 A and "full" from 240 A. The TM5h clock runs in model time for the first 2 s, then ×20
  (labelled); plasma and main tiles stay in model time. (Superseded by the review amendment below: the n = 2
  pattern is drawn with an assumed per-coil sign.) Two optional props were added in heatfield/ (HeatScene plateReadings,
  ControlLoop coilCurrentsOf/watchingWords); their default path is unchanged.
- Amendments after review (2026-12-18): the control coils are drawn as an n = 2 pattern, I_k = 480 A·cos(2φ_k − 54°) at
  the module centres (282, 0, −282, 457, −457 A on D1–D5; sum 0, so no n = 0 part); the per-coil sign is an ASSUMED
  phase convention (Gao 2026 gives the field phase, 54°, not this mapping), stated in the view. In the ECRH scenario
  the end-tile event's current is not added to the pattern. Loop off returns the coils to 0 A at once, also while
  paused. .036 and .051 share the trim setting (−109 A at −18°, Gao Table 1); their difference also contains
  shot-to-shot variation (Gao's global Rstd error bar ≈ 0.03), stated. In the ECRH scenario the main-tile 1200 °C
  and end-tile rating warnings still win over the TM5h colouring.

## D-062 · A simple Demo tab, opened first, for audiences who do not know physics (maintainer, on the owner's request of 2026-12-18: "a clean interface showing control loop on/off, power on/off, magnetic field changes and overheating stops when I turn on the control loop … for people who don't understand physics")
- **What.** A new route `demo` ("Demo"), first in the nav and the default route. It has two inner tabs. The **Demo** tab shows:
  two switches (Heating power, Control loop), Restart, a plain-words status banner, an animated top-view schematic of the
  machine (plasma ring, the ten divertor units coloured by temperature, the five control coils lit by their current, heat
  streams to each unit with width ∝ its share × P_SOL), ten thermometers with the 650 °C line, a small chart of the
  hottest unit, and one footnote line. **How it works** holds the plain-language explanation and the small print.
  Every existing view stays as it was, under its own tab.
- **Physics.** Nothing new. The demo drives D-061's `Tm5hController` directly, with no Three.js simulation:
  - the scenario is fixed at W7-X ECRH 3.6 MW, with f = fRad and Tcool taken from the artifact;
  - Heating ON means P_SOL = 3.6·(1 − f); Heating OFF means P_SOL = 0, so TM5h relaxes to Tcool with τ_5 = 60 s (same
    equations). The power is an on/off switch, not a slider, because the loop loses above 4.09 MW;
  - the discharge clock runs at ×20 wall time, as in D-061;
  - the core's ≈ 2 s start-up is neglected against τ_5 (stated).
- **Honesty.** Text moves to How it works; disclosures are not deleted. The Demo tab still says, on one line, that this
  is a model built from W7-X measurements, not a live machine, and that time is sped up ×20. How it works covers:
  - the loop-off and loop-on settled values, the 2.5–3.5 MW/m² band (loop off 622–859 °C, loop on 485–667 °C, so at
    the low reading nothing overheats and at the high reading the loop on still reaches 667 °C), all computed in the
    browser;
  - the linear interpolation between 0 and 480 A;
  - the assumed per-coil sign convention;
  - the drawing's 0.5 s easing of coil glow and stream widths (the real coils take 25 ms); temperatures are never eased.
- **Routes.** With `demo` the default route, an unknown or retired hash (`#/heat`, `#/transport`, `#/validation`, `#/budget`) now opens the Demo, not W7-X Model.
- **Amendments after an independent physics audit and a browser QA run (2026-12-19).**
  - *Audit:* every number recomputed from Gao's Fig. 7 legends; all correct. Wording fixed:
    - 650 °C is the limit of each unit's weakly cooled middle tile (TM5h); the main targets are rated 1200 °C (from the artifact);
    - the plasma touches the machine mainly on the divertors;
    - the chip says "partly corrected" with control coils off, because the trim coils stay on;
    - "uses a model to predict"; this correction could simply be left on;
    - a single time constant is a simplification.
  - *Disclosed in How it works, all computed:*
    - Naujoks's "loaded to the limit in almost all plasma discharges" despite trim and control coils;
    - the window: below 3.1 MW no coils are needed, 3.1–4.1 MW the coils are needed and enough, above 4.1 MW they cannot keep it under;
    - the tile loads, 1.15 MW/m² loop off and 0.88 MW/m² loop on, against the "< 1 MW/m²" rating; a capability below 0.88 means overheating even with the loop on;
    - the shares were measured at 1.8 MW as whole-unit power in single discharges, assumed at 3.6 MW and for the middle tile.
  - *QA:* no functional bugs. UX changes:
    - neutral hints ("less / more heat arriving") on a timer;
    - outlines on the changed streams;
    - "standing by — no heat to spread";
    - "forecast:" in the amber banner;
    - loop-off markers and loop-on shading on the chart;
    - the switches come first in tab order;
    - larger narrow-screen text.

### Amendment: visual cues so a newcomer can follow what is happening (2026-12-19, owner: "do everything to make it so its easier for the user to know whats going on")
- Heat-change halos differ by shape, not only colour: solid ring = more heat, dashed ring = less. ▲/▼ stay reserved for top/bottom and +/− for coil current.
- New status `recovering` (blue, own icon): a unit is over 650 °C but every unit's forecast settles under it (coils on, or heating off). Replaces the contradictory red alarm while the fix is already working; the tile keeps its red border.
- Countdown in the warning and recovering banners and a dashed forecast line with a crossing dot on the chart. Both come from the model itself: per unit T(t) = Tss + (T0 − Tss)·e^(−t/τ), τ = TM5H_TAU_S, Tss from the controller's forecast; nothing is hard-coded. While a forecast is drawn the chart looks 2 min ahead.
- The Control loop switch glows (pulses; static under reduced motion) when it is the fix; a target ring marks the unit the banner names, in the banner's colour; tiles have hover titles.
- The coil legend is icons; HowItWorks gains "Signs on the screen", one line per cue. No physics parameter changed.

## D-063 · Fixes from a newcomer user-testing pass; the live-status budget gains an optional `reason` (maintainer, on the owner's request of 2026-12-22: "use it like you're actually a user … find bugs and fix it")
- Four testers used every view as a newcomer to fusion physics (Edge through Playwright, real time, both themes, widths 390–1440,
  keyboard only). Their findings were fixed in renderer/ (shell, Demo, W7-X Model, Advance plasma, Forecast replay, Spatial parallelism).
- Contract change: `contracts/live-status.schema.json` `budget` gains an optional string `reason`, the budget guard's own plain-language
  reason for approving or refusing the next slot. Why: the Advance view said "next slot refused by the budget guard" while billed +
  pending + slot ($0 + $8.10 + $2.65) is far under $40, with no reason, which reads as a bug. The real reason is the guard's rule that
  the ledger must be reconciled by a human against Modal's usage page; with no ledger recorded yet, pending is the PRD's provisionally
  posted $8.10 (not a Modal bill, not a Labyrinth estimate), and the reason says where the pending figure came from. Both sides
  updated: main fills `reason` from `GuardDecision.reason`; the renderer shows it. Optional, so older payloads stay valid. No guard rule changed.

## D-064 · Remove every piece of code nothing uses (maintainer, on the owner's request of 2026-12-22: "remove as much useless code as you can and prove that thats the maximum")
- **Rule.** Code is useless when nothing the owner can run reaches it: not the app (`renderer/src/main.tsx`), the backend entry points
  (`build_artifacts`, `server`, `live_gx` rehearsal and Modal worker), the gates in `scripts/`, or a test of code that is itself reachable.
- **Removed.** The four pages retired by D-050 and never reachable since (Check transport, Budget, Heat & field, Validation) with their
  panels, charts, styles and tests; the `#gallery` review page; the vitest isolation probe; every declaration, style rule and record field
  left without a reader (the cross-section layout computed 30 fields and three were read). The pages are in git history at `880227f`.
- **Kept although only tests read it.** The instruments the physics tests measure with (golden runs, corner bands, event fixtures, the
  EMC3-Lite and Gao unit tables, `footprint`, `derive_wetted_area`, `two_point`); the budget guard, rehearsal and termination code, which
  protect real money; the TypeScript mirrors of `contracts/`; `designDoc.test.ts`, which holds DESIGN.md to the tokens.
- **Outcomes.** Those of the retired pages are retired in their TASK.md. So is the |B|(θ*) chart of G8 and G9, which no view had drawn
  since `6c4b092`: the verifier found its builder removed here while the outcome still promised it. A4 (the user's decision question) was stated in the gallery; it is
  now stated in DESIGN.md and tested there.
- **Nothing on screen changed**, with one repair: the live-comparison panel in Advance plasma had lost its styles, because only the retired
  page imported `transport.css`. The panel imports it itself now.
- **Claims versus computed.** No fixture or artifact changed: all seven artifacts rebuild byte for byte. Mismatches the retired pages
  listed stay in the artifacts; those pages had not been on screen since D-050.
- **What "maximum" means here.** The finders reach a fixed point: a further pass finds nothing. That is evidence, not a theorem: the independent
  review still found one unused animation the style finder did not look for (removed), and reachability cannot see code that runs but makes
  no difference. Going further means deleting tests of live code or features in use.

## D-065 · The Demo tab is merged into the W7-X Model (owner, 2026-12-24: "remove that tab … everything merged onto the model of W7X. Make sure nothing is changed except for the model")
- **What moved.** Every control, read-out, sentence and number of the Demo (D-062) now frames the 3D W7-X model: the Heating power and
  Control loop switches, banner and countdown, clock, Pause and Restart, ten thermometers, chart with forecast, How it works, footnote.
  The flat schematic is gone. The `#/demo` route is gone; its links open `#/locate`, the first tab and the default.
- **Physics unchanged.** The Demo's simulation (`guard/guardSim.ts`) is the single TM5h state. `tm5hLoopSim.ts` rides it on the 3D plasma's
  clock (×20 from t = 0). A test runs it beside the stand-alone simulation through every switch: the ten temperatures, status, coil
  current and countdown agree. The older TM5h clock (2 s in model time, then ×20) is removed, so there is one clock.
- **The 3D scene shows that state.** Labels D1–D5 read each module's top divertor (▲), middle tiles take its temperature colour, the heat
  streams follow the measured unit shares, and the coils show their current's direction. Solid and dashed rings mark more and less heat
  after a switch; a pulsing ring marks the divertor the banner names. The scene draws the five top divertors; the thermometers show all ten,
  with the same rings for more and less heat. Lost with the drawing: the bottom divertors' streams, the outline of a stream's old width and the
  plasma's "heating on" label. On the light theme the streams are painted (strength as opacity) instead of glowing, since added light
  vanishes on white. The "Plasma particles" layer starts off here, and the speed choice is hidden (the panel states one clock, ×20).
- **Mismatch, stated in the view.** The model's own error field with trim coils only sends the most power to D4; the measured shares (Gao et
  al. 2026) make 5 top the hottest, on D5. The streams follow the measurement here. The main tiles and power panel keep the model's.
- **Heating switch on the 3D plasma.** Off stops the divertor heat at once in the TM5h layer, as in the Demo. The plasma's stored energy then
  drains by its own balance, dW/dt = −W/τ_E, with ISS04 τ_E at the power still leaking out; on again uses the normal 0.3 s ramp
  (until it passes the leak, the leak still sets τ_E, so the loss never jumps).
- **Kept.** The other heating levels, error field, seeding, end-tile event and sources sit under "Model detail". The heating level is locked
  while the heating is on. This scenario starts by itself; the others still wait for Start. Under reduced motion it runs without moving ions,
  as the Demo did.

## D-066 · The app cut down for newcomers (maintainer, on the owner's request of 2026-12-24: "critique yourself from a test runner using this app … you barely know physics … remove everything unnecessary, make it less wordy and user friendly")
- **Evidence.** Three first-time testers. The story (overheats, loop on, recovers) reads; around it: layout spills, view buttons that hide the
  plasma, jargon, a closed fold about 9,000 px long, and controls that contradict the main screen.
- **One screen.** Two switches, a status of one title and at most one short line, the 3D model, ten thermometers, one chart, one footnote (a model
  from W7-X measurements, not live, ×20). A legend names the parts in plain words. How it works is a short story, a visible sentence that real
  W7-X operation has not shown this yet, and the full small print under a closed "Sources and limits".
- **Retired controls** (the model behind them and its tests stay): the other heating levels (they replaced the dashboard), error-field
  correction (locked in the scenario shown), manual gas seeding (it turned the status to "safe" with the loop off), the main-target control
  loop's panel (it reported "Hold" beside a protecting loop), calculation log, particle table and Follow, second pause, speed, second
  slice slider, divertor and temperature-label toggles, slice lens and pin, zoom buttons and Inspect slice.
- **One closed Details section** at the foot of the model holds the claimed-versus-computed cards, every stated mismatch and assumption, the
  plasma slice, the field-change card and the GPU plan with its bean/triangular selector. Nothing is loose below it.
- **Research menu.** Advance plasma, Forecast replay and Spatial parallelism keep their routes and move into one menu as Plasma simulations,
  Forecast test and Two-GPU test, each opening on one plain sentence. Statistics fold away. The $2.65 against $12,288 comparison is
  removed: the two are different jobs. The launch panel folds only while live runs are unavailable and nothing may be billing; launch logic,
  cost confirmation, billing alert and Terminate are unchanged.
- **3D view.** The ring is drawn 92 % closed (was 72 %), so it reads as a ring with a small bite showing the core. The two sampled field
  lines show only with Field lines, which opens the cut to 28 %. The plasma's temperature scale and the field change in percent are in
  Details; the field chip keeps the live coil current. Hardware draws W7-X parts only: the tokamak centre coil, which W7-X does not have, is no longer drawn
  (its source files stay in `geometry/hardware/`). Tracers carry no numbers, which read as divertor numbers. Restart always runs again.
- **Unchanged.** Physics, artifacts, contracts, and the temperatures (124 s, 741 °C, 576 °C). Not adopted from the testers: "Protection" for
  Control loop (the owner's term), "extra magnets off" (untrue, the trim coils stay on), and removing the more/less heat cues (owner's request).

## D-067 · The model's screen polished with the owner's UI rules (owner, 2026-12-25: "use the information on the reels to make the ui better")
- **Source.** The owner's list of rules, pasted in the chat; a first pass used the design skills installed on 2026-12-01 (Emil Kowalski's,
  Impeccable). The rules ask who the app is for and the one action. From the owner's earlier words: people watching the demo who do not know
  physics; turn on the Control loop.
- **The ring looks solid.** It was one flat blue shape. It is now shaded gently, all three colour channels by the same factor, so hue
  still reads as temperature. The field-change map is not shaded: its lightness carries the size of the change.
- **Bigger picture.** The camera starts closer (distance 3.2, was 3.4) and a little higher; the drawing sits on its panel without a second frame.
- **One thing pulses.** The Control loop switch, which is what to press. The ring round the named divertor's label is steady
  (How it works now says so).
- **Spacing, corners, depth.** Card padding 16 px, off-grid gaps moved to multiples of 4, inner radius = outer − padding, cards with a tight
  and a soft shadow and a fine top edge (lit on dark, a hairline on light).
- **Feedback.** Switches and buttons give a little when pressed; state colours change over 180 ms; the banner's thick left bar is gone; a
  skeleton holds the page's shape while data loads. On phones both toggles line up on the right.
- **Launch dialog.** An X, and a red action button, since it spends money. When it opens, what it sends and its checks are unchanged. The
  Research menu now closes on any change of page, and takes Escape before the expanded 3D view under it.
- **Does not apply.** Hover submenus (menus open by click, key or touch); databases, logins, Stripe and Next.js (none here). Hold-to-confirm is not
  used: launching already asks, and Terminate must act at once. Already in place: the loopback-only API, the budget guard, no secret in the repo.
- **Unchanged.** Physics, artifacts, contracts and temperatures.

## D-068 · No Linux: the checks run natively on the owner's Windows PC (owner, 2026-12-25: "i dont need linux check, im not running this on linux, remove everything abt linux")
- **Removed.** `.github/workflows/ci.yml` (it ran `verify.sh` on Ubuntu), `scripts/setup-dev.sh` and `scripts/dev.sh` (the WSL toolchain), their
  tests, and the rule that `main` needs a green Linux run. Supersedes D-020, except the LF line endings.
- **Changed.** `verify.sh` and `stop_verify.sh` use `python` (`PYTHON` picks another); the Stop hook's launcher looks for Git's own bash. `probe-copy.sh` accepts Windows paths;
  before, it never ended here. The gate tests look for tools where this PC has them; no assertion was dropped from a test that stayed.
- **Kept, although the word appears.** The GPU image in `modal_app.py` (Modal's machines, not this PC), upstream data in `data/raw/`,
  `package-lock.json`, old records, the path spellings `check_boundaries.py` must catch, and `claude-review.yml` (a pull-request review on GitHub).
- **Backend tests on Windows.** `test_live_gx.py` and `test_server.py` did not even load here (a Unix-only import and constant), which stopped the
  whole backend run. They load now: 232 of their 269 tests passed at the first full run, budget and server refusals included.
  What still fails is listed by test name in `scripts/known-failures-windows.txt`; anything else is a new failure.
- **Cost.** No automatic gate is left: no CI, and the hooks do not run on this PC (`.claude/settings.json` starts them with `python3`). The tests
  that send Unix stop signals run nowhere; they stay in `main/tests/`. Saving the spend ledger sometimes fails on Windows (`PermissionError`,
  `service.py`), found by these tests and open. No paid live run until both are settled.

## D-069 · Saving the spend ledger waits for its readers on Windows; the launch dialog keeps its keys (owner, 2026-12-25: "just keep working")
- **Context.** Windows refuses to replace a file that another thread or process has open. The status route reads `ledger.json` at every poll, so a
  save could fail with `PermissionError` (reproduced: a reader open for 0.2 s). A failed save refused a launch or raised; it never under-counted.
- **Decision.** `live_gx/service.py` retries for up to 1 s, on Windows and for `PermissionError` only: replacing any file `atomic_write` saves,
  reading the ledger, and creating or removing its lock file. After that the error is raised as before: nothing is launched on an unsaved reservation.
- **Launch dialog.** A click on its text or beside it no longer loses Tab and Escape.
- **Evidence.** `test_live_gx.py` three times: 11 failed each time, no `PermissionError` (before: 15 to 21 failed). The 11 need Unix signals or programs.
- **Still closed.** No paid live run from this PC until the tests that stop a run by signal pass here (D-068, D-070).

## D-070 · Stopping a run is tested on Windows, and Ctrl+Break stops it too (owner, 2026-12-25: "just keep working")
- **Context.** 26 tests of the stop path could not run on the owner's PC: Windows has no SIGHUP and no shell scripts, and one program cannot send
  another SIGINT or SIGTERM. Task 06 could therefore not be verified (L6 NOT CHECKED, Run 15).
- **Product.** The server and the rehearse command also stop cleanly on SIGBREAK (Ctrl+Break); before, it killed them with the workers running.
- **Tests.** `main/tests/stop_signals.py`: Ctrl+Break is sent for real in place of the hangup. SIGINT and SIGTERM are raised inside the child, where
  the same handler runs; that is not proof that a console's Ctrl+C arrives. The worker tests start a real stand-in process in Python, not a shell script.
  The escaping link is a Windows folder junction. No check was dropped; the one test that needs a pseudo-terminal is skipped on Windows and says so.
- **Real Ctrl+C.** Tried once in a hidden console with the fake backend, server only: both workers cancelled, exit 0. A shell can start a program
  with Ctrl+C switched off, so Ctrl+Break is the key to rely on.
- **Paid live runs from this PC** stay closed until the owner decides; the tests no longer stand in the way.
- **Not covered.** Closing the console window on Windows is not covered: the process ends before it can stop anything, and the workers run until their own time limit.
