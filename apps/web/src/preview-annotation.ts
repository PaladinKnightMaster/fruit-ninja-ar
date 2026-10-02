/**
 * Debug preview annotation. Developer tool, presentation only.
 *
 * This projects the state the game already holds onto the camera preview so a
 * tester can see the active range, the pointer, the clamp state, and the live
 * tracking diagnostics on the camera image itself. It reads `PointerState` and
 * `activeRange` and never mutates game state, steps the game, or emits events.
 *
 * The geometry below is deliberately DOM-free and takes and returns plain
 * numbers, so the part that can be wrong is testable without a canvas.
 *
 * Two honesty constraints shape the naming here, and both are load-bearing:
 *
 * - **The mark is the FILTERED pointer, not the raw landmark.** The raw
 *   landmark lives inside the filter in `input-core` and never reaches
 *   `apps/web`. The mark is placed by reversing the gameplay transform, so it
 *   is the filtered position mapped back to frame space. It is labelled
 *   "filtered" here and on the canvas. It is not "raw" and must not be
 *   described as such.
 * - **The clamp mark is a state, not a distance.** Once the pointer is clamped,
 *   the inverse mapping is lossy: a hand just past the edge and one much
 *   further past both map to the same edge. This code therefore reports
 *   `clamped: true` and a position, and never a distance past the edge.
 *   Inventing one would be a fabricated measurement.
 *
 * The active-range rectangle is the region where measured tracking loss was low
 * for one player on one machine. It is labelled "measured" for the same reason:
 * it is not a guarantee, and drawing it as one would over-claim.
 */

import type { PointerState } from '@camera-slice/contracts';
import type { ActiveRange } from '@camera-slice/input-core';

/** Frame-space rectangle, in normalized units, matching `activeRangeRect`. */
export interface FrameRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Frame-space position of the pointer, plus whether the gameplay position had
 * to be clamped onto an edge of the active range.
 */
export interface FrameMark {
  x: number;
  y: number;
  clamped: boolean;
}

/** Everything the overlay paints. Every field is null when nothing is drawn. */
export interface PreviewAnnotationModel {
  rect: FrameRect | null;
  deadBand: FrameRect | null;
  mark: FrameMark | null;
  text: string;
}

/** A model with nothing in it, used whenever the control or preview is off. */
const hiddenAnnotation: PreviewAnnotationModel = Object.freeze({
  rect: null,
  deadBand: null,
  mark: null,
  text: '',
});

/** One resolved axis of the active range. Mirrors `input-core`'s sanitising. */
interface ResolvedSpan {
  start: number;
  extent: number;
}

/**
 * Smallest usable extent of a sanitised span, as a fraction of the frame. This
 * matches `input-core`'s `MIN_RANGE_EXTENT`, because the overlay has to invert
 * the same rectangle the transform applies. Duplicated rather than imported
 * because the constant is not part of `input-core`'s public surface, and
 * `apps/web` may not edit that package.
 */
const MIN_RANGE_EXTENT = 0.01;

/** Largest per-axis inset sum that still leaves `MIN_RANGE_EXTENT` of extent. */
const MAX_RANGE_INSET_SUM = 1 - MIN_RANGE_EXTENT;

/**
 * The forward transform's sanitising rule, restated exactly.
 *
 * A span whose insets sum past `MAX_RANGE_INSET_SUM` has no valid rectangle, so
 * `input-core` shrinks both insets proportionally and keeps a thin valid range.
 * The inverse has to agree, or the drawn rectangle would not be the rectangle
 * the transform uses. A non-finite inset is rejected outright rather than
 * clamped to a value nobody configured.
 */
function resolveSpan(near: number, far: number): ResolvedSpan | null {
  if (!Number.isFinite(near) || !Number.isFinite(far)) {
    return null;
  }
  const first = clamp01(near);
  const second = clamp01(far);
  const sum = first + second;
  if (sum <= MAX_RANGE_INSET_SUM) {
    return { start: first, extent: 1 - sum };
  }
  const scale = MAX_RANGE_INSET_SUM / sum;
  return { start: first * scale, extent: MIN_RANGE_EXTENT };
}

/** Hold a value inside the frame, absorbing an overshoot. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/**
 * Resolve both axes, or null when either is unusable.
 *
 * This deliberately reproduces `input-core`'s `sanitiseSpan` rule, including
 * its coercion of a non-finite inset to `0` and its proportional shrink of a
 * degenerate pair. Matching it exactly is what keeps the drawn rectangle the
 * rectangle the transform actually applies. Returning null for a degenerate
 * range instead would leave the overlay silent while the transform kept
 * clamping to a shrunk range, which is the silent disagreement this module
 * exists to prevent.
 */
function resolveRange(range: ActiveRange): { x: ResolvedSpan; y: ResolvedSpan } | null {
  if (!range) {
    return null;
  }
  const x = resolveSpan(range.left, range.right);
  const y = resolveSpan(range.top, range.bottom);
  if (!x || !y) {
    return null;
  }
  if (!Number.isFinite(x.start) || !Number.isFinite(x.extent)) {
    return null;
  }
  if (!Number.isFinite(y.start) || !Number.isFinite(y.extent)) {
    return null;
  }
  return { x, y };
}

/**
 * Frame-space position for a gameplay position, plus whether it is clamped.
 *
 * Inside the active range this is the inverse of the forward transform in
 * `input-core`, so `invertActiveRange(forward(image), ...)` round-trips to
 * `image`. `mirrorX` is applied here exactly as the forward transform applies
 * it, so a mirrored session puts the mark where the hand actually is rather
 * than on the opposite side of the preview.
 *
 * Outside the range the returned position is the clamped edge, and `clamped` is
 * true. The mark is never extrapolated beyond the frame.
 *
 * **The position is a state, not a distance.** A clamped result says only that
 * the pointer is on an edge. Two gameplay positions that clamped to the same
 * edge are indistinguishable here by design, because the inverse is lossy past
 * the edge. Do not read a distance past the edge out of the result.
 *
 * Non-finite input, or a degenerate range, returns null so nothing is drawn
 * rather than a `NaN` coordinate reaching the canvas.
 */
export function invertActiveRange(
  position: { x: number; y: number },
  range: ActiveRange,
  mirrorX: boolean,
): FrameMark | null {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    return null;
  }
  const spans = resolveRange(range);
  if (!spans) {
    return null;
  }

  // The gameplay position is a value in the forward transform's OUTPUT domain,
  // which is [0, 1]: `input-core` saturates it there with `clamp01`. Bounding
  // the input before inverting is what makes the inverse lossy in the same way
  // the forward path was, so two positions beyond the same edge collapse to the
  // same mark instead of one of them escaping the frame.
  const boundedX = clamp01(position.x);
  const boundedY = clamp01(position.y);

  // The clamp state. A position that had to be bounded, or that arrived
  // resting exactly on a boundary, is reported as clamped.
  //
  // There is a real ambiguity here and the overlay resolves it conservatively.
  // Gameplay 0 is produced both by a hand resting exactly on the left inset and
  // by a hand beyond it; the transform discarded the difference upstream and
  // it no longer exists in the data. So the edge is reported as clamped rather
  // than guessed at. This is a STATE, and deliberately not a distance: how far
  // past the edge the hand was is not recoverable from this value, so no
  // number here would be anything but fabricated.
  const clamped =
    boundedX !== position.x ||
    boundedY !== position.y ||
    boundedX === 0 ||
    boundedY === 0 ||
    boundedX === 1 ||
    boundedY === 1;

  // Undo the forward transform in reverse order: the forward path maps the
  // frame point into the range and then mirrors x, so the inverse un-mirrors
  // first and only then scales back out to the frame.
  const unmirroredX = mirrorX ? 1 - boundedX : boundedX;
  const x = clamp01(unmirroredX * spans.x.extent + spans.x.start);
  const y = clamp01(boundedY * spans.y.extent + spans.y.start);

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y, clamped };
}

/**
 * The active range as a frame-space rectangle, in the same units the forward
 * transform maps from, so the drawn edge is the edge the pointer is held at.
 *
 * Null for a degenerate or non-finite range.
 */
export function activeRangeRect(range: ActiveRange): FrameRect | null {
  const spans = resolveRange(range);
  if (!spans) {
    return null;
  }
  const left = spans.x.start;
  const top = spans.y.start;
  const right = spans.x.start + spans.x.extent;
  const bottom = spans.y.start + spans.y.extent;
  if (!Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(right) || !Number.isFinite(bottom)) {
    return null;
  }
  return { left, top, right, bottom };
}

/**
 * Frame y at which the dead band starts, which is `1 - range.bottom`.
 *
 * Derived from the same `range` the transform uses so the shaded band cannot
 * drift from the real one. The shipped config puts this at 0.744, the frame y
 * where measured tracking loss jumped. Null for a degenerate range.
 */
export function deadBandTop(range: ActiveRange): number | null {
  if (!Number.isFinite(range?.bottom)) {
    return null;
  }
  return 1 - clamp01(range.bottom);
}

/** The dead band as a rectangle from its top edge to the bottom of the frame. */
function deadBandRect(range: ActiveRange): FrameRect | null {
  const top = deadBandTop(range);
  if (top === null) {
    return null;
  }
  return { left: 0, top, right: 1, bottom: 1 };
}

/** Digits for the small on-canvas text block. */
const RANGE_DIGITS = 3;
const SCALE_DIGITS = 3;
const VISIBILITY_DIGITS = 3;

/** The word used for a diagnostic the producer never measured. */
const UNMEASURED = 'unmeasured';

/**
 * Text for the annotation block.
 *
 * Reads `handScaleM` and `tipVisibility` from the pointer. `null` renders as
 * "unmeasured", never as `0`: the producer not measuring these is a different
 * claim from a measured zero, and printing a zero would read as a measurement.
 *
 * The pointer row names the mark as filtered, because that is what it is: the
 * gameplay pointer after the `input-core` filter, not the raw landmark. The
 * range row says "measured", because the rectangle is where loss was measured
 * low for one player on one machine, not a guaranteed-safe region.
 *
 * The clamp row reports a state. It never reports a distance past the edge,
 * which the lossy inverse could not support honestly.
 */
export function previewAnnotationText(input: {
  visible: boolean;
  pointer: PointerState | null;
  activeRange: ActiveRange;
  clamped: boolean;
}): string {
  if (!input.visible) {
    return '';
  }
  const pointer = input.pointer;
  const range = input.activeRange;
  return [
    `tracking: ${pointer?.trackingState ?? UNMEASURED}`,
    `tip visibility: ${formatDiagnostic(pointer?.tipVisibility, VISIBILITY_DIGITS)}`,
    `hand scale m: ${formatDiagnostic(pointer?.handScaleM, SCALE_DIGITS)}`,
    'mark: filtered pointer (filtered in input-core)',
    // A state, not a distance. The inverse cannot say how far past the edge
    // the hand is, so nothing here tries.
    `clamp: ${input.clamped ? 'clamped (state, no distance available)' : 'within range'}`,
    `active range (measured): top ${formatNumber(range?.top, RANGE_DIGITS)} left ${formatNumber(
      range?.left,
      RANGE_DIGITS,
    )} right ${formatNumber(range?.right, RANGE_DIGITS)} bottom ${formatNumber(range?.bottom, RANGE_DIGITS)}`,
    `dead band from frame y ${formatNumber(deadBandTop(range), RANGE_DIGITS)}`,
  ].join('\n');
}

/**
 * Build the whole overlay model. Off means off: when the debug control or the
 * preview is off, every field is null and the text is empty, so the caller has
 * nothing to draw and does not have to check two conditions of its own.
 */
export function previewAnnotationModel(input: {
  visible: boolean;
  previewEnabled: boolean;
  pointer: PointerState | null;
  activeRange: ActiveRange;
  mirrorX: boolean;
}): PreviewAnnotationModel {
  if (!input.visible || !input.previewEnabled) {
    return hiddenAnnotation;
  }
  const mark = input.pointer
    ? invertActiveRange(input.pointer.position, input.activeRange, input.mirrorX)
    : null;
  return {
    rect: activeRangeRect(input.activeRange),
    deadBand: deadBandRect(input.activeRange),
    mark,
    text: previewAnnotationText({
      visible: true,
      pointer: input.pointer,
      activeRange: input.activeRange,
      clamped: mark?.clamped ?? false,
    }),
  };
}

/** Format a measured diagnostic, or the word for "never measured". */
function formatDiagnostic(value: number | null | undefined, digits: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return UNMEASURED;
  }
  return value.toFixed(digits);
}

function formatNumber(value: number | null | undefined, digits: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return UNMEASURED;
  }
  return value.toFixed(digits);
}
