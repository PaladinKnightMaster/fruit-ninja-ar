import type { PointerState } from '@camera-slice/contracts';
import { isFiniteVec } from './gameplay-space';

/**
 * One point of the slash ribbon, in normalized gameplay space.
 * The trail is not a collider and does not emit slice events.
 */
export interface TrailPoint {
  x: number;
  y: number;
}

export interface TrailSegmentPose {
  midpoint: TrailPoint;
  /** Segment length in aspect-adjusted gameplay units (0 for tail anchor). */
  length: number;
  /** World-plane Z angle in degrees aligning local +X along the segment. */
  angleDeg: number;
  /** Taper factor in (0, 1], thinner at tail and thickest at head. */
  taper: number;
}

/**
 * Keep a bounded ribbon only while the pointer is a live slash.
 * Lost tracking, a discontinuous sample, or an inactive slash drops the
 * ribbon immediately so the trail never connects across a gap.
 * Non-finite coordinates are not appended.
 */
export function presentSlashTrail(
  previous: readonly TrailPoint[],
  pointer: PointerState | null,
  poolSize: number,
): TrailPoint[] {
  if (!(poolSize > 0) || !isLiveSlash(pointer)) {
    return [];
  }
  const next: TrailPoint[] = [];
  const start = Math.max(0, previous.length - (poolSize - 1));
  for (let index = start; index < previous.length; index += 1) {
    const point = previous[index];
    if (point && isFiniteVec(point)) {
      next.push(point);
    }
  }
  const last = next[next.length - 1];
  if (!last || last.x !== pointer.position.x || last.y !== pointer.position.y) {
    next.push({ x: pointer.position.x, y: pointer.position.y });
  }
  if (next.length > poolSize) {
    return next.slice(next.length - poolSize);
  }
  return next;
}

/**
 * Compute midpoint, length, world Z angle, and taper for one trail segment
 * so the renderer can stretch each pooled bead into a continuous blade ribbon.
 */
export function trailSegmentPose(
  points: readonly TrailPoint[],
  index: number,
  aspect = 1,
): TrailSegmentPose | null {
  if (index < 0 || index >= points.length || !Number.isFinite(aspect) || aspect <= 0) {
    return null;
  }
  const current = points[index];
  if (!current || !isFiniteVec(current)) {
    return null;
  }
  const taper = (index + 1) / points.length;
  const previous = index > 0 ? points[index - 1] : null;
  if (!previous || !isFiniteVec(previous)) {
    return {
      midpoint: { x: current.x, y: current.y },
      length: 0,
      angleDeg: 0,
      taper,
    };
  }
  const dx = (current.x - previous.x) * aspect;
  const dy = -(current.y - previous.y);
  const length = Math.hypot(dx, dy);
  const angleDeg = length > 0 ? (Math.atan2(dy, dx) * 180) / Math.PI : 0;
  return {
    midpoint: {
      x: (previous.x + current.x) * 0.5,
      y: (previous.y + current.y) * 0.5,
    },
    length,
    angleDeg: angleDeg === 0 ? 0 : angleDeg,
    taper,
  };
}

function isLiveSlash(pointer: PointerState | null): pointer is PointerState {
  return (
    !!pointer &&
    pointer.trackingState === 'tracked' &&
    pointer.continuous &&
    pointer.slashActive &&
    isFiniteVec(pointer.position)
  );
}
