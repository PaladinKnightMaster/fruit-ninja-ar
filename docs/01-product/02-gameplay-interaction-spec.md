# Gameplay Interaction Specification

## 1. Coordinate system

Gameplay uses normalized coordinates:

```text
(0,0) ─────────────► x
  │
  │
  │
  ▼ y
(0,1)
```

The input adapter is responsible for camera orientation, mirroring, cropping, and viewport transforms before exposing game coordinates.

Gameplay code must never directly use raw MediaPipe coordinates.

## 2. Pointer model

The pointer represents the processed index fingertip position.

Required data:

```ts
type TrackingState =
  | 'searching'
  | 'tracked'
  | 'temporarily-lost'
  | 'lost';

interface PointerState {
  timestampMs: number;
  x: number;
  y: number;
  previousX: number;
  previousY: number;
  velocityX: number;
  velocityY: number;
  speed: number;
  confidence: number;
  trackingState: TrackingState;
  continuous: boolean;
}
```

`continuous=false` means collision code must not connect this sample to the previous sample.

## 3. Pointer filtering

Filtering has two goals:
- reduce stationary jitter
- preserve fast-motion responsiveness

The implementation may use a One Euro Filter, adaptive exponential filter, or another measured approach.

Behavioral requirement:

> Filtering must never intentionally bridge missing observations.

Filter state resets after a tracking discontinuity.

## 4. Slash activation

MVP default:

```text
tracked + continuous + speed >= slashMinSpeed
```

If false, the pointer may still move and render, but its segment cannot slice.

The threshold is a tuning value.

## 5. Swept slice collision

Given:
- previous pointer `P0`
- current pointer `P1`
- target center `C`
- effective target radius `R`

A hit occurs when the minimum distance from `C` to line segment `P0→P1` is less than or equal to `R`, subject to slash eligibility.

This prevents tunneling when hand movement is faster than tracking frame rate.

### Optional pointer thickness

If needed, use:

```text
effectiveRadius = fruitRadius + pointerRadius
```

This converts the slash into a swept capsule.

## 6. Segment validity

A segment is invalid for slicing when any condition is true:

- either endpoint is not tracked
- `continuous=false`
- timestamps are non-monotonic
- sample gap exceeds configured maximum
- coordinates are non-finite
- transform/orientation changed between points
- the provider explicitly reset tracking

Invalid segments must not cause collision.

## 7. Fruit lifecycle

Minimum state machine:

```text
SPAWNED → ACTIVE → SLICED → DESPAWNED
                 ↘ MISSED → DESPAWNED
```

A fruit only accepts collision while `ACTIVE`.

The `ACTIVE → SLICED` transition is atomic/idempotent.

## 8. Collision event

```ts
interface FruitSlicedEvent {
  fruitId: string;
  timestampMs: number;
  pointerX: number;
  pointerY: number;
  directionX: number;
  directionY: number;
  speed: number;
}
```

Render/audio/score systems subscribe to this event. They do not rerun collision.

## 9. Camera loss

If camera permission is revoked or the stream ends:

- transition provider to `lost`
- disable camera-originated slicing
- show a recoverable UI state
- keep mouse/touch debug/fallback capability available

## 10. Mirroring

For a mirrored front-camera experience, moving the physical hand toward the player's right must move the visible pointer toward the player's right.

All mirroring must occur in the input transform layer.

## 11. Touch/mouse equivalence

Touch and mouse adapters produce the same normalized pointer shape.

For development:
- mouse button down may optionally emulate slash activation
- or mouse speed can use the same slash-speed rule

Tests should prefer recorded normalized samples because they are independent of platform input APIs.
