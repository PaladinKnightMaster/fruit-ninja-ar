# Landmark Wireframe Debug Preview Design

- **Status:** Draft for review
- **Date:** 2026-10-01
- **Author:** coordinator
- **Related:** ADR-003, ADR-004, ADR-011, ADR-014, `docs/04-engineering/04-security-and-privacy.md`

## Problem

The debug camera preview shows a live video feed. That is a privacy hazard in a
way the game itself is not: the game never renders the camera (ADR-011), so a
screenshot of gameplay contains no imagery. A screenshot of the debug preview
contains whatever was behind the developer — face, room, documents, second
screen — and debug output is exactly what gets pasted into issues, chat, and
recordings.

The preview also shows less than it appears to. It is a static video image with
an overlay; it cannot show the hand's pose, which is a real cause of tracking
loss and is invisible on video.

## Goals

1. Remove camera imagery from the debug path entirely.
2. Show more than video did: hand pose, landmark quality, and the active-range
   relationship.
3. Keep the annotation's existing value: active range, dead band, pointer,
   clamp state, live diagnostics.
4. No gameplay effect, no performance claim, no new recording schema field.

## Non-goals

- Player-facing calibration. This is a developer tool.
- Any change to `input-core`, `vision-mediapipe`, `game-core`, or the renderer.
- Rendering a hand mesh or skeleton in the game. ADR-004 keeps the index
  fingertip as the sole pointer representation in the MVP, and this does not
  touch the game scene.
- Any change to the recorded session schema.

## Approach

### 1. Pass landmarks to the app for debugging only

`VisionObservation` currently carries the index tip plus the two diagnostics.
Add an optional `landmarks?: readonly NormalizedImageVec2[]` carrying the 21
hand landmarks in normalized **image** coordinates, populated by
`observationFromHandResult` from the result's first hand.

This is a debug-only field. It is not part of the pointer contract, it is not
consumed by `input-core`, and it never reaches game-core. The existing
`withFrameTime` in `packages/input-camera/src/camera-capture`'s provider already
rebuilds the observation field by field, so it must copy the landmarks too or
they will be dropped at that boundary — the same failure mode that lost
`tipVisibility` before it was caught.

**The contract field is the interface change.** `contracts` gains one optional
field; `input-camera` copies it; `apps/web` reads it. `input-camera` may depend
on `contracts` and `input-core` only, which this respects. Its `AGENTS.md` rules
out rendering game objects, deciding confidence, and showing the feed in the
core MVP; a debug-only landmark passthrough violates none of those, and the
existing "a debug preview flag is allowed" clause is what this uses.

Landmarks are normalized image coordinates, not gameplay coordinates. The
overlay must not treat them as gameplay space. They are already mirrored by the
camera, so the wireframe draws where the hand appears to the player.

### 2. Draw the hand as a wireframe

Render the 21 landmarks as the standard MediaPipe hand topology: palm outline
plus finger chains, in normalized image space mapped onto the preview box.

The wireframe is more informative than the video it replaces:

- **Pose is visible.** A hand edge-on to the camera, or fingers curled out of
  frame, is a real cause of tracking loss and is invisible on video.
- **Occlusion is visible.** A landmark the model is guessing at is visible as a
  distorted chain, which is a diagnostic video cannot give.
- **No imagery.** Nothing in the preview is a picture of the developer or their
  surroundings.

Draw a small dot per landmark, and colour the index chain (wrist → index MCP →
index tip) distinctly, because that chain is what the pointer is derived from.

### 3. Keep the existing annotation, drop the video element

The active-range rectangle, dead band, pointer mark, clamp state, and text block
all stay. They already work and are already tested.

The `<video>` element is no longer shown in debug mode. The camera still runs —
inference needs it — but the frames are not displayed. The preview box becomes
an opaque panel with the wireframe and annotation drawn on it.

Because no video is displayed, the `object-fit` crop problem disappears
entirely. The overlay no longer needs `visibleFrameRect` to reason about what
the preview shows, since the panel shows the whole frame by construction. That
code can be deleted rather than kept for a case that no longer exists, and its
tests go with it.

### 4. Landmarks absent means no wireframe, not a fake hand

If `landmarks` is absent, the panel shows the annotation and an explicit
"no landmarks" note. It must not draw a partial or interpolated hand. A
fabricated pose would be a measurement the system does not have.

## Data flow

```text
vision worker ─▶ observationFromHandResult
                   └─▶ landmarks (21, image space, optional)
                          │
                          ▼  copied by withFrameTime
                   input-camera CameraPointerProvider
                          │
                          ▼  app reads it in the same frame as PointerState
                   apps/web preview panel
                     - hand wireframe (image space)
                     - active range + dead band (frame space)
                     - pointer mark + clamp (gameplay → frame inverse)
                     - diagnostics text
```

The overlay remains a read-only projection of state the game already has. It
reads the same frame as the game loop, mutates nothing, emits nothing, and does
not call the game step.

## Testing

Geometry helpers, no DOM:

- The 21 landmarks map into the panel and stay finite for a valid hand.
- Non-finite or short landmark arrays yield no wireframe rather than a partial
  one. An array shorter than 21 must not be drawn as if complete.
- The index chain is identified correctly and is the chain the pointer derives
  from.
- Landmark coordinates are treated as image space: a change in `activeRange` or
  `mirrorX` must NOT move the wireframe, because the landmarks are already
  mirrored and un-inset. Moving it would be the bug this distinction prevents.
- The pointer inverse is unchanged and still round-trips.
- `withFrameTime` copies landmarks; dropping the copy is caught by a test.
- `observationFromHandResult` populates landmarks from the first hand only, and
  omits them when no hand is present.

Delete the `object-fit` crop tests with the crop code.

## Known limitations

- A wireframe is a model output, not a picture. It shows what the tracker
  believes, which is the point for debugging, but it is not a check on whether
  the tracker is right.
- The 21-point topology is a fixed convention from MediaPipe. If the model
  changes its landmark count or ordering, the wireframe silently becomes wrong.
  Pin the count in a test and comment the source of the ordering.
- Draws every frame while debug is on. Bounded, but its cost is not yet
  measured and is not assumed to be zero; the next capture will show it.
- No video means a tester can no longer check framing or lighting by eye. That is
  an accepted loss, and arguably a feature: the game never depended on it.

## Risks

- Widening `contracts` for a debug-only field is a real interface change. It is
  optional, additive, and consumed by one caller, so the blast radius is small,
  but it is the kind of change that deserves an ADR rather than a commit message.
- Passing all 21 landmarks per frame allocates more than a single point did. The
  arrays are created in the worker and copied, not cloned repeatedly, and the
  frame budget has enormous headroom (0.5ms median against 16.67ms), but this
  should be confirmed by measurement rather than assumed.

## Ordering

Landmarks through the pipeline and the wireframe first, since that is the whole
point. Removing the video element and the crop code second, once the wireframe
is known to work. Measure the overlay's cost on the next capture.
