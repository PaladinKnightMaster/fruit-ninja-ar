import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';

/**
 * Viewport rectangle in CSS pixels. Origin matches the browser client coordinate
 * system: top-left, +x right, +y down.
 */
export interface TouchClientRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Map a touch client-pixel point into normalized gameplay coordinates.
 */
export function touchPixelsToNormalizedGameplay(
  clientX: number,
  clientY: number,
  rect: TouchClientRect,
  mirrorX = false,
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
