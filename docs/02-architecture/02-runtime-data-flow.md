# Runtime Data Flow

## Startup

```text
User Start
  ↓
request camera permission
  ↓
create MediaStream
  ↓
attach stream to hidden/debug <video>
  ↓
initialize vision provider
  ↓
initialize pointer processor
  ↓
initialize game core
  ↓
initialize PlayCanvas
  ↓
start independent frame loops
```

## Camera → pointer path

```text
Camera frame
  ↓
requestVideoFrameCallback
  ↓
frame scheduler / backpressure check
  ↓
Vision worker/provider
  ↓
HandLandmarkObservation
  ↓
select index fingertip
  ↓
coordinate transform
  ↓
confidence/state validation
  ↓
adaptive filter
  ↓
velocity/speed
  ↓
PointerState
  ↓
small latest-state/ring buffer
```

## Pointer → collision path

At each game simulation update:

```text
latest valid PointerState
  ↓
is tracking continuous?
  ↓ no → no slash
  ↓ yes
speed >= slash threshold?
  ↓ no → pointer only
  ↓ yes
swept segment against ACTIVE fruit colliders
  ↓
emit FruitSlicedEvent for each newly hit fruit
```

## Collision → rendering path

```text
FruitSlicedEvent
   ├─→ score system
   ├─→ fruit state transition
   ├─→ renderer effect request
   └─→ audio effect request (later)
```

## Backpressure

Vision must not queue an ever-growing list of camera frames.

Preferred policy:

> If inference is busy, skip/defer old frames and process the newest useful frame.

Freshness is more valuable than processing every frame.

## Timestamp rules

- Use monotonic high-resolution timing where possible.
- Preserve source frame timestamp through vision processing.
- Pointer samples must have monotonic timestamps.
- Reject or mark discontinuous any non-monotonic sample.
- Compute velocity using actual elapsed time, not assumed FPS.

## Transform pipeline

```text
raw normalized landmark
  ↓
source orientation
  ↓
mirror policy
  ↓
crop/aspect transform
  ↓
clamp/validate
  ↓
canonical game coordinate
```

Only the final canonical coordinates leave the pointer processor.

## Reacquisition

```text
LOST
  ↓ valid observation
initialize filter at observation
previous = current
continuous = false
  ↓ next valid observation
continuous = true
```

This guarantees no stale line is drawn from a pre-loss point.
