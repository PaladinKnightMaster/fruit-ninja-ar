# Implementation Checklist

## Bootstrap

- [ ] Create strict TypeScript + Vite project.
- [ ] Install PlayCanvas Engine.
- [ ] Add unit test runner.
- [ ] Add browser integration test runner.
- [ ] Establish workspace package boundaries.
- [ ] Add formatter/linter only if they remain lightweight.

## Core

- [ ] Define coordinate conventions.
- [ ] Define pointer contract.
- [ ] Implement fruit lifecycle.
- [ ] Implement deterministic kinematics.
- [ ] Implement swept collision.
- [ ] Unit-test collision edge cases.
- [ ] Add seeded random seam.

## Non-camera input

- [ ] Mouse provider.
- [ ] Touch provider or placeholder.
- [ ] Replay provider.
- [ ] Replay fixtures.

## Rendering

- [ ] PlayCanvas standalone bootstrap.
- [ ] WebGL2 functional baseline.
- [ ] Pointer dot.
- [ ] Fruit primitive.
- [ ] Slice event visual state.
- [ ] Resize handling.

## Camera

- [ ] Explicit start UI.
- [ ] `getUserMedia`.
- [ ] hidden video.
- [ ] camera failure mapping.
- [ ] frame callback scheduler.
- [ ] stream cleanup.

## Vision

- [ ] Load MediaPipe Hand Landmarker.
- [ ] one-hand configuration.
- [ ] index fingertip extraction.
- [ ] timestamp propagation.
- [ ] worker spike.
- [ ] backpressure/no queue.

## Pointer processing

- [ ] mirror/orientation transform.
- [ ] confidence rules.
- [ ] tracking state machine.
- [ ] continuity flag.
- [ ] filter interface.
- [ ] initial filter.
- [ ] velocity/speed.
- [ ] slash threshold.

## Diagnostics

- [ ] FPS/frame time.
- [ ] inference duration/rate.
- [ ] input age.
- [ ] tracking state.
- [ ] speed/confidence.
- [ ] debug visual toggles.
- [ ] bounded event timeline.

## Validation

- [ ] fast-crossing hit.
- [ ] near miss.
- [ ] hand-loss phantom test.
- [ ] duplicate-hit test.
- [ ] resize/mirror test.
- [ ] 10-minute soak.
- [ ] baseline browser matrix.
