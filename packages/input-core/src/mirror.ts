import type { NormalizedGameplayVec2, NormalizedImageVec2 } from '@camera-slice/contracts';

/** Inset of the camera frame that maps onto the play area. Per edge, in [0, 1). */
export interface ActiveRange {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ImageToGameplayOptions {
  /**
   * Reflect image x into gameplay x. A front camera's unmirrored frame moves
   * opposite the player's hand. Mirroring makes the pointer follow the hand
   * the way a mirror does. Y already points down in both spaces.
   */
  mirrorX: boolean;
  activeRange?: ActiveRange;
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
    const width = 1 - range.left - range.right;
    const height = 1 - range.top - range.bottom;
    // A degenerate rectangle, where `top + bottom >= 1` or `left + right >= 1`,
    // divides by zero. Rather than mapping to Infinity, fall through and leave
    // the raw landmark, so the result stays finite for collision.
    if (width > 0 && height > 0) {
      x = clamp01((landmark.x - range.left) / width);
      y = clamp01((landmark.y - range.top) / height);
    }
  }
  if (options.mirrorX) {
    x = 1 - x;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

/** Hold a mapped coordinate inside the play area, absorbing an overshoot. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}
