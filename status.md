# Labyrinth · status

> **Read "Current state" first, then `interface.md`, `architecture.md` and `decision.md`.**
> Last updated 2026-12-25 on branch `control-loop-hysteresis` (not merged into `main`).
> The sections after "Current state" record earlier sessions.
> Checks run natively on Windows, in Git Bash (D-068). Older entries below mention tools removed then.

## Current state

### 2026-12-25: D-070 — stopping a run is tested on Windows
- Ctrl+Break now stops the server and a rehearsal cleanly, like Ctrl+C. The stop tests run on this PC: `test_live_gx.py` 239 passed;
  `test_server.py` 35 passed, 1 skipped (needs a Unix pseudo-terminal). No `main/tests` test is on the known-failure list any more.
- **Open:** closing the console window ends the process before it can stop paid workers; they run until their own time limit. A real console
  Ctrl+C was tried once, on the server with the fake backend (it works). Whether paid runs may start from this PC: owner's decision.
- Reviewed (approved) and verified at 23169a7: tasks 06 and 07 PASS. Not run: `verify.sh all` as one command, the slow physics files.
- Minor, open: `test_server.py` redirects `HOME`, but on Windows `Path.home()` reads `USERPROFILE`, so a real `~/.modal.toml` would be seen (none
  exists); no test covers killing GX when it ignores the terminate; the notes in `service.py` and `rehearse.py` do not mention closing the window.

### 2026-12-25: D-069 — the spend ledger saves reliably on Windows
- The save failed whenever the status page was reading the file; it now waits up to 1 s. The launch dialog keeps Tab and Escape after a click on it.
- `test_live_gx.py`: 228 passed, 11 failed, all 11 on the known list; `renderer/src/features/live-gx`: 90 passed.
- The tests that stop a run by signal: see D-070.

### 2026-12-25: D-068 — no Linux
- Owner: "i dont need linux check, im not running this on linux, remove everything abt linux". What went, what stays and why: `decision.md` D-068.
- Gate tests here: 57 passed, 8 failed, 2 skipped (before: 16 failed). `test_live_gx.py` 212 passed, 21 failed; `test_server.py` 20 passed, 16 failed
  (before: neither loaded). The other 145 backend tests pass. A second run gave 15 failures in
  `test_live_gx.py`: the ledger fault comes and goes. Names: `scripts/known-failures-windows.txt`. The full `verify.sh all` was not run.
- The ledger fault is fixed in D-069.
- Left for later, since finished tasks own the files: `python3` and `dev.sh` in comments and messages under `renderer/` and `main/labyrinth_main/`.
- Task 00 is reopened: the two hooks do not run on this PC (`python3`). Next: the owner decides whether to start them with `python`, then verify again.

### 2026-12-25: D-067 — polished with the owner's UI rules
- Owner: "use the information on the reels to make the ui better", then the list of rules. What changed and what does not apply: `decision.md` D-067.
- The plasma ring reads as a solid, the 3D view is larger, only the switch to press pulses, cards follow a 4 px grid with depth, the launch
  dialog has an X and a red action, a skeleton shows while data loads. Physics and artifacts unchanged.
- Found by clicking through and fixed: with the 3D view expanded, Escape shrank the view instead of closing the open Research menu.
- Reviewed (approved) and verified at d73974c: tasks 01, 06, 08, 09, 10 PASS; the eight slow physics files pass too (70 tests).
- Minor, open: (the launch dialog's lost keys: fixed in D-069) browser Back from a Research
  item drops focus to the page; `DESIGN.md` gives radius 6 for panels, the model cards use 10; the label tests copy the camera's start values.
- verify.sh not run.

### 2026-12-24: D-066 — cut down for newcomers
- Owner: "critique yourself from a test runner … you barely know physics … remove everything unnecessary, less wordy and user friendly".
- Three first-time testers, then a fourth on the result: this tester explained the app correctly in two sentences without opening How it works
  (having seen the project notes, so not fully blind). Their findings were fixed, except those listed below.
- One screen, a Research menu, one closed "Details for experts". Retired controls and reasons: `decision.md` D-066. Physics unchanged.
- Checks (native Windows): the faster renderer tests in full, the eight slow physics files, tsc, build, boundaries, ruff (20 older errors in
  the heat-field backend fixed), heatfield 58 and geometry 18 pytest, artifacts byte-identical. verify.sh not run.
- Reviewed: APPROVE at `294f75f`. Verified `Verdict: PASS`: 01, 08 at `294f75f`; 10 at `ff18221`; 03, 06, 09 at `ee02e9f`; 02, 05 at `80cacf3`.
- Small test gaps: the cost half of the second launch check, and Statistics opened during a forecast replay.
- Left as is: small claimed-vs-computed mismatches stay visible on the Forecast test (honesty rule); a hard drag can push the ring's edge
  out of view (Reset view brings it back); on a light phone screen the heat streams look brown; the Live runs line says "$8.10 pending
  of $40"; the How it works drawings show four plates of the ten; the Plasma simulations axes keep the codes' own units.
- Not used any more, kept on disk: `geometry/hardware/solenoid.json` and `build_solenoid.py`. Open, owner's call: W11 (photo licence).

### 2026-12-24: D-065 — the Demo tab merged into the W7-X Model
- Owner: "remove that tab … everything merged onto the model of W7X. Make sure nothing is changed except for the model".
- The W7-X Model tab is first and default and opens on the former Demo's control panel round the 3D model; `#/demo` opens it. The flat
  schematic is gone, the other controls and sources are under "Model detail". Physics unchanged (tested against the stand-alone run).
- New: `geometry/guard/` (panel, read-outs, simulation), `geometry/tm5hLoopSim.ts`; the heating switch drains and refills the 3D plasma.
- Verification found the heat streams invisible on the light theme and the bottom divertors' heat-change cue lost: both fixed (streams painted
  dark gold there; rings on all ten thermometers). Not drawn any more: the bottom divertors' streams, a stream's old outline, the "heating on" label.
- Checks (native Windows): the 1894 faster renderer tests, tsc, build and boundaries at `058f8f1`; the nine slow physics files passed before
  `074c4e2`, and `flowArrows` again after its later change. verify.sh not run.
- Reviewed: APPROVE. Verified: tasks 01, 08 and 09 at `058f8f1`, task 10 at `85c6941`, all `Verdict: PASS`.
- Follow-ups (minor): the heat story says a catcher "glows brighter", on the light theme it looks darker and stronger; `DESIGN.md` does not
  name the heat-stream colours.

### 2026-12-22: D-064 — unused code removed
- Owner: "remove half the code but still make it possible to run; remove as much useless code as you can". 73,555 → about 64,550 lines
  (−12 %): the retired pages, the gallery, and every declaration, style rule and field without a reader. Half is not reachable by
  removing useless code alone: about 28,500 of the remaining lines are tests of live code.
- Retired outcomes: G10, the |B|(θ*) chart in G8–G9, T8–T12, F8, B6–B7, H10–H12, H14, H16 (their pages were unreachable since D-050). A4 is now stated in DESIGN.md and tested there.
- The retired Heat & field page's tests were the only cover for playback and 3D hover, which are live: both now have direct tests.
- Also here: targets behind the see-through plasma fade in the W7-X Model 3D view (`880227f`), closing D-063's rendering question.
- Checks (native Windows): vitest 1978/1978, build, boundaries, artifacts byte-identical. Python passes except 15 test_server tests; in
  test_live_gx 196 pass and the 37 that need POSIX signals or a spawned server mostly fail or hang here. The old code (`880227f`) gives the
  same live-GX results test for test. verify.sh not run.
- Verified: tasks 02–06, 08–10 at `6d929c0`, task 01 at `9ad2222`, all `Verdict: PASS`.
- Open, owner's call: W11, the W7-X photo's source and licence.

### 2026-12-22: D-063 — newcomer user-testing pass, every finding fixed
- Owner: "use it like you're actually a user … find bugs and fix it". Four testers (Edge via Playwright, real time, widths 320–1920,
  both themes, keyboard only) logged 41 issues: shell S1–S10, Demo D1–D9, W7-X Model W1–W12, Advance/Forecast/Spatial V1–V10.
  No crashes or console errors; 6 majors (theme not remembered; nav squeezed on W7-X Model; shredded Field-change legend;
  unreadable locked heating options; main-target vs TM5h cards reading as a contradiction — correct physics, now labelled;
  collapsed Event-fixtures card).
- Fixed in renderer (shell, Demo, geometry, heatfield, live-gx, forecast, spatial, budget, design) and main (budget guard reason).
  Contract: live-status `budget.reason` (optional). Not bugs: V9 (replay keeps position while mounted), S6 (sr-only overflow).
- Open, owner's call: W11 — the W7-X photo (renderer/public/w7x-assembly.jpg) has no recorded source or licence, so no credit
  can be shown. (The 3D plates-behind-plasma question was closed by `880227f`.)
- Reviewed per area (all APPROVE after fixes). 15 test_server tests and one test_live_gx L6 test fail on native Windows only
  (signals/symlinks) — identical on the base commit; verify.sh not run (no WSL).

### 2026-12-19: Demo visual cues so a newcomer can follow it (D-062 amendment)
- Owner: "do everything to make it so its easier for the user to know whats going on". All visual, no new sentences on the Demo tab:
  solid/dashed heat-change rings; a blue "Cooling back down" state (over 650 °C but forecast settles under); a countdown in the
  banner and a dashed forecast line with a crossing dot on the chart, both from the model (T = Tss + (T0 − Tss)e^(−t/τ));
  the Control loop switch glows when it is the fix; a target ring on the named divertor; icon coil legend; review nits closed.
- Reviewer APPROVE (after six minor fixes); verifier task 09 Run 15 PASS (crossing 123.58 s analytic vs 123.59 s stepped).
  vitest 2053 passed, tsc 0, build OK, boundaries OK, check_docs OK. verify.sh not run (no WSL).

### 2026-12-19: D-062 built — a simple Demo tab, first and default, for audiences who do not know physics
- Owner (2026-12-18): "a clean interface showing control loop on/off, power on/off, magnetic field changes and overheating
  stops when I turn on the control loop … for people who don't understand physics".
- New route `demo` (renderer/src/features/demo/), first in the nav and the default. The Demo tab has:
  - switches for Heating power and Control loop, plus Pause and Restart;
  - a status banner in plain words;
  - a top-view schematic: divertors coloured by temperature, coils lit with +/− and a "Magnetic field: corrected — 480 A"
    chip, heat streams ∝ power, and "less heat / more heat" hints after a switch;
  - ten thermometers with the 650 °C line;
  - a 10-minute chart of the hottest divertor;
  - one footnote: a model from W7-X measurements, not a live machine, time ×20.
- How it works holds the plain-language explanation and the small print. The numbers are computed in the browser.
- Physics unchanged: D-061's Tm5hController at 3.6 MW ECRH. Heating off means P_SOL 0.
- Live check (in-app browser, 1366×768):
  - Loop off: 5u reached 737 °C, "overheating".
  - Loop on: coils at 480 A at once, heat moved off divertors 5 and 2, and 5u fell.
  - Heating off: everything cooled and the coils went to 0 A.
  - Switches act while paused.
- Gates (native Windows): vitest 74 files / 2021 tests, tsc, build, boundaries OK.
- Reviewer: CHANGES REQUESTED, then APPROVED. The major finding: switches did not act while paused. Also 5 minors and
  docs fixes.
- Verifier: tasks 01 and 10 PASS. Task 09 failed only on A1's wording (amended), then was re-verified at 6ac6cea.
- Unknown or retired routes now open the Demo.
- The old open minor (the ECRH loop readout's wording in W7-X Model) is unchanged; the Demo does not show it.
- 2026-12-19, independent checks:
  - **Physics audit (opus):** every number recomputed from Gao Fig. 7 and checked against Naujoks; all correct.
    Wording fixed and caveats disclosed in How it works:
    - Naujoks: TM5h "loaded to the limit in almost all plasma discharges", despite the use of the coils;
    - the coils make the difference only at 3.1–4.1 MW;
    - the tile-capability caveat: 0.88 MW/m²;
    - the shares were measured at 1.8 MW;
    - 650 °C is the middle-tile limit, not the whole divertor's.
  - **Browser QA (sonnet):** no functional bugs; UX fixes applied.
  - **Review:** re-review APPROVED; the physics re-audit is ACCEPTABLE.
  - **Verifier:** task 09 Run 13 PASS at f553703; vitest 2027 passed.

### 2026-12-17: power-window check for an error-field demo at W7-X power (owner: "do it"; no code change)
Owner's goal restated: loop off → a divertor overheats; loop on → the coils' field change visibly moves heat and keeps
every divertor under its limit; physics accurate. Proposed scenario: the uncorrected error field (measured heat-sharing
fix: Lazerson 2018, Engels 2022, Gao 2026) at a W7-X ECRH power, judged on TM5h (650 °C). Derived from the pinned,
test-confirmed D-059 onsets (q_5 is linear in P_heat; middleTarget.test.ts G12), five targets, f_rad 0.3:
- Window at the 3.0 MW/m² reading: uncorrected over 650 °C above 3.58 MW, full correction under it up to 4.72 MW.
  At 4.0 MW: none ≈ 723 °C, full ≈ 556 °C. Consistent with Naujoks' "limits at ~4–5 MW ECRH" with coils in use.
- The window moves with the reading (onset ∝ 3/peak): 4.29–5.66 MW at 2.5 MW/m², 3.07–4.04 MW at 3.5. No single power
  is inside it for the whole 2.5–3.5 range (window ratio 1.32 < 1.4); the correction's ~24 % cut is robust.
- CORRECTED 2026-12-18 (the bullet written here on 12-17 was wrong): the model's uncorrected imbalance is not milder
  than measured (model Rstd 0.36 vs Engels' 0.31). Against Gao's global error bar 0.03 the fixtures read: trim-best
  0.247 vs 0.27 (within), trim-worst 0.543 vs 0.75 (out), full 0 vs 0.067 (out: the model cancels perfectly). What
  sets the window is the hottest unit's share over the mean (r), not Rstd; see 2026-12-18 below for measured r.

### 2026-12-18: D-061 built (renderer only), in review — the control loop protects TM5h with the control coils at 3.6 MW
- Heating choice "W7-X ECRH 3.6 MW". Live check (in-app browser): loop off, D5's TM5h (5u) crossed 650 °C and was
  flagged "overheating" (701 → 714 °C); loop switched on at 204 s → control coils 480 A at once, forecast 576 °C,
  D5 fell to 587 °C by 354 s while D1–D4 warmed (heat moved between divertors). Chart shows loop off / loop on / live.
- Gates (native Windows): vitest 70 files / 1970 tests, tsc, build, boundaries OK. Reviewer: CHANGES REQUESTED
  (major: the field-change map drew the n = 2 correction as an n = 0 pattern; 7 minors), fixed (all eight, 1975 tests green); re-review APPROVED. Verifier: task 01 PASS (G1–G14, Run 21,
  uncommitted tree), re-verified at 71fbeb1: task 01 Run 22 and task 10 Run 16 PASS; pushed. Open minor: in ECRH the loop readout still names the end-tile watch
  while its I_cc shows only the TM5h pattern (the event is idle at this power; a clause should say it is not drawn).

### 2026-12-18: measured unit shares (Gao 2026 Fig. 7) and TM5h's warm-up time (Naujoks) → D-061
- Gao et al. NF 66 (2026) 076015, read in full (iopscience PDF). Fig. 7 legend fits a0_A1_φ1_A2_φ2 evaluated at the
  module centres (0, ±72, ±144°) reproduce the printed Rstd (0.750, 0.267, 0.069; reversed 0.480, 1.354), so the
  reading is checked. Hottest unit / ten-unit mean: forward trim best (.036) **1.512** (5u), trim + control coils
  (.051) **1.162** (5u); reversed no coils (.048) 1.525, reversed trim + cc (.064) 1.389. Measured at 1.8 MW ECRH.
- With D-059's TM5h layer (3.0 MW/m² per 0.9976 MW unit, R_5 = 620 °C per MW/m², f_rad 0.3): onset of 650 °C at
  3.14 MW (trim only) and 4.09 MW (trim + cc). At 3.6 MW (the window's geometric middle): 741 vs 576 °C. Across the
  2.5–3.5 reading: trim only 622–859, trim + cc 485–667 °C (not robust at the ends; stated). Model's own r for
  comparison: trim 1.34, full 1.007 (better than measured).
- TM5h warm-up: Naujoks l.88, thermal equilibrium "within about 3 min" for TM5h/TM6h (≈ 3 s for the CFC targets).
  Read as 3τ (95 %): τ ≈ 60 s; crossing at 3.6 MW, trim only, from 30 °C: ≈ 124 s. The outcome (settles over or
  under 650 °C) does not depend on τ; only the timing does.
- Control-coil ramp: Śleczka 2018 drove 600 A at 5 Hz, a slope of up to ≈ 19 kA/s, so 0 → 480 A takes ≈ 25 ms,
  negligible against τ.

### 2026-12-14: D-060 built — a manual seeding lever, so the TM5h levers can be tried live
- "Seeding (model)": Off (f_rad 0.3) / At the ceiling (0.6) beside the error-field correction; works mid-run (τ_rad
  0.09 s), disabled while the control loop is on (the loop owns seeding; switching the loop off returns it to Off).
- Live (W7-X today, full correction): hottest TM5h 922–1140 °C over a heating cycle unseeded, ≈540–677 °C seeded:
  around the 650 °C limit, over it for part of each cycle (D-059's "not a margin").
- Reviewer approved; verified (task 01 Run 19, PASS at 2cd535d). Open minors: aria-describedby on the wrapper div of the three segmented controls should go to the
  radiogroup (needs a SegmentedControl prop, design-lead). (The loop-switch-to-Off test was added after review.)

### 2026-12-14: D-059 built — W7-X's weak spot, the middle target TM5h (owner chose (c))
- TM5h's share is sourced, not fitted: Naujoks Fig. 5 (EMC3-Lite, standard config, 10 MW): 22.54 kW and 3.0 MW/m² peak
  on TM5h per ~1 MW divertor unit. Steady T from the 650 °C / < 1 MW/m² rating. Renderer-only layer (task 01 G12).
- Computed at W7-X today (7.7 MW mean), hottest TM5h: none 1365 / trim 1375 / full 1042 °C; seeded at f_rad 0.6:
  793 / 799 / 608 °C (608 is under 650 only within the 2.5–3.5 MW/m² reading: 512–705 °C). Onset 3.5–4.8 MW vs
  Naujoks' ~4–5 MW ECRH. So: changing the field helps but is not enough; neither is seeding alone (as on W7-X).
- Verified (task 01 Run 18, PASS at eb18665). Reviewer approved after one round of changes (steady-value wording "would overheat if this power were sustained",
  both-ways uncertainty, config mismatch EIM vs KJM, main-target scoping). Open minor: the TM5h aria-live span still
  carries °C values (announces often under modulation).

### 2026-12-14: Naujoks 2026 read in full — W7-X's real overloads were not fixed by coils (owner decision pending)
- W7-X components reach their limits at ~4–5 MW ECRH: above all the middle target TM5h (650 °C, < 1 MW/m²), at times
  TM7h first-element hot spots > 1200 °C, baffles; they persisted "despite considerable efforts" with the control and
  trim coils and ECCD; "only heavy impurity seeding considerably reduced" them (Naujoks et al. 2026, §5).
- In this view the model overheats through the error-field imbalance at 16–17 MW. The Full heating paragraph now states the
  mismatch (GeometryView G11 pins it). The planned loop-driven control-coil correction (D-059) was NOT built: no source
  shows it as in-discharge protection, and Naujoks reports the real overloads persisted despite the coils. Owner to choose:
  (a) keep the 17 MW demo as a labelled what-if; (b) build the loop-driven correction labelled illustrative;
  (c) model the real weak spot (a 650 °C / < 1 MW/m² middle target) so overheating appears at W7-X power.
- Live, loop on, Full heating, None: D2 held at ≈1170 °C by the illustrative sweep; no crossing latched.

### 2026-12-13: D-058 built — Full heating (17 MW): the uncorrected error field overheats a divertor, the coils prevent it
- **View (renderer only, no physics or contract change):** a "Heating (model)" choice beside Start: *W7-X today* (7.7 MW
  mean, modulated; default, unchanged) or *Full heating (17 MW)* steady. Per discharge: locked while running, a change
  restarts from cold. The view states 17 MW is above W7-X's ~16 MW capability sum and NBI pulses last ~5 s (a what-if).
- **Model result (five targets, coils off, loop off; pinned by scenarioRegime G11):** none → D2 crosses 1200 °C at
  ≈3.7 s, settles 1278 °C; trim only → hot spot moves to D4, still 1276 °C; full (109 A + 480 A) → 592–665 °C. At 16 MW
  uncorrected the hottest is 1112 °C (under).
- **Live (dev server, 2026-12-13):** Full heating, correction None: D2 flagged "overheating: 1240 °C" at t ≈ 4.7 s;
  switched to Full while running: by 8.6 s every divertor under the limit (596–684 °C), the balance line says so.
- **Measured, not claimed in the UI:** loop on, 17 MW, uncorrected: the coils switch on at ≈3.3 s and the illustrative
  AC sweep holds the hottest tile at ≈1186 °C, only 14–18 °C under the limit; no seeding. The v14 end-tile event stays
  computed at 7 MW (labelled so under Full heating).

### 2026-12-12: D-057 built — false end-tile warning removed, error-field demo brought forward
- **Rating fixed (backend):** `ratingEdge` 5 MW/m² (Boscary §3, top surface of the end tile); no zone is over its rating
  at W7-X power (max 0.475); the v14 loop never energises; the build no longer requires an overload (contract
  `event.required` relaxed, `pass` = computed); the Hölbe/Lore fixture is a displayed mismatch.
- **View (renderer):** labels "D1 · 194°C · 1.32 MW · end tile 0.47×" (⚠ only over rating); the error-field correction
  sits beside Start and the Control loop switch; a "Divertor balance" status line names the hottest and coolest
  divertor (MW, MW/m², °C), Rstd and the trim/control coil currents. Live: none 52–269 °C (Rstd 0.36) → full 136–151 °C
  (Rstd 0.01). Stated as per-discharge DC correction, switched for illustration; "within rating", never "overheating".
- **Docs:** MODEL.md's v14 section now carries the 5/5/10 ratings, a D-057 measured block and the D-056 results as a
  labelled history (not reproduced by tests).

### 2026-12-12: v14's edge rating is misapplied (found; fixed by D-057, entry above)
- **Finding.** Boscary et al. (the D-056 rating source, pure.mpg.de item 2142866, §3) give **5 MW/m² for the top surface
  of the end tile**, which takes the convective (strike-line) load, and **2 MW/m² for the side "gap tile" facing the
  pumping gap**, which "will be loaded with mainly radiation and neutral particles". v14 applies the 2 MW/m² to the
  strike-line load on the top of the last tile. Against the correct 5 MW/m² the v14 coils-off peak (~2.37 MW/m²) is
  about 0.47 of its rating: **v14 shows no real overload at W7-X power.** The "edge flux 1.17×" in the view rests on
  this misreading.
- **Sourced end-tile temperature.** The same paper (Fig. 8) measures the side of the end top tile vs heat flux in GLADIS
  (inlet at room temperature, 8 m/s, 1 MPa): up to **7.5 MW/m² ≈ 2000 °C**, with partial melting of the interlayer and
  ~3 mm de-bonding — the end top tile sets the end's power limit. This is a usable flux→temperature/failure curve for
  the end tile (digitise Fig. 8), replacing "no sourced edge-tile thermal model".
- **Consequence.** A physical W7-X overheating needs ≥ 5 MW/m² (rating) to ~7.5 MW/m² (damage) on the end top tile.
  Whether any sourced W7-X scenario puts that on it (narrower λ_q, higher power, OP2 measured hot spots) is not yet
  researched. Not fixed: decision.md amendment and model change pending the owner's choice.

### 2026-12-12: research — trim coils sharing heat between divertors (owner: "research it")
Owner's intended story: a field error puts too much heat on one divertor; the trim coils' field change shares it out.
Sources read in full text (pypdf on the fetched PDFs) unless marked:
- **Lazerson et al., PPCF 2018 (OSTI 1484166), §3, Figs 8–11, Table 1.** Measured: standard configuration, 3 MW, 2 s,
  no correction — upper divertor of module 2 and lower of module 4 take the largest loads; "the largest temperature
  discrepancy falls from a factor of almost 4 to values below 2" with trim-coil correction (thermocouple temperature
  rise). Correction used ~100 A (standard: 98 A at 162°), "only approximately 5%" of the trim-coil capability. Residual
  from an n = 2 error field, which the trim coils cannot correct (control coils can).
- **Lazerson et al., NF 2017 (OSTI 1353402), §1:** with an uncorrected 1/1 error field "Overloading of the divertor
  plates then limits plasma performance at even modest levels of error fields."
- **Engels et al., PPCF 64 (2022) 035003, §3:** measured heat-load asymmetry (relative std of the five divertors' loads)
  0.31 upper and lower; simulated trim-coil correction to ~0.01.
- **Gao et al., NF 66 (2026) 076015 (iopscience, open access; read to Table 2, rest from a summary):** 1.8 MW ECRH,
  standard. Rstd 0.27 with trim coils alone (−109 A at −18°), 0.067 with trim + control coils (480 A). Deliberately
  mis-phased fields concentrate the load: Rstd ~0.75 (forward), ~1.36 reversed with >500 kW on units 5u and 1l vs
  ~50 kW on the others [summary].
- **Naujoks et al., CPP 2026 (doi:10.1002/ctpp.70122): read in full on 2026-12-14 (see D-058 amendment).** OP2.2/2.3
  attached operation brought TM5h/TM7h surface temperatures approaching their limits at ~4–5 MW ECRH despite
  trim/control coils and ECCD; only heavy seeding considerably reduced the loads.
**Consequence for the model (computed with the model's own tile conduction, `steadySurface`):** Rstd 0.31 with one hot
divertor ⇒ hot share ≈ 1.62× the mean (std = a/2 for one unit at 1+a). At v12/v14 W7-X loads (2.37 MW/m² deposited,
3.5 conducted) the hot divertor gets 3.8–5.7 MW/m² ⇒ 305–455 °C: below the 10 MW/m² rating and the 1200 °C limit.
Only from the measured OP1.2a peak of up to 8 MW/m² (Pedersen et al.) does 1.62× give ~13 MW/m² ⇒ ~1190 °C, over the
rating — but whether that 8 MW/m² already includes (or was taken with corrected) error fields is unknown. So: the
redistribution is real and well sourced; an over-limit °C at W7-X needs the higher measured peak, not yet justified.
**Model's own numbers (headless probe, t = 60 s, coils off, 4 model divertors; `edge()` + `steadySurface`):**
full: 1.22 MW each, plate loads 1.76–2.37 MW/m², 150–194 °C · trim only: Rstd 0.21, 3.18 MW/m² max, 114–254 °C ·
none: Rstd 0.33, 0.66–2.87 MW/m², **74–231 °C** (hottest D1, coldest D4). The hand estimate above (305–455 °C) used a
one-hot 1.62× share and overstated it; the model's hottest divertor is ~40 °C over the corrected maximum. Everything
stays far inside the 10 MW/m² rating and 1200 °C.

### 2026-12-09: the edge-tile event made visible in the 3D view (D-056, display only)
- **Owner report:** switching the Control loop changed nothing visible, no field change showed, and the divertors did not
  overheat. Cause: the 3D view's tile colours and °C labels are the whole-target temperature model (v12), which stays near
  150–190 °C at W7-X power whatever the loop does. The event's overload (heat flux against rating) was shown only in the
  table lower down. The field-change map and card read only the v12 AC drive, not the event's DC I_cc, and the coil glow
  at −0.5 kA (0.2 of the cap) was too faint to see.
- **Fix (renderer only, no physics or artifact change):**
  - once the plasma is started, the D1–D4 scene labels carry the edge-tile load/rating ("edge flux 1.19× ⚠", warning
    style when over 1); before the start nothing is claimed (`EventSim.started`);
  - an extra tile is drawn at one end of D1–D4 (schematic: which end faces the pumping gap is not modelled), coloured by
    edge load/rating;
  - a status line beside the switch says whether the edge tiles are over their heat-flux rating ("heat flux, not
    temperature"), with the I_cc in force; before the start it says the reading appears once the plasma is started;
  - the field-change map and the "Magnetic field change" card add the event's I_cc as ε·(I_cc / 0.6 kA)·h_k. ε is
    stated at 600 A and the coil field is linear in its current, so this is no new parameter;
  - the coil glow has a display-only floor: dim at 0, half brightness with any current, full at the cap.
- **Not done:** no tile temperature for the event. The model has no sourced edge-tile thermal model, and mapping flux to
  °C by assuming "rating = flux at the limit" would be a chosen parameter. The view says the overload is flux, not °C.

### 2026-12-08 (night): heat model v14 — W7-X's predicted toroidal-current overload of the edge tiles (D-056)
- **Goal (owner):** show a divertor overheating and a magnetic field change preventing it, at W7-X scale with W7-X physics.
  A reactor-scale version (v13, D-054/D-055) was built, then parked unreviewed and unpushed on the local branch
  `v13-reactor-scale` (commit 24f34b7) at the owner's choice; D-054/D-055 exist only there.
- **Scenario (predicted, never measured as an event):** the net toroidal current rises I∞(1 − e^(−t/τ)), 43 kA, 40 s
  (Geiger 2010), at 7 MW; the strike line moves toward the pumping gap (Lore 2019) onto the edge tile rated 2 MW/m²
  (Boscary). Pass/fail is heat flux against rating. The fix: DC control-coil current (±2.5 kA; 7 cm per 600 A on the
  vertical target, Śleczka 2018; sign assumed for the horizontal target).
- **Build event report (midpoint):** coils off, D1/D4 edge tiles over rating from 22 kA, peak 1.187 of rating, still
  over until ≈ 42.7 kA; 43 kA asymptote 0.988. With the loop every target-element zone ≤ 0.900, I_cc ≈ −0.53 kA at
  D1/D4, no cap, no seeding — but only because the loop pre-sets I_cc in the unmodelled limited phase before 22 kA
  (switched on at 22 kA: 0.5 s over). Two of eight band corners fail (s43 3 cm, k_I 0.40: 0.9/0.7 s over; a 15 s
  horizon would pass them). Fixtures: Hölbe/Lore compares equal but is labelled "not a clean match"; Lore 13–14 kA
  slope mismatch (3.65 vs 2–3 cm); Śleczka 14 cm matches (consistency checks).
- **View (W7-X look kept):** live edge-tile panel (heat flux vs rating per zone, gap fraction, I_cc vs cap), the loop
  pre-ramps when switched on before "Start the plasma", schematic lit control coils, browser-computed comparison chart
  (coils off vs loop) beside the build numbers, limitations (Naujoks 2026: W7-X's measured overloads were not fixed by
  coils; baffle side effect; no baffles or gap load in the model). v12 AC sweep kept only as an illustrative net;
  `sweepAmplitude` source corrected (full paper 14–20 cm p-p, not ~3 cm).
- **Gates (native Windows; WSL has no distribution):** backend 144 passed (test_server/test_live_gx not runnable),
  renderer 1885 passed, typecheck, build and boundaries OK. Reviewer APPROVED after one round of wording fixes.
  Tasks 01 and 10 re-verified at the commit (see VERIFY.md).
- **Open:** the 3 × 7 MW seeding release/re-raise cycle now occurs (recorded in H17, not retuned); the event uses 4
  divertors while the 3-D view draws 5 (D5's coil labelled "not in the event model").

### 2026-12-08 (later): tile colours readable at normal power (display only)
- The owner asked why the divertors do not overheat and whether the trim coils are needed. Answer (no physics change):
  at P_heat 7.5 MW, P_div 5.25 MW over W7-X's 1.5 m² wetted area gives q_t ≈ 3.5 MW/m², of which the detached plate
  receives 73 % (≈ 2.6 MW/m²), against a cooled-target rating of ~10 MW/m². Steady surface T ≈ T_cool + q(d/k + R_sink)
  ≈ 200 °C, reached within ~1 s (6 mm CFC). One-off probes (scratchpad, not recorded in an artifact): with the whole conducted load on the plate (an attached plate)
  the hottest tile is 279 °C at 10 s (337 °C uncorrected); the AC sweep coils change peaks by ~2 %; the error-field
  correction (trim + n = 2 control coils) balances the power (D4 0.58 vs 1.31 MW uncorrected) and is worth ~2.1 MW
  of headroom near overload (16.2 → 18.3 MW), but neither is needed for temperature at 7.5 MW.
- Tile colour ramp (`divertorTargets.ts`): new pure `tileWarmth`, graphite→amber as √(level/0.78), so ~200 °C shows as
  ~45 % amber (was ~2 % with the squared ramp). Scale stays absolute in °C: the warning fraction is unchanged (base fully amber from 0.78) and still starts at 0.78 of
  the way to the 1200 °C limit and the rim glow at 0.85 × limit (unchanged), so a cool tile is never painted as hot.
  New `divertorTargets.test.ts` (4 tests). Reviewer APPROVED (minors fixed), design-lead APPROVED; task 08 Run 8 Verdict PASS (renderer 1852/1852, tsc, boundaries; native). Opened in the dev server: tiles
  amber at ~155–165 °C; only console errors are 502s from the live API (not running).

### 2026-12-08: heat model v12 — W7-X's measured wetted area (D-053, the owner's decision)
- The owner chose "Use W7-X's real area". wettedArea is now 0.4865109 m² per modelled divertor, which gives the
  machine-wide A_wet = P_div/q_peak = 1.5 m² (Jakubowski NF 61 (2021) 106003). kRef is 300 (NB31, Hildebrandt 2005).
  widthRefTu and Tcore0 are re-derived. Nothing is tuned; wettedArea is no longer a tuning parameter.
- Consequences, accepted by the owner beforehand:
  - **Tiles:** with coils off the hottest tile reaches about 206 °C at 3 s (view: 190–202 °C full correction, at most
    303 °C uncorrected).
  - **Control loop:** a safety net that stays idle at normal power.
  - **Overload:** needs ≈ 16.2 MW uncorrected (18.3 MW full), about W7-X's full heating capability. That ≈ 16 MW is a
    sum of system figures, not a published total.
  - **Detachment:** every divertor is detached at every f, where W7-X stays attached up to f_rad ≈ 0.5.
- Fixtures:
  - The four v11 detachment fixtures are not computable (no attached reference).
  - New anchor fixture: #20180814.024 attached vs model detached, Mismatch (Feng 2021: cross-field transport in the
    islands).
  - No momentum-loss factor was added, because tuning one to the anchor would fit a fixture.
- Regime check redefined: coils off all below the limit, every coil on lower, seeded lower. Loop escalation, release
  and hysteresis tests now run on test-only stress copies of the artifact (2–3× P_heat), each labelled as not an
  operating point.
- Known gap (review M5): the v11 release-and-re-raise cycle no longer occurs at any stress factor tried (2.6–3×): after
  seeding is removed the hottest tile passes the 1000 °C release temperature within the 3 s look-ahead. Recorded in
  `loopHeadless.test.ts` and H17; changing the release policy would be a retune (not done).
- Checks: backend 48/48 heatfield and 135 main; renderer 1848/1848; tsc clean; boundaries OK (native runs). The view
  was opened in the dev server; the only console errors were 502s from the live API, which was not running.
- Review: CHANGES REQUESTED (reviewer: fixture count, contract note, H5, lost independent checks, release-cycle gap;
  design-lead: reason overflow, spoken prefix, glyph), fixed, then both APPROVED. Verifiers at 881d2e1: 01, 08, 10
  (H1–H20) all Verdict PASS (native checks; WSL has no distribution here).
- **Open owner decisions:** fRadMax = 0.6 has no physical basis. Whether to add an island momentum-loss or
  cross-field closure would be a separate decision.

### 2026-12-01: heat model v11 — detachment as a reduced target closure (D-052)
- Ionisation cost in the target balance (E_ion 30 eV; Krasheninnikov & Kukushkin 2017, Feng et al. 2021); past the
  fold T* = E_ion/γ ≈ 4.3 eV the closure holds T_t, rolls the particle flux over and lowers the upstream density.
  Tiles get sheath heat plus 13.6 eV recombination. Every golden regenerated; regime checks hold.
- Fixtures claimed vs computed (compared as each paper states it): total-flux rollover 0.5/0.56 Mismatch; heat-flux
  drop ≥10/12.6 Match; ion flux 0.30/0.43 Mismatch; total-flux drop 3–5/4.4 Match. Stated mismatch: the closure drops upstream density; W7-X drops temperature (Schmitz 2021).
- View: "detached (reduced closure)" and "near detachment" marks; seeding at the 0.6 ceiling detaches every divertor;
  the loop now releases and re-applies seeding (live view: a 9.9–10.1 s cycle after the first release;
  headless runs slower or never), staying under the limit (hottest 1173 °C, D-052). Backend 47/47 heatfield; renderer 1824/1824.
- Review of 59fddfb: CHANGES REQUESTED (fixture claims misstated, rollover mislabelled, ionisation share in the story);
  fixed. **Open owner decision:** fRadMax = 0.6 was the attached-validity ceiling and no longer has a physical basis
  (every divertor detaches at it); source a ceiling (e.g. W7-X's 0.8–0.9 window and its stored-energy cost) or label it
  illustrative.
- Re-review: APPROVED at 44bf8b8 (nits fixed in f52a2e8). Verifiers at f52a2e8: 01, 08, 10 (H1–H19) all Verdict PASS
  (native checks). Note: heatedEdge.test.ts:142 nears its 5 s timeout under load (17 s alone).
- Next (v12, researched in scratchpad params_research.md): sourced wetted area (~1.5 m² machine total, Jakubowski),
  connection length (> 350 m, Feng/Pedersen), tile limit 1200 °C (Puig Sitjes 2021), NB31 conductivity, coil turns.

### 2026-11-30: heat model v10 — the error field moves power between divertors (D-051)
- The owner asked to see heat move from one divertor to another. The power panel read 0.00 MW moved because the AC sweep
  moves none on average (D-045). Version 10 adds W7-X's intrinsic n = 1 / n = 2 error field and its correction by the
  trim and control coils (Gao et al., Nucl. Fusion 66 (2026) 076015; Lazerson et al., PPCF 60 (2018) 124002).
- W7-X Model view: "Error-field correction (model)" Full / Trim only / None. With None at the scenario power, about
  0.8 MW moves; D2 (the module-2 upper unit, hottest as GAO26 measured; the measured cold units 4u and 5u are not
  reproduced, D-051) heats to ~2400 °C and D5 falls to ~2 eV, flagged outside the
  attached model. Rstd fixtures claimed vs computed: 0.27/0.25, 0.75/0.54, 0.067/0 (all Mismatch, shown).
- Every v9 golden is bit-identical under Full; new golden `uncorrected-at-1s`. Backend 40/40 heatfield tests; renderer
  1817/1817, tsc clean (engineers' native runs). Also: the particle table scrolls inside its card (it pushed the page
  sideways), and the reviewer's three live-comparison nits are fixed.
- Review: CHANGES REQUESTED (the ψ₁ check quoted only the agreeing half), fixed, then APPROVED at fe1c014.
  Verifiers at fe1c014: 01, 02, 06, 10 (H1–H18) all Verdict PASS (native checks; 06's backend carried forward).

### 2026-11-30: Validation, Budget and Heat & field removed from the nav (D-050, the owner's decision)
- The owner judged them not important. The nav has four views: W7-X Model, Advance plasma, Forecast replay, Spatial
  parallelism. Their old hashes open W7-X Model. The components and their tests stay, so tasks 01 (G10), 02 (transport
  view), 04 and 10 (H7–H16) stay green on the components but are not reachable in the app (as D-048 recorded before
  D-049). Task 09 A1 amended; D-050 notes in tasks 01, 02, 04 and 10. The live comparison (02 T13) now renders in
  Advance plasma (the review found it had become unreachable). Reviewer APPROVED 7f4273b; verifiers at 7f4273b: 02, 06,
  09, 10 all Verdict PASS (native checks; backend rows carried forward, source unchanged).

### 2026-11-30: Advance plasma, Budget and Heat & field re-mounted (D-049, the owner's decision)
- The owner chose to re-mount the three views that 6c4b092 left mounted nowhere. The nav now has seven views:
  W7-X Model, Validation, Advance plasma (LiveView, `#/advance`, "GX run · gated"), Forecast replay, Spatial
  parallelism, Budget (`#/budget`) and Heat & field (HeatFieldView, `#/heat`, "illustrative model"). Routes, glyphs and
  file lists are the pre-redesign ones; the views are unchanged. Task 09 A1/A2 amended.
- Shell tests updated (seven views, sources, files, nav scroll, shellAnnouncesDanger); H7 asserts #/heat again.
  LiveView's replay clock holds while its tab is hidden. Opened #/advance, #/budget and #/heat in the Vite dev server:
  each view rendered (the live API was not running, so its panels showed "not reachable").
- Reviewer: APPROVED (minors fixed). Verifiers at 3d477f0: 04, 06, 09, 10 all Verdict PASS (native checks; 06's backend
  carried forward, source unchanged; jsonschema is not installed natively). Finding: H8's golden test in
  `heatfield/model.test.ts` has no explicit timeout and hit vitest's 5 s default once under load (passes alone, ~8 s).

### 2026-11-30: re-verification of tasks 01, 03, 05, 08, 09 after the owner's redesign (D-048): all PASS at cd3d7e7
- Verifiers at 1595603: 08 PASS; 01, 03, 05, 09 FAIL because 6c4b092 / 899359b / ceb0689 (the owner's redesign)
  removed features their TASK.md still required. Honesty labels are restored: the W7-X Model nav reads "illustrative model",
  the forecast PRD claimed-vs-computed mismatches are shown again, the spatial "not W7-X" label, timings source and
  badge are back, and a G10 test was added. The other removals are accepted and TASK.md is amended (D-048 lists each).
- Reviewed (CHANGES REQUESTED, then APPROVED). Verifiers at cd3d7e7: 01, 03, 05, 08, 09 all Verdict PASS; `check_docs.py`: OK
  (11 task folders); real `npm run build` puts every artifact in dist/artifacts (A5). Renderer 1796/1796, tsc clean.
- **Owner decision (resolved by D-049):** BudgetView (task 04), LiveView (task 06) and HeatFieldView (task 10's view
  outcomes) were mounted nowhere since 6c4b092; the owner chose to re-mount them.

### 2026-11-30: radiative edge actuator, attached — MODEL.md version 9 (D-047): reviewed APPROVED, verified PASS
- Sources (primary abstracts): Effenberg et al., Nucl. Fusion 2019 (f_rad ≥ 80 % cut divertor loads by 2/3; ≥ 15 %
  stored-energy cost); IAEA TM Divertor 2025 #37601 (radiated-power feedback rise < 200 ms; detachment f_rad ≈ 85 %).
- Seeding target r ∈ [0.3, 0.6] (attached ceiling: the two-point model fails below ~10 eV; T_t ≥ 9 eV at 0.6, build
  guard 8 eV); f follows r with τ_rad 0.0909 s (200 ms rise). Contract: fRadMax, tauRad, schedule `seeding`, checkpoint `fRad`.
- Python reference done (backend engineer): test_heatfield 34/34; every coil on + seeding 0.6 → 530/399/392/525 °C.
- TS port, loop and view done (frontend engineer): renderer port matches every golden to 2e-6. Loop: coils first,
  then seeding straight to fRadMax when every coil on is still hot; seeding released first, with hysteresis. The view
  shows f_rad and its target. Loop tests run on the physical artifact again (two coil-only tests keep a labelled copy).
  W7-X view, loop on: the hottest sample is ~1190 °C before seeding takes hold, then the tiles settle at ~370–520 °C.
- Review (Opus): APPROVED; minors fixed (rise-time wording, the low-load validity limit stated, a tautological test,
  the H17 test row, a loop comment). Task 10 Run 4 (Sonnet): Verdict PASS, H1–H17.
- Checks (native): backend test_heatfield 34/34; renderer full suite green; tsc clean.
- Open after D-047, needing data or a contract decision (not code): 4 / 5 schematic divertors vs W7-X's 10 (contract
  change), the strip width σ_θ, the target-to-LCFS mapping of the sweep, detachment (needs a momentum-loss model).

### 2026-11-29: coil sweep from the primary source, a few cm (D-046; supersedes D-045's ±5 cm) — NOT committed
- Śleczka et al., EPS 2018 P2.1020 (read in the browser): 600 A at 5 Hz moved the strike line "a few centimeters".
  A_s ±1.5 cm, ε 7.2·10⁻⁴ (8 turns assumed), η 0. D-045's "Rack et al.", 14–20 cm and 625 A were unsourced: removed.
- The sweep lowers peaks by a few percent and cannot hold the tiles at this power (artifact all on 1392/1012/991/1378 °C;
  view at 1.1× pinned by scenarioRegime.test.ts). The regime check now asks only for that; the view says so.
- Next: a radiated-fraction (detachment) actuator, W7-X's real exhaust control (own decision and review).
- Review: CHANGES REQUESTED twice, every finding fixed (last blocker: TASK.md H5). Task 10 verifier (2026-11-29):
  Verdict PASS, natively (backend 28/28; heatfield + geometry 134 tests; artifact byte-identical rebuild).
- `scripts/check_docs.py` (run natively): tasks 01, 03, 05, 08 and 09 are stale. Files they own changed after their
  verified commits, mostly on this branch before this session; this session touched some 01 (geometry) files too.
  They need re-verification. verify.sh not run (no WSL on this machine; the owner chose native checks).

### 2026-11-29: physical coils (D-045) and SOL-flow review fixes — coil values and their results SUPERSEDED by D-046
- Coils from W7-X's AC sweep experiment (Rack et al., EPS 2018): sweep 5 cm at 5 Hz, ε 7.5·10⁻⁴ (625 A AC), η 0
  (a zero-mean sweep moves no power). Regime holds with the sweep alone: coils off 1434 °C, all on 1058 °C.
- W7-X view at 1.1× (8.25 MW): coils off 1302–1416 °C, all on ≤ 1037 °C; at 1.25× the sweep cannot hold the limit.
- Explorer surface fills with the stored energy W/W_ss (was a hand-set 0.45–3.6 s ramp). Panel and heat-story text
  describe the AC sweep; "Power between divertors" shows nothing moves.
- Reviewer findings on D-043 fixed (density, inventory ∝ Γ/c_s, tests). Provenance paths are POSIX on Windows.
- Checks (native): backend `test_heatfield` 28/28. Task 10 VERIFY.md predates D-043–D-045: re-verify.

### 2026-11-29: coil strength ε 3 % → 0.3 % from W7-X's control coils (D-044) — ε SUPERSEDED by D-046 (7.2·10⁻⁴)
- `model.py`, MODEL.md, test table and artifact (rebuilt natively in a scratch venv; source paths normalised to `/`,
  manifest digest updated). All on at 3 s: 497/415/396/494 °C; coils off unchanged; regime check holds.
- Still illustrative and not scaled with ε: sweep A_s 0.30 rad and share shift η 0.3 (next physics gap).
- Task 10 VERIFY.md PASS was recorded against the earlier goldens (before D-043/D-044); re-verify before relying on it.
- Field-change card reads in percent. Backend `test_heatfield` 27/28 (the 28th is the known Windows path test).

### 2026-11-28: W7-X view — heat flow is the scrape-off layer's stream (D-043, NOT committed, not reviewed)
- Gold comets replaced: ions stream along each divertor's SOL field line from both stagnation planes into the plate,
  with the isothermal Mach profile (rest → c_s), unsynchronised births (no loop), count ∝ Γ_t, brightness ∝ γT_t.
  Plate-to-plate transfer comets removed. Heat-story text rewritten.
- Checks (native): `tsc` clean; geometry + heatfield suites 24 files / 128 tests passed. Browser: the stream runs along
  the guides into all five plates; the only console errors are the absent backend's 502s.
- Open: no reviewer pass yet. Proposed next: the coil response ε (3 % → ~0.3 %, W7-X control coils), artifact rebuild.

### 2026-11-27: W7-X view — plasma tracers follow the field (D-042)
- Tracers P1–P5 stream continuously round the torus on their own equilibrium field line (interpolated between the 8
  traced lines, from each divertor's strike line), slow motion against the ion sound speed stated in the panel. Was a
  decorative loop; a first version that landed and restarted at the plate looked wrong and was replaced.

### 2026-11-26: heat model v8 — footprint width follows the edge; τ_E follows the power (D-041)
- MODEL.md step 8b: σ_θ and A_wet scale as (T_u/T_λ)^(−5/4) (conduction-limited SOL), solved with the two-point model in
  one loop; new parameters widthExponent, widthRefTu; Tcore0 3.381326. W7-X view: τ_E is ISS04 at the instantaneous power.

### 2026-11-26: W7-X view — field change on the 3D surface (D-040)
- New "Field change" layer: ΔB/B₀ on the LCFS (purple weaker, grey none, orange stronger; tidy auto range), with a colour
  bar and a plain-words line. Same numbers as the "Magnetic field change" card (tested).

### 2026-11-26: W7-X view — power moved between divertors (D-039)
- New "Power between divertors" panel and 3D arrows: each divertor's share and its change against coils-off, and who
  sends to whom (`transfer.ts`, exact for one coil, conserved). The D-038 explorer shader/glow palette regressions are fixed.
- 3D: glowing gold heat comets (along the edge into each divertor from both sides, divertor → divertor when a coil acts), glowing catchers, and a
  plain-words "How the heat moves" key. Field-line coil colouring now uses the VMEC θ (λ included). Explorer
  temperature ramp: Turbo (blue → green → yellow → red) on a linear 0–T_core scale (edge coldest blue, core red).

### 2026-11-26: temperature maps with more hues, in kelvin (D-038)
- Explorer temperature ramp: 17-stop Turbo, blue → green → yellow → red (was 6 stops). Heat & field: 11 stops, yellow → magenta (was 9,
  yellow → red). Every temperature colour bar reads in MK with 1-2-5 log ticks (`LogTicks.tsx`); read-outs give keV and MK.

### 2026-11-26: README for external reviewers
- `README.md` rewritten (was one line): what the tool does, one screenshot (`docs/screenshot-w7x-model.png`, headless
  Chrome at 1440×900 ×2), what is validated (|B| vs stella float64 2.94e-13; stella vs GENE window means with
  autocorrelation-aware stderr, no saturated claim) and what is illustrative (the divertor/heat model).
- `ValidationPanel` and `TransportView` had been unmounted since bbf2fc6 (the redesign dropped "Check transport" and
  the geometry validation panel). Re-mounted, unchanged, on a new **Validation** route (`#/validation`, second in the
  nav; `features/validation/ValidationView.tsx` + test). Shell tests updated for four tabs. Browser-checked: both
  panels and the stella/GENE chart render, no layout overflow; the only console errors are the absent backend's 502s.
- Not done: no reviewer pass on the README; the 2.94e-13 figure is quoted from the verifier record (netCDF4 is not
  installed natively, so it was not recomputed this session; the artifact's published bound 4e-13 was read).

### 2026-11-26: W7-X view — 0-D core energy balance (D-037)
- The explorer's heating timing is now physical: dW/dt = P_in − W/τ_E (ISS04, 0.13 s); the edge receives W/τ_E; the core
  temperature follows from W. Hand-made lags, delays and the D1-first spread removed.
- Checks (native): full renderer suite 1,739 passed before the review notes; the new ISS04 test and the geometry and model files pass after them; `tsc` clean. Review: APPROVED (minor notes applied).

### 2026-11-26: heat model version 7 — core temperature from ISS04; LCFS at the upstream temperature (D-036)
- T_0 from ISS04 energy confinement (3.38 keV at 7.5 MW; checked at build). LCFS = plane's upstream temperature; the
  plates show the target temperature. sigmaPhi removed. Remaining illustrative: coil response, strip width, f_rad.
- Checks (native): renderer 1,739 tests, `tsc` clean; backend 26/27 (Windows path). Review: APPROVED on the second pass.

### 2026-11-26: heat model version 6 — coils move power between divertors; one temperature colour scale (D-035)
- Step 6: a coil that is on lowers its divertor's weight by 1 − η (η 0.3), renormalised (D1 alone sheds ~24 %; total
  conserved; all-off and all-on unchanged). D1+D3 on now heats D2/D4 (~1319 °C). η illustrative.
- Display: one logarithmic temperature scale per view (20 eV – that view's hottest core) for the 3D edge, the
  cross-sections and the explorer's surface and slice.

### 2026-11-26: heat model version 5 — the strip deposits exactly its power (D-034)
- Step 9: the strip narrows as 1/B (σ_θ/b_k), so each divertor's strip deposits exactly its power; all coils on now
  499/443/425/497 °C, coils off unchanged. Checks (native): renderer 1,739 tests, `tsc` clean; backend 25/26 (Windows path).
  Review: APPROVED on the second pass (first: stale target-load equation, grid-sampled peak caveat, doc labels).

### 2026-11-26: heat model version 4 — conducting CFC tiles (D-033)
The owner asked for the physical tile next and for most of the model to become physical, deciding without asking.
- **Tile v4** (MODEL.md step 11, `model.py`, `model.ts`, contract, artifact): 6 finite-volume cells through 6 mm of
  NB31 CFC with k(T), c(T) fits, a heat-sink + water-film resistance R_sink 4.5e-5 m² K/W to 30 °C water. Replaces
  tileGain and tauTile. Energy conserved cell by cell (tested every step), closed-form steady state reproduced.
- **Operating point:** P_heat 6 → 7.5 MW. Coils off at 3 s: D1 1346, D2 1089, D3 1074, D4 1337 °C; all on:
  549/451/427/545 °C. W7-X view scenario 1.25× → 9.4 MW mean.
- **Checks (native):** renderer 49 files / 1,738 tests, `tsc` clean; backend `test_heatfield` 25/26 (Windows path).
- **Review 2026-11-26: APPROVED** on the second pass (first pass: back-cell stability bound, R_sink overclaim, stale text, integer tileCells, thin TS tests, restored MODEL.md caveats).

### 2026-11-26: heat model version 3 — two-point scrape-off layer, energy conserved (D-032)
The owner asked for maximum physical accuracy and chose energy conservation. Version 2 could not conserve energy as
built (its edge relaxed to a fixed T_ped, and a physical edge drains in microseconds, far below the 1 ms step). The
owner chose the textbook two-point model and the operating point 6 MW heating, 30 % radiated, 0.10 m² per divertor;
after that the owner asked the maintainer to decide without asking (memory: work autonomously).
- **Model v3** (MODEL.md, `model.py`, `model.ts`, contract, artifact): fixed heating power → each divertor's toroidal
  sector share less the radiated part → peak load = power × |B| compression at the strike line ÷ wetted area (energy
  conserved by construction); two-point model per divertor (Spitzer conduction over 200 m, sheath γ 7, pressure
  balance, 20 fixed-point iterations) → T_u ≈ 0.20–0.21 keV, T_t ≈ 0.025–0.033 keV. Edge quasi-steady; only the tiles
  evolve. The LCFS map draws the two-point drop into each footprint (illustration, stated). Coils off at 3 s: D1 1260,
  D2 1058, D3 1046, D4 1253 °C (12.9/10.8/10.7/12.9 MW/m²); all on: 527/443/429/525 °C.
- **W7-X view scenario** (`heatedEdge.ts`): heating is now a relative power density; its power is 1.25× nominal
  (7.5 MW mean, 6.6–8.4 MW modulated). At the nominal 6 MW the five targets peak at ~1110–1160 °C and the loop would
  never act. Stated in the code as a display scenario.
- **Performance:** the LCFS map is computed lazily (forecasts read only the tiles); the app now runs at about real time
  (v2: ~0.27×) and the component loop tests take 20 s instead of ~2 min.
- **Display:** colour range = start state's coldest–hottest (≈0.02–0.21 keV); cross-section edge reference = the
  plane's upstream temperature; the stability notice is Δt/τ_tile.
- **Checks (native):** renderer 49 files / 1,735 tests, `tsc` clean; backend `test_heatfield` 24/25 (the 25th is the
  Windows path separator) and 109/112 overall (2 geometry tests fail natively with or without this work; 2 files need
  POSIX); hand-switch staleness test still fails when the staleness checks are removed. Browser 2026-11-26: coils off
  the W7-X view's tiles reach ~1200–1250 °C at ~12 MW/m², the loop switches all five coils on and they settle at
  ~570–610 °C; no console errors besides the absent backend's 502s.
- **Review 2026-11-26: APPROVED** on the second pass. First pass: two majors (the W7-X view's 1.25× heating was not
  shown to users, now a computed "Heating scenario (model)" line + D-032 item 3; TASK.md H4 still listed v2 tests, now
  rewritten) and ten minors (dead rotating heating pattern removed; TS sheath-balance check; strip-profile integral
  stated; a convergence guard on the two-point solve — the sheath residual to 1e-6 at the operating loads, since past
  ~50 MW/m² the iteration oscillates; ECRH wording; "chosen so two divertors pass the limit"; Python cache; comments).
  Final native checks: renderer 49 files / 1,737 tests, `tsc` clean; backend `test_heatfield` 24/25 (Windows path).
  Reviewer's optional note: the guard checks the artifact's 6 MW loads, not the view's 1.25× scenario (~15 MW/m²,
  converged to machine precision up to ~30 MW/m²).

### 2026-11-25 (later): heat model version 2 — physics retune, heat transfers removed (D-031, NOT committed)
The owner asked whether the model obeys physics, then chose: remove the heat transfers, and a physical retune.
- **Model v2** (`tasks/10-heat-field/MODEL.md`, `main/…/heatfield/model.py`, `renderer/…/heatfield/model.ts`, contract):
  the heat flux is the sheath law with two-point pressure balance, q = (γ/2)·n_u·e·T·c_s(T_t)·sin α·(B/B₀)·g; LCFS
  0.1 keV, target 20 eV; unit conversions are artifact parameters (H8 holds). At realistic values (4e19 m⁻³, 2°) the tiles
  stay ~450 °C and the loop has nothing to do; only the top of the tuning ranges (6e19 m⁻³, 4°) overheats D1/D4
  (~1290 °C at ~13 MW/m², above the 10 MW/m² design load). **The owner did not answer which operating point to use; the
  maintainer took this high-power case** (stated in the artifact text). Changing it is two parameter values + rebuild.
- **Artifact** regenerated natively (scratch venv with `main/requirements.txt`): the unchanged model rebuilt
  byte-identically first (only `\` vs `/` in three source paths, normalised); geometry bytes unchanged; manifest digest
  updated. Backend: `test_heatfield.py` 23/24 natively — the 24th compares `build()`'s source path, which has `\` on
  Windows only; 2 geometry tests fail natively with or without this change; `test_live_gx`/`test_server` need POSIX.
- **Heat transfers removed** from the renderer: `loadBalance.ts`, `transferGuides.ts`, tracer routes (each tracer now
  circles its own diverter), label endpoints/route pins, the loop's transfer weighing and `balanceHeat`, the "Demo
  transfer" button. `AppliedControls` is coils only.
- **Display:** temperatures now shown to 3 decimals in keV, LCFS colour range rounded to 0.005 keV. On the cross-section's
  0.07–3 keV slice scale the ~0.1 keV edge is under 1 % of the ramp, so the cold footprint is no longer visible *in the
  slice* (DZ-4 weakened; the edge strip still shows it at ≥ 12 ΔE00). Possible follow-up: a log or split scale.
- **Known, stated, not fixed:** deposition is not energy-coupled to the plasma sink (also true of v1); with a cold edge
  (startup) the sheath law still deposits from n_u·T_t, so tiles warm a little before the edge heats.
- **Gates (native):** renderer 49 files / 1,734 tests pass, `tsc` clean; `check_boundaries.py` OK; `check_docs.py` reports
  the same six stale VERIFY.md as before (needs the verifier). `verify.sh` not run (needs WSL). Tasks 08, 09, 10 reopen
  until re-verified.
- **Review 2026-11-25: APPROVED** on the second pass. First pass requested changes: one major (the text claimed *all*
  parameters were physical; now only T_ped, T_t, γ, n_u, α, m_i are, the rest is stated as illustrative) and seven minors
  (tuning-band wording, the cold-edge deposition limitation, H11 title and vacuous bounds, 3-decimal labels in the
  W7-X and Geometry views, dead CSS and the `hf-route-pin` → `hf-plate-pin` rename, two comments). All fixed.
- **Committed** on the branch as `879b1ce` (not pushed). **Before `main`:** `verify.sh` in WSL and the verifier for tasks
  08, 09, 10 (and 01, 03, 05).
- **WSL setup, 2026-11-25:** the WSL package is installed and the Virtual Machine Platform component enabled (both
  elevated, exit 0); firmware virtualization is on (Ryzen 7 5800H). A Windows restart is pending before WSL2 can
  start. **The owner chose to skip WSL for now** and push the branch (not `main`) without `verify.sh`. When resumed: install Ubuntu (`wsl --install -d Ubuntu`, which asks the owner for a Linux user name and password),
  then `wsl.exe -e bash scripts/setup-dev.sh`, then `wsl.exe -e bash scripts/dev.sh bash scripts/verify.sh all`, then the
  verifier on tasks 01, 03, 05, 08, 09, 10.

### What is on `control-loop-hysteresis` (2026-11-23/24, not in `main`)
Two commits on top of `main` (`0e38a91`):
- `63c6353` **Control-loop fix and transfer animation.** `renderer/src/features/heatfield/loopPolicy.ts` is one decision
  function shared by `ControlLoop.tsx`, the forecast worker and the headless test. It forecasts with the coils as they
  are, keeps every coil on while any diverter is predicted above the 1200 °C limit, releases a coil only after 5 s on
  and when a 3 s look-ahead stays under ~1000 °C, and adopts a heat transfer only if its forecast lowers the peak by
  ≥ 2 °C. The headless overheat run went from 156 coil flips to 5. Transfer routes in `transferGuides.ts` are dashes
  that flow from sender to receiver on model time and brighten with the applied fraction.
- `899359b` **Field-change graph and forecast accuracy panel.** `FieldChangeCard.tsx` plots ΔB/B₀ around the torus
  with the latest peaks; `renderer/src/features/forecast/accuracy.ts` + `AccuracyPanel.tsx` add forecast accuracy statistics.

### Findings on 2026-11-24
- **Why the live loop "never adopted a transfer" while the headless run "adopted 215".** Transfers are weighed only
  while a diverter is forecast above the limit. Once every coil is on, nothing is forecast hot again, so that happens
  in about one decision per run. The headless cold-start run adopted exactly **one** transfer (at 6.25 s); "215" counted
  the decisions that route stayed in force. Whether that single decision clears the 2 °C margin depends on the exact
  step it falls on. The live app decides on the first animation frame at or after each 250-step horizon, i.e. every
  ~255 steps at 1× (17 steps/frame, dt = 1 ms): at that cadence the run adopts **no** transfer and its overheat is
  caught one decision late, so one 0.5 s sample reads ~1207 °C. At exactly 250 steps the tiles never pass the limit.
  Reproduced by rendering the real `ControlLoop` with a fake worker: 1 step/frame matches headless, 17 steps/frame
  adopts nothing, with or without the worker. In the browser on 2026-11-24 (app running at ~0.27× real time) the
  loop *did* adopt D1 → D4 · 9.3 % at 6.6 s — again a matter of which step the decision fell on.
  - `loopHeadless.test.ts` now counts **adoptions** (route changes) separately from decisions with a route in force,
    and has a 255-step "live cadence" test that records the above (≤ 1 sample over the limit, ≤ 1 adoption).
  - Tried and reverted: also weighing transfers in the 1000–1200 °C band with a coil on. No effect — with every coil
    on, the tiles fall below 1000 °C within ~1 s (955 → 778 → 662 °C), and a transfer needs a coil on.
  - **Open, owner's decision:** transfers are rare by design under this policy. Making them routine needs a policy
    change (e.g. a pre-emptive single-coil transfer when one diverter is forecast above ~1000 °C with coils off), and
    the live overshoot at 255-step cadence could be removed by deciding on an exact step grid.
- **"Demo transfer" button** (`PlasmaExplorer.tsx`, marked TEMPORARY) is **kept** by the owner's choice: it is the only
  reliable way to see the transfer animation until the loop adopts transfers routinely. Remove it before a release.
- **Transfer dashes, checked in the browser:** the D1 → D4 route is drawn along the short arc via D5 as pink dashes,
  and the dash pattern moves between captures ~2 s apart. At ~0.27× the motion is slow (~0.4 dash spacings per real
  second); direction was not confirmable from stills.
- **Magnetic field change graph with coils on, checked in the browser:** no longer flat — ΔB/B₀ ≈ ±0.002 just after
  the coils ramp in, ±0.012 at 9.8 s, five-fold with peaks at D1–D5; the time/peak/ΔB table updates.
- **App speed:** in the desktop browser pane the W7-X view ran at ~0.27× real time (3.3 s of model time in ~12 s).
  Not investigated.

### Gates and verification
- `docs:handoff` (`scripts/check_docs.py`) **still fails**: tasks 01, 03, 05, 08, 09 and 10 are DONE but files they own
  changed after their verified commits (`628d997`, `9e017b6`, `41a506b`, `ca1871b`). This is what keeps the Stop hook
  re-running the suite. Next step: re-verify those six tasks with the verifier agent at the branch head, **after** WSL
  is set up on this machine (owner installing it 2026-11-24: `wsl --install`, then `wsl.exe -e bash scripts/setup-dev.sh`).
  Until then they should not be counted as verified at the current code.
- Reviewer pass on the branch (required before merge to `main`), 2026-11-24: **CHANGES REQUESTED.** The branch must
  not be merged until these are fixed and re-reviewed.
  - `accuracy.ts` / `AccuracyPanel.tsx`: maths reproduced independently (persistence MAPE 1.95 %, frozen 1.85 %, paired
    t = 0.22, df = 7, p ≈ 0.83; t_crit(7) = 2.365) and provenance is honest. Minor only: the t-test assumes
    independent windows (persistence errors are serially correlated, n = 8); the "natural wiggle" sentence hides a
    1.2× allowance; `ForecastView.test.tsx:52` matches "not statistically significant" too; the tile prints
    `p = 0.00` instead of "p < 0.001"; no jitter despite the comment; frozen bias computed but not shown.
  - **Blocking (major):**
    1. `loopPolicy.ts:131-141`: the overheat guard is structurally late. Coils switch on when the 250-step forecast
       crosses 1200 °C, but they ramp over 350 steps and the tiles respond with τ = 1 s, so a forecast crossing
       cannot be prevented. That is the 1207 °C sample at live cadence. Fix: forecast the switch-on check over
       horizon + response + one frame, or switch on at limit − margin; then assert `over === 0` at 255 and 17-step/frame cadence.
    2. `ControlLoop.tsx:88-89`: Heat & field passes no worker, so the 3,250-step release probe runs synchronously
       (~0.65 s freeze every 5 s of model time on the unheated model). Fix: use the incremental path or a worker.
    3. `ControlLoop.tsx:64-80`: the incremental fallback applies "all coils on" only after every forecast in the
       decision (~15 frames for a hot decision, ~65 for a probe) and ignores its frame budget. Fix: apply the
       switch-on early, size chunks to the budget, abort a probe if the base forecast turns hot.
  - **Fixes for 1–3, 2026-11-25 (uncommitted, awaiting re-review):**
    1. `loopPolicy.ts`: the guard forecast now looks `horizon + coil response + guardSlackS` ahead (250 + 350 + 50
       steps). Hottest sample over 60 s, cold start: 1086 °C at 250-step cadence, 1141 °C at 255, 1150 °C at 272
       (was 1207 °C at 255). `loopHeadless.test.ts` asserts `over === 0` at all three.
    2./3. `ControlLoop.tsx`: without a worker the loop always uses the frame-paced path. A decision yields "all coils
       on" as soon as the guard forecast is hot, before weighing transfers. Work runs in 10-step chunks at ≤ 3× the
       frame's model steps (+ up to 2 chunks). While a long release probe runs, a guard-only decision
       (`allowProbe: false`) starts whenever one falls due and drops the probe if it switches coils. Peaks are
       sampled every 50 steps however the work is chunked.
    - New `ControlLoop.test.tsx`: the real component without a worker at 17 steps/frame for 60 s keeps every tile
      ≤ 1200 °C (hottest 1172 °C) and within the frame budget. Reverting fix 1 makes it fail at 1221 °C.
    - Full renderer suite natively on Windows: 49 files, 1,726 tests pass; `tsc` clean.
  - **Re-review 2026-11-25: CHANGES REQUESTED again.** It confirmed: re-entrancy, the provisional switch-on, the
    worker path and chunk independence are sound, and finding 2 is fixed. New findings, and what was done:
    1. Guard look-ahead ignored the time to compute a decision. **Done:** "all coils on" is now yielded at the
       first forecast sample over the limit, not after the whole forecast. Component test at 17 and 68 steps a frame:
       hottest tile 1171 / 1173 °C.
    2. A full decision was applied without checking it was still current. **Done:** each decision remembers the
       controls it was asked about and is dropped once those are no longer in force (a guard, the user, or a reset
       changed them). The worker path does the same and re-requests instead of applying. Test: a coil switched off by
       hand mid-probe is not switched back on (it fails without the check).
    3. On the worker path (W7-X view) no guard ran while the worker was busy with a release decision. **Done
       (owner chose a second worker):** the W7-X view opens two forecast workers. A decision that falls due while
       the full worker is still working goes to the guard worker without a probe (`allowProbe: false`); an answer
       whose controls are no longer in force is re-requested, a reset drops it; if a second worker cannot be opened
       the first still decides. Tests (fake workers, full decision held for 20 s): with the guard the tiles stay
       below the limit and every guard request is probe-free; with one worker only, a tile passes the limit.
       Checked in the browser on 2026-11-25: both workers load, the loop runs and logs decisions, no new errors.
    - Also open: a release decided late may be applied after part of its 3 s look-ahead has passed (2a); the
      budget now counts real forecast steps (≤ rate + 2 chunks per frame, tested); provisional switch-ons are no
      longer logged as decisions; chunk sizes 7/10/50 give identical decisions (tested). The worker path has no
      early provisional switch-on (the worker answers once, at the end of its forecast).
  - **Third review 2026-11-25 (b): APPROVED**, no blockers or majors. Seven minors, and what was done:
    1. With a 0.35 s coil response (the W7-X view's fallback path) guards took the whole frame budget, so a release
       landed at the very end of its 3 s look-ahead (step 8,143 against a bound of 8,000; item 2a was worse than
       recorded). **Done:** a guard may take at most `GUARD_SHARE` = 2/3 of a frame's budget while a full decision
       runs; the release test now runs at 0 s and 0.35 s response (fails at 8,143 without the cap).
    2. The worker path's stale check, `onerror` and lag fallbacks had no test. **Done:** fake-worker tests for a
       stale full answer (dropped, asked again once, about the controls now in force), a worker error and an answer
       past the 1 s tolerance (both switch to the frame-paced path, which then decides). Each fails when its check is
       removed (mutation-checked).
    3. A due decision was skipped while `next` still advanced when both jobs ran. **Done:** it stays due.
    4. A stale guard kept first claim on the budget. **Done:** dropped like a stale full decision.
    5. **Open (negligible):** a reset within ~1,000 steps of a worker request has no epoch counter; an answer
       for the pre-reset state could be applied once playback passes the request step again with the same controls.
    6. The hand-switch test passed trivially with no later decision. **Done:** it asserts one follows.
    7. **Open:** two workers each build the `heatedEdge` model; a slow first answer past the tolerance switches both
       to the frame-paced path (same risk as with one worker, twice as likely).
    - Full renderer suite natively: 49 files, 1,737 tests pass; `tsc` clean. Nothing committed. `verify.sh` not run
      (needs WSL, D-020), so the branch cannot go to `main` yet.
  - Minor: worker answers up to 1,000 steps stale are applied (a reset while pending no longer drops the worker,
    third review); the loopPolicy comments misstate the model ("nothing to carry" is a policy choice; peaks are sampled every
    50 steps); a hand-forced "Demo transfer" is logged as a loop decision; release is all-or-nothing; the headless
    `adoptions <= 1` also passes with 0.

## Earlier state (2026-11-22, historical)

The follow-up to merge `628d997` is on local branch `handover-verification`. The independent reviewer found
that the merge dropped Advance plasma, Check transport, Budget, the global replay/live indicator and the decision
question. Commit `9e017b6` restores them in the redesigned rail with Heat & field seventh and labelled
"illustrative model". Global termination remains available across routes. The reviewer approved the follow-up.

The forecast review confirmed the eight-window overview, absolute-error toggle, predicted and observed heat-flux
lines, error statistics and visible PRD MAE mismatch. The step-through reveals each observation on demand.
F4, F5 and F7 in `tasks/03-forecast/TASK.md` document the merged behavior.

The spatial verifier found that the merged view omitted the Dommaschk scope label and its timing verification
badge. Commit `41a506b` restores both. The badge reads its outcome from the saved artifact, including for older
records whose verification is blocked. The reviewer approved the fix and Chromium confirmed it.

`verify.sh all` passed all 11 stages on the handover source: 71 script tests, 378 backend tests, 1,736 renderer tests,
schema and artifact freshness checks, typecheck and build. Chromium exercised seven keyboard routes and the forecast
overview and replay at 390, 900 and 1440 px. The verification used saved artifacts and mocked or unavailable APIs.

All eight handover tasks passed independent verification. The reports under `tasks/<NN-feature>/VERIFY.md`
record the tested revisions under D-022:

| Tasks | Verified commit |
|---|---|
| 00 Scaffold, 01 Geometry | `628d997` |
| 03 Forecast, 08 Design system, 09 App shell | `9e017b6` |
| 04 Budget, 06 Live GX | `a9b12b2` |
| 05 Spatial | `41a506b` |

These verdicts apply to the committed handover. Additional renderer edits in the preview checkout require their
own verification. Live GX was checked with test doubles in this handover. The owner's earlier Modal rehearsal
is recorded in the session-4 history.
Any live deployment must present its own valid qualification record. The PRD forecast MAE mismatch and the
saturated-agreement limits in D-016 and D-017 still apply.

## HANDOVER — end of session 4 (2026-11-21, historical)

**Where things are.** `main` = the merge commit "Merge origin/main (bbf2fc6) into heat-field" (`git log -1 --merges`). It joins:
- the owner's redesign from another machine (bbf2fc6): nav rail, GENE-X Dommaschk checkpoints, Modal rehearsal, D-029;
- branch `heat-field`: the owner's requirement of 2026-11-21, D-026..D-028 — Forecast predicted vs actual with MSE / RMSE / range of MSE /
  range of errors, and the new Heat & field view.

The owner chose "Combine both, merge" and then asked to wrap up and push "anyways" so others can take over (D-030).
The session push updated both `origin/main` and `origin/heat-field` to `628d997`.

**Gate at the merge commit.** `verify.sh all`: every stage passes — boundary, docs, ruff, 378 backend, artifacts schema-valid and byte-fresh,
typecheck, 40 files / 1720 renderer tests, build.
- One flake: `scripts/tests/test_gates.py::test_verify_runs_exactly_the_documented_stages_for_each_scope` failed once inside the full run, which was
  sharing WSL with agents that had just been stopped. It passed alone, and in a full `pytest scripts/tests` rerun (71/71). Watch it.
- No conflict markers remain. The only CRLF hits are binary files (.nc, .png).

**NOT done — the owner waived these at wrap-up (D-030); do them next, in this order:**
1. **Review the merge resolution (one reviewer).**
   - `renderer/src/features/forecast/*`: the engineer combining both designs was stopped just after its forecast tests passed (66/66), before it
     reported. Read the code and check that the combined view does all of this:
     - opens on all 8 windows (owner's redesign) with the absolute-error toggle;
     - shows **Predicted vs Actual (2 lines)** and MSE, RMSE, range of MSE and range of errors equal to `errorStats` (owner's requirement page 4, D-026);
     - never plots unrevealed observations during a replay;
     - keeps the PRD MAE claimed-vs-computed mismatch visible (honesty rule).
   - `renderer/src/shell/*`: the engineer was stopped after reporting shell, lib, design and heatfield green. Check that Heat & field is the 7th rail
     entry, labelled "illustrative model", and that A6 (`model` in the legend) holds.
2. **Fix `tasks/03-forecast/TASK.md` F4/F5/F7 wording** to match the combined view (overview first; the owner's note that the separate score panel is
   superseded; whether "Run to end" and the panel order still apply).
3. **Verifiers.** Every task in VERIFYING needs a verifier at a commit (D-022):
   - 00, 01, 04, 05, 06: the owner's local updates (D-029; Modal rehearsal);
   - 03, 08, 09: both sides plus the merge.
   **10 is DONE** (verified at ca1871b; the merge did not change its owned files: `artifacts/heatfield.json` is byte-identical). 02 and 07 are DONE.
4. **Open minors** (non-blocking):
   - HF-R2: the |B| chart's ~60 Hz Plotly.react has not been profiled in a real browser.
   - Below 300 px the diverter table scrolls inside its own region.
   - The Heat & field edge strip (0.65–1.00 keV) and the slice (0.65–3.00 keV) use different scales on purpose; their colour bars say so.
   - Bundle: plotly 4.65 MB, three 743 kB.
   - Owner blockers from earlier sessions: see "Current state" below.

**Decision numbers.** The owner's D-026 is renumbered **D-029** (5 doc references); this branch keeps D-026..D-028. D-030 records the wrap-up.
**Environment.** Windows + WSL; all commands go through `scripts/dev.sh` (CLAUDE.md). Commits use GitHub Desktop's git
(`%LOCALAPPDATA%\GitHubDesktop\app-*\resources\app\git\cmd\git.exe`).

## Session 4 result before the merge (2026-11-21) — history; the HANDOVER above supersedes it

- **Where it is:** commit `ca1871b` (the build) plus the DONE commit after it, pushed to **`origin/heat-field`**. `origin/main` is `bbf2fc6`.
  The owner pushed that from another machine the same day ("Integrate verified simulation artifacts and redesign Labyrinth replay views": nav rail,
  GENE-X Dommaschk checkpoints, Modal rehearsal qualified, a new Forecast view that opens on all 8 windows with an absolute-error toggle, its
  own **D-026**, renumbered D-029 at the merge). Asked how to combine the two, the owner chose "push mine to a branch, decide later".
- **Task 10-heat-field: DONE** (verified at `ca1871b`, `Verdict: PASS`).
- **Tasks 03, 04, 08, 09: IN-PROGRESS on this branch.** They were built, reviewed and gated green, but their verifiers were stopped: any merge
  with `bbf2fc6` changes their owned files, so they need verifying after the merge.
- **To merge later:** `git merge-tree --write-tree --name-only heat-field origin/main` shows 12 conflicts. They are in `artifacts/manifest.json`
  (regenerate), `renderer/src/features/forecast/{ForecastView.tsx,ForecastView.test.tsx,forecast.css}` (two forecast redesigns, so the owner must
  pick: combine, mine or theirs), `renderer/src/shell/{App.tsx,App.test.tsx,Boundary.test.tsx,routes.ts}` (Heat & field becomes a 7th rail entry)
  and `tasks/{03,04,08,09}/TASK.md`.
  decision.md merges without a textual conflict, but **both sides used D-026**: renumber this branch's D-026/D-027/D-028 to D-027/D-028/D-029,
  along with every reference to them in code, tests, docs and the artifacts' text. After merging: `verify.sh all`, then one verifier each for
  03, 04, 08 and 09 (tasks 10's owned files are not touched by `bbf2fc6`), then push to `main`.

## In flight (2026-11-21, session 4) — owner requirement "Heat & field" + forecast chart (history of the session)

The owner sent a new requirement (`design-artifacts/requirements-2026-11-21/`, transcribed in its README.md) and asked to commit and push when
done. Decisions **D-026** (forecast: predicted-vs-actual chart, MSE / RMSE / ranges, `errorStats` in forecast.json) and **D-027** (new view
"Heat & field": real VMEC geometry and |B|, an illustrative edge heat model specified in `tasks/10-heat-field/MODEL.md`, schematic diverters at
0, π/2, π, 3π/2, new provenance kind `model`). Contracts changed by the maintainer: `heatfield.schema.json` (new), `forecast.schema.json`
(`errorStats`), `common.schema.json` (kind `model`), `manifest.schema.json` (id `heatfield`). Tasks **03, 08, 09 reopened (IN-PROGRESS)**,
task **10-heat-field new (IN-PROGRESS)**. Build workflow `labyrinth-heatfield-forecast-build` (run `wf_82fb4f5b-459`): backend + design-lead →
frontend forecast + frontend heat → integrator → one reviewer per area → fixes → re-review of blocker/major only → final integrator.
**Workflow result:** 16 agents, all done; final integrator `verify.sh all` exit 0 (378 backend, 1660 frontend tests). Reviews: backend APPROVE,
forecast frontend APPROVE, heat frontend APPROVE after HF-R1 fix; design re-review left **DZ-2** (D1–D4 labels cover the plates) and **DZ-4**
(cross-section temperature range fixed at T_t..T_0) open, plus minors (no 3D LCFS outline, D1/slice markers hidden at 0°, badge captions,
forecast chart opens empty / no "Run to end"). Task 04 reopened too: its B7 test's kind map gained `model` (no production change).
Maintainer follow-ups done: D-028 (tuning tileGain 165, coil-state convention, contracts pin heatfield provenance kinds and forecast errorStat
null-iff-n=0, axis |B| note, D6 wording, F8 "scored windows"); MODEL.md, interface.md, TASK 03/08 updated.
Fix-up agents done (heat view DZ-2/4/5/8 + outline + rim draw order + pinned kinds; forecast "Run to end" + replay panel first + mismatch
pointer; backend tests for the pinned contracts); `verify.sh all` exit 0 afterwards. Review workflow `labyrinth-fixround-review` (run
`wf_2c72a427-a1f`): one reviewer per area (backend+contracts, fe-heat, fe-forecast, design visual) → owning engineer fixes blocker/major → re-review.
Review result: backend, fe-heat and fe-forecast APPROVE; design's DZ3-1..3 majors fixed; the follow-up found DZ4-1 (phone slice label cut off).
The owner then asked to cancel redundant checks: no more review rounds. The forecast minors (FC-R6/R7, DZ3-8) and the gallery specimen (DZ3-10) are done
and green; one heat fixer is finishing DZ4-1, keeping the plates drawn over the slice ring, and the phone arrows.
Then: `verify.sh all` exit 0 → commit `ca1871b` → verifiers started; pushing to `main` was rejected (origin/main had moved to `bbf2fc6`, see above),
so the 03+04 and 08+09 verifiers were stopped; task 10's verifier finished with PASS.

## Pre-handover baseline (historical)

**Local forecast update (21 November 2026).** Forecast opens on all eight saved windows with heat-flux and absolute-error graphs. The step-through still reveals observations on request. Locate omits the field-strength caption. Task 03 is VERIFYING locally.

**Local three-view redesign (21 November 2026).** Locate the tubes pairs tube selection with the GPU assignments. Forecast and Spatial parallelism complete the public navigation. Spatial separates the saved GENE-X Dommaschk timing comparison, a proposed control loop, and the published W7-X compute example. Termination stays accessible across views when a session is active or termination is uncertain. This interface update ran locally without cloud jobs.

**Local Modal launch qualification (21 November 2026).** The owner’s `labyrinth` profile deployed `labyrinth-gx` with GX commit `3865a53778862e1686f414bf6f416339e24887c9`. The native `vmec_c` input reads the same pinned W7-X equilibrium for the bean and triangular tubes. Rehearsal `rehearsal-a4d206c6b7df` passed initialization, checkpoint continuation, distinct-device and execution-overlap checks in two phases of 400 steps each at the live grid resolution. Earlier attempt `rehearsal-595d25ed7f2f` stopped on a missing dependency in the Python geometry reader. All rehearsal workers stopped. The local API returned qualified and idle, and the browser opened and canceled the real live-slot confirmation. The ledger at handoff showed $8.22 in posted project usage and $9.73 reserved for unposted costs. The local session and its records under `~/.labyrinth` supersede the historical unrehearsed status for this checkout. Saturated heat-flux agreement requires separate evidence.

**Local interface update (21 November 2026).** Desktop navigation now uses a persistent rail. Advance plasma pairs planned GPU assignments drawn from the saved field lines with the archived heat-flux replay and a full-trace control. Browser checks covered all six views at 390, 900 and 1440 pixels, keyboard navigation, both full plotted traces, playback and tube selection. Tasks 06, 08 and 09 are VERIFYING locally.

**Local checkout update (21 November 2026, D-029 — written as D-026 on the owner's machine, renumbered at the merge).** Imported the saved Modal geometry and GENE-X evidence, corrected the budget label, and addressed the macOS tooling failures. The macOS local gate passed all 11 stages and Chromium confirmed the Geometry, Spatial Parallelism and Budget changes. Tasks 00, 01, 04 and 05 are in VERIFYING locally pending the repository's commit-based verification workflow. Historical statuses and results below describe the remote baseline.

**All ten tasks are `DONE`.** 02 was re-verified at `8a85c67` for D-025 (τ_int floor). 02, 06 and 09 were reopened for D-024 (the PRD's live comparison, cross-RX-2) and re-verified at `77fd8b6` (`Verdict: PASS`
each; reviewer APPROVE). The other seven are verified at `3faed3a`. Before D-024 each had a final external-verifier run at commit `3faed3a` ending in `Verdict: PASS`, with a `PASS` row for every outcome
(`tasks/<NN>/VERIFY.md`), and the code passed the 2026-11-20 review round with all six areas approved. `scripts/check_docs.py` enforces this (D-022): any
later change to a task's owned files reopens it until a verifier runs again. `verify.sh all` at `3faed3a`: exit 0, 11/11 stages — boundary self-test
134 violation shapes, 71 gate tests, 331 backend tests, artifacts schema-valid and byte-fresh, tsc clean, 1350 frontend tests, vite build.

| # | Task | State | Verified at |
|---|---|---|---|
| 00 | scaffold, boundary, gates | DONE | `3faed3a` |
| 01 | geometry | DONE (acceptance-129 BLOCKED by design, D-007) | `3faed3a` |
| 02 | transport | DONE (T13 live comparison D-024; τ_int floor D-025) | `8a85c67` |
| 03 | forecast | DONE (PRD MAE mismatch shown, D-016) | `3faed3a` |
| 04 | budget | DONE | `3faed3a` |
| 05 | spatial | DONE (PRD-reported/blocked: no checkpoints in repo) | `3faed3a` |
| 06 | live GX | DONE against fakes (L11 comparison, D-024) — **never run on Modal** (§6 runbook) | `77fd8b6` |
| 07 | HTTP server | DONE | `3faed3a` |
| 08 | design system | DONE | `3faed3a` |
| 09 | app shell | DONE (`liveContract.ts` comparison validator, D-024) | `77fd8b6` |

**GitHub:** `origin/main` = `7f49105` (pushed 2026-11-21 on the owner's "Push to main"; includes D-024 and D-025 and their re-verifications).

**Open, not blocking DONE** (details in the Session 3 log below and in each VERIFY.md "Findings"):
- **Live comparison (cross-RX-2) closed by D-024** (commit `77fd8b6`, DONE commit after it; both local, **not pushed** — ask the owner): live-status
  `comparison` (schema, `live_gx/comparison.py`, orchestrator snapshot, Check transport "Live comparison" panel, live-panel summary line, `liveContract.ts`
  validator); docs and TASK.md outcomes T13 / L11. With the committed archive every live verdict is "no claim" (D-017) — by design.
- **Flaky under load (watch):** one Stop-hook `verify.sh all` run on 2026-11-21 failed a single renderer `toHaveTextContent` assertion (after the A3
  shell tests) while a verifier was running its own suites; renderer code was unchanged since `77fd8b6`, and two immediate re-runs passed 1370/1370.
  The failing test was not identified (the hook keeps no log).
- **F4-1 fixed by D-025** (commit `8a85c67`, 02 re-verified PASS run 6, DONE; local, **not pushed**): the Sokal τ_int could fall below half a sample, so N_eff exceeded the in-window sample count and 12–25
  white-noise samples opened the claim gate (13–38 of 200 seeds; a sparse live trace could claim "agree"). `transport/stats.py` now floors τ_int at
  ½ sample in `sampling_error` (N_eff ≤ N − 1; τ ≤ 0 floored too; M = 3 in the upper bound); `half_split_test` only caps its reported N_eff, its se
  stays unfloored (review R1: a floored se loosened the test to ≈ 1 % false rejection). No archive number changes (only `stationarityDetail` text).
  Tests `test_T3_n_eff_never_exceeds_…`, `test_T3_half_split_keeps_its_level_…`, `test_L11_a_sparse_live_trace_never_claims_…`; 7/7 mutants caught.
  Task 02 is VERIFYING until its verifier re-runs. F4-2: the half-split test misses small drifts (expected power limit, not changed). D-017 limit
  (unchanged): positively correlated sparse traces can still open the gate below 20 true effective samples (AR(1) τ = 2, N = 60: ≈ 11 %).
- Minors from D-024: RV-024-6 (owner's call: the comparison disappears once the session leaves `live`; option: keep the last one labelled "session ended");
  02 n1 (the "Live trace claim" column shows a green "Claim allowed" pill — the live gate — next to "No claim" verdicts; reword to "Live gate met"); 02 n2
  (live stderr printed to 3 decimals); 09 minor (no shell test sends a status with a broken `comparison` through the App); 06 F3-1 (TASK.md L10 wording
  "only when idle" vs Launch after a settled fallback). CLAUDE.md "Current stage" still names this PRD gap (left for the owner to edit).
- Minors from the final reviews (FR-FE-LIVE-1/2, design-r3-N1, RV-G21/22/23, RV-G5 part, be-live-r4-1) and the verifiers' minors (2–3 per task, mostly
  test wording and doc lines).

**Needs a human:** §5 owner decisions (D-016 forecast definition, D-015 allowances) and §6 blockers (129 stella samples, Modal credentials and the
first rehearsal, GENE-X checkpoints, `ANTHROPIC_API_KEY` for PR review in CI).

**How work is run here (lessons from sessions 2–3):** one engineer per territory, one external verifier per task, one focused reviewer per area;
the owner found multi-round adversarial panels redundant. Every agent prompt states the owner's standing authorisation (mid-run chat questions were
read by agents as a new, narrower request). Never message a running workflow agent by id (it starts a duplicate).

## Session 3 (2026-11-20, maintainer on Opus) — live log, newest first

- **Verification complete: 10/10 tasks PASS** (workflow `labyrinth-verify-all-tasks`, run `wf_19902763-abc`, 10 verifiers, 12 min, short checks as the
  owner asked: targeted test runs, one independent probe per outcome, ≤ 5 mutations per task). All ten `TASK.md` set to `DONE`; docs gate OK.
  Verifier minors: TASK.md wording (00 test rows and stage list — fixed; 01 status line — replaced), G3 printed-precision margin 0.9736 of the half-unit
  (information only; float64 agreement 2.9e-13), and per-task notes in each VERIFY.md.
- **Review round complete: all six areas APPROVED** (workflow `labyrinth-final-fix-and-review`, run `wf_293e54ad-a02`, 11 agents, 23 min).
  49 of the 50 open confirmed findings fixed (fe-features 18, gates 19, be-data 6, be-live 5, design 1); `verify.sh all` exit 0 (71 gate, 331 backend,
  1349 frontend tests; boundary self-test now 134 violation shapes). Final reviewers found no blocker/major. **Open, accepted as minor / follow-up:**
  | Item | Area | What |
  |---|---|---|
  | cross-RX-2 | be-live + fe + contract | **PRD gap:** the live comparison of new GX samples with the archive (200–300 / 300–400 means, stationarity, saturated-agreement gate) is not computed; the backend says so in `reason`. Needs a live-status contract field (decision first). interface.md §10 |
  | FR-FE-LIVE-1 | fe-live | if the Advance view crashes during an ordinary live session (no danger marker), the header offers no Terminate; the backend hard timeout (1500 s) still caps cost |
  | FR-FE-LIVE-2 | fe-live | worker-list `SectionBoundary resetKey={data}` retries and warns every poll on a persistent render error |
  | design-r3-N1 | design | DESIGN.md says Alert body/action changes "are not announced" (nested `aria-live="off"`); WebKit/VoiceOver may still announce them |
  | RV-G21, RV-G22 | gates | boundary scanner: a cwd built by a call, and `$1`/`$@`/`%~dp0` heads before `..`, are not treated as dynamic (narrow, obfuscation-adjacent) |
  | RV-G23, RV-G5 (part) | gates | test gaps: probe-copy `-ef` identity walk and setup-dev version check can be removed with tests green; ci.yml is line-checked, not YAML-parsed (no PyYAML) |
  | be-live-r4-1 | be-live | no test for the running-session branch of the unusable-ledger reason (cross-RX-7) |
- **Review run `labyrinth-review-to-approval` (wf_7a2a8d29-81f) was stopped at the owner's request** ("too redundant, shorten it") after ~2 h / 257 agents.
  Cross review: 11 findings (3 major). 42 confirmed findings were fixed. Cause of the redundancy: the owner's mid-run chat question ("why is there a
  budget plan") was relayed to the running fixers as "the user request", and most fixers (gates ×4 rounds, fe-features ×4, be-data r1/r3/r4, be-live r1)
  refused to edit, so reviewers re-raised the same findings each round. The loop also only stopped when a round had nothing to fix, so minors kept it going.
  The maintainer fixed one item directly: saved-run id pattern in both contracts (D-023 item 7).
- **Owner asked to shorten the process (2026-11-20 ~21:50):** no more skeptic panels or multi-round loops; one short fix+review round, then one verifier
  per task with at most one fix round.

- **Wave 3 done (workflow `labyrinth-wave3-leftovers`), committed locally, NOT reviewed yet.** `verify.sh all` exit 0: 59 gate, 274 backend,
  1164 frontend tests; the renderer suite now takes ~35 s (was ~150 s: vitest `vmThreads`, F13).
  | Agent | Result |
  |---|---|
  | backend data + contracts | D-023 items 1–6 implemented and tested (contracts, producers, regenerated artifacts; ajv and jsonschema agree) |
  | backend live-GX | LV-1…LV-10 closed: "terminated" wording follows the round-6 invariant everywhere; signal-test race fixed (30/30 ×2 loops); tests robust to an inherited SIG_IGN; R14/R15/S02/S04–S06/S09 killed; every 409 carries status; 405 + `Allow`; shutdown print/exit race; idle shutdown immediate |
  | design-lead | danger primitive (`billing-risk` status + `Alert`), text-only non-http sources, `Unit` in badge, unsampled label above the grid (`unsampledShapes`), `FixtureCheck` for ranges/basis (24-combination matrix); 26/26 mutants killed |
  | frontend A | FA-1…FA-9: `Alert` for every billing-risk state on every route, round-6 strings classified, `live` badge prop, launch lock (`launchPhase`; 409 re-enables on the next snapshot), vitest pool, closed saved-run validator; 96/96 mutants killed |
  | frontend B | FB-1…FB-8: D-023 consumed (ranges via `FixtureCheck`, `guardPlan` from the artifact, `basis` from data, spatial fixtures drive pills/tallies, geometry `float64Reference`); 43/43 mutants killed |
  | docs | interface.md §1–§10 and architecture.md rewritten against the code |
  Known open, carried into the review round: saved-run id pattern is stricter on the server (`^(rehearsal|live)-[0-9a-f]{12}$`) than in `live-run.schema.json` /
  `live-status.schema.json` / `renderer/src/lib/liveContract.ts` `SAVED_RUN_ID` (`^[A-Za-z0-9_.-]{1,80}$`); DESIGN.md §5 says stop-unconfirmed is "not in the store yet" (it is)
  and lacks the panel-only "LAUNCH NOT CONFIRMED" alert; `POST /api/live/runs/*` answers 404 (since fixed: 405 `Allow: GET` for a served id).
  Process note: messaging a running workflow agent by id started a duplicate copy; it was stopped (memory note added).
- **Decided this session:** D-023 (contract tightenings, closes interface.md §10). Launch after a 409 re-enables on the next fresh snapshot that allows
  launching (nothing was launched); after a 202 it stays disabled until the mode changes.
- **Plan after the workflow:** maintainer `verify.sh all` + commit → review workflow (frontend shell/lib/live, frontend features, design system,
  scripts/gates, backend live-GX, backend data/contracts; each finding adversarially verified; fix → re-review until APPROVE) → push to `main` (D-021)
  → verification workflow (every task 00–09 on the committed tree, D-022 format) → mark DONE → commit, push.

## History — session 2 hand-over (superseded by "Current state")

The owner stopped session 2 because the usage budget was nearly exhausted. **Nothing is half-dispatched: no agent is running.** No task is `DONE`.
**`verify.sh all` exits 0 at the wave-2 commit** (11/11 stages: 59 gate tests, 205 backend tests, 1017 frontend tests, artifacts byte-identical, build OK) — green gates are
not verification: wave 2 has had **no reviewer and no verifier** yet.

**Where the code is.** `origin/main` = `f0ca8e6` (the hand-over snapshot). Everything from session 2 is in **local commits on `main`, not pushed**
(`2b1607e` environment, `c6244ec` wave 1, then the wave-2 commit at HEAD — `git log --oneline -5`). They are unpushed because D-021 says "push only after
green gates **and** reviewer approval" and the wave-2 re-reviews have not run. **Ask the owner before pushing unreviewed work**, or finish step 1–3 below and push then.

**What session 2 did.** Fixed the Windows checkout (D-020). Wave 1: 9 agents (results table in §0). Wave 2 fix round: see "Wave 2 results" just below.
All open findings are tabulated in §4a (frontend review), §4b (design review), §4c (scaffold review), §4d (verifier findings), §4e (backend review round 5).

**Next steps, in order** (each is one agent; briefs can be written straight from the tables named):
1. **Finish what wave 2 left open** — the "NOT done" lists in "Wave 2 results" below. Engineers: frontend A (`renderer/src/{shell,lib,features/live-gx}`), frontend B
   (`renderer/src/features/{transport,forecast,budget,spatial,geometry}`), backend (`main/`). The design system and the gates are finished.
2. **Maintainer:** `verify.sh all` must exit 0; commit. Update `interface.md` §3/§5 and `architecture.md` "Live GX" from the stale-docs list at the end of §4e and from the engineers' API notes.
3. **Re-review** (reviewer agent, read-only): (a) frontend diff `c6244ec..HEAD -- renderer/src/{shell,lib,features}`; (b) design system diff `-- renderer/src/design`;
   (c) `scripts/` + `.github/` diff (scaffold round 2, SC-1…SC-9 and the maintainer's SC-10…SC-13); (d) live-GX backend round 6 `-- main/`. Fix rounds until each says `APPROVE`.
4. **Push to `main`** once (2) is green and (3) approved.
5. **Verify** (verifier agent, one per task, on the **committed** tree — the docs gate now checks the commit, see below): 02, 04, 08, 09 failed in wave 1 and need a full new run;
   06 needs its first whole-task run (L1–L10); 07 a run on the round-6 backend; 01, 03, 05 passed in wave 1 but their owned files changed in wave 2, so they need a new run too (the gate's currency rule);
   00 needs a run after the scaffold re-review.
6. For each task with a current whole-task `Verdict: PASS` **and** reviewer `APPROVE`: set `## Status` to `DONE` in `tasks/<NN>/TASK.md`, update §2, commit, push.
7. Owner decisions still open: §5 (D-016 forecast definition, D-015 allowances) and the `claimedRange` / `acceptance129: const blocked` contract tightenings in `interface.md` §10
   (each needs a `decision.md` entry before `contracts/` is touched). Blockers needing a human: §6 (129 stella samples, Modal rehearsal, GENE-X checkpoints, `ANTHROPIC_API_KEY`).

**Docs gate changed in wave 2 (decision D-022) — verifiers must write VERIFY.md in this shape or `DONE` is refused:**
a line `Verifier run: <date>, commit <sha>` naming the **committed** tree that was verified; an outcomes table whose header ends in `| Result |` with one row per outcome ID in TASK.md,
each Result cell starting with `PASS`; and the file's last non-blank line exactly `Verdict: PASS`. The task's owned files (backticked paths under `## Owner`) must be unchanged between that commit and the working tree.
`.claude/agents/verifier.md` describes the format.

**How to run things here** — CLAUDE.md "Running commands on this machine". Traps that cost time in session 2:
- The project's named agents (`backend-engineer`, `verifier`, …) had **no shell tool** in a session started before their `tools:` line gained `PowerShell`. Probe one first
  ("list your tools"); if it says no shell, dispatch `general-purpose` agents told to act as `.claude/agents/<role>.md` (that is how every agent in session 2 ran).
- **The Stop hook runs `verify.sh all` on the shared tree.** While several agents are testing, it fails with "Failed to start forks worker" (CPU contention, zero failing tests) and adds load.
  Do not end the turn while a wave is running: stay in the turn and wait for the agents' reports. `scripts/dev.sh` caps `VITEST_MAX_WORKERS` at 4 for the same reason.
- Never run `npm ci` or `scripts/setup-dev.sh --force`-style reinstalls while agents are testing: it empties `renderer/node_modules` under them (`setup-dev.sh` now skips it when current).
- Verifiers and reviewers mutate only an isolated copy: `wsl.exe -e bash scripts/probe-copy.sh <name>`. Engineers own disjoint folders in the shared tree.
- Commit with a message **file** (`git commit -F <file>`): PowerShell mangles quotes in `-m` here-strings. `git` for commits/pushes is GitHub Desktop's
  (`%LOCALAPPDATA%\GitHubDesktop\app-*\resources\app\git\cmd\git.exe`); a push that needs a new sign-in must run in the owner's terminal.
- Headless screenshots: Edge (`msedge.exe --headless=new --screenshot=…`); a true 390 px layout needs DevTools device emulation (plain `--window-size=390` lays out at ~500 px).
  Serve the build with `wsl.exe -e bash scripts/dev.sh npm --prefix renderer run preview -- --host 127.0.0.1 --port 4173`.

### Wave 2 results (fix round on top of `c6244ec`)

| Agent | Result |
|---|---|
| gates engineer (`scripts/**`, `.github/`) | **done.** SC-1…SC-9 closed; `test_gates.py` 19 → 59 tests; all 12 reviewer mutations + 14 more go red. Boundary scanner rewritten as an allow-list (98 violation shapes, 25 clean shapes; OS-independent; full scan 0.36 s native / 1.1 s WSL, was 51 s). New DONE rules = D-022. `ci.yml` `fetch-depth: 0`; `claude-review.yml` valid. **Not re-reviewed.** Residuals: main side is still a `renderer`-name rule; variable/concatenation obfuscation (R7) unchanged; "every change reviewed" has no mechanical gate under D-021 |
| design-lead (`renderer/src/design/**`) | **done**, `verify.sh renderer` exit 0. 08 findings F1–F12 and DS-1, DS-7, DS-13, DS-14, DS-17, DS-18, DS-21 (gallery) fixed, each with a test; 49/49 mutations red. Contrast now: text 4.81 light / 4.77 dark, non-text 3.14 / 3.10; min CVD ΔE00 16.42 / 15.50. **Not re-verified, not re-reviewed.** Open: F13 (vitest worker flake; `vite.config.ts` is engineer A's), a gridline can cross the vertical "unsampled" label, badge "Units" line prints raw `Q_gB` |
| frontend A (`shell/`, `lib/`, `features/live-gx/`, `main.tsx`, `vite.config.ts`) | **done, wrapped up early.** FE-1…FE-8, FE-10, FE-12, FE-11 (live-gx + ModeIndicator), every 09 row of §4d, DS-5, DS-10, DS-21 (Advance). Tests carry the IDs ("A2 danger…", "FE-5…", "L9…", "L10…"). **Open:** mutation proof cut off (37 mutants red; LiveView/model and vite mutants never ran; the sticky-LIVE test in `lib.test.tsx` was rewritten after its mutant survived and not re-checked); after a refused launch (409) Launch stays disabled until the mode changes (reload to retry) — confirm that is wanted; `LiveView.tsx:169` must pass `ProvenanceBadge`'s new `live` prop; no danger pill/alert primitive exists in the design system; `DESIGN.md` §5 and `interface.md` §3–4 need the new API. `shell/liveFetch.ts` was deleted (backoff moved into the store) |
| frontend B (five feature folders) | **done, wrapped up early.** All 02/03/04/05 rows of §4d, FE-9, FE-11, A3 error branches, DS-1/2/3/4/6/8/9/11/12/13/15/16/19/20, and the six geometry test gaps from the 01 verifier (real `three` in `FluxScene.test.tsx`, lazy-load guards). 78 of 88 mutants run, all red. **Open:** `budget/model.ts` `GUARD_PLAN_D015` still constants (flagged when the live estimate differs; removal needs a contract field); `geometry/model.ts` `float64Match` still parses prose (no artifact field); `claimedRange` contract untouched (a missing range shows "unavailable"); `design/components/ProvenanceBadge.tsx:130` still links `PRD.md` (design-lead's file) |
| backend round 6 (`main/`) | **done.** BE-1…BE-7 fixed, each seen failing under mutation; 205 backend tests. Invariant: "terminated" only after a cancel that succeeded; **a kill-switch-only stop is never `ok: true`** — 502, exit 2, unconfirmed until the server restarts. Contract untouched; new/changed `reason` strings: `kill switch raised, stop not confirmed: …`, `… kill switch could not be set: …` (under `TERMINATE FAILED`), pending reasons ending `the run kill switch is raised` / `could NOT be set (…)`, prefix `Stop requested; terminating workers — not confirmed yet.`; launch 409s `…to the cent (got …)` and `The ledger could not be updated (…)`. **Not re-reviewed.** |
| verifier 06 (L1–L8) + 07, on `c6244ec` (before round 6) | **07 FAIL (H5)**, **06 FAIL (L6; L9–L10 not checked)** — both for BE-1, which round 6 has since fixed. L1–L5, L7, L8 and H1–H4, H6 pass. 163 mutations: 126 red, 13 by hang, 24 survived. **Findings that round 6 was not asked to fix** (give them to the backend engineer): `orchestrator.py:325-326,432` says "terminated" before any cancel returns (check against the new invariant); flaky signal tests `test_server.py:545-548`, `:338-341` (loop 29/30) and three tests that fail when SIGINT is inherited as ignored (`test_server.py:496-524`); weak tests with surviving mutants R14, R15, S02, S04, S05, S06, S09 (`rehearse.py:87,90`, `service.py:86-91,203,254`); 409 without `status` (`app.py:148-152`); 501 instead of 405 (`app.py:161`); exit-status race and unguarded print (`server/__main__.py:54-58`); `budget_guard.py:115`; idle 507 s shutdown (`service.py:284-297`) |

**Design-system changes the frontend engineers must absorb (from the design-lead's report):**
- `ProvenanceBadge`: kind `live` renders "Recorded run" (replay pill) unless the caller passes the new `live` prop. **`features/live-gx/LiveView.tsx:169` must pass it**, or its badge reads "Recorded run" even when live.
- `FixtureCheck`: notes moved from `.lab-fixture__label` to `.lab-fixture__notes` after the outcome; long notes get `data-clamped` + a "Show full note" button; root gains `data-basis`; new `basis="arithmetic"` prop
  (use it for arithmetic-only checks on PRD-reported inputs: Spatial 1.27×, Budget 46,368 — DS-13 call sites are engineer B's); no unit after "—".
- `plotLayout`: overrides deep-merge; optional third argument `{narrow}`; at ≤ 640 px the legend sits below the plot.
- `.lab-panel__body` is a container-query container; `.lab-seg` wraps instead of scrolling. `plot.windowEdge` is now hex; new `plot.unsampledAlpha`, icon `equals`, export `provenanceStatus`.
- `npm run tokens` also rewrites `DESIGN.md` §12.

## 0. Resume log (newest first — if a session dies, the next agent continues from the top entry)

- **2026-11-20, session 2 (maintainer).** Pushed the hand-over branch, fast-forwarded `main`. Fixed the Windows checkout (LF line endings,
  WSL toolchain, cross-platform hooks, `scripts/dev.sh`, `setup-dev.sh`, `probe-copy.sh`; D-020/D-021). `verify.sh all` green in WSL.
  **Wave 1 finished** (9 agents; results in the table below, findings in §4a–4d and each `tasks/<NN>/VERIFY.md`).
  **Wave 2 in flight (fix round; every agent is re-dispatchable from §4a–4d):** frontend-engineer A (`shell/`, `lib/`, `features/live-gx/`: FE-1…8, FE-12,
  09 findings, DS-5, DS-10) · frontend-engineer B (`features/{transport,forecast,budget,spatial,geometry}`: 02/03/04 findings, FE-9, FE-11, feature-side DS items) ·
  design-lead (`design/**`: 08 findings F1–F13, DS-1, DS-7, DS-13, DS-14, DS-17, DS-18) · gates engineer (`scripts/**`: SC-1…SC-8) ·
  reviewer on the live-GX backend round 5 · verifiers on 06 backend outcomes and on 07.
  **After wave 2:** maintainer runs `verify.sh all`, commits, pushes; then delta re-verification of 02, 04, 08, 09, whole-task 06, re-review of the frontend and of `scripts/`.

  | Wave 1 | Result |
  |---|---|
  | backend-engineer §4.1 | done, `verify.sh main` exit 0, 127 tests. **R1 was not actually fixed** (a signal during a spawn RPC dropped the handle: exit in 0.02 s, call never cancelled) — now cooperative stop flags; also fixed: double signal on the server skipped `shutdown()`, SIGHUP killed both entrypoints, kill switch not raised for a client-side spawn error, `WORST_CASE_STOP_S` 255 → 497 s. 24 in-place mutations all went red |
  | verifier 01 geometry | still running at the time of writing |
  | verifier 02 transport | **FAIL — T9 only** (T1–T8, T10–T12 pass; 21/35 mutations red) |
  | verifier 03 forecast | **PASS** (weak tests on F4–F5; 12/18 mutations red) |
  | verifier 04 budget | **FAIL — B7** (fixture rows illegible at 1024–1920 px = DS-1) |
  | verifier 05 spatial | **PASS** |
  | verifier 08 design system | **FAIL — D2** (Plotly modebar focus ring 1.20:1 in dark); D1, D3, D4, D5 pass with test gaps |
  | verifier 09 app shell | **FAIL — A2, A4** |
  | reviewer frontend | CHANGES REQUESTED (§4a) |
  | reviewer 00 scaffold + `2b1607e` | CHANGES REQUESTED on both (§4c); SC-10, SC-12, SC-13 and the setup half of SC-11 already fixed by the maintainer |
  | design-lead review | FIX FIRST (§4b) |

## History — build state at the session-1 hand-over (sections 1–4 below are historical; everything in them is closed or listed in "Current state")

The PRD is built end to end *in code*: five replay features (geometry, transport, forecast, budget, spatial) produce
deterministic, schema-valid artifacts; a live-GX orchestrator + guarded HTTP API exist (never run against Modal); the
frontend has a design system, an app shell and all six views with a test per expected outcome. **`bash scripts/verify.sh all`
exits 0 (11/11 stages) at the last code commit.** What is *not* done: external verification and review of the whole frontend and
of the design system, two open money-safety items on the live backend, and nothing live has been rehearsed. No task is `DONE`.

## 2. Task table

States: TODO → IN-PROGRESS → VERIFYING → DONE. `DONE` requires `tasks/<NN>/VERIFY.md` ending in `Verdict: PASS` that covers the whole
task (enforced by `scripts/check_docs.py`) **and** a reviewer `APPROVE`.

| # | Task | State | Backend | Frontend | Evidence / gaps |
|---|---|---|---|---|---|
| 00 | scaffold, boundary, gates | VERIFYING | n/a | n/a | Verifier run 3 **PASS** (runs 1–2 FAIL, fixed). Fixes R1/R3/R4/R5 landed *after* run 3 (commit `86a5142`+) and were not re-verified. **Reviewer never ran.** Residuals R2/R6/R7 (obfuscation-only, accepted) listed in `tasks/00-scaffold/VERIFY.md` |
| 01 | geometry | IN-PROGRESS | **PASS + APPROVE** (float64 match to stella 2.9e-13; independent verifier agreed) | built (G7–G10 tests), **unverified, unreviewed** | acceptance-129 is BLOCKED by design (D-007) |
| 02 | transport | IN-PROGRESS | **PASS (round 2) + APPROVE** | built (T8–T12 tests), **unverified, unreviewed** | all 4 PRD archive means reproduce (D-013); no window permits a claim (D-017) |
| 03 | forecast | IN-PROGRESS | **PASS (round 2) + APPROVE** | built (F4–F5 tests), **unverified** | PRD MAE not reproduced (D-008/D-016) |
| 04 | budget | IN-PROGRESS | **PASS + APPROVE** | built (B6–B7 tests), **unverified** | range fixtures carry a midpoint (interface.md §10) |
| 05 | spatial | IN-PROGRESS | **PASS + APPROVE** | built (S5–S6 tests), **unverified** | prd-reported/blocked: no checkpoints in repo |
| 06 | live GX | IN-PROGRESS | built, 58+ tests; **reviewer round 4: CHANGES REQUESTED (1 blocker, 1 major)** | built (L9–L10 tests), **unverified** | see §4 — **UNREHEARSED, never run on Modal** |
| 07 | HTTP server | VERIFYING | verifier **PASS** (round 1, before fix rounds 2–4); re-verification was cut off | n/a | re-verify after §4 |
| 08 | design system | VERIFYING | n/a | built, 553 tests; **verifier run was cut off** | screenshots in the scratchpad were reviewed by the author only |
| 09 | app shell | IN-PROGRESS | n/a | built (A1–A5 tests), **unverified** | |

Frontend outcome → test coverage: every ID A1–A5, G7–G10, S5–S6, T8–T12, F4–F5, B6–B7, L9–L10 has a named test
(`renderer/src/**/*.test.tsx`). "Has a test" ≠ verified: no external verifier has attacked any of them yet.

## 3. What was verified and how (so you can trust or re-check it)

- Backend halves of 01–05 and 07 (round 1): independent verifier re-implemented the maths in its own code (VMEC evaluator with bisection, window means, MAE, budget in Decimal), ran mutation tests on copies, and wrote `tasks/<NN>/VERIFY.md` with real output.
- Statistical gate for transport: reviewer Monte-Carlo (AR(1) at N=68/277/1000/2000): claims open only at N_eff ≳ 20, false stationarity rejections 2–4 %, TOST false-disagree ≈ 4–6 %. Result: no archive window may claim saturated agreement (D-017) — this is correct, not a bug.
- Gates themselves are tested (`scripts/tests/test_gates.py`; the boundary self-test plants every known violation shape — counts are printed by the `scripts:tests` and `boundary:self-test` stages, not repeated here).

## 4. Open work, in priority order (the next agent starts here)

1. **Live GX backend — close two money-safety items, then re-review and re-verify (06, 07).** Reviewer round 4 findings, *code is in, tests and re-review are not*:
   - **R1 (blocker):** `rehearse.py` must never exit with a spawned GPU call un-cancelled. Code now maps SIGTERM→KeyboardInterrupt, ignores signals while terminating, waits `wait_terminated(WORST_CASE_STOP_S+10)` per phase, prints "NOT confirmed terminated — check Modal dashboard", exits 2. **Missing: a subprocess test running the rehearse entrypoint with a late-spawn stub for SIGINT and SIGTERM** (model it on `test_H1_shutdown_during_in_flight_launch` in `main/tests/test_server.py`).
   - **R2 (major):** `modal_app.py` now raises `RuntimeError` at deploy if `startup_timeout` isn't accepted. **Missing: an AST/behaviour test for that branch.**
   - Minors with code but no tests: run-level kill switch (`progress["<run_id>/abort"]`, worker checks at start and every loop; test with a stub Dict), orchestrator hard timeout on `time.monotonic` (test with a backwards wall-clock jump), docs for a hung spawn RPC (done in `service.py` docstring).
   - Then: reviewer re-review (`.claude/agents/reviewer.md`), verifier for 06 + 07 (`.claude/agents/verifier.md`). Rules for those agents: no `modal` install, no credentials, no network, state dir under the scratchpad.
2. **Verify and review the frontend.** One verifier per task (01 G7–G10, 02 T8–T12, 03 F4–F5, 04 B6–B7, 05 S5–S6, 06 L9–L10, 09 A1–A5, 08 D1–D5), each writing the *whole-task* VERIFY.md (backend + frontend; keep the history of earlier runs). Then a reviewer on `renderer/src/{shell,features}`. Things to attack: acceptance-129 rendered BLOCKED (not passed); `stationary:null` rendered "undecidable"; every transport row says claim "not allowed" with the N_eff explanation; LIVE only when `mode==="live"`; `TERMINATE FAILED/PENDING` shown as danger even when mode is live; forecast never says "forecast = previous observed"; stella vs GENE not shown as agreeing; budget range midpoint never shown as a PRD figure; mesh seam wrapped; Plotly/Three lazy-loaded.
3. **Design review with screenshots** (`.claude/agents/design-lead.md`): build, serve `renderer/dist`, Playwright at 1440×900 and 390×844, light + dark, all six routes + `#gallery`; frontend B was in the middle of a mobile-overflow check on `#/transport` when cut off; frontend A had screenshots in the scratchpad `frontA/`. No design review of the integrated app has happened.
4. **Reviewer for 00 scaffold** and a final check that `86a5142`+ fixes hold (`verify.sh boundary`, `docs`).
5. When a task has full-task `Verdict: PASS` **and** reviewer `APPROVE`: set its `## Status` to `DONE` in `tasks/<NN>/TASK.md` and update §2.

### 4a. Open review findings — frontend round 1 (reviewer, 2026-11-20: **CHANGES REQUESTED**; all confirmed with probes)

Fix owner: frontend-engineer. Each fix needs a test that fails without it. Not started until the wave-1 verifiers finish (they are testing this tree).

| # | Sev | Where | Defect → fix |
|---|---|---|---|
| FE-1 | **blocker** | `features/live-gx/model.ts:87-90`, `LiveView.tsx:173-184` | `statusTerminateFailure` only matches `startsWith('TERMINATE FAILED')`; backend also sends `TERMINATION PENDING — … GPUs may still be billing` (mode `fallback`/`live`) → no alert. Match both markers with `includes`, title the alert from the marker, test both in live and fallback |
| FE-2 | major | `shell/ModeIndicator.tsx:19-46` | no danger state in the global indicator: `live` + `TERMINATE FAILED` shows a plain LIVE pill; non-live + marker shows "Replay · $0". Add a danger pill + `role="alert"` in the shell whenever either marker is present |
| FE-3 | major | `live-gx/model.ts:92-93`, `LiveView.tsx:124,186-194` | `canTerminate` false whenever status isn't `ready`: after a 502 and one failed poll "Retry terminate" is disabled; live→unreachable silently reads "Replay · $0". Keep Terminate enabled from the last known non-idle snapshot / failed terminate; on ready→unreachable show "connection lost, session state unknown" |
| FE-4 | major | `lib/liveStatus.ts:43-59` | no timeout/abort/in-flight guard/ordering: a hung backend leaves LIVE on frozen data forever and stacks requests; a slow older answer overwrites a newer one. `AbortController` timeout < interval → `unreachable`; drop out-of-order responses |
| FE-5 | major | `shell/App.tsx:37-38`, `shell/liveFetch.ts:22-26`, `LiveView.tsx:105`, `TransportView.tsx:45`, `BudgetView.tsx:37` | four independent pollers, only the header backs off (60 s) → header says Replay while Advance shows idle and allows launch. One shared status store |
| FE-6 | major | `live-gx/model.ts:110-124`, `LiveView.tsx:343-349,377-383` | clock/overlap claims not evidence-based: frozen worker still reads "Clock advancing"; "executing concurrently" derived from `state` alone (counts `initializing`) and shown beside the same-device warning; empty `deviceId` before first poll → false "same device" warning. Timestamp readings per poll; claim overlap only for two `running` workers with distinct non-empty IDs. `LiveView.test.tsx:141-142` locks in the clock defect |
| FE-7 | major | `LiveView.tsx:123,127-141,236-238,317` | launch not guarded after POST or in the dialog: button re-enables on the stale `idle` snapshot (second POST possible; backend answers 409); dialog stays confirmable after `slotFits:false`. Apply the response `status` / refetch, stay disabled until mode changes, close the dialog when `!canLaunch` |
| FE-8 | minor | `LiveView.tsx:68,90` | raw `fetch` to `/api/live/{runs,launch,terminate}` outside `lib/liveStatus.ts`; saved run cast unvalidated → move to lib with shape checks |
| FE-9 | minor | `TransportView.tsx:281` | `href="PRD.md"` resolves to the app shell → render non-http sources as text |
| FE-10 | minor | `vite.config.ts:20-23` | `startsWith(ARTIFACTS)` admits sibling `artifacts-*`; `GET /artifacts/` pipes a directory (EISDIR) → `path.relative` check, `isFile()`, stream error handler |
| FE-11 | minor | `ForecastView.tsx:278`, `SpatialView.tsx:74,231-234`, `live-gx/model.ts:56-59`, `ModeIndicator.tsx:36`, `budget/model.ts:81-88` | hard-coded narrative the data cannot change (mismatch callout, PRD-reported pills and "4/4", "Worker failed" for a hard timeout, D-015 constants beside a live estimate) → derive from data |
| FE-12 | minor | `shell/App.tsx:42-44` | route change moves no focus and announces nothing |

Test gaps named by the reviewer: A2 (no danger/backoff case), A3 (transport/forecast/budget error branches), G7/G9 (adapters fully mocked), T9 (only one direction; assertions behind `if`), L9 (no TERMINATION PENDING / stalled clock / live→unreachable), L10 (no double-submit / stale dialog; `launching`/`terminated` missing).
Checked and fine: seam wrap, acceptance-129 source, `stationary:null` → "Undecidable", data-driven claim text, no range midpoints, no double conversion, forecast wording, Plotly/Three cleanup, no `dangerouslySetInnerHTML`, `savedRunId` validated.

### 4b. Open design findings — first design review of the integrated app (design-lead, 2026-11-20: **FIX FIRST**)

56 screenshots (7 pages × 1440/390 × light/dark, headless Edge with device emulation; WebGL rendered in software). Fix owner: design-lead for
`renderer/src/design/**` and `shell/*.css`, frontend-engineer for feature views. Fixes marked *(tested)* were tried by CSS injection.

| # | Sev | Page / viewport | Defect → fix |
|---|---|---|---|
| DS-1 | major | Budget 1440 (also Spatial "Speedup") | `FixtureCheck` and `.bg-range` collapse inside 453 px cards (labels one word per line, overprint, 33 px h-scroll, page 5,516 px tall) → `design/components/components.css` + `features/budget/budget.css`: `.lab-panel__body{container-type:inline-size}` and turn the `@media (max-width:640px/560px)` blocks into `@container` *(tested: 3,090 px, no overflow)* |
| DS-2 | major | Transport 390 | page scrolls sideways (scrollWidth 661): `.lab-visually-hidden` spans escape `.tr-table-wrap` → `transport.css`: `.tr-table-wrap{position:relative}` *(tested)*; same for `.fc-table-wrap` |
| DS-3 | major | Transport both | no verdict above the fold ("claim not allowed" at y≈1060, 5.79 vs 2.55/2.68 at y≈1930) → `TransportView.tsx`: open with a Stat strip (stella 2.242, GENE 2.474, Δ, 5.79 PRD-reported beside 2.55/2.68 with Δ, blocked pill "Saturated claim: not allowed"); move `.tr-grid` above Window statistics |
| DS-4 | major | Forecast both | first viewport is a table of dashes; MAE mismatch at y≥973 → `ForecastView.tsx`: render "Final scores" first |
| DS-5 | major | Shell nav 390 | active tab off-screen on Forecast/Spatial/Budget, no scroll cue → `shell/App.tsx`: `scrollIntoView({inline:'center',block:'nearest'})` on `[aria-current=page]` on route change; `shell.css`: edge-fade mask on `.shell-nav` |
| DS-6 | major | Transport table 390 | 788 px table in a 322 px well hides Stationarity and claim columns → `transport.css` ≤640 px: `thead{display:none}`, each `tr` a two-column grid, claim cell first, `td::before{content:attr(data-label)}` |
| DS-7 | major | Fixture rows 390 (Forecast, Transport) | ~30 lines of note precede the numbers, duplicated in both mismatch rows → `components.css` narrow layout `.lab-fixture__label{order:2}`; `FixtureCheck.tsx`: note inside `<details>` |
| DS-8 | major | Locate both | acceptance-129 BLOCKED sits at y≈1331/2729; above the fold only an unlabelled "Blocked" pill → `GeometryView.tsx:62`: `<StatusPill status="blocked">129-sample acceptance blocked</StatusPill>` plus a `passed` pill "ρ 0.7 check verified" |
| DS-9 | minor | Transport chart 390 | window labels "200–300"/"300–400" overprint → `transport/model.ts:256`: alternate `label.textposition` top left / bottom left |
| DS-10 | minor | Header | 212 px at 1440, 266 px at 390 (32 % of viewport) → `shell.css`: `max-width:none` on `.shell-header__question`, `__sub`, `.shell-mode__detail`; ≤760 px hide `.shell-mode__detail` |
| DS-11 | minor | Transport chart | the 8.2 transient sets the y-range, the 0.23 stella–GENE gap is ~6 px → `model.ts:289`: `range:[0,4.5]` + annotation "transient peak 8.2 clipped; double-click to autoscale" |
| DS-12 | minor | Discrepancy panel | 5.79 / 2.55 / 2.68 wrap 2+1, deltas are prose → `transport.css`: `.tr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}`, each Δ under its archive Stat |
| DS-13 | minor | Honest states | arithmetic-only checks on PRD-reported inputs (Spatial 1.27, Budget 46,368) get the same green "✓ Match" as data-backed ones → `FixtureCheck.tsx`: `basis="arithmetic"` prop → "Arithmetic consistent", dashed neutral edge |
| DS-14 | minor | All charts | axis titles 14 px with no standoff: `plotLayout` in `design/plotTheme.ts` shallow-merges `xaxis`/`yaxis`, dropping `title.font` and `standoff` → merge `title` one level deeper |
| DS-15 | minor | Cross-section inset | SVG text scales with width (14 px at 1440, 11 px at 390) → `geometry.css`: `.geo-inset__svg{max-width:320px}` |
| DS-16 | minor | Transport pills | `.tr-claim` is a hand-rolled pill, same reason in six rows; two "Archive ✓ Verified ›" badges unlabelled → use `StatusPill`, state the reason once in the callout, prefix each badge with its series name |
| DS-17 | minor | Typography | captions/callouts/fixture notes >200 chars per line at 1440; raw `N_eff`, `Q_gB,i`, `B_ref` in visible text → `max-width:100ch` on `.tr-figure__summary`, `.lab-callout__body`, `.lab-fixture__note`, `.lab-panel__footer`; route strings through `Unit` |
| DS-18 | minor | Accessibility | `<summary>` targets 16 px tall; SegmentedControl focus ring clipped by `.lab-seg{overflow-x:auto}` → `summary{min-height:24px;display:inline-flex;align-items:center}`; `.lab-seg{overflow:visible}` + `outline-offset:2px` *(tested)* |
| DS-19 | polish | Budget | fourth card orphaned (`minmax(min(100%,560px),1fr)` in `.bg-grid`); money columns left-aligned (`text-align:right` in `.bg-compare__row`) |
| DS-20 | polish | Spatial | ranks use `--lab-series-stella/gene` (`spatial.css:6–7`) and read as stella/GENE → neutral rank tokens |
| DS-21 | polish | Advance / Gallery | replay banner has no icon; "Replay · $0" twice in one panel; "latest Q" has no unit; Gallery switch says "System" where the app says "Auto" |

Do not regress: the state language (dashed = not backed by data, LIVE is the only solid pill, "Replay · $0" global and per panel); the dark theme
(charts, 3D scene, tints, focus rings follow tokens); blocked/mismatch callouts that name the missing input and the unblock step.

### 4c. Open review findings — 00 scaffold + commit `2b1607e` (reviewer, 2026-11-20: **CHANGES REQUESTED** on both; every item reproduced in a probe copy)

Fix owner: maintainer (`scripts/` is orchestrator-owned). Holding and fine: R1 literal spellings, R3 non-test files, R4, R5; `verify.sh all` = 11 stages; `ci.yml`; `.gitattributes`.

| # | Sev | Where | Defect → fix |
|---|---|---|---|
| SC-1 | major | `scripts/hooks/stop_verify.sh:33-42` | Stop gate switches itself off when git fails (HEAD `none`, tree "clean"): after one green run a failing verify exits 0 forever → on git failure skip the shortcut and never write `last_green_head` |
| SC-2 | major | `scripts/check_boundaries.py:94-109` | deny-list beaten by a wildcard: `import.meta.glob('/../*/pyproject.toml',{query:'?raw',eager:true})` in `renderer/src` passes scan, hook, tsc and `vite build`, and backend text lands in the bundle → strict allow-list for any `/`-rooted or cwd path leaving `renderer/` |
| SC-3 | major | `check_boundaries.py:43-44,98,157` | running the other side is invisible: `"prebuild": "cd ../main && python3 -m labyrinth_main.build_artifacts"` in a renderer `package.json`; `subprocess.run("npm --prefix ../renderer run build", shell=True)` / `os.system("cd ../renderer && …")` in main → match path tokens inside strings, flag `labyrinth_main.`, end `RENDERER_PATH` on a word boundary |
| SC-4 | major | `check_boundaries.py:37-39,64-69,177` | unscanned files: `SKIP_DIRS` applies at any depth (`renderer/src/features/coverage/leak.ts`, `…/dist/leak.ts`, `main/labyrinth_main/dist/p.py`); `readFileSync('../main/…')` in `renderer/src/test/setup.ts` or `renderer/tools/gen.mjs`; `.sh`/`.py` under renderer and `.js`/`.sh` under main → skip only top-level build dirs, scan every text file, cwd-resolve node-side files |
| SC-5 | major | `scripts/check_docs.py:45-49` | DONE without a genuine final PASS: after an older `Verdict: PASS`, a final `Verdict: FAILED`, `**Verdict: FAIL**`, `Verdict: PARTIAL` or `- Verdict: FAIL` passes; verdicts that predate later fix rounds pass; "Frontend not verified" dodges the phrase list → any `Verdict` line that is not exactly PASS fails; record the verified commit and fail when the task's files changed since |
| SC-6 | major | `scripts/tests/test_gates.py` | 12 of 12 mutations survive (e.g. `FAILED=1` deleted from `verify.sh`, final `exit 2`→`1`, `boundary:scan` / `artifacts:fresh` stage deleted, sha256 comparison removed, settings.json Stop path misspelt, `PowerShell` matcher removed) → test a failing stage (`PYTHON=false verify.sh docs` → 2), the stage list, `validate_artifacts.py`, the last-green shortcut, and execute the settings.json commands |
| SC-7 | minor | `validate_artifacts.py:43,56`, `check_docs.py`, `verify.sh:21` | exit codes other than 2: truncated manifest/artifact → 1; non-UTF-8 VERIFY.md → 1; `check_docs.py --bogus` → 0; `PYTHON=true verify.sh boundary` with a planted violation → 0 |
| SC-8 | minor | `validate_artifacts.py:68-69` | `artifacts/sub/handmade.json` and `artifacts/helper.ts` pass schema and fresh, and `copyArtifacts` ships them → compare recursive file sets; `.json` only |
| SC-9 | minor | `.github/workflows/claude-review.yml:9` | `secrets` in a job-level `if` is not allowed by GitHub; under D-021 (no PRs) it never triggers — "every change reviewed" has no mechanical gate |
| SC-10 | major | `scripts/probe-copy.sh:19-22` | `rm -rf "$DEST"` has no containment check: `LABYRINTH_PROBE_DIR=<repo parent> probe-copy.sh <repo dir>` wipes the repo; `npm ci` inside a copy empties the shared `node_modules` through the symlink → refuse a DEST overlapping ROOT, delete only marker-stamped dirs, link packages individually |
| SC-11 | minor | `.claude/settings.json:9,20` | both hooks need a native Windows `python3`; without it the Stop command exits 1 (non-blocking) and setup never checks. The native PostToolUse hook misses WSL-absolute shapes (`/mnt/…/main/…`, `/@fs`, `file://`) that the WSL gate catches |
| SC-12 | minor | `scripts/hooks/stop_launcher.py:33-43` | release only on `OSError`; a broken WSL returns 4294967295 → 2 forever |
| SC-13 | minor | `scripts/setup-dev.sh:24-26,42-49` | uv is an unpinned, unchecked `curl \| sh` and wrote `~/.config/uv/uv-receipt.json` outside the tools dir; Node checksum comes from the tarball's own origin and `latest-v22.x` floats; an interrupted extract leaves `bin/node` so re-runs skip Node → pinned versions + pinned hashes, extract then `mv` |
| SC-14 | minor | docs | stale counts: §3 "11 tests" (now 19), `tasks/00-scaffold/TASK.md` "6 planted violations" (37) |

### 4d. Open verifier findings — wave 1 (details, real output and mutation lists are in each `tasks/<NN>/VERIFY.md`)

| Task | Sev | Where | Defect → fix |
|---|---|---|---|
| 02 | **blocker** | `features/transport/model.ts:106` | four `stationary:null` rows render "Undecidable (test indicates stationary; indicative only)" (against interface.md §2 item 4) → plain "Undecidable"; assert exact cell text |
| 02 | major | `TransportView.test.tsx:98,127,135,165-173`, `TransportView.tsx:107-116` | claim verdict only ever seen as "not allowed" (add synthetic allowed/true/false rows); not-live case is `idle` only (parametrise all modes + unreachable); "PRD-reported" accepted anywhere in the card (scope to the 5.79 group); "not shown to agree" callout untested |
| 02 | minor | `TransportView.test.tsx:66-70,136,159-161`, `model.ts:25-29,176-185`, `PlotlyChart.tsx:17`, `TransportView.tsx:145-146`, `ProvenanceBadge.tsx:74` | plotted Q unasserted; "±0.00" passes; triangular segment on the bean plot passes; bands hard-coded; Δ sign and mixed windows unstated; no gate protects lazy loading; ≈/— key vanishes once a claim is allowed; latent "Live" pill from artifact provenance |
| 03 | major | `ForecastView.test.tsx:30-63` | no-peeking asserted only for the current row → assert every row in every phase or unit-test `visibility()` (mutations FM2/FM2b at `model.ts:65` and FM15 at `ForecastView.tsx:102` survive) |
| 03 | minor | `ForecastView.tsx:112,116,256` | crashes on `steps: []` (schema allows it) → empty state; "Failed" badge and "can differ" wording unpinned |
| 04 | **blocker** | `budget.css:6,109,130`, `design/components/components.css:221,275` | = DS-1 (label column 0 px inside cards at 1024–1920 px) |
| 04 | major | `BudgetView.test.tsx` (e.g. `:88`) | only the committed artifact is exercised → test with a modified artifact (outside range, `matches:false`/`null`) + header and badge assertions (BM7: PRD/Guard headers swapped survives) |
| 04 | minor | `BudgetView.tsx:199-203,267-269`, `budget/model.ts:81-88` | "Both plans stay inside" is fixed text; $18.17 under "Claimed (PRD)" (`claimedLabel`); midpoint rendered if the range text disappears (`claimedRange` contract field, interface.md §10); guard plan duplicated from D-015 |
| 05 | minor | `spatial/SpatialView.test.tsx:64-93`, `SpatialView.tsx:74,231` | test ignores honesty wording and a 3-of-4 tally; pills hard-coded (= FE-11) |
| 08 | **blocker** | `design/plotTheme.ts:164`, `tokens.ts:406` | Plotly modebar focus ring stays `1px #000`, 1.20:1 in dark, on every chart → themed `.modebar-btn:focus-visible` rule + test |
| 08 | major | `components/components.test.tsx:94`, `noHardcodedColors.test.ts:19,22` | "not colour alone" test passes when `failed` renders "✓ Verified" (assert unique label + icon per kind); colour scan covers only `src/design` and no named colours (walk `renderer/src`) |
| 08 | minor | `designDoc.test.ts:39`, `tokens.ts:152,181,222,254`, `components.css:221-222,291,315`, `plotTheme.ts:143,271`, `Gallery.tsx:139`, `gallery.css:42-47`, `DESIGN.md:151,237`, `vite.config.ts:55` | doc test checks 7 of 17 tokens one way; dark LIVE fill 2.70–2.90:1 on hover/raised, window edge 1.90/2.68, dashed borders 1.86:1; segment focus ring clipped (= DS-18); FixtureCheck columns/baselines misaligned; "unsampled" label clipped, modebar over legend at 390; gallery-only layout; doc inaccuracies; untested ArrowUp/Down, outside-click, tabular uncertainty; vitest worker flake |
| 09 | **blocker** | `shell/ModeIndicator.tsx:20-22`, `live-gx/model.ts:87-90` | = FE-1/FE-2 → shared `terminationProblem()` in `lib/liveStatus.ts`, failed pill + `role="alert"` on every route |
| 09 | major | `lib/liveStatus.ts:37,39,50`, `ModeIndicator.tsx:37,39`, `main.tsx:10`, `shell/ProvenanceLegend.tsx:4-7`, `App.test.tsx:136` | body `{"schemaVersion":1,"mode":"fallback"}` blanks the whole page (validate the full payload; error boundary around the header); legend lacks `not-applicable` although `#/budget` draws it (derive the test from the contract enums); sticky LIVE after a failed poll and non-2xx accepted both stay green; "Playing saved run" with `savedRunId: null` |
| 09 | minor | `liveStatus.ts:47-51`, `App.tsx:82`, `routes.ts:20`, `shell/liveFetch.ts:29-30`, `main.tsx:8` | late answer re-shows LIVE for one poll; boundary and `key={route}` untested; `#/advance` names `/api/live/status` for a bad transport artifact; backoff reset by a 200-HTML answer, no test; gallery stays on screen after Back |

### 4e. Open review findings — live-GX backend round 5 (reviewer on `2b1607e..c6244ec`, 2026-11-20: **CHANGES REQUESTED**)

R1 and R2 confirmed fixed and guarded (20 targeted mutants killed, signal tests 10/10 over 10 loops, budget guard / server / test hooks checked with no finding).
Fix owner: backend-engineer (round 6). Then reviewer round 6 and a delta verifier run for 06 (L1–L8) and 07.

| # | Sev | Where | Defect → fix |
|---|---|---|---|
| BE-1 | **major** | `live_gx/modal_backend.py:186-191`, `:256-263` | a spawn that outlives the client bound and then errors client-side is settled as confirmed ("nothing was started") even when the kill-switch put failed; `terminate()` drops `abort_error` when raising `TerminationPending` → CLI prints "workers terminated", `/api/live/terminate` answers 200, server exits 0, nothing cancelled, no switch raised. Keep the abort result on the handle, settle `(False, …)` when it failed so the next terminate retries the put; add the failed-put case beside `test_L6_late_spawn_that_errors_settles_as_nothing_started` (`test_live_gx.py:786`, which never asserts the switch) |
| BE-2 | minor | `live_gx/service.py:53-54`, `orchestrator.py:337,425` | 497 s is not an upper bound: a poll failure in the stop round runs the terminate round twice (910 s on a virtual clock) → skip the `finally` round when `_fallback` already ran one, or count two; test with a virtual clock (the current test re-derives the formula) |
| BE-3 | minor | `live_gx/rehearse.py:156`, `service.py:285,297` | when a cancel fails hard with nothing pending both exit paths sleep the whole confirmation wait (507 s) without retrying, print nothing until the end, and `/api/live/status` + `/api/health` time out meanwhile (UI falls to "REPLAY $0" while GPUs may bill) → print the warning before waiting; wait only while something is pending, or retry during the wait; keep status answering |
| BE-4 | minor | `live_gx/modal_backend.py:265-268` | kill-switch-only stop is reported as "terminated" unqualified (no cancel exists; the worker stops only if it reads the switch; `modal_app.py:94-99` treats a failed read as not aborted) → word it "kill switch raised, stop not confirmed" in `/terminate` and the exit line |
| BE-5 | minor | `live_gx/service.py:164,253-264` | two launch refusals crash the handler instead of answering 409: a ledger write `OSError`, and a 400-digit integer `confirmCostUsd` (`OverflowError`) → catch, return 409 |
| BE-6 | minor | `live_gx/service.py:166` | "exact-cent" confirmation accepts ±0.5 cent (2.6549 → 202 for $2.65) → require equality at two decimals |
| BE-7 | major (test) | `main/tests/test_geometry.py:271-294` | from the 01 verifier: G5 test is loose (mutations B13–B16 survive: duplicated seams, mesh at s 0.5, boundary at s 0.9) → compare all vertices and boundaries with an independent evaluation, assert no seam |

Cannot be verified without a real Modal (unchanged, needs the rehearsal): `inspect.signature(App.function)` exposing `startup_timeout` on modal 1.6.4; modal not touching signal handlers;
`cancel(terminate_containers=True)` ⇒ billing stopped; which client-side spawn errors prove nothing started; Dict put visible within `POLL_S`; `startup_timeout`/`timeout` semantics with `retries=0`.
Stale docs to fix after round 6 (maintainer): interface.md §3/§5 and architecture.md "Live GX" — kill-switch-only path vs "never reported confirmed until a cancel succeeded"; `LaunchInFlight` also raised for client-side failure;
SIGHUP + cooperative stop; `modal_app` executed by one subprocess test against a stub; abort key raised first on every terminate; `request_stop`/`stop_and_terminate`/`StopRequest`, test hooks, `POLL_INTERVAL_S`, 497 s;
run-id pattern `^(rehearsal|live)-[0-9a-f]{12}$`; "409 for any refusal".

## 5. Decisions waiting on the product owner

- **D-016 (forecast definition).** The PRD averages two ways: a sample-and-hold mean reproduces the PRD forecast scores (0.0444/0.0423) but breaks the 2.55 archive fixture; the edge-interpolated mean reproduces all four archive means but not the forecast scores. We kept one definition (D-013) and show the mismatch. If the forecast scores are the acceptance criterion, switch the forecast feature only.
- **D-017 consequence.** With archive-length windows the app never allows a "saturated agreement" claim. A live run needs ~3–5× the archive's τ-normalised window before any claim is possible.
- **D-015 guard allowances** (5 min setup, 5 min idle, $0.10 storage/egress) are assumptions; planned spend is $26.21, not the PRD's $21.83 (GPU time only). Replace with measured values after the first rehearsal.

## 6. Blockers needing a human

| Blocker | Impact | Action |
|---|---|---|
| ~~GitHub push → 403~~ **resolved 2026-11-20** | — | The owner signed in through Git Credential Manager; the maintainer pushes to `main` with the git bundled in GitHub Desktop (`%LOCALAPPDATA%\GitHubDesktop\app-*\resources\app\git\cmd\git.exe`; `git` is not on the Windows PATH) |
| 129 saved stella samples at ρ 0.8 | PRD acceptance for "Locate the tubes" stays BLOCKED (D-007) | provide the stella `.geometry`/`.out.nc` holding them; add to `data/raw/`, pin sha256, turn the blocked check into a real comparison, tighten the schema |
| Modal credentials + GX rehearsal | live mode stays `unavailable`; fallback plays archive | follow "Live rehearsal runbook" below |
| Dommaschk GENE-X checkpoints | spatial replay stays prd-reported/blocked | provide the checkpoints |
| `ANTHROPIC_API_KEY` repo secret | `.github/workflows/claude-review.yml` is skipped; PRs are not auto-reviewed in CI | add the secret |

### Live rehearsal runbook (human; nothing here has ever been run)
1. `pip install modal==1.6.4 && modal token new`. 2. Check billed + pending on Modal's usage page, write `~/.labyrinth/ledger.json` `{"billedUsd":X,"pendingUsd":Y,"reconciled":true}`.
3. `cd main && LABYRINTH_GX_REF=<GX commit sha> modal deploy -m labyrinth_main.features.live_gx.modal_app` — **fails loudly if `startup_timeout` isn't supported; the GX image build is unrehearsed and may need fixes.**
4. `python3 -m labyrinth_main.features.live_gx.rehearse` prints the estimate (**$7.73**, hard timeout 4500 s) and launches nothing. 5. `… rehearse --confirm-cost-usd 7.73` runs init then checkpoint-continuation.
6. Reconcile the ledger again; `python3 -m labyrinth_main.server` should report `idle`; a slot is `POST /api/live/launch {"confirmCostUsd": 2.65}`. Planned total 8.10 + 2×7.73 + 2.65 = **$26.21** of the $40 ceiling. **Do this only after §4.1 is closed.**
Unverified against an installed modal 1.6.4: `cancel(terminate_containers=True)`, `startup_timeout`, `(request, limit)` tuples, `scaledown_window`, `Image.env`, `modal.is_local()`, GX TOML parameter names and build commands.

## 7. How to resume

```
# from the repo root, in Git Bash
pip install -r main/requirements.txt && npm --prefix renderer ci
PYTHONUTF8=1 bash scripts/verify.sh
```
- **Parallel agents share one working tree.** Engineers own disjoint folders; verifiers/reviewers never mutate the tree — they
  mutate a copy from `scripts/probe-copy.sh <name>`. Only the maintainer runs `verify.sh all` as the final word, commits and pushes.
- **Agents** (`.claude/agents/`): `backend-engineer` (main/), `frontend-engineer` (renderer/), `design-lead` (design system + screenshot review), `verifier` (adversarial, writes VERIFY.md, never fixes), `reviewer` (read-only diff review). The loop that worked: engineer → `verify.sh <scope>` until exit 0 → verifier → reviewer → fix round → re-verify.
- **Always give a verifier an isolated probe plan** (own code, mutation tests on copies, real output) — every FAIL so far was found that way (13 boundary bypasses, a spoofable DONE gate, a wrong "PRD error", a 40 % stderr bias, an orphaned-GPU path).
- **Usage limits:** two limit hits killed all background agents mid-run. Agents' transcripts do not survive a *new* session — re-dispatch from §4 briefs, not from memory.
- **Stop-hook friction:** the Stop hook runs `verify.sh all` on the *shared working tree*, so parallel agents' half-finished files block the orchestrator (decision D-014 below: "wave mode" was proposed and **not adopted**). Either run agents sequentially/in git worktrees, or wait for their loops to go green.
- Never commit generated artifacts without rebuilding (`artifacts:fresh`), never edit `contracts/` without a decision entry (interface.md §9).

## 8. Interruption log

- 2026-11-20 ×2: account usage limit (HTTP 429) killed all background agents mid-run; all were resumed once, then the third interruption ended the session's build stage.
- Final in-flight work at hand-over: frontend A (shell/geometry/spatial) and B (transport/forecast/budget/live) had reached the screenshot-review stage; live backend fix round 4 (code landed, tests pending); design verifier (08) just started; no reviewer assigned to 00/08/frontend.

## 9. Commit map (local; oldest first, after the scaffold)

`80888d4` verified data backends · `b0d02a2` live GX + server (**UNVERIFIED**) · `27f77ea` design system (verification pending) ·
`407827f` frontend WIP (**UNVERIFIED**) · then this docs commit. Earlier commits: scaffold, gate hardening (3 rounds), decisions D-013…D-018, contracts incl. `live-run`.
