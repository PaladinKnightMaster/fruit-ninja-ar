import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';

/**
 * Viewport rectangle in CSS pixels. Origin matches the browser client coordinate
 * system: top-left, +x right, +y down.
 */
export interface MouseClientRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Map a client-pixel point into normalized gameplay coordinates.
 *
 * The gameplay origin is the top-left of `rect`, +x points right, and +y points
 * down. Values may fall outside [0, 1] when the pointer is outside the element.
 * `mirrorX` reflects gameplay x after that mapping. A zero or non-finite
 * rectangle returns null so the caller does not invent a coordinate.
 */
export function clientPixelsToNormalizedGameplay(
  clientX: number,
  clientY: number,
  rect: MouseClientRect,
  mirrorX: boolean,
): NormalizedGameplayVec2 | null {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
    return null;
  }
  if (
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    !(rect.width > 0) ||
    !(rect.height > 0)
  ) {
    return null;
  }

  let x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  if (mirrorX) {
    x = 1 - x;
  }
  return { x, y };
}
