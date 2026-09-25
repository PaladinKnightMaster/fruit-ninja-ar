# vision-mediapipe

Owns MediaPipe Hand Landmarker lifecycle and converts selected frames into `VisionObservation`.

- Depend only on `@camera-slice/contracts` plus the MediaPipe runtime when that dependency is added.
- Do not import game-core or the renderer. Do not decide slices or read fruit positions.
- Preserve `sourceTimestampMs` from the frame. Do not invent a timestamp at conversion time.
- Keep a bounded pipeline: no unbounded frame queue, no accumulating video frames.
- Do not record, persist, or upload camera frames.
- Map MediaPipe and worker failures into project error categories at this boundary.
- One hand, index fingertip only, for the MVP. Preserve the worker boundary even if a spike temporarily runs on the main thread.

Authority: `docs/03-adrs/003-mediapipe-hand-landmarker.md`, `docs/03-adrs/006-dedicated-vision-worker.md`, `docs/03-adrs/007-video-frame-driven-inference-scheduling.md`.
