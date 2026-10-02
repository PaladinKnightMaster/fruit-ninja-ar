# Debug Preview Annotation Design

- **Status:** Draft for review
- **Date:** 2026-10-01
- **Author:** coordinator
- **Related:** ADR-011, `docs/05-delivery/07-tracking-measurements.md`

## Problem

The debug overlay shows the pointer in gameplay space and the camera preview
shows raw video. Nothing shows that the two are the same space, so a tester
cannot see why the pointer behaves as it does.

Three questions a tester currently cannot answer:

1. **Where is the usable region on the camera image?** The active-range
   rectangle and the dead zone below frame `y = 0.744` are invisible. A tester
   cannot tell whether a lost hand was inside the usable region or past its
   edge.
2. **Why did my pointer pin to the screen edge while my hand kept moving?** That
   is the clamp, and nothing on screen says so.
3. **Did my distance change register at all?** The capture under way varies
   camera distance to learn whether `handScaleM` responds to it. Nothing live
   shows that value, so a tester cannot tell in the moment whether the
   experiment is working.

## Goals

1. Make the active range, the current pointer position, and the clamp visible
   on the camera image.
2. Show the live values the distance experiment depends on.
3. Dev-only, no new package edge, no effect on the game loop's timing.
4. Not lie about what is being shown.

## Non-goals

- **Player-facing calibration.** Estimating a player's own comfortable bounds
  is a separate feature aimed at players who will never open a debug panel.
  This is a developer tool.
- Any change to `input-camera`, `input-core`, `vision-mediapipe`, or
  `game-core`.
- Any change to gameplay, collision, or the recorded session schema.
- Making the camera feed part of the game scene. ADR-011 keeps it hidden, and
  this does not alter that: the annotation lives on the debug preview only.

## Approach

### 1. Wrap the preview element

`mountCameraPreview` currently appends the camera `<video>` directly to the
body with an inline style. Wrap it in a positioned container and add a sibling
canvas that draws over the video.

Both live in `apps/web/src`, so no package boundary changes. The camera
package's own `setDebugPreview` and its `DEBUG_PREVIEW_STYLE` stay as they are;
the wrapper is presentation owned by the app.

The overlay canvas is sized to the wrapper and repainted only while the debug
control is on and the preview is enabled. When either is off, the canvas is
hidden and nothing is drawn.

### 2. Draw the active range

The overlay draws the inset rectangle from `defaultGameConfig.tracking.activeRange`
in image space, plus a hatched or shaded band for the region below it. That band
is the measured dead zone, and the point is that the tester can see the
boundary they are crossing rather than infer it from a lost pointer.

Labels state what the rectangle is and where its edge is, in frame coordinates,
so a tester can compare them against the recorded JSON.

### 3. Draw the pointer and its clamp state

The pointer is drawn by inverting the gameplay transform into frame space, using
the same `activeRange` and `mirrorX` the input transform uses. Mark it clamped
when the source position fell outside the active rectangle, and label it as
clamped.

**The mark is a state, not a distance.** Once the pointer is clamped, the
inverse mapping is lossy: a point beyond the edge and a much further point
beyond it both map to the edge. The overlay therefore says "clamped" and does
not attempt to report how far past the edge the hand is. Reporting a distance
there would be a fabricated measurement.

### 4. Show the live diagnostics

A short text block on the overlay: `handScaleM`, tip visibility, tracking state,
and the current `activeRange`. These are the values the distance experiment
turns on, and they are already carried on `PointerState` from earlier work, so
this is presentation only.

**The dot is the filtered pointer, not the raw landmark.** The raw landmark is
inside the filter in `input-core` and never reaches `apps/web`. Labelling the
dot "raw" would be false, and this repository has already had one case where an
unmeasured value was presented as a measured one. The overlay names it as the
filtered pointer.

## Data flow

```text
camera frame ──▶ input-camera ──▶ PointerState (gameplay, filtered)
                                    │
    ┌───────────────────────────────┤
    │                               │
    ▼                               ▼
game scene (existing)        debug preview overlay (new)
                            - active range + dead band
                            - filtered pointer, inverted
                            - clamp state
                            - handScaleM, visibility, tracking state
```

The overlay is a read-only projection of state the game already has. It reads
the same `PointerState` the game loop reads, in the same frame, and never
mutates it.

## Testing

The geometry helpers are pure and testable without a DOM canvas:

- Inverting a gameplay position inside the active range returns the frame
  position that maps back to it.
- Mirrored configuration inverts correctly, so the mark sits where the hand is
  and not on the opposite side.
- A clamped pointer is detected, and inversion reports the edge rather than an
  extrapolated position outside the frame.
- A non-finite position yields no mark rather than a `NaN` coordinate.
- The dead band is derived from the same `activeRange` the transform uses, so
  the drawn region cannot drift from the real one.

`camera-preview.test.ts` covers the wrapper: the canvas is hidden when the
preview or debug control is off, and no drawing happens in that state.

## Known limitations

- The preview is a small fixed-size corner element. The annotation will be
  legible but not roomy, and the text block may need to be terse.
- The mark is the filtered pointer, so during fast movement it can sit slightly
  behind the hand. That is honest, since the game pointer is itself filtered,
  but it is worth labelling.
- A preview scale small enough to be unobtrusive makes the active-range edge
  harder to hit precisely. A larger optional preview would help, and is not in
  this change.

## Risks

- Drawing on every frame costs time in the debug path only. The debug panel
  already has a canvas and a `recordCanvas` hook for measuring exactly this.
  The overlay should reuse that measurement rather than add an unmeasured cost
  to a path that exists to measure.
- Showing a region as "usable" invites over-trust: it is the region where
  measured loss was low for one player on one machine. The label should say
  measured, not guaranteed.

## Ordering

Draw the range and the clamp mark first; they are static geometry and the most
useful. Add the live diagnostics second, since the text block competes for a
small preview. Re-measure the effect of the overlay on recorded frame time
alongside the next capture, so the new canvas cost is not assumed to be zero.
