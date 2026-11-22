# Implementation Checklist

## Bootstrap

- [x] Create strict TypeScript + Vite project.
- [x] Install PlayCanvas Engine.
- [x] Add unit test runner.
- [x] Add browser integration test runner.
- [x] Establish workspace package boundaries.
- [x] Add formatter/linter only if they remain lightweight.

## Core

- [x] Define coordinate conventions.
- [x] Define pointer contract.
- [x] Implement fruit lifecycle.
- [x] Implement deterministic kinematics.
- [x] Implement swept collision.
- [x] Unit-test collision edge cases.
- [x] Add seeded random seam.

## Non-camera input

- [x] Mouse provider.
- [x] Touch provider or placeholder.
- [x] Replay provider.
- [x] Replay fixtures.

## Rendering

- [x] PlayCanvas standalone bootstrap.
- [x] WebGL2 functional baseline.
- [x] Pointer dot.
- [x] Fruit primitive.
- [x] Slice event visual state.
- [x] Resize handling.

## Camera

- [x] Explicit start UI.
- [x] `getUserMedia`.
- [x] hidden video.
- [x] camera failure mapping.
- [x] frame callback scheduler.
- [x] stream cleanup.

## Vision

- [x] Load MediaPipe Hand Landmarker.
- [x] one-hand configuration.
- [x] index fingertip extraction.
- [x] timestamp propagation.
- [x] worker spike.
- [x] backpressure/no queue.

## Pointer processing

- [x] mirror/orientation transform.
- [x] confidence rules.
- [x] tracking state machine.
- [x] continuity flag.
- [x] filter interface.
- [x] initial filter.
- [x] velocity/speed.
- [x] slash threshold.

## Diagnostics

- [x] FPS/frame time.
- [x] inference duration/rate.
- [x] input age.
- [x] tracking state.
- [x] speed/confidence.
- [x] debug visual toggles.
- [x] bounded event timeline.

## Validation

- [x] fast-crossing hit.
- [x] near miss.
- [x] hand-loss phantom test.
- [x] duplicate-hit test.
- [x] resize/mirror test.
- [x] 10-minute soak.
- [x] baseline browser matrix.
