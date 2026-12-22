# Milestone Acceptance Criteria

## M0 — Deterministic core

- [x] Game core runs without DOM/camera/PlayCanvas (`packages/game-core/src/session.test.ts`, `pnpm boundaries`).
- [x] Segment-circle/swept collision tests pass (`packages/game-core/src/collision.test.ts`).
- [x] Fruit lifecycle prevents duplicate slice transition (`packages/game-core/src/lifecycle.test.ts`).
- [x] Replay provider can feed timestamped pointer samples (`packages/input-replay/src/replay-provider.test.ts`).
- [x] Seeded simulation produces repeatable results (`packages/game-core/src/determinism.test.ts`).

## M1 — Camera pointer

- [x] Explicit camera-start action exists (`apps/web/index.html`, `tests/integration/app-shell.spec.ts`).
- [x] Permission denial is recoverable (`apps/web/src/camera-session.test.ts`, `tests/integration/app-shell.spec.ts`).
- [x] One hand is tracked (`packages/vision-mediapipe/src/landmarker.test.ts`).
- [x] Index fingertip controls pointer (`packages/vision-mediapipe/src/observation.test.ts`).
- [x] Mirror direction is correct (`packages/input-core/src/mirror.test.ts`).
- [x] Pointer coordinates stay aligned after resize (`packages/input-mouse/src/mouse-provider.test.ts`, `packages/input-touch/src/touch-provider.test.ts`).
- [x] Leaving/re-entering frame creates no connecting slash (`packages/input-core/src/derive-pointer.test.ts`, `tests/replay/sprint-fixtures.test.ts`).
- [x] Debug HUD exposes tracking state/confidence (`apps/web/src/debug-overlay.test.ts`).

## M2 — Input quality

- [x] Velocity uses real timestamps (`packages/input-core/src/derive-pointer.test.ts`).
- [x] Slow movement can remain non-slashing (`packages/input-core/src/derive-pointer.test.ts`).
- [x] Fast motion becomes slash-active (`packages/input-core/src/derive-pointer.test.ts`).
- [x] Filtering reduces jitter without unacceptable lag (`packages/input-core/src/exponential-filter.test.ts`, `tests/input/raw-versus-filtered.test.ts`).
- [x] Input age is measured (`packages/input-core/src/input-quality.test.ts`, `docs/05-delivery/07-tracking-measurements.md`).
- [x] Tracking transitions are logged/counted (`packages/input-core/src/tracking-machine.test.ts`, `docs/05-delivery/07-tracking-measurements.md`).
- [x] Replay fixtures reproduce known paths (`tests/replay/phase-2-fixtures.test.ts`, `tests/replay/sprint-fixtures.test.ts`).

## M3 — Gameplay

- [x] Fruit spawns/moves/despawns (`packages/game-core/src/launch-arc.test.ts`, `packages/game-core/src/wave-motion.test.ts`).
- [x] High-speed crossing is detected even when endpoints miss fruit (`packages/game-core/src/collision.test.ts`).
- [x] One fruit slices once (`packages/game-core/src/lifecycle.test.ts`).
- [x] Multiple fruits can be hit by one valid path if intended (`packages/game-core/src/session.test.ts`).
- [x] Missed fruit transitions correctly (`packages/game-core/src/session.test.ts`, `apps/web/src/round-rules.test.ts`).
- [x] Score updates from domain event (`packages/game-core/src/session.test.ts`, `apps/web/src/slice-callouts.test.ts`).
- [x] Renderer reacts to event without deciding collision (`packages/renderer-playcanvas/src/present.test.ts`, `packages/renderer-playcanvas/src/effects.test.ts`).

## M4 — Performance

- [x] No unbounded inference queue (`packages/input-camera/src/camera-capture.test.ts`, `packages/vision-mediapipe/src/worker-host.test.ts`).
- [x] Vision and render loops are independent (`apps/web/src/live-play-vision.test.ts`, `tests/performance/phase-4-vision-worker.md`).
- [x] 10-minute soak shows no material unbounded memory trend (`tests/performance/phase-4-vision-worker.md`).
- [x] Target baseline machine sustains agreed visual performance (`tests/performance/phase-5-fruit-scene.md`, `docs/05-delivery/07-tracking-measurements.md`).
- [x] p50/p95 input-age and inference measurements documented (`docs/05-delivery/07-tracking-measurements.md`, `tests/performance/phase-4-vision-worker.md`).
- [x] Browser matrix recorded (`tests/performance/phase-4-vision-worker.md`, `docs/05-delivery/07-tracking-measurements.md`).

## M5 — Shareable MVP

- [x] Onboarding sentence/instruction is understandable (`apps/web/src/shell-flow.test.ts`).
- [x] Game can be started without developer controls (`apps/web/src/shell-flow.test.ts`, `tests/integration/app-shell.spec.ts`).
- [x] Error/retry states work (`apps/web/src/camera-session.test.ts`, `tests/integration/app-shell.spec.ts`).
- [x] Visual/audio feedback is satisfying enough for testing (`packages/renderer-playcanvas/src/fruit-art.test.ts`, `packages/renderer-playcanvas/src/slice-audio.test.ts`).
- [x] Debug UI can be disabled (`apps/web/src/shell-flow.test.ts`).
- [x] Production build runs over HTTPS deployment (`.github/workflows/deploy-pages.yml`, `apps/web/public/manifest.webmanifest`, `apps/web/src/shell-flow.test.ts`).
