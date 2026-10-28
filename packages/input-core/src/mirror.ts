import type { NormalizedGameplayVec2, NormalizedImageVec2 } from '@camera-slice/contracts';

/**
 * Inset of the camera frame that maps onto the play area. Per edge, in [0, 1).
 * Mirrors the shape `TrackingConfig` inlines for `activeRange`, deliberately:
 * this package reads plain numbers and must not depend on game-core.
 */
export interface ActiveRange {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Smallest usable extent of a sanitised active range, as a fraction of the
 * frame. A typo that drives one pair of insets to sum to `1` or more is shrunk
 * to this rather than to nothing, so the mapping still runs and still returns
 * gameplay-space coordinates.
 */
export const MIN_RANGE_EXTENT = 0.01;

/** Largest per-axis inset sum that still leaves `MIN_RANGE_EXTENT` of extent. */
const MAX_RANGE_INSET_SUM = 1 - MIN_RANGE_EXTENT;

export interface ImageToGameplayOptions {
  /**
   * Reflect image x into gameplay x. A front camera's unmirrored frame moves
   * opposite the player's hand. Mirroring makes the pointer follow the hand
   * the way a mirror does. Y already points down in both spaces.
   */
  mirrorX: boolean;
  activeRange?: ActiveRange;
}

/** One mapped axis: where the active rectangle starts and how far it spans. */
interface SanitisedSpan {
  start: number;
  extent: number;
}

/**
 * Map one upright image landmark into normalized gameplay coordinates.
 *
 * Both spaces share an origin at the top-left and +y down. The active
 * rectangle expands to the full play area, so the player does not have to
 * reach the frame edge. Points outside it clamp to the nearest edge so
 * an overshoot is a held position rather than an invalid observation.
 * Non-finite coordinates return null so they never become a pointer position.
 */
export function imageLandmarkToNormalizedGameplay(
  landmark: NormalizedImageVec2,
  options: ImageToGameplayOptions,
): NormalizedGameplayVec2 | null {
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) {
    return null;
  }
  const range = options.activeRange;
  let x = landmark.x;
  let y = landmark.y;
  if (range) {
    const vertical = sanitiseSpan(range.top, range.bottom);
    const horizontal = sanitiseSpan(range.left, range.right);
    x = clamp01((landmark.x - horizontal.start) / horizontal.extent);
    y = clamp01((landmark.y - vertical.start) / vertical.extent);
  }
  if (options.mirrorX) {
    x = 1 - x;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

/**
 * Resolve one axis' insets into a start and a strictly positive extent.
 *
 * A degenerate pair, where `top + bottom >= 1` or `left + right >= 1`, has no
 * valid rectangle: dividing by the zero extent yields `NaN` or `Infinity`.
 * Sanitising the *range* rather than passing the raw landmark through is
 * deliberate. Falling back to the untransformed coordinate would emit a value
 * that is finite but is still in image space, and the filter and collision that
 * consume it assume gameplay space, so a typo would yield a plausible-looking
 * game with silently wrong geometry. Shrinking the insets instead keeps the
 * output in gameplay space unconditionally and stays finite, so a bad config
 * degrades to a very thin valid range rather than to a different coordinate
 * space. Clamping also covers a non-finite inset, which must not propagate.
 */
function sanitiseSpan(near: number, far: number): SanitisedSpan {
  const first = clamp01(near);
  const second = clamp01(far);
  const sum = first + second;
  if (sum <= MAX_RANGE_INSET_SUM) {
    return { start: first, extent: 1 - sum };
  }
  // Shrink both insets proportionally, so neither edge is favoured by the fix.
  const scale = MAX_RANGE_INSET_SUM / sum;
  return { start: first * scale, extent: MIN_RANGE_EXTENT };
}

/** Hold a mapped coordinate inside the play area, absorbing an overshoot. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}
