# MVP Product Requirements

## 1. Objective

Build a browser experience in which the player's index fingertip, tracked from a webcam, controls a virtual pointer that can slice moving fruit using fast 2D movement.

## 2. Core user story

> As a player, I can grant camera access, hold one hand in view, see a pointer follow my index fingertip, and slice virtual fruit by moving quickly through it.

## 3. Functional requirements

### FR-001 Camera permission

The application shall request camera permission only after an explicit user action.

### FR-002 Camera acquisition

The application shall acquire a front-facing/user-facing camera when available, with a recoverable error state when unavailable.

### FR-003 Single-hand tracking

The MVP shall track at most one hand for gameplay.

### FR-004 Pointer landmark

The MVP shall derive the pointer from the index fingertip landmark.

### FR-005 Canonical coordinates

The vision/input layer shall convert raw landmark coordinates into normalized game coordinates.

### FR-006 Mirroring

Visible pointer motion shall match the user's mirror expectation when using a front-facing camera.

### FR-007 Pointer visualization

The game shall render the current processed pointer position as a simple point/cursor.

### FR-008 Tracking states

The input pipeline shall distinguish at minimum:
- searching
- tracked
- temporarily lost
- lost

### FR-009 Discontinuity safety

The system shall not produce a slash segment across a tracking discontinuity.

### FR-010 Pointer motion data

Each valid pointer update shall expose current position, previous position, timestamp, velocity, speed, confidence, and tracking state.

### FR-011 Slash eligibility

Pointer movement becomes slice-capable only when it meets the configured slash activation rule. MVP default: minimum speed threshold.

### FR-012 Swept collision

Fruit collision shall test the swept pointer segment rather than only the current point.

### FR-013 Single-hit semantics

One fruit instance shall register at most one slice event.

### FR-014 Fruit motion

Fruit shall follow deterministic lightweight kinematics sufficient to produce an upward launch and downward fall.

### FR-015 Slice feedback

A successful slice shall immediately produce at least:
- target state change
- visible hit feedback
- score event

Audio and advanced particles may be added after interaction validation.

### FR-016 Mouse fallback

Mouse movement shall be able to drive the same pointer/gameplay contract without MediaPipe.

### FR-017 Touch fallback

Touch movement shall be able to drive the same pointer/gameplay contract on supported devices.

### FR-018 Debug telemetry

A debug overlay or developer panel shall expose:
- render FPS/frame time
- vision/inference rate
- latest inference duration
- input age
- current tracking state
- pointer confidence
- pointer speed
- active fruit count

### FR-019 Replay input

The system shall support feeding recorded normalized pointer samples into the game without a live camera.

## 4. Non-functional requirements

See `docs/01-product/04-non-functional-requirements.md`.

## 5. Explicit MVP non-goals

- Body pose tracking
- Body or hand mesh visualization
- Live camera background in the game view
- Person/background segmentation
- Object detection
- YOLO
- Depth-based collision
- WebXR
- Multiplayer/networking
- Persistent user accounts
- Cloud inference
- Physics engine
- Runtime mesh cutting
- Two-hand gameplay
- Native wrapper
- Production monetization

## 6. Default interaction

1. Player starts the game.
2. Browser requests camera permission.
3. App initializes tracking.
4. Pointer appears when a valid hand is acquired.
5. Slow pointer motion repositions without slicing.
6. Fast pointer motion becomes slash-capable.
7. Swept slash path intersects fruit.
8. Fruit transitions to sliced exactly once.
9. Tracking loss hides/disables the pointer as appropriate.
10. Reacquisition starts a fresh path.

## 7. Open tuning parameters

These must be configurable and validated empirically:

- minimum detection confidence
- minimum tracking confidence
- temporary-loss grace time
- smoothing filter parameters
- prediction amount, if any
- slash minimum speed
- slash trail lifetime
- pointer radius
- fruit collider radius
- maximum segment length allowed after anomalous sample gaps
- inference input resolution
- inference target rate
- spawn interval
- fruit velocity/gravity ranges

Do not encode these as architectural decisions.
