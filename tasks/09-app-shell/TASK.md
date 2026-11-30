# 09 · App shell

## Owner
frontend-engineer (`renderer/src/shell/`, `renderer/src/lib/`)

## Expected outcome
- A1. (Amended D-048, D-049: the owner's redesign 6c4b092 and ceb0689 reduced the navigation to four views; on the owner's decision of 2026-11-30 Advance plasma, Budget and Heat & field are re-mounted.) Navigation across the seven views (W7-X Model, Validation, Advance plasma, Forecast replay, Spatial parallelism, Budget, Heat & field), keyboard accessible, URL hash reflects the view; a view whose data is not a replay names its source under its label (W7-X Model and Heat & field: illustrative model, D-027; Advance plasma: GX run · gated), the others are replays.
- A2. (Amended D-048: the owner's redesign removed the global REPLAY/LIVE pill.) The live status from `/api/live/status` drives a session alert: a running Modal session or a billing danger is shown above every view with Terminate; with no backend reachable the app runs fully in replay, with nothing marked live. The Advance plasma view (task 06) shows the live panel's own mode label.
- A3. Typed artifact loader (`src/lib/artifacts.ts`) with loading / error / data states; a missing or invalid artifact shows an error panel naming the file, never a blank screen.
- A4. (Amended D-048: the owner's redesign moved the user decision out of the header, to the design gallery and DESIGN.md, and removed the global provenance legend.) The user decision "Is this W7-X heat-flux estimate accurate enough to justify a longer simulation?" is stated in the design gallery.
- A5. Static build (`npm run build`) contains `dist/artifacts/*.json` so replay works with no backend.
- A6. (Amended D-048: no global legend.) Every route declares its data source (`replay`, `model` or `live`) and the nav prints any non-replay source under the view's label, so the illustrative model (the `model` kind, D-027) is named as such.

## Tests
| # | Test |
|---|---|
| A1–A6 | `renderer/src/shell/*.test.tsx`, `renderer/src/lib/*.test.ts`; A4 also `renderer/src/design/Gallery.test.tsx` (the decision question lives in the gallery since 6c4b092, D-048) |

## Status
DONE

Independent verification passed at `9e017b6` on 2026-11-22. See the final run in [VERIFY.md](VERIFY.md).

Also carries the owner's 2026-11-21 local interface update (bbf2fc6: persistent navigation rail, termination reachable from every view). Reopened 2026-11-21 for the owner's requirement (D-027: seventh view, `heatfield` artifact id, `model` kind in the legend). Previously DONE: verified at commit 77fd8b6 (tasks/09-app-shell/VERIFY.md run 3, `Verdict: PASS`, 2026-11-21).
