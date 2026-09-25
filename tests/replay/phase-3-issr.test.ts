// tests/ is not a workspace package, so this file reaches the package entries by path.
import type { GameEvent, PointerState } from '../../packages/contracts/src/index';
import {
  DeterministicClock,
  SeededRandomSource,
  createPlayableSession,
  sweptSegmentCircle,
} from '../../packages/game-core/src/index';
import type { PlayableSession } from '../../packages/game-core/src/index';
import { createReplayPointerProvider } from '../../packages/input-replay/src/index';
import {
  issrReplayFixture,
  issrReplaySession,
  toIssrReplayProviderFixture,
} from '../../packages/test-fixtures/src/index';
import type {
  FixtureFruit,
  IssrAttempt,
  TimestampedPointerSample,
} from '../../packages/test-fixtures/src/index';
import { describe, expect, it } from 'vitest';

interface PlayedRecording {
  events: GameEvent[];
  session: PlayableSession;
  states: PointerState[];
}

function slicedFruitIds(events: readonly GameEvent[]): string[] {
  const ids: string[] = [];
  for (const event of events) {
    if (event.type === 'fruit-sliced') {
      ids.push(event.payload.fruitId);
    }
  }
  return ids;
}

function spawnedFruitIds(events: readonly GameEvent[]): string[] {
  const ids: string[] = [];
  for (const event of events) {
    if (event.type === 'fruit-spawned') {
      ids.push(event.fruitId);
    }
  }
  return ids;
}

function segmentHits(
  start: TimestampedPointerSample,
  end: TimestampedPointerSample,
  fruit: FixtureFruit,
): boolean {
  const allowedRadius = fruit.colliderRadius + issrReplaySession.game.slash.pointerRadius;
  return sweptSegmentCircle(
    start.position,
    end.position,
    fruit.position,
    allowedRadius,
    issrReplaySession.simulation.tangentTolerance,
  ).intersects;
}

function elapsedSpeed(start: TimestampedPointerSample, end: TimestampedPointerSample): number {
  const elapsedMs = end.sourceTimestampMs - start.sourceTimestampMs;
  return (
    Math.hypot(end.position.x - start.position.x, end.position.y - start.position.y) / elapsedMs
  );
}

function attemptSamples(attempt: IssrAttempt): {
  start: TimestampedPointerSample;
  end: TimestampedPointerSample;
} {
  const start = issrReplayFixture.samples[attempt.startSampleIndex];
  const end = issrReplayFixture.samples[attempt.endSampleIndex];
  if (!start || !end) {
    throw new Error(`${attempt.id} is missing a sample`);
  }
  return { start, end };
}

/**
 * ISSR = slices registered exactly once / intentional valid attempts.
 * A fruit counts once when its id appears in exactly one `fruit-sliced` event.
 * Miss paths are not attempts and are not passed in `validTargetIds`.
 */
function slicesRegisteredExactlyOnce(
  sliceIds: readonly string[],
  validTargetIds: readonly string[],
): number {
  const counted = new Set<string>();
  let registered = 0;
  for (const targetId of validTargetIds) {
    if (counted.has(targetId)) {
      continue;
    }
    counted.add(targetId);
    const registrations = sliceIds.filter((id) => id === targetId).length;
    if (registrations === 1) {
      registered += 1;
    }
  }
  return registered;
}

async function play(): Promise<PlayedRecording> {
  const replay = createReplayPointerProvider({
    maxContinuousGapMs: issrReplaySession.game.tracking.maxContinuousGapMs,
    minSpeed: issrReplaySession.game.slash.minSpeed,
    minConfidence: issrReplaySession.game.tracking.minConfidence,
  });
  const payload: unknown = JSON.parse(JSON.stringify(toIssrReplayProviderFixture(issrReplayFixture)));
  replay.load(payload);
  await replay.start();

  const states: PointerState[] = [];
  for (const sample of issrReplayFixture.samples) {
    const state = replay.step();
    expect(state).not.toBeNull();
    if (!state) {
      throw new Error(`ISSR replay ended before ${sample.sourceTimestampMs} ms`);
    }
    expect(Number.isFinite(state.position.x)).toBe(true);
    expect(Number.isFinite(state.position.y)).toBe(true);
    expect(Number.isFinite(state.previousPosition.x)).toBe(true);
    expect(Number.isFinite(state.previousPosition.y)).toBe(true);
    expect(Number.isFinite(state.sourceTimestampMs)).toBe(true);
    expect(state.sourceTimestampMs).toBe(sample.sourceTimestampMs);
    expect(state.position).toEqual(sample.position);
    expect(state.continuous).toBe(sample.continuous);
    expect(state.slashActive).toBe(sample.slashActive);
    expect(state.trackingState).toBe('tracked');
    states.push(state);
  }
  expect(replay.step()).toBeNull();

  const clock = new DeterministicClock(0);
  const session = createPlayableSession({
    clock,
    random: new SeededRandomSource(issrReplaySession.seed),
    config: issrReplaySession.game,
    simulation: issrReplaySession.simulation,
  });
  for (const fruit of issrReplayFixture.fruit) {
    session.spawnFruit({
      id: fruit.id,
      position: { x: fruit.position.x, y: fruit.position.y },
      velocity: { x: 0, y: 0 },
      colliderRadius: fruit.colliderRadius,
    });
  }

  const events: GameEvent[] = [];
  for (const state of states) {
    events.push(...session.update(state));
  }

  // A spawn interval of clock time must not add a collider the attempts did not name.
  const stepMs = issrReplaySession.simulation.fixedStepMs;
  for (let elapsedMs = 0; elapsedMs < issrReplaySession.simulation.spawnIntervalMs; elapsedMs += stepMs) {
    clock.advance(stepMs);
    events.push(...session.update(null));
  }

  return { events, session, states };
}

function expectSameSeedRepeats(first: PlayedRecording, second: PlayedRecording): void {
  expect(second.events).toEqual(first.events);
  expect(slicedFruitIds(second.events)).toEqual(slicedFruitIds(first.events));
  expect(second.session.score()).toBe(first.session.score());
  expect(second.session.fruits()).toEqual(first.session.fruits());
  expect(second.session.activeFruits()).toEqual(first.session.activeFruits());
}

describe('phase 3 ISSR replay', () => {
  it('registers each intentional valid attempt once and leaves misses unregistered', async () => {
    expect(issrReplaySession.simulation.autoSpawn).toBe(false);
    expect(issrReplaySession.seed).toBe(1);

    const first = await play();
    const second = await play();
    const validAttempts = issrReplayFixture.attempts.filter((attempt) => attempt.role === 'valid');
    const misses = issrReplayFixture.attempts.filter((attempt) => attempt.role === 'miss');
    const sliceIds = slicedFruitIds(first.events);
    const validTargetIds = validAttempts.map((attempt) => attempt.targetFruitId);

    for (const attempt of validAttempts) {
      const { start, end } = attemptSamples(attempt);
      const target = issrReplayFixture.fruit.find((fruit) => fruit.id === attempt.targetFruitId);
      if (!target) {
        throw new Error(`${attempt.id} has no spawned collider`);
      }
      expect(end.sourceTimestampMs).toBeGreaterThan(start.sourceTimestampMs);
      expect(elapsedSpeed(start, end)).toBeGreaterThanOrEqual(issrReplaySession.game.slash.minSpeed);
      expect(end.continuous).toBe(true);
      expect(end.slashActive).toBe(true);
      expect(segmentHits(start, end, target)).toBe(true);
      expect(sliceIds.filter((id) => id === attempt.targetFruitId)).toEqual([attempt.targetFruitId]);
    }

    for (const miss of misses) {
      const { start, end } = attemptSamples(miss);
      expect(end.sourceTimestampMs - start.sourceTimestampMs).toBeGreaterThan(0);
      expect(elapsedSpeed(start, end)).toBeGreaterThanOrEqual(issrReplaySession.game.slash.minSpeed);
      expect(end.slashActive).toBe(true);
      for (const fruit of issrReplayFixture.fruit) {
        expect(segmentHits(start, end, fruit)).toBe(false);
      }
      expect(
        first.events.filter(
          (event) => event.type === 'fruit-sliced' && event.payload.timestampMs === end.sourceTimestampMs,
        ),
      ).toEqual([]);
    }

    for (let index = 1; index < issrReplayFixture.samples.length; index += 1) {
      const previous = issrReplayFixture.samples[index - 1];
      const current = issrReplayFixture.samples[index];
      if (!previous || !current || current.continuous) {
        continue;
      }
      expect(current.sourceTimestampMs - previous.sourceTimestampMs).toBeGreaterThan(
        issrReplaySession.game.tracking.maxContinuousGapMs,
      );
      expect(current.slashActive).toBe(false);
    }

    for (const state of first.states) {
      if (state.continuous && state.slashActive) {
        continue;
      }
      expect(
        first.events.filter(
          (event) =>
            event.type === 'fruit-sliced' && event.payload.timestampMs === state.sourceTimestampMs,
        ),
      ).toEqual([]);
    }

    const intentionalValidAttempts = validAttempts.length;
    const registeredExactlyOnce = slicesRegisteredExactlyOnce(sliceIds, validTargetIds);
    const issr = registeredExactlyOnce / intentionalValidAttempts;

    expect(sliceIds).toEqual(['apple', 'orange', 'pear', 'kiwi']);
    expect(new Set(sliceIds).size).toBe(sliceIds.length);
    expect(registeredExactlyOnce).toBe(4);
    expect(intentionalValidAttempts).toBe(4);
    expect(issr).toBe(1);
    expect(first.events.filter((event) => event.type === 'fruit-sliced')).toEqual([
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'apple',
          timestampMs: 16,
          hitPoint: { x: 0.25, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.0625,
        },
      },
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'orange',
          timestampMs: 16,
          hitPoint: { x: 0.75, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.0625,
        },
      },
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'pear',
          timestampMs: 216,
          hitPoint: { x: 0.25, y: 0.75 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.0234375,
        },
      },
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'kiwi',
          timestampMs: 416,
          hitPoint: { x: 0.75, y: 0.25 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.0234375,
        },
      },
    ]);
    expect(spawnedFruitIds(first.events)).toEqual(issrReplayFixture.fruit.map((fruit) => fruit.id));
    expect(first.events.filter((event) => event.type === 'fruit-missed')).toEqual([]);
    expect(first.session.score()).toBe(4);
    expect(first.session.debugCounters().fruitsSliced).toBe(4);
    expect(first.session.debugCounters().duplicateHitAttemptsPrevented).toBe(0);
    expect(first.session.fruits().map((fruit) => [fruit.id, fruit.lifecycle])).toEqual([
      ['apple', 'sliced'],
      ['orange', 'sliced'],
      ['pear', 'sliced'],
      ['kiwi', 'sliced'],
      ['lemon', 'active'],
    ]);
    expect(first.session.activeFruits().map((fruit) => fruit.id)).toEqual(['lemon']);
    expectSameSeedRepeats(first, second);
  });
});
