# input-camera

Owns browser media APIs and emits frame timing. It does not interpret hands.

- May depend on `@camera-slice/contracts` and `@camera-slice/input-core`.
- Do not know fruit or game rules, render game objects, or decide tracking confidence.
- Camera start is explicit. Map `getUserMedia` and playback failures into project error categories.
- Schedule analysis from `requestVideoFrameCallback`, not from a guessed timer.
- Keep backpressure: no unbounded frame queue. Release the stream on stop.
- Do not show the live camera feed in the core MVP. A debug preview flag is allowed.
- Do not record or upload frames.

Authority: `docs/03-adrs/007-video-frame-driven-inference-scheduling.md`, `docs/03-adrs/011-hidden-camera-mvp.md`, `docs/04-engineering/04-security-and-privacy.md`.
