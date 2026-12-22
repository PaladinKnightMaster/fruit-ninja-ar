# ADR-003: Use MediaPipe Hand Landmarker for MVP Camera Tracking

- **Status:** Accepted
- **Date:** 2026-09-24
- **Superseded by:** Partially superseded by ADR-020 (Opt-In Beta Dual-Blade Two-Hand Camera Mode; `numHands: 1` remains default)

## Context

The MVP needs the 2D position of one fingertip, not general object recognition, full body pose, segmentation, or scene understanding.

## Decision

Use **MediaPipe Hand Landmarker** as the first vision provider. Configure at most one hand for MVP. Extract the index fingertip landmark as the raw pointer source.

Do not use YOLO in the MVP.

## Decision drivers

- Hand-specific semantic landmarks.
- Index fingertip is directly available as landmark 8.
- On-device/browser execution.
- Lower conceptual and compute overhead than general object detection.
- Clear upgrade path through the vision-provider abstraction.

## Consequences

### Positive

- Vision output maps directly to the product need.
- No need to train a custom detector.
- The game remains independent of model internals.

### Tradeoffs

- Tracking quality depends on lighting, camera, occlusion, and hand pose.
- Browser inference must be profiled across target devices.
- MediaPipe output still needs filtering and state handling.

## Guardrails

- Game code consumes `PointerState`, never MediaPipe result objects.
- Do not add pose/body models unless a later feature explicitly requires them.
- Confidence thresholds remain configuration values.
- Do not transmit camera frames to a backend.

## Validation

Use a test harness with:
- slow pointer motion
- fast slicing motion
- stationary fingertip
- partial occlusion
- hand leaving/re-entering frame
- bright and moderate indoor lighting

Measure input age, jitter, tracking availability, and slice success.

## Revisit when

- MediaPipe cannot meet interaction reliability on target hardware.
- A lighter/more accurate hand model has demonstrably better browser performance.
- Product requirements expand beyond hand landmarks.

## References

- https://ai.google.dev/edge/api/mediapipe/python/mp/tasks/vision/drawing_styles/hand_landmarker/HandLandmark
- https://ai.google.dev/edge/api/mediapipe/python/mp/tasks/vision/HandLandmarkerOptions
