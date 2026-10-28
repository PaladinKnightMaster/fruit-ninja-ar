# Slash-Aligned Slice Feedback Design

- **Status:** Draft for review
- **Date:** 2026-09-30
- **Author:** coordinator
- **Supersedes:** nothing
- **Related:** ADR-008, ADR-012, ADR-016, `docs/05-delivery/07-tracking-measurements.md`

## Problem

Slice feedback is emitted along a fixed table of directions that ignores the
collision. In `packages/renderer-playcanvas/src/effects.ts`:

```ts
const sparkDirections: readonly (readonly [number, number])[] = [
  [1, 0.2],
  [-0.25, 1],
  [-1, -0.15],
  [0.2, -1],
];

export function sparkOffset(slot: number, ageMs: number, speedPerMs: number) {
  const direction = sparkDirections[slot % directionCount];
  ...
}
```

`HitFeedbackVisual` already carries `slashDirection` from the `fruit-sliced`
event, and the split halves already use it — `placeHitFeedback` derives
`gameplayPerpendicular(visual.slashDirection)` to offset the two halves. The
sparks are the only feedback in the scene that discards it.

The consequence is that juice and sparks fly in one of four canned directions
regardless of how the player actually cut the fruit. A horizontal swipe and a
vertical swipe produce identical particle spread. This is the largest single
gap between "the hit registered" and "the hit felt connected to my slash", and
it is invisible in a test suite because the current output is deterministic.

## Goals

1. Particle spread derives from the collision, not a fixed table.
2. Feedback intensity scales with slash speed, so a hard swipe reads stronger
   than a barely-threshold one.
3. No new package edge, no unbounded allocation, no gameplay decision in the
   renderer.
4. Presentation-only, and testable without a GPU.

## Non-goals

- Hit-stop, screen shake, or time dilation. Separate change, and a timing
  decision rather than a direction one.
- Reworking the split halves. They already use `slashDirection` correctly.
- Audio changes. `slice-audio.ts` is independent of this.
- Anything in `game-core`. Collision, lifecycle, and scoring are untouched.
- Velocity-aware filtering and camera calibration. Tracked separately; both
  need their own evidence first.

## Approach

### 1. Direction-aware spark emission

Replace the fixed table with directions derived per hit. For a hit at `position`
with slash direction `d` (unit length) and collider radius `r`:

```text
normal  = perpendicular(d)                  // (-d.y, d.x)
base    = normalize(0.45 * normal + d)      // biased forward along the cut
lateral = base rotated by the slot's spread angle
```

The four slots keep a spread fan so the burst is not a single line, but the fan
is now centred on the cut and skewed forward along it, so particles read as
thrown from the cut in the direction the player moved. That skew is the part
that makes it feel connected; a symmetric fan around the cut alone would still
look canned.

Spread angles are fixed per slot, in order, in `scene-config.ts` so they are
tunable and named rather than scattered.

### 2. Speed-scaled intensity

`FruitSlicedEvent` already carries `slashSpeed`. `speedScale` maps it to a
multiplier over `sparkSpeedPerMs`, clamped to a documented maximum so a
numerically large speed cannot fling sparks across the viewport:

```text
speedScale = clamp(slashSpeed / referenceSpeed, minScale, maxScale)
```

`referenceSpeed` is a named constant, not a literal. It is **not** yet a
measured value — no capture has recorded a slash-speed distribution, so the
first values are estimates, and the measurement that would set them properly is
listed under Known limitations. The clamp bounds the damage if the estimate is
wrong.

### 3. Squash the burst along the cut

Because the fruit was cut, the burst should be short along the blade and long
across it. Scale the emitted offset perpendicular to `d` by a fixed squash
factor. This is one constant in `scene-config.ts` and is the difference between
"particles near the cut" and "particles shaped by the cut".

## Data flow

```text
game-core  FruitSlicedEvent { hitPoint, slashDirection, slashSpeed }
    │
    ▼  unchanged event shape
presentHitFeedback ──▶ HitFeedbackVisual { position, slashDirection, colliderRadius }
    │
    ▼  presentHitFeedback must now also carry slashSpeed
sparkOffsets(visual, ageMs) ──▶ per-slot { x, y } in gameplay space
    │
    ▼
placeSparks ──▶ gameplayToWorld ──▶ pooled sphere entities
```

`HitFeedbackVisual` gains one field, `slashSpeed: number`. It is presentation
data copied from the event, not a re-derivation. Nothing in `game-core` changes
and no event shape changes, so replay fixtures and determinism are untouched.

## Testing

- `effects.test.ts` — a horizontal cut and a vertical cut produce different
  offsets for the same slot and age. This is the core assertion and it fails
  against the current fixed table.
- A cut along +x biases the mean spark offset toward +x; a cut along +y biases
  it toward +y. Rotation of the whole configuration must rotate the output.
- Offsets are finite for a zero-length or non-finite `slashDirection`, falling
  back to a fixed direction rather than producing `NaN` coordinates.
- Speed scaling is monotonic and clamped at both ends.
- Every offset is bounded by the documented maximum distance, so no speed can
  push a spark outside the play area.
- `present.test.ts` — `slashSpeed` is copied from the event, and a
  non-finite value becomes `0` rather than propagating.
- A test asserting the renderer still produces no gameplay decision: entity
  enablement follows the pool, not collision.

## Known limitations

- `referenceSpeed` is an estimate. The debug session does not currently record
  slash speed, so the distribution that would set it properly does not exist.
  Recording it is the follow-up that would make this value measured rather than
  guessed, and it is the same class of gap that the tracking thresholds had
  before the captures.
- The spread fan is four slots. A denser fan needs a larger pool, which is an
  entity-count decision and not part of this change.
- No live-camera verification. Whether the burst *feels* connected is a player
  judgement, not something a unit test can establish. This needs a session.

## Risks

- A wrong `referenceSpeed` makes every burst feel the same or the same feel
  weak. Mitigation: the clamp, plus recording slash speed before trusting the
  constant.
- Deriving per-slot directions costs slightly more per frame than indexing a
  table. Mitigation: the computation is a handful of arithmetic operations on
  four slots, and frame time is currently 0.5ms median against a 16.67ms budget.
- Biasing forward along the cut could look like a directional smear rather than
  a burst. Mitigation: the squash factor and spread angles are named constants
  and this needs a player check.

## Ordering

Ship the direction and squash first, with intensity at a neutral fixed
multiplier. Then record slash speed in the debug session, set `referenceSpeed`
from the observed distribution, and enable speed scaling with the measured
value. Same discipline that produced the tracking thresholds: measure, then
tune.
