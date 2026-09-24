# Milestone Acceptance Criteria

## M0 — Deterministic core

- [ ] Game core runs without DOM/camera/PlayCanvas.
- [ ] Segment-circle/swept collision tests pass.
- [ ] Fruit lifecycle prevents duplicate slice transition.
- [ ] Replay provider can feed timestamped pointer samples.
- [ ] Seeded simulation produces repeatable results.

## M1 — Camera pointer

- [ ] Explicit camera-start action exists.
- [ ] Permission denial is recoverable.
- [ ] One hand is tracked.
- [ ] Index fingertip controls pointer.
- [ ] Mirror direction is correct.
- [ ] Pointer coordinates stay aligned after resize.
- [ ] Leaving/re-entering frame creates no connecting slash.
- [ ] Debug HUD exposes tracking state/confidence.

## M2 — Input quality

- [ ] Velocity uses real timestamps.
- [ ] Slow movement can remain non-slashing.
- [ ] Fast motion becomes slash-active.
- [ ] Filtering reduces jitter without unacceptable lag.
- [ ] Input age is measured.
- [ ] Tracking transitions are logged/counted.
- [ ] Replay fixtures reproduce known paths.

## M3 — Gameplay

- [ ] Fruit spawns/moves/despawns.
- [ ] High-speed crossing is detected even when endpoints miss fruit.
- [ ] One fruit slices once.
- [ ] Multiple fruits can be hit by one valid path if intended.
- [ ] Missed fruit transitions correctly.
- [ ] Score updates from domain event.
- [ ] Renderer reacts to event without deciding collision.

## M4 — Performance

- [ ] No unbounded inference queue.
- [ ] Vision and render loops are independent.
- [ ] 10-minute soak shows no material unbounded memory trend.
- [ ] Target baseline machine sustains agreed visual performance.
- [ ] p50/p95 input-age and inference measurements documented.
- [ ] Browser matrix recorded.

## M5 — Shareable MVP

- [ ] Onboarding sentence/instruction is understandable.
- [ ] Game can be started without developer controls.
- [ ] Error/retry states work.
- [ ] Visual/audio feedback is satisfying enough for testing.
- [ ] Debug UI can be disabled.
- [ ] Production build runs over HTTPS deployment.
