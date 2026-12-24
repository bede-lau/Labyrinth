# 09 · App shell

## Owner
frontend-engineer (`renderer/src/shell/`, `renderer/src/lib/`)

## Expected outcome
- A1. (Amended D-048, D-049, D-050, D-062: the owner's redesign reduced the navigation; D-049 re-mounted three views and D-050, the owner's decision of 2026-11-30, removed Validation, Budget and Heat & field; D-062 added the Demo and D-065 merged it into the W7-X Model.) Navigation across the four views (W7-X Model, first and default, Advance plasma, Forecast replay, Spatial parallelism), keyboard accessible, URL hash reflects the view; a view whose data is not a replay names its source under its label (W7-X Model: illustrative model, D-027; Advance plasma: GX run · gated), the others are replays. An unknown or retired route (#/transport, #/validation, #/budget, #/heat, #/demo) opens the W7-X Model.
- A2. (Amended D-048: the owner's redesign removed the global REPLAY/LIVE pill.) The live status from `/api/live/status` drives a session alert: a running Modal session or a billing danger is shown above every view with Terminate; with no backend reachable the app runs fully in replay, with nothing marked live.
- A3. Typed artifact loader (`src/lib/artifacts.ts`) with loading / error / data states; a missing or invalid artifact shows an error panel naming the file, never a blank screen.
- A4. (Amended D-048, D-064: the design gallery is gone.) The user decision "Is this W7-X heat-flux estimate accurate enough to justify a longer simulation?" is stated at the top of `renderer/src/design/DESIGN.md`.
- A5. Static build (`npm run build`) contains `dist/artifacts/*.json` so replay works with no backend.
- A6. (Amended D-048: no global legend.) Every route declares its data source (`replay`, `model` or `live`) and the nav prints any non-replay source under the view's label, so the illustrative model (the `model` kind, D-027) is named as such.
- A7. (D-062, amended D-065: the Demo tab is merged into the W7-X Model, first in the nav and the default route.) The W7-X Model view opens on a control panel for audiences who do not know physics, running from cold by itself: switches for Heating power and Control loop, a plain-words status, the 3D W7-X model (the five top divertors' middle tiles coloured and labelled by temperature, control coils coloured by their current, heat streams ∝ the measured shares), ten thermometers with the 650 °C line, a chart of the hottest unit; How it works holds the explanation and the small print. Driven by D-061's TM5h controller at 3.6 MW ECRH: loop off → a unit reaches ≥ 650 °C; loop on → every unit stays or returns under 650 °C with the control coils at 480 A; heating off → the units cool and the coils return to 0 A. All of it reads one simulation, equal to the former Demo's through every switch. The panel states it is a model from W7-X measurements, not a live machine, and that time is sped up ×20. Visual cues (D-062 amendment, 2026-12-19): heat-change rings on the 3D labels differ by shape as well as colour (solid = more, dashed = less); a blue "recovering" state when a unit is over 650 °C but the forecast settles under it; a countdown in the warning and recovering banners and a dashed forecast line with a crossing dot on the chart, both computed from the model (single time constant); the Control loop switch glows when it is the fix; a target ring marks the unit the banner names.

## Tests
| # | Test |
|---|---|
| A7 | `renderer/src/features/geometry/guard/*.test.ts(x)`, `renderer/src/features/geometry/tm5hLoopSim.test.ts`, G14 in `renderer/src/features/geometry/GeometryView.test.tsx`, `renderer/src/shell/*.test.tsx` |
| A1–A6 | `renderer/src/shell/*.test.tsx`, `renderer/src/lib/*.test.ts`; A4 `renderer/src/design/designDoc.test.ts` |

## Status
DONE — verified at 6d929c0 (D-064)

Independent verification passed on the working tree on 237e535 on 2026-12-19 (Run 15: A7 visual cues; the maintainer commits). Before that: `6ac6cea` on 2026-12-19 (A7 added and A1 amended by D-062). Earlier: `9e017b6` on 2026-11-22. See the final run in [VERIFY.md](VERIFY.md).

Also carries the owner's 2026-11-21 local interface update (bbf2fc6: persistent navigation rail, termination reachable from every view). Reopened 2026-11-21 for the owner's requirement (D-027: seventh view, `heatfield` artifact id, `model` kind in the legend). Previously DONE: verified at commit 77fd8b6 (tasks/09-app-shell/VERIFY.md run 3, `Verdict: PASS`, 2026-11-21).
