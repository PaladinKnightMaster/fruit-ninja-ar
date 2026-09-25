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

function isLiveSlash(pointer: PointerState | null): pointer is PointerState {
  return (
    !!pointer &&
    pointer.trackingState === 'tracked' &&
    pointer.continuous &&
    pointer.slashActive &&
    isFiniteVec(pointer.position)
  );
}
