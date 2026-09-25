import type { NormalizedGameplayVec2, NormalizedImageVec2 } from '@camera-slice/contracts';

export interface ImageToGameplayOptions {
  /**
   * Reflect image x into gameplay x. A front camera's unmirrored frame moves
   * opposite the player's hand. Mirroring makes the pointer follow the hand
   * the way a mirror does. Y already points down in both spaces.
   */
  mirrorX: boolean;
}

/**
 * Map one upright image landmark into normalized gameplay coordinates.
 *
 * Both spaces share an origin at the top-left and +y down. The full frame
 * maps onto the gameplay rectangle; aspect crop is not applied in this spike.
 * Non-finite coordinates return null so they never become a pointer position.
 */
export function imageLandmarkToNormalizedGameplay(
  landmark: NormalizedImageVec2,
  options: ImageToGameplayOptions,
): NormalizedGameplayVec2 | null {
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) {
    return null;
  }
  const x = options.mirrorX ? 1 - landmark.x : landmark.x;
  if (!Number.isFinite(x)) {
    return null;
  }
  return { x, y: landmark.y };
}
