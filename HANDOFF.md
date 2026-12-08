# Handoff — W7-X heat model (2026-12-08)

> **Superseded at the top by version 14 (D-056, 2026-12-08 night):** the owner's goal is now to show a divertor
> overheating and a magnetic field change preventing it, at W7-X scale. v14 models W7-X's predicted toroidal-current
> drift of the strike line onto the 2 MW/m² edge tile and the control coils moving it back. See the top entry of
> `status.md`, decision.md D-056 and MODEL.md "Version 14". A reactor-scale attempt (v13) is parked, unreviewed and
> unpushed, on the local branch `v13-reactor-scale`. The v12 notes below are kept as history.

Branch: `control-loop-hysteresis` (pushed, head `9572562`). Not merged into `main`.
Read `status.md`, `decision.md` (D-053) and `tasks/10-heat-field/MODEL.md` (Version 12) for full detail.

## 1. The goal

Make the Labyrinth W7-X heat model physical ("continue to change until everything is physical"):
every parameter sourced from W7-X literature, nothing tuned to fit a fixture, mismatches with the
real machine shown honestly. The owner's latest decision (2026-12-01) was **"Use W7-X's real area"**
for the divertor wetted area, accepting that tiles stay far below the limit at normal power and that the
simple model detaches where W7-X stays attached.

Standing rules for this work:
- commit and push only to `control-loop-hysteresis`, never `main`;
- a reviewer agent must approve and verifiers must write `Verdict: PASS` before a push;
- `scripts/check_docs.py` must pass;
- LF line endings.

## 2. Current state

**Model version 12 is done: reviewed, verified and pushed.**
- Code review and design review: APPROVED after one round of fixes.
- Verifiers: tasks 01 (Run 9), 08 (Run 7) and 10 (Run 11) all `Verdict: PASS` at `881d2e1`, recorded in `9572562`.
- Checks ran natively on Windows (`PYTHONUTF8=1`). WSL has no Linux installed here, so `verify.sh` was not run.

**Behaviour at the v12 operating point (Pheat 7.5 MW):**

| Case | Peak tile temperatures (°C), divertors 1–4 |
|---|---|
| Coils off, full correction, 3 s | 205.6 / 161.1 / 158.6 / 204.0 |
| Every coil on | 201.2 / 159.2 / 156.7 / 199.7 |
| Seeded at f = 0.6 | 100.3 / 83.2 / 82.2 / 99.7 |
| Uncorrected error field | 245.1 / 193.8 / 222.6 / 77.0 |

- **Tile limit:** 1200 °C. The control loop stays idle; it is a safety net.
- **Heating power that brings the hottest tile to the limit (10 s):** about 18.3 MW fully corrected, about 16.2 MW uncorrected.
- **W7-X's heating capability:** about 16 MW (8.5 ECRH + 7 NBI + >0.8 ICRH). This is a sum of the separate systems, not a published total, and is labelled as such.
- **Detachment:** every divertor is detached at every seeding level (T_t held at T* ≈ 4.29 eV). They attach only above about 15.7 MW fully corrected, or about 29.6 MW uncorrected.
- **Detachment comparisons:** the four v11 comparisons now show `notComputable`, because the model has no attached state to compare against.
- **New comparison `anchor-attached`:** W7-X discharge #20180814.024 was attached; the model is detached there. It is displayed as a Mismatch, with cross-field transport in the islands (Feng 2021) given as the likely cause.

**Open question to the owner (asked, not answered):** in the 3D view, the tiles look cold when the reactor
starts. The physics is right (about 200 °C). The colour ramp in
`renderer/src/features/geometry/divertorTargets.ts:88-91` maps cold→1200 °C and squares the fraction,
so 200 °C shows as about 2% colour, and the rim glow (`:81`) only starts above 0.85 × limit. The proposed fix
is to rescale the tile colours, e.g. linear to the current peak, with a legend in °C. That is display only; the physics stays the same.

## 3. Files involved

**Backend (`main/`):**
- `main/labyrinth_main/features/heatfield/model.py`: parameters with their sources, regime check, power envelope (`power_at_limit`, `attached_above`), the "state" comparison, `no_attached_reference`, `derive_width_ref`, `derive_wetted_area`, and the guards.
- `main/labyrinth_main/features/heatfield/artifact.py`: `MODEL_VERSION = 12`, fixture status and reason, provenance, limitations text.
- `main/tests/test_heatfield.py`: 48 tests, including H20.

**Contract and artifacts:**
- `contracts/heatfield.schema.json`: fixture `status`/`reason`, nullable `computed`/`matches`, the `state` comparison.
- `artifacts/heatfield.json` (sha `1b8b24b1…3c03`) and `artifacts/manifest.json`.

**Renderer, design system (`renderer/src/design/`):**
- `FixtureCheck.tsx`
- `Icon.tsx` (the `ringDash` icon)
- `components.css`
- `types.ts`
- `Gallery.tsx`
- `DESIGN.md`
- `components.test.tsx`

**Renderer, heat field (`renderer/src/features/heatfield/`):**
- `types.ts`
- `model.ts` (`detachedPlateFraction`, `totalRadiatedFraction`)
- `ControlLoop.tsx` and its tests

**Renderer, geometry (`renderer/src/features/geometry/`):**
- `PowerFlow.tsx`
- `PlasmaExplorer.tsx`
- `heatedEdge.ts` (`SCENARIO_PEAKS_C`, `OVERLOAD_PHEAT_MW`, `HEATING_CAPABILITY_MW`)
- `StrikeMonitor`
- `ParticleReadout`
- `divertorTargets.ts` (the tile colour ramp; see the open question in section 2)

**Docs:**
- `decision.md` (D-053)
- `tasks/10-heat-field/MODEL.md` (Version 12)
- `tasks/10-heat-field/TASK.md` (H20 added; H4, H5, H17 and H19 amended)
- `status.md` (entry for 2026-12-08)
- `tasks/01-*/VERIFY.md`, `tasks/08-*/VERIFY.md`, `tasks/10-heat-field/VERIFY.md`

## 4. What changed (v11 → v12, commits `881d2e1`, `9572562`)

**Parameters:**

| Parameter | v11 | v12 | Source |
|---|---|---|---|
| `wettedArea` | 0.1 | 0.4865109 m² per divertor | Machine-wide A_wet = 1.5 m² (Jakubowski et al., NF 61 (2021) 106003) |
| `kRef` | 350 | 300 W/m/K at 20 °C | NB31 CFC (Hildebrandt et al., EPS 2005) |
| `widthRefTu` | 0.2160215 keV | 0.1374099 keV | Re-derived by its existing definition, not tuned |
| `Tcore0` | 3.381538 keV | 3.538761 keV | Re-derived by its existing definition, not tuned |

- Retired `TUNED`, `TUNING_RANGES` and `MODEL_MD_START`. The wetted area is now sourced, not tuned.

**Regime check, redefined:**
- with the coils off, every peak is below the limit;
- every coil on lowers every peak;
- seeding at fRadMax keeps every peak below the limit.

**New reported values:** `powerAtLimit`, `attachedAbove`, `heatingCapabilityMW`.

**Fixtures:**
- The four v11 detachment fixtures now show `notComputable`, with a stated reason.
- New fixture `anchor-attached` (comparison `"state"`).

**Other changes:**
- "Outside the attached model" now means only an attached divertor below `tTargetMin`.
- UI: text for the scenario, the seeding story, and model f vs bolometric f_rad; new fixture states in `FixtureCheck`.
- All goldens regenerated (relative tolerance 2e-6).

## 5. What failed, and why

- **`verify.sh` could not run.** WSL has no Linux distribution installed on this machine, so the native Windows checks were used instead.
- **`detachment_scan()` crashed** on `min()` of an empty list once nothing was attached. Fixed: the onset is now null.
- **The release-and-re-raise cycle no longer happens** (recorded as a known gap, not fixed). Even at 2.6–3× the heating power, the tile passes the loop's 1000 °C release temperature within the 3 s look-ahead, so seeding is never released. Fixing it would mean retuning the loop. The gap is written down in the `loopHeadless` test header and in TASK.md.
- **The model detaches where W7-X stays attached** (the `anchor-attached` mismatch). The one-dimensional two-point closure leaves out cross-field transport and the long connection length in the islands. No momentum-loss factor was added, because its strength could only be fitted to that same discharge, which would fit a fixture.
- **An unsourced "20–40 eV" target temperature** was a guess. It was removed everywhere, and a test now checks that it does not come back.
- **I said something wrong to the owner:** that the loop works with the error field uncorrected. In fact, uncorrected only reaches about 247 °C at 10 s. Corrected in chat.
- **The old scratchpad (venv, probes) was lost.** The global Python (numpy 2.3.4) was used instead.
- **Tiles look unheated in the 3D view.** This is display only: the colour scale is relative to 1200 °C and squared. See section 2.

## 6. Next step

1. **Tile colours: done (2026-12-08, later).** `divertorTargets.ts` now uses an absolute °C ramp, `tileWarmth`
   (square-root low end, warning colour unchanged near the limit), with tests. See status.md. A ramp relative to
   the current peak was rejected, because it would paint a cool tile in the warning colour.
2. **Owner decisions still open:**
   - what the fRadMax = 0.6 seeding ceiling should be, now that it no longer marks a validity limit;
   - whether to add an island transport or momentum-loss closure (its strength could only be fitted to the anchor discharge).
3. **Later, owner's call:** open a PR from `control-loop-hysteresis` into `main`, and run `verify.sh` once WSL is available.
