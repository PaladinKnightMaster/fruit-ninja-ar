# First Development Sprint — Vertical Slice Plan

The first sprint should prove architecture and collision **without camera complexity first**, then attach camera input.

## Goal

By the end of this slice, a mouse and then a camera-tracked index fingertip should move the same on-screen pointer and slice a simple moving target through the same game-core API.

## Workstream A — Foundation

Create:
- Vite + strict TypeScript app
- workspace/package boundaries
- PlayCanvas standalone bootstrap
- basic full-screen canvas
- DOM start/debug controls

Do not add React unless separately justified.

## Workstream B — Contracts and game core

Implement:
- `Vec2`
- `PointerState`
- `PointerProvider`
- `FruitState`
- `FruitSlicedEvent`
- deterministic game clock/random seam
- fruit kinematics
- swept segment/circle collision
- idempotent slice lifecycle

Tests first for collision and lifecycle.

## Workstream C — Mouse provider

Implement normalized mouse pointer.

Use it to validate:
- pointer rendering
- coordinate transforms
- fast swept crossing
- one-hit semantics

This proves the game independently of vision.

## Workstream D — Replay provider

Create small hand-authored fixtures:
- slow move no slice
- fast crossing hit
- fast near miss
- discontinuity across fruit no hit
- two fruit crossed by one slash

Run them in tests.

## Workstream E — Camera + MediaPipe spike

Implement:
- explicit **Start Camera**
- `getUserMedia`
- hidden video element
- `requestVideoFrameCallback` scheduler
- one-hand Hand Landmarker
- index-tip extraction
- normalized transform
- basic tracking state machine

For the first spike, prioritize correctness/measurement. Preserve worker boundary even if inference temporarily starts on main thread.

## Workstream F — Pointer processor

Implement:
- mirror transform
- confidence gate
- filter interface
- velocity from timestamps
- slash-speed activation
- discontinuity reset

Start with a simple filter; compare against raw input before adding sophistication.

## Workstream G — Debug panel

Show:
- tracking state
- pointer x/y
- speed
- confidence
- input age
- vision result rate
- render FPS

Add toggles:
- raw point
- filtered point
- collision radius
- camera preview

## First-sprint demo script

1. Open app.
2. Use mouse to slice target.
3. Load replay fixture; same target logic works.
4. Start camera.
5. Show index finger; pointer follows.
6. Move slowly; no slice.
7. Move quickly through target; target slices.
8. Hide hand, move elsewhere, return; no phantom connecting slice.
9. Show debug timings.

## Things explicitly forbidden in this sprint

- fruit art polish
- particles
- avatar
- live-camera background
- pose tracking
- YOLO
- native wrappers
- backend
- physics engine
- runtime mesh cutting
- account system

## Sprint completion question

> Is the input architecture correct enough that improving tracking/filtering no longer requires touching fruit/game code?

If the answer is no, fix the boundary before adding features.
