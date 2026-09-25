import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';

export interface WorldPoint {
  x: number;
  y: number;
}

export interface WorldScale {
  x: number;
  y: number;
  z: number;
}

/**
 * Map a normalized gameplay point into the orthographic world plane.
 *
 * Gameplay space is top-left origin, +x right, +y down.
 * World space is the PlayCanvas camera looking down -Z: +x right, +y up.
 * `orthoHalfHeight` is the camera half-extent, so gameplay y spans
 * `2 * orthoHalfHeight` world units. Width follows the canvas aspect, so a
 * gameplay circle is a screen ellipse that matches the normalized collider.
 */
export function gameplayToWorld(
  position: NormalizedGameplayVec2,
  aspect: number,
  orthoHalfHeight: number,
): WorldPoint | null {
  if (!isFiniteVec(position) || !isPositiveFinite(aspect) || !isPositiveFinite(orthoHalfHeight)) {
    return null;
  }
  const worldHeight = orthoHalfHeight * 2;
  const worldWidth = worldHeight * aspect;
  return {
    x: (position.x - 0.5) * worldWidth,
    y: (0.5 - position.y) * worldHeight,
  };
}

/** Map a gameplay displacement into world units on the same plane. */
export function gameplayDeltaToWorld(
  delta: NormalizedGameplayVec2,
  aspect: number,
  orthoHalfHeight: number,
): WorldPoint | null {
  if (!isFiniteVec(delta) || !isPositiveFinite(aspect) || !isPositiveFinite(orthoHalfHeight)) {
    return null;
  }
  const worldHeight = orthoHalfHeight * 2;
  const worldWidth = worldHeight * aspect;
  return {
    x: finiteZero(delta.x * worldWidth),
    y: finiteZero(-delta.y * worldHeight),
  };
}

/**
 * Entity scale that makes a PlayCanvas sphere match a gameplay radius.
 * `primitiveRadius` is the sphere's local radius before scale.
 */
export function sphereScaleForGameplayRadius(
  gameplayRadius: number,
  aspect: number,
  orthoHalfHeight: number,
  primitiveRadius: number,
): WorldScale | null {
  if (
    !Number.isFinite(gameplayRadius) ||
    gameplayRadius < 0 ||
    !isPositiveFinite(aspect) ||
    !isPositiveFinite(orthoHalfHeight) ||
    !isPositiveFinite(primitiveRadius)
  ) {
    return null;
  }
  const worldHeight = orthoHalfHeight * 2;
  const worldWidth = worldHeight * aspect;
  const scaleY = (gameplayRadius * worldHeight) / primitiveRadius;
  const scaleX = (gameplayRadius * worldWidth) / primitiveRadius;
  return { x: scaleX, y: scaleY, z: scaleY };
}

/** Unit gameplay perpendicular. Returns null for a zero or non-finite vector. */
export function gameplayPerpendicular(
  direction: NormalizedGameplayVec2,
): NormalizedGameplayVec2 | null {
  if (!isFiniteVec(direction)) {
    return null;
  }
  const length = Math.hypot(direction.x, direction.y);
  if (!(length > 0)) {
    return null;
  }
  return {
    x: finiteZero(-direction.y / length),
    y: finiteZero(direction.x / length),
  };
}

export function isFiniteVec(value: NormalizedGameplayVec2 | null | undefined): value is NormalizedGameplayVec2 {
  return !!value && Number.isFinite(value.x) && Number.isFinite(value.y);
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** `-0` compares unequal to `0` in some assertions and is not a distinct coordinate. */
function finiteZero(value: number): number {
  return value === 0 ? 0 : value;
}
