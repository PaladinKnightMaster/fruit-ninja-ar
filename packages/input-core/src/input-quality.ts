import type { TrackingState } from '@camera-slice/contracts';

/**
 * Recent input-age samples kept for the median and p95.
 * 256 samples is about eight seconds at 30 Hz. Older samples leave the window.
 */
export const inputAgeSampleCapacity = 256;

/**
 * Input age is `processedTimestampMs - sourceTimestampMs` for one emitted pointer.
 * `inputAgeMedianMs` and `inputAgeP95Ms` cover the bounded window. Both are null
 * until a finite age is recorded. `trackingTransitions` counts changes of
 * `TrackingState`, including the first leave from `searching`.
 */
export interface InputQualitySnapshot {
  inputAgeMedianMs: number | null;
  inputAgeP95Ms: number | null;
  sampleCount: number;
  trackingTransitions: number;
}

export interface InputQualityTracker {
  reset(): void;
  /** Ignore a non-finite age so it cannot enter the median or p95. */
  recordAge(ageMs: number): void;
  noteTrackingState(state: TrackingState): void;
  snapshot(): InputQualitySnapshot;
}

/**
 * Bounded input-age window and a tracking-transition counter.
 * Median is the middle sample, or the mean of the two central samples when
 * the count is even. p95 is the nearest-rank percentile: `ceil(0.95 * n)`.
 */
export function createInputQualityTracker(
  capacity: number = inputAgeSampleCapacity,
): InputQualityTracker {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error('Input age sample capacity must be a positive integer.');
  }
  const ages = new Array<number>(capacity);
  let count = 0;
  let write = 0;
  let transitions = 0;
  let trackingState: TrackingState = 'searching';

  return {
    reset(): void {
      count = 0;
      write = 0;
      transitions = 0;
      trackingState = 'searching';
    },
    recordAge(ageMs: number): void {
      if (!Number.isFinite(ageMs)) {
        return;
      }
      if (count < capacity) {
        ages[count] = ageMs;
        count += 1;
        return;
      }
      ages[write] = ageMs;
      write = (write + 1) % capacity;
    },
    noteTrackingState(state: TrackingState): void {
      if (state === trackingState) {
        return;
      }
      trackingState = state;
      transitions += 1;
    },
    snapshot(): InputQualitySnapshot {
      if (count === 0) {
        return {
          inputAgeMedianMs: null,
          inputAgeP95Ms: null,
          sampleCount: 0,
          trackingTransitions: transitions,
        };
      }
      const sorted = ages.slice(0, count).sort((left, right) => left - right);
      return {
        inputAgeMedianMs: medianOfSorted(sorted),
        inputAgeP95Ms: nearestRank(sorted, 0.95),
        sampleCount: count,
        trackingTransitions: transitions,
      };
    },
  };
}

function medianOfSorted(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return at(sorted, mid);
  }
  return (at(sorted, mid - 1) + at(sorted, mid)) / 2;
}

/** Nearest-rank percentile. `p` is a fraction in (0, 1]. */
function nearestRank(sorted: readonly number[], p: number): number {
  const rank = Math.ceil(p * sorted.length);
  const index = Math.min(sorted.length, Math.max(1, rank)) - 1;
  return at(sorted, index);
}

function at(sorted: readonly number[], index: number): number {
  const value = sorted[index];
  if (value === undefined) {
    throw new Error('Input age summary index is outside the sample window.');
  }
  return value;
}
