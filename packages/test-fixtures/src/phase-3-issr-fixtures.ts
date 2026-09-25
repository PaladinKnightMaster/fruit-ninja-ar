import type {
  FixtureFruit,
  ReplayProviderFixture,
  SprintReplaySession,
  TimestampedPointerSample,
} from './sprint-fixtures';
import { sprintReplaySession } from './sprint-fixtures';

/**
 * One annotated path in the controlled ISSR recording.
 * A `valid` attempt is a deliberate segment that crosses `targetFruitId`.
 * A `miss` is a fast segment that crosses no spawned collider, so it is not
 * an intentional valid attempt and must not become a registered slice.
 * See `docs/01-product/05-success-metrics-and-telemetry.md`.
 */
export interface IssrAttempt {
  id: string;
  role: 'valid' | 'miss';
  targetFruitId: string;
  startSampleIndex: number;
  endSampleIndex: number;
}

export interface IssrReplayFixture {
  id: 'phase3-intentional-slice-success';
  version: 1;
  coordinateSpace: 'normalized-game';
  fruit: readonly FixtureFruit[];
  samples: readonly TimestampedPointerSample[];
  attempts: readonly IssrAttempt[];
}

/**
 * Same tunables as the sprint replay world, with auto-spawn forced off.
 * The test places every collider through `spawnFruit`, so the attempt
 * annotations stay the known targets. Seed and this config are the pair
 * that must repeat the collision output.
 */
export const issrReplaySession: SprintReplaySession = {
  seed: sprintReplaySession.seed,
  game: sprintReplaySession.game,
  simulation: {
    ...sprintReplaySession.simulation,
    autoSpawn: false,
    fruit: { ...sprintReplaySession.simulation.fruit },
  },
};

/** Inside the sprint continuity window. Speed is distance over this gap. */
const slashStepMs = 16;

/**
 * Past `tracking.maxContinuousGapMs` (100), so the next gesture cannot
 * connect to the previous slash. Matches the sprint discontinuity gap.
 */
const reacquireGapMs = 184;

const colliderRadius = 0.0625;
const sampleConfidence = 0.98;

const apple: FixtureFruit = {
  id: 'apple',
  position: { x: 0.25, y: 0.5 },
  colliderRadius,
};

const orange: FixtureFruit = {
  id: 'orange',
  position: { x: 0.75, y: 0.5 },
  colliderRadius,
};

const pear: FixtureFruit = {
  id: 'pear',
  position: { x: 0.25, y: 0.75 },
  colliderRadius,
};

const kiwi: FixtureFruit = {
  id: 'kiwi',
  position: { x: 0.75, y: 0.25 },
  colliderRadius,
};

const lemon: FixtureFruit = {
  id: 'lemon',
  position: { x: 0.75, y: 0.75 },
  colliderRadius,
};

/** Start of gesture `index`. The break before it is `reacquireGapMs`. */
function gestureStartMs(index: number): number {
  return index * (reacquireGapMs + slashStepMs);
}

/**
 * Four intentional valid attempts and two fast misses.
 * Each valid target is the point on its segment closest to the center,
 * and both endpoints sit outside that collider.
 * The 16 ms gaps are above `slash.minSpeed`. The 184 ms breaks are not slashes.
 */
export const issrReplayFixture: IssrReplayFixture = {
  id: 'phase3-intentional-slice-success',
  version: 1,
  coordinateSpace: 'normalized-game',
  fruit: [apple, orange, pear, kiwi, lemon],
  samples: [
    // One slash crosses apple then orange. Two attempts, one segment.
    sampleAt(gestureStartMs(0), 0, 0.5, false, false),
    sampleAt(gestureStartMs(0) + slashStepMs, 1, 0.5, true, true),
    sampleAt(gestureStartMs(1), 0.0625, 0.75, false, false),
    sampleAt(gestureStartMs(1) + slashStepMs, 0.4375, 0.75, true, true),
    sampleAt(gestureStartMs(2), 0.5625, 0.25, false, false),
    sampleAt(gestureStartMs(2) + slashStepMs, 0.9375, 0.25, true, true),
    // Stops 0.125 short of the lemon center. The 0.0625 radius is not reached.
    sampleAt(gestureStartMs(3), 0.5, 0.75, false, false),
    sampleAt(gestureStartMs(3) + slashStepMs, 0.625, 0.75, true, true),
    // Vertical line at x = 1/16. Apple's center is 0.1875 away, outside the radius.
    sampleAt(gestureStartMs(4), 0.0625, 0.25, false, false),
    sampleAt(gestureStartMs(4) + slashStepMs, 0.0625, 0.75, true, true),
  ],
  attempts: [
    { id: 'apple-crossing', role: 'valid', targetFruitId: 'apple', startSampleIndex: 0, endSampleIndex: 1 },
    { id: 'orange-crossing', role: 'valid', targetFruitId: 'orange', startSampleIndex: 0, endSampleIndex: 1 },
    { id: 'pear-crossing', role: 'valid', targetFruitId: 'pear', startSampleIndex: 2, endSampleIndex: 3 },
    { id: 'kiwi-crossing', role: 'valid', targetFruitId: 'kiwi', startSampleIndex: 4, endSampleIndex: 5 },
    { id: 'lemon-near-miss', role: 'miss', targetFruitId: 'lemon', startSampleIndex: 6, endSampleIndex: 7 },
    { id: 'beside-apple', role: 'miss', targetFruitId: 'apple', startSampleIndex: 8, endSampleIndex: 9 },
  ],
};

/** Map the ISSR recording onto the versioned replay-provider payload. */
export function toIssrReplayProviderFixture(fixture: IssrReplayFixture): ReplayProviderFixture {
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
