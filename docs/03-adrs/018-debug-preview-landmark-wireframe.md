# ADR-018: Show a Landmark Wireframe in the Debug Preview Instead of Camera Video

- **Status:** Accepted
- **Date:** 2026-10-01
- **Decision owners:** Project team
- **Supersedes:** None
- **Superseded by:** Partially superseded by ADR-019 (opt-in player framing PiP and 2D `apparentSpan` auto-zoom; developer debug preview remains wireframe-only)

## Context

The game never renders the camera. ADR-011 keeps the feed hidden and uses it
only as input, so a screenshot of gameplay contains no imagery. The debug
preview was the exception: a developer could turn on a live video element to see
the active range and pointer over it.

That preview is a privacy hazard in a way the game is not. Debug output is what
gets pasted into issues, chat, and screen recordings, and a preview showing a
live feed captures whatever was behind the developer — face, room, documents, a
second screen. A security and privacy requirement in this repository already
prohibits recording or uploading frames; showing them indefinitely in a
developer overlay is in tension with the spirit of that even though nothing is
uploaded.

The preview was also less useful than it looked. It showed a static image, so
it could not show hand pose, and pose is a real cause of tracking loss: a hand
edge-on to the camera, or fingers curled out of frame, is invisible on video and
directly relevant when asking why a hand was lost.

A separate finding makes the geometry-only case stronger. Measurement across
four camera captures established that MediaPipe normalizes away camera
distance: `handScaleM` does not fall as the player sits back, and
`tipVisibility` is exactly `0` on every row of every capture. No field in
`HandLandmarkerResult` distinguishes a near hand from a far one, so a
developer-facing distance view built from a pixel-accurate video image would
imply a precision the data does not contain. The useful information is the
model's own geometry.

## Decision

**The debug preview shows a wireframe drawn from the hand landmarks and no
camera imagery.** The `<video>` element is not displayed in debug mode. The
camera still runs, because inference requires it; only the display is removed.

To make that possible, `VisionObservation` gains an optional
`landmarks?: readonly NormalizedImageVec2[]` carrying the 21 hand landmarks in
normalized image coordinates, read from the first hand of the landmarker result.

The field is debug-only in effect. It is not part of the pointer contract, it is
not consumed by `input-core`, and it never reaches game-core or the renderer. It
is read by `apps/web` in the same frame as `PointerState`, alongside the
existing active-range rectangle, dead band, pointer mark, and clamp state.

The preview box becomes an opaque panel. Because it no longer displays a video
scaled into a differently-shaped box, the `object-fit` crop handling and its
tests are removed rather than kept for a case that cannot occur.

## Decision drivers

- Debug artefacts are shared widely; a preview containing a live feed of a
  developer's surroundings is a real and ongoing exposure.
- Pose and occlusion are diagnostic and cannot be seen on video.
- The measurements show image-accurate pixel reasoning overstates what the
  tracker knows.
- Privacy should not depend on a flag defaulting to off.

## Considered options

### Option A — Keep the video, default the flag off

Costs: the exposure remains available behind one click, and the preview still
cannot show pose. Weaker on both drivers that motivated the change.

### Option B — Blur or mask the video

Costs: still imagery of the developer's surroundings, still no pose, and a
reliable blur is harder to get right than drawing no image at all. Also easy to
get wrong in a way that ships.

### Option C — Landmarks rendered as a wireframe, no video

Chosen. Removes imagery entirely, shows more diagnostic information, and matches
what the measurements say is knowable.

### Option D — A second flag that still reveals video

Costs: preserves the exposure the change exists to remove, and adds a mode with
little diagnostic value over the wireframe.

## Consequences

### Positive

- No camera imagery anywhere in the development path.
- Pose, finger separation, and occluded or guessed landmarks become visible.
- The crop problem disappears, because the panel is no longer a differently
  shaped window onto a video.
- The preview stops implying a pixel-accurate frame view the tracker does not
  actually support.

### Negative / tradeoffs

- `contracts` gains a field that exists for one debug consumer. It is optional
  and additive, so the blast radius is small, but it is a real interface change
  and this record is why.
- A wireframe is the model's belief, not a picture. It cannot show whether the
  model is wrong about the hand, only what it believes.
- A developer can no longer check framing and lighting by eye. The game never
  depended on that, and `docs/05-delivery/07-tracking-measurements.md` shows
  that geometry, not imagery, is what the tuning decisions rested on.
- The 21-point topology is a MediaPipe convention. If the model changes its
  landmark count or ordering, the wireframe becomes wrong silently, so the count
  is pinned by a test.

## Guardrails

- Do not reintroduce a video element into any debug surface.
- Do not use these landmarks for gameplay, collision, or confidence. This ADR
  authorises a debug display only.
- Do not treat the wireframe as a measurement of tracking quality. It is a
  rendering of the model's output.
- Do not add landmark data to the recorded session schema. Recording landmark
  arrays would persist a biometric-adjacent trace and is not needed by any
  decision made so far.
- Keep landmarks in image space. They are already mirrored by the camera and are
  not subject to the active-range inset; applying either would misplace them.

## Validation

- Unit tests for the wireframe geometry: finite mapping, refusal to draw a
  short or partially non-finite landmark array, and correct identification of the
  index chain.
- A test that the wireframe does not move when `activeRange` or `mirrorX`
  changes, pinning the image-space distinction.
- A test that `withFrameTime` copies landmarks, since that boundary has already
  silently dropped a field once.
- Crop code and its tests deleted, so a stale crop path cannot survive.
- The overlay's frame cost measured on the next capture rather than assumed.

## Revisit when

- A player-facing calibration or onboarding view needs the player's own hand
  shown, which is a different audience and a different privacy decision.
- A different hand model is adopted, changing landmark count or ordering.

## References

- `docs/03-adrs/011-hidden-camera-mvp.md`
- `docs/03-adrs/003-mediapipe-hand-landmarker.md`
- `docs/03-adrs/004-index-fingertip-as-pointer.md`
- `docs/04-engineering/04-security-and-privacy.md`
- `docs/05-delivery/07-tracking-measurements.md`
- `docs/superpowers/specs/2026-10-01-landmark-wireframe-preview-design.md`
