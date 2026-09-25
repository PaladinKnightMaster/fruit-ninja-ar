import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';
import { isFiniteVec } from './vec';

/** Closest point of a normalized-gameplay segment to a circle center. */
export interface SegmentCircleResult {
  intersects: boolean;
  closestPoint: NormalizedGameplayVec2;
  /** Distance from the center to `closestPoint`. Meaningless when inputs are rejected. */
  distance: number;
}

function rejectSegment(): SegmentCircleResult {
  return {
    intersects: false,
    closestPoint: { x: 0, y: 0 },
    distance: Number.POSITIVE_INFINITY,
  };
}

/**
 * Swept circle test in normalized gameplay space.
 * A hit is the minimum distance from the center to the segment, including
 * `tolerance`. Non-finite inputs and a negative radius do not intersect.
 */
export function sweptSegmentCircle(
  start: NormalizedGameplayVec2,
  end: NormalizedGameplayVec2,
  center: NormalizedGameplayVec2,
  radius: number,
  tolerance: number,
): SegmentCircleResult {
  if (
    !isFiniteVec(start) ||
    !isFiniteVec(end) ||
    !isFiniteVec(center) ||
    !Number.isFinite(radius) ||
    radius < 0 ||
    !Number.isFinite(tolerance)
  ) {
    return rejectSegment();
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSq = dx * dx + dy * dy;
  let t = 0;
  if (lengthSq > 0) {
    const projected = ((center.x - start.x) * dx + (center.y - start.y) * dy) / lengthSq;
    t = Math.min(1, Math.max(0, projected));
  }

  const closestPoint = {
    x: start.x + dx * t,
    y: start.y + dy * t,
  };
  const distance = Math.hypot(closestPoint.x - center.x, closestPoint.y - center.y);
  const allowed = radius + Math.max(0, tolerance);
  return {
    intersects: distance <= allowed,
    closestPoint,
    distance,
  };
}
