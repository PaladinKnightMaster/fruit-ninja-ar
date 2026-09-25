import type { TrackingState } from '@camera-slice/contracts';
import type { FixtureFruit, TimestampedPointerSample } from './sprint-fixtures';

/**
 * One recorded pointer sample in normalized gameplay space.
 * `sourceTimestampMs` is the replay clock. `continuous` and `slashActive`
 * are the pointer contract after derivation. The replay provider computes
 * them from timestamps and `trackingState`; the fixture test asserts the
 * derived state matches these fields. `slashActive` is not on the wire.
 */
export interface Phase2PointerSample extends TimestampedPointerSample {
  trackingState: TrackingState;
}

export type Phase2FixtureId =
  | 'phase2-slow-move-no-slice'
  | 'phase2-fast-slash'
  | 'phase2-tracking-loss-gap';

/** Versioned ADR-014 sequence plus the fruit and the expected slice ids. */
export interface Phase2ReplayFixture {
  id: Phase2FixtureId;
  version: 1;
  coordinateSpace: 'normalized-game';
  fruit: readonly FixtureFruit[];
  samples: readonly Phase2PointerSample[];
  /** Empty means the run must not emit `fruit-sliced`. */
  expectedSlicedFruitIds: readonly string[];
}

/**
 * Payload the replay provider accepts.
 * `continuous` stays off this wire so a recorded `false` cannot be what
 * rejects a segment. Tracking loss and the speed gate have to do that.
 */
export interface Phase2ReplayProviderFixture {
  version: 1;
  coordinateSpace: 'normalized-game';
  samples: {
    t: number;
    x: number;
    y: number;
    confidence: number;
    trackingState: TrackingState;
  }[];
}

/** Below `slash.minSpeed` (0.001): 1/32 unit over 64 ms is 1/2048. */
const slowStep = 1 / 32;
const slowStepMs = 64;

const sampleConfidence = 0.98;

const centerFruit: FixtureFruit = {
  id: 'apple',
  position: { x: 0.5, y: 0.5 },
  colliderRadius: 0.125,
};

/**
 * Crawl downward through the fruit slower than `minSpeed`.
 * Steps of 1/32 every 64 ms stay inside the 100 ms continuity window, so a
 * slice can only be refused because the speed gate stays closed.
 */
function slowMoveSamples(): Phase2PointerSample[] {
  const samples: Phase2PointerSample[] = [];
  for (let step = 0; step <= 16; step += 1) {
    samples.push(
      sampleAt(step * slowStepMs, 0.5, 0.25 + step * slowStep, step > 0, false, 'tracked'),
    );
  }
  return samples;
}

const slowMoveNoSlice: Phase2ReplayFixture = {
  id: 'phase2-slow-move-no-slice',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: slowMoveSamples(),
  expectedSlicedFruitIds: [],
};

/**
 * Endpoints sit outside the collider. The 16 ms segment crosses the center
 * at 0.75 / 16 = 0.046875, above `minSpeed`. One fruit, one slice.
 */
const fastSlash: Phase2ReplayFixture = {
  id: 'phase2-fast-slash',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: [
    sampleAt(0, 0.125, 0.5, false, false, 'tracked'),
    sampleAt(16, 0.875, 0.5, true, true, 'tracked'),
  ],
  expectedSlicedFruitIds: ['apple'],
};

/**
 * Reacquisition from x = 0.25 to x = 0.875 would cross the fruit.
 * The 32 ms gap stays inside `maxContinuousGapMs`, and the 0.625 length
 * stays inside `maxSegmentLength`. Confidence on the lost sample matches
 * the tracked samples, so the confidence gate is not what opens the gap.
 * `trackingState: 'lost'` is what forbids the connecting segment.
 */
const trackingLossGap: Phase2ReplayFixture = {
  id: 'phase2-tracking-loss-gap',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: [
    sampleAt(0, 0.125, 0.5, false, false, 'tracked'),
    sampleAt(16, 0.25, 0.5, true, true, 'tracked'),
    sampleAt(32, 0.25, 0.5, false, false, 'lost'),
    sampleAt(48, 0.875, 0.5, false, false, 'tracked'),
  ],
  expectedSlicedFruitIds: [],
};

export const phase2ReplayFixtures: readonly Phase2ReplayFixture[] = [
  slowMoveNoSlice,
  fastSlash,
  trackingLossGap,
];

/** Map a Phase 2 fixture onto the versioned replay-provider payload. */
export function toPhase2ReplayProviderFixture(
  fixture: Phase2ReplayFixture,
): Phase2ReplayProviderFixture {
  return {
    version: fixture.version,
    coordinateSpace: fixture.coordinateSpace,
    samples: fixture.samples.map((sample) => ({
      t: sample.sourceTimestampMs,
      x: sample.position.x,
      y: sample.position.y,
      confidence: sample.confidence,
      trackingState: sample.trackingState,
    })),
  };
}

function sampleAt(
  sourceTimestampMs: number,
  x: number,
  y: number,
  continuous: boolean,
  slashActive: boolean,
  trackingState: TrackingState,
  confidence = sampleConfidence,
): Phase2PointerSample {
  return {
    sourceTimestampMs,
    position: { x, y },
    confidence,
    continuous,
    slashActive,
    trackingState,
  };
}
