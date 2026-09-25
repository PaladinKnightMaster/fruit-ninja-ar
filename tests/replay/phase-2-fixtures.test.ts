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
  phase2ReplayFixtures,
  sprintReplaySession,
  toPhase2ReplayProviderFixture,
} from '../../packages/test-fixtures/src/index';
import type {
  FixtureFruit,
  Phase2PointerSample,
  Phase2ReplayFixture,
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
  start: Phase2PointerSample,
  end: Phase2PointerSample,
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

function elapsedSpeed(start: Phase2PointerSample, end: Phase2PointerSample): number {
  const elapsedMs = end.sourceTimestampMs - start.sourceTimestampMs;
  return (
    Math.hypot(end.position.x - start.position.x, end.position.y - start.position.y) / elapsedMs
  );
}

async function play(fixture: Phase2ReplayFixture): Promise<PlayedFixture> {
  const replay = createReplayPointerProvider({
    maxContinuousGapMs: sprintReplaySession.game.tracking.maxContinuousGapMs,
    minSpeed: sprintReplaySession.game.slash.minSpeed,
    minConfidence: sprintReplaySession.game.tracking.minConfidence,
  });
  const payload: unknown = JSON.parse(JSON.stringify(toPhase2ReplayProviderFixture(fixture)));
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
    expect(Number.isFinite(state.sourceTimestampMs)).toBe(true);
    expect(state.sourceTimestampMs).toBe(sample.sourceTimestampMs);
    expect(state.position).toEqual(sample.position);
    expect(state.continuous).toBe(sample.continuous);
    expect(state.slashActive).toBe(sample.slashActive);
    expect(state.trackingState).toBe(sample.trackingState);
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
  expect(second.sim.score()).toBe(first.sim.score());
  expect(second.sim.fruits().map((fruit) => fruit.lifecycle)).toEqual(
    first.sim.fruits().map((fruit) => fruit.lifecycle),
  );
}

describe('phase 2 replay fixtures', () => {
  it('lists the three recorded paths and keeps the sprint set separate', () => {
    expect(phase2ReplayFixtures.map((fixture) => fixture.id)).toEqual([
      'phase2-slow-move-no-slice',
      'phase2-fast-slash',
      'phase2-tracking-loss-gap',
    ]);
  });

  it('does not slice a slow move that crosses the fruit', async () => {
    const fixture = fixtureById('phase2-slow-move-no-slice');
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
      expect(end.sourceTimestampMs).toBeGreaterThan(start.sourceTimestampMs);
      expect(elapsedSpeed(start, end)).toBeLessThan(sprintReplaySession.game.slash.minSpeed);
      expect(end.continuous).toBe(true);
      expect(end.slashActive).toBe(false);
      expect(end.trackingState).toBe('tracked');
      crossed = crossed || segmentHits(start, end, fruit);
    }

    expect(crossed).toBe(true);
    expect(fixture.expectedSlicedFruitIds).toEqual([]);
    expect(slicedFruitIds(first.events)).toEqual([]);
    expect(first.sim.fruits()[0]?.lifecycle).toBe('active');
    expect(first.sim.score()).toBe(0);
    expectSameSeedRepeats(first, second);
  });

  it('slices the expected fruit once on a fast slash', async () => {
    const fixture = fixtureById('phase2-fast-slash');
    const first = await play(fixture);
    const second = await play(fixture);
    const start = fixture.samples[0];
    const slash = fixture.samples[1];
    const fruit = fixture.fruit[0];
    if (!start || !slash || !fruit) {
      throw new Error('fast slash fixture is incomplete');
    }

    expect(slash.sourceTimestampMs).toBeGreaterThan(start.sourceTimestampMs);
    expect(elapsedSpeed(start, slash)).toBeGreaterThanOrEqual(sprintReplaySession.game.slash.minSpeed);
    expect(segmentHits(start, slash, fruit)).toBe(true);
    expect(fixture.expectedSlicedFruitIds).toEqual([fruit.id]);
    expect(slicedFruitIds(first.events)).toEqual([fruit.id]);
    expect(first.events.filter((event) => event.type === 'fruit-sliced')).toEqual([
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: fruit.id,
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

  it('does not slice across a tracking-loss gap that spans the fruit', async () => {
    const fixture = fixtureById('phase2-tracking-loss-gap');
    const wire = toPhase2ReplayProviderFixture(fixture);
    const first = await play(fixture);
    const second = await play(fixture);
    const start = fixture.samples[0];
    const approach = fixture.samples[1];
    const loss = fixture.samples[2];
    const reacquire = fixture.samples[3];
    const fruit = fixture.fruit[0];
    const reacquireState = first.states[3];
    if (!start || !approach || !loss || !reacquire || !fruit || !reacquireState) {
      throw new Error('tracking-loss fixture is incomplete');
    }

    const gapMs = reacquire.sourceTimestampMs - approach.sourceTimestampMs;
    const gapLength = Math.hypot(
      reacquire.position.x - approach.position.x,
      reacquire.position.y - approach.position.y,
    );

    expect(wire.samples.every((sample) => !('continuous' in sample))).toBe(true);
    expect(loss.trackingState).toBe('lost');
    expect(loss.confidence).toBe(approach.confidence);
    expect(loss.slashActive).toBe(false);
    expect(loss.continuous).toBe(false);
    expect(gapMs).toBeLessThanOrEqual(sprintReplaySession.game.tracking.maxContinuousGapMs);
    expect(gapMs).toBeGreaterThan(0);
    expect(gapLength).toBeLessThanOrEqual(sprintReplaySession.simulation.maxSegmentLength);
    expect(elapsedSpeed(approach, reacquire)).toBeGreaterThanOrEqual(
      sprintReplaySession.game.slash.minSpeed,
    );
    expect(segmentHits(approach, reacquire, fruit)).toBe(true);
    expect(segmentHits(start, approach, fruit)).toBe(false);
    expect(reacquire.continuous).toBe(false);
    expect(reacquire.slashActive).toBe(false);
    expect(reacquire.trackingState).toBe('tracked');
    expect(reacquireState.previousPosition).toEqual(reacquireState.position);
    expect(reacquireState.speed).toBe(0);
    expect(fixture.expectedSlicedFruitIds).toEqual([]);
    expect(slicedFruitIds(first.events)).toEqual([]);
    expect(first.sim.fruits()[0]?.lifecycle).toBe('active');
    expect(first.sim.score()).toBe(0);
    expectSameSeedRepeats(first, second);
  });
});

function fixtureById(id: Phase2ReplayFixture['id']): Phase2ReplayFixture {
  const fixture = phase2ReplayFixtures.find((candidate) => candidate.id === id);
  if (!fixture) {
    throw new Error(`missing phase 2 fixture ${id}`);
  }
  return fixture;
}
