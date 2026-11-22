import type { GameEvent } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit, sample, slashThrough } from '../test/harness';
import {
  DeterministicClock,
  SeededRandomSource,
  createPlayableSession,
  defaultSimulationConfig,
} from './index';
import type { PlayableSession } from './index';

function sessionWith(
  simulation: ReturnType<typeof quietWorld>,
  slash?: { minSpeed?: number; pointerRadius?: number },
  seed = 1,
) {
  const clock = new DeterministicClock(0);
  const session = createPlayableSession({
    clock,
    random: new SeededRandomSource(seed),
    config: gameplayConfig(slash),
    simulation,
  });
  return { clock, session };
}

function slices(events: readonly GameEvent[]): GameEvent[] {
  return events.filter((event) => event.type === 'fruit-sliced');
}

function spawnedIds(events: readonly GameEvent[]): string[] {
  const ids: string[] = [];
  for (const event of events) {
    if (event.type === 'fruit-spawned') {
      ids.push(event.fruitId);
    }
  }
  return ids;
}

function advance(
  clock: DeterministicClock,
  session: PlayableSession,
  totalMs: number,
  stepMs: number,
): GameEvent[] {
  const events: GameEvent[] = [];
  let remainingMs = totalMs;
  while (remainingMs > 0) {
    const stepMsClamped = Math.min(stepMs, remainingMs);
    clock.advance(stepMsClamped);
    events.push(...session.update(null));
    remainingMs -= stepMsClamped;
  }
  return events;
}

describe('playable session', () => {
  it('spawns more than one fruit over time and leaves the default auto-spawn flag off', () => {
    expect(defaultSimulationConfig.autoSpawn).toBe(false);
    const { clock, session } = sessionWith(
      quietWorld({
        autoSpawn: true,
        spawnIntervalMs: 100,
        fixedStepMs: 50,
        maxStepsPerAdvance: 4,
        gravity: 0,
        missBelowY: 5,
      }),
    );

    const events = advance(clock, session, 200, 200);

    expect(spawnedIds(events)).toEqual(['fruit-1', 'fruit-2']);
    expect(session.fruits().map((fruit) => fruit.id)).toEqual(['fruit-1', 'fruit-2']);
    expect(session.activeFruits().map((fruit) => fruit.id)).toEqual(['fruit-1', 'fruit-2']);
    expect(session.score()).toBe(0);
    expect(defaultSimulationConfig.autoSpawn).toBe(false);
  });

  it('spawns more than one fruit with the default playable config', () => {
    const clock = new DeterministicClock(0);
    const session = createPlayableSession({
      clock,
      random: new SeededRandomSource(1),
    });
    const stepMs = defaultSimulationConfig.fixedStepMs * defaultSimulationConfig.maxStepsPerAdvance;
    let spawned = 0;
    let peakActive = 0;
    const totalMs = defaultSimulationConfig.spawnIntervalMs * 2;

    for (let elapsedMs = 0; elapsedMs < totalMs; elapsedMs += stepMs) {
      clock.advance(stepMs);
      for (const event of session.update(null)) {
        if (event.type === 'fruit-spawned') {
          spawned += 1;
        }
      }
      peakActive = Math.max(peakActive, session.activeFruits().length);
    }

    expect(spawned).toBeGreaterThan(1);
    expect(peakActive).toBeGreaterThan(1);
    expect(defaultSimulationConfig.autoSpawn).toBe(false);
  });

  it('launches multi-fruit salvos with staggered starter depths and distinct max heights when maxSpawnWaveSize > 1', () => {
    const clock = new DeterministicClock(0);
    const session = createPlayableSession({
      clock,
      random: new SeededRandomSource(3),
    });
    const stepMs = defaultSimulationConfig.fixedStepMs;
    const waveIntervals = 6;
    const totalSteps =
      Math.ceil((defaultSimulationConfig.spawnIntervalMs * waveIntervals + 1800) / stepMs);
    const waves: { ids: string[]; starterYs: number[]; starterVys: number[] }[] = [];

    for (let step = 0; step < totalSteps; step += 1) {
      clock.advance(stepMs);
      const events = session.update(null);
      const spawnedIds = events
        .filter((event) => event.type === 'fruit-spawned')
        .map((event) => event.fruitId);
      if (spawnedIds.length >= 2) {
        const spawnedFruits = session
          .fruits()
          .filter((fruit) => spawnedIds.includes(fruit.id));
        waves.push({
          ids: spawnedIds,
          starterYs: spawnedFruits.map((fruit) => fruit.position.y),
          starterVys: spawnedFruits.map((fruit) => fruit.velocity.y),
        });
      }
    }

    expect(waves.length).toBeGreaterThan(0);
    const recordedApexes = session.spawnApexes();
    for (const wave of waves) {
      expect(Math.abs((wave.starterYs[0] ?? 0) - (wave.starterYs[1] ?? 0))).toBeGreaterThan(0.05);
      expect(Math.abs((wave.starterVys[0] ?? 0) - (wave.starterVys[1] ?? 0))).toBeGreaterThan(
        0.00003,
      );
      const waveApexes = wave.ids
        .map((id) => recordedApexes.find((entry) => entry.fruitId === id)?.apexY)
        .filter((value): value is number => value !== undefined);
      if (waveApexes.length >= 2) {
        expect(Math.abs((waveApexes[0] ?? 0) - (waveApexes[1] ?? 0))).toBeGreaterThan(0.06);
      }
    }
  });

  it('removes a missed fruit from the active set and then from the world', () => {
    const { clock, session } = sessionWith(
      quietWorld({
        autoSpawn: false,
        gravity: 0,
        missBelowY: 1.5,
        fixedStepMs: 16,
        despawnAfterMs: 32,
      }),
    );
    session.spawnFruit({
      ...restingFruit('fallen', { x: 0.4, y: 1.4 }),
      velocity: { x: 0, y: 0.01 },
    });
    session.spawnFruit(restingFruit('aloft', { x: 0.6, y: 0.4 }));

    clock.advance(16);
    const events = session.update(null);

    expect(events).toEqual([
      { type: 'fruit-spawned', fruitId: 'fallen' },
      { type: 'fruit-spawned', fruitId: 'aloft' },
      { type: 'fruit-missed', fruitId: 'fallen' },
    ]);
    expect(session.activeFruits().map((fruit) => fruit.id)).toEqual(['aloft']);
    expect(session.fruits().map((fruit) => [fruit.id, fruit.lifecycle])).toEqual([
      ['fallen', 'missed'],
      ['aloft', 'active'],
    ]);
    expect(session.score()).toBe(0);

    clock.advance(16);
    expect(session.update(null)).toEqual([]);
    expect(session.fruits().map((fruit) => fruit.id)).toEqual(['fallen', 'aloft']);

    clock.advance(16);
    expect(session.update(null)).toEqual([]);
    expect(session.fruits().map((fruit) => fruit.id)).toEqual(['aloft']);
    expect(session.activeFruits().map((fruit) => fruit.id)).toEqual(['aloft']);
    expect(session.score()).toBe(0);
  });

  it('does not slice a missed fruit that a later slash still crosses', () => {
    const { clock, session } = sessionWith(
      quietWorld({
        autoSpawn: false,
        gravity: 0,
        missBelowY: 1.5,
        fixedStepMs: 16,
        despawnAfterMs: 10_000,
      }),
    );
    session.spawnFruit({
      ...restingFruit('fallen', { x: 0.5, y: 1.4 }),
      velocity: { x: 0, y: 0.01 },
    });
    clock.advance(16);
    session.update(null);

    const events = session.update(
      sample({
        previousPosition: { x: 0, y: 1.56 },
        position: { x: 1, y: 1.56 },
        speed: 0.02,
        sourceTimestampMs: 16,
      }),
    );

    expect(slices(events)).toEqual([]);
    expect(session.score()).toBe(0);
    expect(session.activeFruits()).toEqual([]);
    expect(session.fruits()[0]?.lifecycle).toBe('missed');
  });

  it('lets one continuous slash slice every fruit it crosses, once each', () => {
    const { session } = sessionWith(quietWorld({ autoSpawn: false, pointsPerSlice: 5 }));
    session.spawnFruit(restingFruit('a', { x: 0.3, y: 0.5 }));
    session.spawnFruit(restingFruit('b', { x: 0.7, y: 0.5 }));
    session.spawnFruit(restingFruit('c', { x: 0.5, y: 0.9 }));

    const first = session.update(slashThrough(12));

    expect(slices(first)).toEqual([
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'a',
          timestampMs: 12,
          hitPoint: { x: 0.3, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.02,
        },
      },
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'b',
          timestampMs: 12,
          hitPoint: { x: 0.7, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.02,
        },
      },
    ]);
    expect(session.score()).toBe(10);
    expect(session.activeFruits().map((fruit) => fruit.id)).toEqual(['c']);
    expect(session.fruits().map((fruit) => [fruit.id, fruit.lifecycle])).toEqual([
      ['a', 'sliced'],
      ['b', 'sliced'],
      ['c', 'active'],
    ]);

    expect(slices(session.update(slashThrough(20)))).toEqual([]);
    expect(session.score()).toBe(10);
    expect(session.activeFruits().map((fruit) => fruit.id)).toEqual(['c']);
  });

  it('does not score or slice when the slash is not continuous', () => {
    const { session } = sessionWith(quietWorld({ autoSpawn: false, maxSegmentLength: 100 }));
    session.spawnFruit(restingFruit('a', { x: 0.3, y: 0.5 }));
    session.spawnFruit(restingFruit('b', { x: 0.7, y: 0.5 }));

    const events = session.update(
      sample({
        previousPosition: { x: -10, y: 0.5 },
        position: { x: 10, y: 0.5 },
        continuous: false,
        slashActive: true,
        speed: 0.5,
        velocity: { x: 0.5, y: 0 },
      }),
    );

    expect(slices(events)).toEqual([]);
    expect(session.score()).toBe(0);
    expect(session.activeFruits().map((fruit) => fruit.id)).toEqual(['a', 'b']);
  });

  it('repeats collision output for the same seed, clock, and config', () => {
    const play = (seed: number) => {
      const clock = new DeterministicClock(0);
      const session = createPlayableSession({
        clock,
        random: new SeededRandomSource(seed),
        config: gameplayConfig(),
        simulation: quietWorld({ autoSpawn: true, spawnIntervalMs: 100, fixedStepMs: 50 }),
      });
      const events = advance(clock, session, 200, 200);
      events.push(...session.update(slashThrough(200)));
      return {
        events,
        score: session.score(),
        fruits: session.fruits(),
        active: session.activeFruits(),
      };
    };

    const first = play(42);
    expect(spawnedIds(first.events).length).toBeGreaterThan(1);
    expect(play(42)).toEqual(first);
    expect(play(99).fruits.map((fruit) => fruit.position)).not.toEqual(
      first.fruits.map((fruit) => fruit.position),
    );
  });
});
