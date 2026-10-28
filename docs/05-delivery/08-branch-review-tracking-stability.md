# Branch Review — Tracking Stability and Active Range

- **Branch:** `tracking-stability-active-range`
- **Base:** `main` (merge base `231eba3`)
- **Head:** `68c56a6`
- **Reviewed:** 2026-10-20
- **Verdict:** **Not ready to merge.** The code is sound; the *evidence* is not.

## Summary

34 commits since the plan. The gate is green: 355 unit tests across 46 files, 16
replay tests, typecheck, lint, boundaries, and build all pass. The working tree
is clean.

The work delivered what it set out to: measured tracking thresholds, an
active-range mapping, a derived quality signal, confidence hysteresis, a
privacy-first debug preview, and slash-aligned slice feedback with measured
intensity. Every tuning value that could be measured was measured.

What is missing is not code. It is verification the milestone requires and that
this branch does not yet have.

## What is genuinely done

| Area | Evidence |
|---|---|
| Camera pointer | Explicit start, recoverable denial, one hand, index tip, mirror, resize alignment, no phantom slash on re-entry. `docs/05-delivery/07-tracking-measurements.md` |
| Input quality | Timestamp-based velocity, hysteresis with measured floors, filtering that reduces jitter. Tracking transitions 2.83 → 0.96/s |
| Gameplay | Spawn/move/despawn, swept high-speed crossing, one slice per fruit, score from domain event, renderer reacts without deciding collision |
| Performance | Frame p95 0.70 ms, inference p95 43.9 ms, 26.8 Hz vision, `maxInFlightFrames` 1, no unbounded queue |
| Privacy | No camera imagery in the development path (ADR-018). Landmarks absent from the recorded schema, verified in a real capture |
| Documentation | ADR-017, ADR-018, two design specs, a measurements document with before/after numbers and stated limitations |

## Blocking items

### 1. The final whole-branch review was never run

The subagent-driven process requires a broad review of the whole branch before
merging, separate from the per-task reviews. The ledger records per-task
reviews for A1–A4, B1, B3, F1, and G1, but no whole-branch review. Thirty-four
commits spanning five packages have not had a single reviewer look at them
together.

This is the highest-value remaining action and it is cheap relative to its
benefit: the per-task reviews each examined a diff in isolation, so a change
that is fine alone but conflicts with another task's change is exactly the kind
of thing that review exists to catch.

### 2. The confidence-laundering defect is still unfixed

`packages/input-core/src/derive-pointer.ts:128`:

```ts
confidence: Number.isFinite(observation.confidence) ? observation.confidence : 0,
```

A non-finite confidence becomes a real `0` before the recorder sees it, so
`finiteOrNull` can never fire for confidence. A recorded confidence distribution
therefore cannot distinguish "the model was unconfident" from "the value never
existed". This was identified in the A2 review, deliberately deferred to the
confidence-authoring task, and B2 was then held. It is still open, and it
directly affects the interpretation of the recorded confidence distribution.

Severity is moderate rather than critical: every observed confidence in five
captures was either exactly `0` with no hand present, or at or above `0.81`.
But the fix is small, and the current behaviour is precisely the
absent-versus-zero confusion this repository has a rule about.

### 3. No 10-minute soak

M4 requires it, the performance budget lists it as scenario 6, and the
definition of done lists it for a release candidate. There is no soak script in
`package.json` and no soak record in the docs.

The longest session recorded is 107 seconds, and that one showed elevated
untracked time (18.2% against 7.6% in the previous round) with the cause
unidentified. **The single most concerning signal in this branch is exactly the
one a soak would resolve.** The `lossByBand` aggregate added at the end makes
the soak conclusive, because it survives the timeline ring buffer.

### 4. No browser matrix

M4 requires a recorded browser matrix. `docs/04-engineering/05-browser-device-support.md`
lists Safari and Firefox desktop as targets, and states the matrix must be based
on actual camera + MediaPipe + PlayCanvas tests. Only Chrome has been exercised.
MediaPipe's WASM runtime is the most likely source of cross-browser differences,
and it has never been tested outside Chromium.

### 5. M4/M5 milestone boxes are all unchecked

All 39 boxes in `docs/05-delivery/02-milestone-acceptance-criteria.md` are
unchecked, including several that the evidence already satisfies. The boxes are
not wrong — they are unmaintained, and a reviewer cannot tell "not done" from
"done but unmarked".

Several need a decision rather than a tick:

- "Game can be started without developer controls" — the menu has
  `Start camera and move your index finger to slice` and a mouse fallback, and
  the debug panel is dev-only. This looks satisfiable.
- "Onboarding sentence/instruction is understandable" — that is a player
  judgement and needs a fresh player, not a developer who knows the game.
- "Visual/audio feedback is satisfying enough for testing" — the same.
- "10-minute soak shows no material unbounded memory trend" — outstanding.
- "Browser matrix recorded" — outstanding.

## Non-blocking polish

Ordered by value, not by size.

1. **Export `MIN_RANGE_EXTENT` from `input-core`.** The range-sanitising rule
   is duplicated in `apps/web` because the constant is not exported, and the two
   copies can drift. Small, and it removes a real drift risk.
2. **The `0.004` inset discrepancy.** The config cites a measured boundary at
   frame `y 0.744`; shipped `bottom: 0.26` puts it at `0.740`. The
   implementer correctly declined to change shipped tracking geometry on a
   documentation reading. It needs an explicit call: nudge the inset to `0.264`
   so the drawn line matches the measurement, or update the doc to say `0.740`.
   I would nudge it — the measurement is what the value is supposed to come from,
   and `0.004` is well inside the resolution the loss profile was sampled at.
3. **The dead `below-min-speed` reject counter** in `game-core/src/simulation.ts`.
   `slashActive` already requires `speed >= minSpeed`, so the branch is
   unreachable and the counter always reads zero. It reads as a meaningful zero
   in every debug JSON, which is exactly the kind of misleading measurement this
   project has been bitten by.
4. **The 32 baselined test-typecheck errors.** Closing them would let the
   baseline file be deleted and the gate become a true zero.
5. **The release-path capture-size reset has no automated test.** `enableCamera`
   and `grantedCaptureSize` are module-private inside a side-effecting
   `main.ts`; testing it needs an extraction that is its own task.

## Explicitly out of scope, and why

- **Far-hand tracking at a distance.** Four captures established that MediaPipe
  normalizes away camera distance: `handScaleM` does not fall as the player sits
  back, and `tipVisibility` is exactly `0` on every row of every capture. No
  field in `HandLandmarkerResult` distinguishes a near hand from a far one, so
  the far-hand complaint is not fixable with a threshold, a filter, or a derived
  score. It needs a different model or a different pointer source, which is not
  an MVP-sized change. This is now a documented finding, not an open task.
- **Joystick-style relative control.** Discussed and declined. The genre's core
  mechanic is a swept segment, so a rate-based or relative mapping would distort
  the collision path and turn a timing game into a placement game.
- **Visual polish** — fruit artwork, animation, meshes. Queued after validation
  is unblocked, per the priority order the user set.

## Recommended sequence

1. **Whole-branch review.** ✅ Completed — see section below.
2. **Fix the confidence laundering** and add the `below-min-speed` counter fix.
   Both are small, both are measurement-honesty issues, and both belong to the
   theme of this branch.
3. **Run the 10-minute soak** and record it. The elevated untracked time in the
   107-second session is the last unexplained signal in the branch, and the new
   `lossByBand` aggregate makes the result conclusive.
4. **Record the browser matrix.** At minimum Safari desktop and Firefox desktop
   with a camera, since MediaPipe's WASM runtime is the likely risk.
5. **Update the milestone boxes** to reflect what the evidence supports, and
   leave the genuinely outstanding ones unchecked with a note.
6. **Then** the remaining polish, and the visual work the user originally asked
   about.

## Whole-branch review & fix wave (`0ee36a0`)

The independent whole-branch review examined all 35 commits (`231eba3..359260c`,
72 files) together and surfaced one critical defect, four important findings,
and five minor findings. All critical and important findings — plus M1, M2, and
M5 — were resolved in a single fix wave (`0ee36a0`) and verified clean by a
scoped re-review:

- **C1 (Critical, fixed):** `VisionObservation.landmarks` was populated by
  `observationFromHandResult` and copied by `withFrameTime`, but dropped at both
  worker boundaries (`stamped()` in `worker-host.ts` and `readObservation()` in
  `worker-messages.ts`). Because the live game uses the worker client,
  `camera.latestLandmarks()` returned `null` on every frame in production. Both
  worker boundaries now preserve and validate `landmarks` (enforcing the
  21-point finite all-or-nothing rule in `readObservation`), pinned by
  falsifiable tests across `worker-host.test.ts`, `worker-client.test.ts`, and
  `camera-provider.test.ts`.
- **I1 & M2 (Important, fixed):** `measure-phase4.ts`, `measure-video-frame.ts`,
  `measure-visual.ts`, and `measure-slice-burst.mjs` still asserted the
  pre-ADR-018 `video.style.cssText === ''` or `'160px'` precondition.
  `DEBUG_HIDDEN_STYLE` (`'display:none;'`) is now exported from
  `@camera-slice/input-camera` and asserted consistently across the measurement
  pages.
- **I2 (Important, fixed):** Rewrote the `sparkReferenceSpeed` doc comment in
  `packages/renderer-playcanvas/src/scene-config.ts` to state both round medians
  (`0.00164` across 40 slices and `0.00173` across 61 slices, ~5.5% spread),
  both p95 values (`0.00342` and `0.00343`, ~0.3% spread), and that `0.00173` is
  the second capture's median.
- **I3 (Important, fixed):** Added the `withFrameTime` + `latestLandmarks()`
  live-path test in `packages/input-camera/src/camera-provider.test.ts` claimed
  by ADR-018's Validation section.
- **I4 (Important, fixed):** Removed the unread `canvasTiming` array from
  `apps/web/src/main.ts` and clarified in `07-tracking-measurements.md` that
  `frameMs` measures PlayCanvas update-to-`frameend` only and does not include
  the 2D debug overlay canvas repaint.
- **M1 & M5 (Minor, fixed):** Removed stale comment references to deleted preview
  constants/crop paths in `apps/web`, and exported `MIN_RANGE_EXTENT` from
  `@camera-slice/input-core` so `apps/web/src/preview-annotation.ts` imports the
  single source of truth instead of duplicating it.

**Code gate status after fix wave:** 46 test files (357 unit tests), 16 replay
tests, `pnpm typecheck`, `pnpm lint`, `pnpm boundaries`, and `pnpm build` all
pass cleanly. Remaining items before milestone sign-off are the empirical/manual
checks above (soak, browser matrix, and milestone checklist updates).

