// tests/ is not a workspace package, so this file reaches the package entries by path.
import type { GameEvent, PointerState } from '../../packages/contracts/src/index';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
  sweptSegmentCircle,
} from '../../packages/game-core/src/index';
import type { GameSimulation } from '../../packages/game-core/src/index';
import { createReplayPointerProvider } from '../../packages/input-replay/src/index';
import {
  sprintReplayFixtures,
  sprintReplaySession,
  toReplayProviderFixture,
} from '../../packages/test-fixtures/src/index';
import type {
  FixtureFruit,
  SprintReplayFixture,
  TimestampedPointerSample,
} from '../../packages/test-fixtures/src/index';
import { describe, expect, it } from 'vitest';

interface PlayedFixture {
  events: GameEvent[];
  sim: GameSimulation;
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

function segmentHits(
  start: TimestampedPointerSample,
  end: TimestampedPointerSample,
  fruit: FixtureFruit,
): boolean {
  const allowedRadius = fruit.colliderRadius + sprintReplaySession.game.slash.pointerRadius;
  return sweptSegmentCircle(
    start.position,
    end.position,
    fruit.position,
    allowedRadius,
    sprintReplaySession.simulation.tangentTolerance,
  ).intersects;
}

function elapsedSpeed(start: TimestampedPointerSample, end: TimestampedPointerSample): number {
  const elapsedMs = end.sourceTimestampMs - start.sourceTimestampMs;
  return (
    Math.hypot(end.position.x - start.position.x, end.position.y - start.position.y) / elapsedMs
  );
}

async function play(fixture: SprintReplayFixture): Promise<PlayedFixture> {
  const replay = createReplayPointerProvider({
    maxContinuousGapMs: sprintReplaySession.game.tracking.maxContinuousGapMs,
    minSpeed: sprintReplaySession.game.slash.minSpeed,
    minConfidence: sprintReplaySession.game.tracking.minConfidence,
  });
  const payload: unknown = JSON.parse(JSON.stringify(toReplayProviderFixture(fixture)));
  replay.load(payload);
  await replay.start();

  const states: PointerState[] = [];
  for (const sample of fixture.samples) {
    const state = replay.step();
    expect(state).not.toBeNull();
    if (!state) {
      throw new Error(`${fixture.id} ended before ${sample.sourceTimestampMs} ms`);
    }
    expect(Number.isFinite(state.position.x)).toBe(true);
    expect(Number.isFinite(state.position.y)).toBe(true);
    expect(Number.isFinite(state.previousPosition.x)).toBe(true);
    expect(Number.isFinite(state.previousPosition.y)).toBe(true);
    expect(state.sourceTimestampMs).toBe(sample.sourceTimestampMs);
    expect(state.position).toEqual(sample.position);
    expect(state.continuous).toBe(sample.continuous);
    expect(state.slashActive).toBe(sample.slashActive);
    expect(state.trackingState).toBe('tracked');
    states.push(state);
  }
  expect(replay.step()).toBeNull();

  const sim = createGameSimulation({
    clock: new DeterministicClock(0),
    random: new SeededRandomSource(sprintReplaySession.seed),
    config: sprintReplaySession.game,
    simulation: sprintReplaySession.simulation,
  });
  for (const fruit of fixture.fruit) {
    sim.spawnFruit({
      id: fruit.id,
      position: { x: fruit.position.x, y: fruit.position.y },
      velocity: { x: 0, y: 0 },
      colliderRadius: fruit.colliderRadius,
    });
  }

  const events: GameEvent[] = [];
  for (const state of states) {
    events.push(...sim.update(state));
  }
  return { events, sim, states };
}

function expectSameSeedRepeats(first: PlayedFixture, second: PlayedFixture): void {
  expect(second.events).toEqual(first.events);
  expect(slicedFruitIds(second.events)).toEqual(slicedFruitIds(first.events));
}

describe('sprint replay fixtures', () => {
  it('lists the five first-sprint cases', () => {
    expect(sprintReplayFixtures.map((fixture) => fixture.id)).toEqual([
      'slow-move-no-slice',
      'fast-crossing-hit',
      'fast-near-miss',
      'discontinuity-across-fruit',
      'two-fruit-one-slash',
    ]);
  });

  it('does not slice a slow move that crosses the fruit', async () => {
    const fixture = fixtureById('slow-move-no-slice');
    const first = await play(fixture);
    const second = await play(fixture);
    const fruit = fixture.fruit[0];
    if (!fruit) {
      throw new Error('slow fixture needs a fruit');
    }

    let crossed = false;
    for (let index = 1; index < fixture.samples.length; index += 1) {
      const start = fixture.samples[index - 1];
      const end = fixture.samples[index];
      if (!start || !end) {
        throw new Error('slow fixture is missing a sample');
      }
      expect(elapsedSpeed(start, end)).toBeLessThan(sprintReplaySession.game.slash.minSpeed);
      expect(end.continuous).toBe(true);
      expect(end.slashActive).toBe(false);
      crossed = crossed || segmentHits(start, end, fruit);
    }

    expect(crossed).toBe(true);
    expect(slicedFruitIds(first.events)).toEqual([]);
    expect(first.sim.fruits()[0]?.lifecycle).toBe('active');
    expect(first.sim.score()).toBe(0);
    expectSameSeedRepeats(first, second);
  });

  it('slices the fruit once on a fast crossing', async () => {
    const fixture = fixtureById('fast-crossing-hit');
    const first = await play(fixture);
    const second = await play(fixture);
    const start = fixture.samples[0];
    const slash = fixture.samples[1];
    const fruit = fixture.fruit[0];
    if (!start || !slash || !fruit) {
      throw new Error('fast crossing fixture is incomplete');
    }

    expect(elapsedSpeed(start, slash)).toBeGreaterThanOrEqual(sprintReplaySession.game.slash.minSpeed);
    expect(segmentHits(start, slash, fruit)).toBe(true);
    expect(slicedFruitIds(first.events)).toEqual(['apple']);
    expect(first.events.filter((event) => event.type === 'fruit-sliced')).toEqual([
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'apple',
          timestampMs: slash.sourceTimestampMs,
          hitPoint: { x: 0.5, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.046875,
        },
      },
    ]);
    expect(first.sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(first.sim.score()).toBe(1);
    expectSameSeedRepeats(first, second);
  });

  it('does not slice a fast segment that stops before the fruit', async () => {
    const fixture = fixtureById('fast-near-miss');
    const first = await play(fixture);
    const second = await play(fixture);
    const start = fixture.samples[0];
    const slash = fixture.samples[1];
    const fruit = fixture.fruit[0];
    if (!start || !slash || !fruit) {
      throw new Error('near miss fixture is incomplete');
    }

    expect(slash.slashActive).toBe(true);
    expect(elapsedSpeed(start, slash)).toBeGreaterThanOrEqual(sprintReplaySession.game.slash.minSpeed);
    expect(segmentHits(start, slash, fruit)).toBe(false);
    expect(slicedFruitIds(first.events)).toEqual([]);
    expect(first.sim.fruits()[0]?.lifecycle).toBe('active');
    expect(first.sim.score()).toBe(0);
    expectSameSeedRepeats(first, second);
  });

  it('does not slice across a discontinuity that spans the fruit', async () => {
    const fixture = fixtureById('discontinuity-across-fruit');
    const first = await play(fixture);
    const second = await play(fixture);
    const approach = fixture.samples[1];
    const gap = fixture.samples[2];
    const fruit = fixture.fruit[0];
    if (!approach || !gap || !fruit) {
      throw new Error('discontinuity fixture is incomplete');
    }

    const gapMs = gap.sourceTimestampMs - approach.sourceTimestampMs;
    const gapLength = Math.hypot(gap.position.x - approach.position.x, gap.position.y - approach.position.y);

    expect(gapMs).toBeGreaterThan(sprintReplaySession.game.tracking.maxContinuousGapMs);
    expect(gapLength).toBeLessThanOrEqual(sprintReplaySession.simulation.maxSegmentLength);
    expect(gap.continuous).toBe(false);
    expect(gap.slashActive).toBe(false);
    expect(segmentHits(approach, gap, fruit)).toBe(true);
    expect(slicedFruitIds(first.events)).toEqual([]);
    expect(first.sim.fruits()[0]?.lifecycle).toBe('active');
    expect(first.sim.score()).toBe(0);
    expectSameSeedRepeats(first, second);
  });

  it('slices two fruit once each from one slash', async () => {
    const fixture = fixtureById('two-fruit-one-slash');
    const first = await play(fixture);
    const second = await play(fixture);
    const start = fixture.samples[0];
    const slash = fixture.samples[1];
    if (!start || !slash) {
      throw new Error('two-fruit fixture is incomplete');
    }

    expect(elapsedSpeed(start, slash)).toBeGreaterThanOrEqual(sprintReplaySession.game.slash.minSpeed);
    for (const fruit of fixture.fruit) {
      expect(segmentHits(start, slash, fruit)).toBe(true);
    }
    expect(slicedFruitIds(first.events)).toEqual(['apple', 'orange']);
    expect(new Set(slicedFruitIds(first.events)).size).toBe(2);
    expect(first.sim.fruits().map((fruit) => fruit.lifecycle)).toEqual(['sliced', 'sliced']);
    expect(first.sim.score()).toBe(2);
    expectSameSeedRepeats(first, second);
  });
});

function fixtureById(id: SprintReplayFixture['id']): SprintReplayFixture {
  const fixture = sprintReplayFixtures.find((candidate) => candidate.id === id);
  if (!fixture) {
    throw new Error(`missing sprint fixture ${id}`);
  }
  return fixture;
}
