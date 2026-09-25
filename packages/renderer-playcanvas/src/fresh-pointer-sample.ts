import type { PointerState } from '@camera-slice/contracts';

/**
 * The PlayCanvas frame loop reads the mouse provider every frame.
 * Game-core slices the sample it is given, so a repeated read of the same
 * segment must be passed as null. The shell calls this before `simulation.update`.
 * The scene does not.
 */
export interface FreshPointerGate {
  push(latest: PointerState | null): PointerState | null;
}

interface SampleKey {
  sourceTimestampMs: number;
  processedTimestampMs: number;
  trackingState: PointerState['trackingState'];
  continuous: boolean;
  slashActive: boolean;
  x: number;
  y: number;
  previousX: number;
  previousY: number;
}

export function createFreshPointerGate(): FreshPointerGate {
  let previous: SampleKey | null = null;

  return {
    push(latest: PointerState | null): PointerState | null {
      if (!latest) {
        previous = null;
        return null;
      }
      const next = keyOf(latest);
      if (previous && sameKey(previous, next)) {
        return null;
      }
      previous = next;
      return latest;
    },
  };
}

function keyOf(pointer: PointerState): SampleKey {
  return {
    sourceTimestampMs: pointer.sourceTimestampMs,
    processedTimestampMs: pointer.processedTimestampMs,
    trackingState: pointer.trackingState,
    continuous: pointer.continuous,
    slashActive: pointer.slashActive,
    x: pointer.position.x,
    y: pointer.position.y,
    previousX: pointer.previousPosition.x,
    previousY: pointer.previousPosition.y,
  };
}

function sameKey(a: SampleKey, b: SampleKey): boolean {
  return (
    a.sourceTimestampMs === b.sourceTimestampMs &&
    a.processedTimestampMs === b.processedTimestampMs &&
    a.trackingState === b.trackingState &&
    a.continuous === b.continuous &&
    a.slashActive === b.slashActive &&
    a.x === b.x &&
    a.y === b.y &&
    a.previousX === b.previousX &&
    a.previousY === b.previousY
  );
}
