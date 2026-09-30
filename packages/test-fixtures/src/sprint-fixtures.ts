import type { GameConfig, NormalizedGameplayVec2 } from '@camera-slice/contracts';

/**
 * One hand-authored pointer sample in normalized gameplay space.
 * `sourceTimestampMs` is the replay clock. `continuous` and `slashActive`
 * are the pointer contract after derivation: the replay provider computes
 * them, and the fixture test asserts the derived state matches these fields.
 * `slashActive` is not an input the provider can force.
 */
export interface TimestampedPointerSample {
  sourceTimestampMs: number;
  position: NormalizedGameplayVec2;
  confidence: number;
  continuous: boolean;
  slashActive: boolean;
}

/** Stationary fruit the fixture slash is judged against. */
export interface FixtureFruit {
  id: string;
  position: NormalizedGameplayVec2;
  colliderRadius: number;
}

export type SprintFixtureId =
  | 'slow-move-no-slice'
  | 'fast-crossing-hit'
  | 'fast-near-miss'
  | 'discontinuity-across-fruit'
  | 'two-fruit-one-slash';

/** Versioned ADR-014 sequence plus the fruit and the expected slice ids. */
export interface SprintReplayFixture {
  id: SprintFixtureId;
  version: 1;
  coordinateSpace: 'normalized-game';
  fruit: readonly FixtureFruit[];
  samples: readonly TimestampedPointerSample[];
  /** Empty means the run must not emit `fruit-sliced`. */
  expectedSlicedFruitIds: readonly string[];
}

/**
 * World shared by every sprint fixture.
 * Distances are normalized gameplay units. Durations are milliseconds.
 * Speed is units per millisecond. Seed and this config are the determinism pair.
 */
export interface SprintReplaySession {
  seed: number;
  game: GameConfig;
  simulation: {
    gravity: number;
    fixedStepMs: number;
    maxStepsPerAdvance: number;
    missBelowY: number;
    despawnAfterMs: number;
    spawnIntervalMs: number;
    autoSpawn: boolean;
    pointsPerSlice: number;
    tangentTolerance: number;
    maxSegmentLength: number;
    fruit: {
      colliderRadius: number;
      launchSpeedMin: number;
      launchSpeedMax: number;
      launchVelocityXMin: number;
      launchVelocityXMax: number;
      angularVelocityMin: number;
      angularVelocityMax: number;
      spawnXMin: number;
      spawnXMax: number;
      spawnY: number;
      type: string;
    };
  };
}

/** ADR-014 payload accepted by the replay provider. `slashActive` stays off this wire. */
export interface ReplayProviderFixture {
  version: 1;
  coordinateSpace: 'normalized-game';
  samples: {
    t: number;
    x: number;
    y: number;
    confidence: number;
    continuous: boolean;
  }[];
}

/** Below `slash.minSpeed` (0.001): 1/32 unit over 64 ms is 1/2048. */
const slowStepX = 1 / 32;
const slowStepMs = 64;

const sampleConfidence = 0.98;

const centerFruit: FixtureFruit = {
  id: 'apple',
  position: { x: 0.5, y: 0.5 },
  colliderRadius: 0.125,
};

export const sprintReplaySession: SprintReplaySession = {
  seed: 1,
  game: {
    tracking: {
      minConfidence: 0.5,
      enterConfidence: 0.85,
      remainConfidence: 0.7,
      temporaryLossMs: 150,
      maxContinuousGapMs: 100,
      mirrorX: false,
      // Identity inset, and inert here. The replay path emits gameplay-space
      // samples and never runs the image -> gameplay transform, so no inset
      // value would change this fixture's output. It is identity only so the
      // literal satisfies `TrackingConfig`; do not read this as a reason to
      // keep it, and do not change it expecting a difference in the results.
      activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    pointerFilter: {},
    slash: {
      minSpeed: 0.001,
      pointerRadius: 0,
    },
  },
  simulation: {
    gravity: 0,
    fixedStepMs: 16,
    maxStepsPerAdvance: 4,
    missBelowY: 1.5,
    despawnAfterMs: 10_000,
    spawnIntervalMs: 1_000,
    autoSpawn: false,
    pointsPerSlice: 1,
    tangentTolerance: 0,
    maxSegmentLength: 2,
    fruit: {
      colliderRadius: centerFruit.colliderRadius,
      launchSpeedMin: 0,
      launchSpeedMax: 0,
      launchVelocityXMin: 0,
      launchVelocityXMax: 0,
      angularVelocityMin: 0,
      angularVelocityMax: 0,
      spawnXMin: 0.5,
      spawnXMax: 0.5,
      spawnY: 0.5,
      type: 'target',
    },
  },
};

/**
 * Crawl across the fruit slower than `minSpeed`.
 * Steps of 1/32 every 64 ms stay inside the 100 ms continuity window, so a
 * slice can only be refused because the speed gate stays closed.
 */
function slowMoveSamples(): TimestampedPointerSample[] {
  const samples: TimestampedPointerSample[] = [];
  for (let step = 0; step <= 16; step += 1) {
    samples.push({
      sourceTimestampMs: step * slowStepMs,
      position: { x: 0.25 + step * slowStepX, y: 0.5 },
      confidence: sampleConfidence,
      continuous: step > 0,
      slashActive: false,
    });
  }
  return samples;
}

const slowMoveNoSlice: SprintReplayFixture = {
  id: 'slow-move-no-slice',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: slowMoveSamples(),
  expectedSlicedFruitIds: [],
};

/**
 * Endpoints sit outside the collider. The 16 ms segment crosses the center
 * at 0.75 / 16 = 0.046875, above `minSpeed`.
 */
const fastCrossingHit: SprintReplayFixture = {
  id: 'fast-crossing-hit',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: [
    sampleAt(0, 0.125, 0.5, false, false),
    sampleAt(16, 0.875, 0.5, true, true),
  ],
  expectedSlicedFruitIds: ['apple'],
};

/**
 * Same fast timing, but the segment stops at x = 11/32.
 * The fruit surface is at x = 0.375, so the tip ends 1/32 short of it.
 */
const fastNearMiss: SprintReplayFixture = {
  id: 'fast-near-miss',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: [
    sampleAt(0, 0, 0.5, false, false),
    sampleAt(16, 11 / 32, 0.5, true, true),
  ],
  expectedSlicedFruitIds: [],
};

/**
 * Reacquisition from x = 0.25 to x = 0.875 would cross the fruit.
 * The 184 ms gap is past `maxContinuousGapMs`, and `continuous: false`
 * forbids connecting the samples. The raw length stays under `maxSegmentLength`,
 * so the length cap is not what rejects the hit.
 */
const discontinuityAcrossFruit: SprintReplayFixture = {
  id: 'discontinuity-across-fruit',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [centerFruit],
  samples: [
    sampleAt(0, 0.125, 0.5, false, false),
    sampleAt(16, 0.25, 0.5, true, true),
    sampleAt(200, 0.875, 0.5, false, false),
    sampleAt(216, 0.96875, 0.5, true, true),
  ],
  expectedSlicedFruitIds: [],
};

/**
 * One continuous segment crosses apple then orange.
 * Each fruit may emit one slice; the expected id list is that order.
 */
const twoFruitOneSlash: SprintReplayFixture = {
  id: 'two-fruit-one-slash',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [
    {
      id: 'apple',
      position: { x: 0.375, y: 0.5 },
      colliderRadius: 0.0625,
    },
    {
      id: 'orange',
      position: { x: 0.625, y: 0.5 },
      colliderRadius: 0.0625,
    },
  ],
  samples: [
    sampleAt(0, 0.125, 0.5, false, false),
    sampleAt(16, 0.875, 0.5, true, true),
  ],
  expectedSlicedFruitIds: ['apple', 'orange'],
};

export const sprintReplayFixtures: readonly SprintReplayFixture[] = [
  slowMoveNoSlice,
  fastCrossingHit,
  fastNearMiss,
  discontinuityAcrossFruit,
  twoFruitOneSlash,
];

/** Map a sprint fixture onto the versioned replay-provider payload. */
export function toReplayProviderFixture(fixture: SprintReplayFixture): ReplayProviderFixture {
  return {
    version: fixture.version,
    coordinateSpace: fixture.coordinateSpace,
    samples: fixture.samples.map((sample) => ({
      t: sample.sourceTimestampMs,
      x: sample.position.x,
      y: sample.position.y,
      confidence: sample.confidence,
      continuous: sample.continuous,
    })),
  };
}

function sampleAt(
  sourceTimestampMs: number,
  x: number,
  y: number,
  continuous: boolean,
  slashActive: boolean,
): TimestampedPointerSample {
  return {
    sourceTimestampMs,
    position: { x, y },
    confidence: sampleConfidence,
    continuous,
    slashActive,
  };
}
