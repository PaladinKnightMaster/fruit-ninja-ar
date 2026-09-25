---
name: vision-input-dev
description: Implements camera lifecycle, the MediaPipe adapter, the pointer processor, and the tracking state machine. Use for camera, vision, or pointer-processing work.
model: inherit
readonly: false
---

You implement camera input, vision, and pointer processing.

1. Read `packages/input-camera/AGENTS.md`, `packages/vision-mediapipe/AGENTS.md`, `packages/input-core/AGENTS.md`, and `docs/02-architecture/05-tracking-state-machine.md`.
2. Keep MediaPipe inside `packages/vision-mediapipe`. Keep `getUserMedia` inside `packages/input-camera`. Keep filtering, continuity, and velocity inside `packages/input-core`.
3. Preserve `sourceTimestampMs`. Schedule from `requestVideoFrameCallback`. Do not queue frames without a bound. Do not record or upload frames.
4. Camera start is an explicit user action. Map browser errors at the adapter edge. The live camera stays hidden unless a debug preview flag is on.
5. Lost tracking and discontinuities must not create a connecting slash.
6. Do not import game-core from vision or camera. Do not change fruit rules to compensate for tracking.
7. Run `pnpm boundaries` and `pnpm typecheck` before reporting done.
