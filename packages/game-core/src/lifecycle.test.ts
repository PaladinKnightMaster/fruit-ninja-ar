import type { GameEvent } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit, sample, slashThrough } from '../test/harness';
import { DeterministicClock, SeededRandomSource, createGameSimulation } from './index';
import type { GameSimulation } from './index';

function world(
  options: {
    slash?: { minSpeed?: number; pointerRadius?: number };
    simulation?: ReturnType<typeof quietWorld>;
  } = {},
) {
  const clock = new DeterministicClock(0);
  const sim = createGameSimulation({
    clock,
    random: new SeededRandomSource(1),
    config: gameplayConfig(options.slash),
    simulation: options.simulation ?? quietWorld(),
  });
  return { clock, sim };
}

function slices(events: readonly GameEvent[]): GameEvent[] {
  return events.filter((event) => event.type === 'fruit-sliced');
}

class ScriptedClock {
  #nowMs: number;

  constructor(nowMs: number) {
    this.#nowMs = nowMs;
  }

  nowMs(): number {
    return this.#nowMs;
  }

  set(nowMs: number): void {
    this.#nowMs = nowMs;
  }
}

describe('slice lifecycle', () => {
  it('emits one slice for a swept crossing and ignores a second slash', () => {
    const { sim } = world({ simulation: quietWorld({ pointsPerSlice: 10 }) });
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(slashThrough(25));

    expect(events).toEqual([
      { type: 'fruit-spawned', fruitId: 'apple' },
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'apple',
          timestampMs: 25,
          hitPoint: { x: 0.5, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.02,
        },
      },
    ]);
    expect(sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(sim.score()).toBe(10);

    expect(sim.update(slashThrough(40))).toEqual([]);
    expect(sim.score()).toBe(10);
    expect(sim.fruits()[0]?.lifecycle).toBe('sliced');
  });

  it('does not emit FruitSlicedEvent when continuous is false', () => {
    const { sim } = world({ simulation: quietWorld({ maxSegmentLength: 100 }) });
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(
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
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
    expect(sim.score()).toBe(0);
  });

  it.each(['lost', 'temporarily-lost', 'searching'] as const)(
    'disables the slash immediately while tracking is %s',
    (trackingState) => {
      const { sim } = world();
      sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

      const events = sim.update(slashThrough(0, trackingState));

      expect(slices(events)).toEqual([]);
      expect(sim.fruits()[0]?.lifecycle).toBe('active');
    },
  );

  it('does not slice when slashActive is false', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(
      sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: 1, y: 0.5 },
        slashActive: false,
        speed: 0.02,
      }),
    );

    expect(slices(events)).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
  });

  it('does not slice when speed is below the configured minimum', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(
      sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: 1, y: 0.5 },
        speed: 0.0001,
        slashActive: true,
      }),
    );

    expect(slices(events)).toEqual([]);
    expect(sim.score()).toBe(0);
  });

  it('does not slice a zero-length sample inside the fruit when speed is zero', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(
      sample({
        previousPosition: { x: 0.5, y: 0.5 },
        position: { x: 0.5, y: 0.5 },
        speed: 0,
        velocity: { x: 0, y: 0 },
        slashActive: true,
      }),
    );

    expect(slices(events)).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
  });

  it('slices a zero-length sample inside the fruit when slash activation permits it', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(
      sample({
        previousPosition: { x: 0.5, y: 0.5 },
        position: { x: 0.5, y: 0.5 },
        speed: 0.02,
        velocity: { x: 0.02, y: 0 },
        sourceTimestampMs: 8,
      }),
    );

    expect(slices(events)).toEqual([
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'apple',
          timestampMs: 8,
          hitPoint: { x: 0.5, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.02,
        },
      },
    ]);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'does not let a non-finite pointer value %s enter collision',
    (bad) => {
      const { sim } = world();
      sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

      const cases = [
        sample({
          previousPosition: { x: 0, y: 0.5 },
          position: { x: bad, y: 0.5 },
        }),
        sample({
          previousPosition: { x: bad, y: 0.5 },
          position: { x: 1, y: 0.5 },
        }),
        sample({
          previousPosition: { x: 0, y: 0.5 },
          position: { x: 1, y: 0.5 },
          velocity: { x: bad, y: 0 },
        }),
        sample({
          previousPosition: { x: 0, y: 0.5 },
          position: { x: 1, y: 0.5 },
          speed: bad,
        }),
        sample({
          previousPosition: { x: 0, y: 0.5 },
          position: { x: 1, y: 0.5 },
          sourceTimestampMs: bad,
        }),
      ];

      for (const pointer of cases) {
        expect(slices(sim.update(pointer))).toEqual([]);
      }
      expect(sim.fruits()[0]?.lifecycle).toBe('active');
      expect(sim.score()).toBe(0);
    },
  );

  it('rejects a segment longer than the configured maximum', () => {
    const { sim } = world({ simulation: quietWorld({ maxSegmentLength: 0.4 }) });
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(slashThrough());

    expect(slices(events)).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
  });

  it('misses when the segment stops short of the fruit', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    const events = sim.update(
      sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: 0.25, y: 0.5 },
        speed: 0.02,
      }),
    );

    expect(slices(events)).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
  });

  it('adds pointer radius to the fruit collider', () => {
    const segment = sample({
      previousPosition: { x: 0, y: 0.59 },
      position: { x: 1, y: 0.59 },
      speed: 0.02,
    });

    const thin = world();
    thin.sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }, 0.05));
    expect(slices(thin.sim.update(segment))).toEqual([]);

    const thick = world({ slash: { pointerRadius: 0.05 } });
    thick.sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }, 0.05));
    expect(slices(thick.sim.update(segment))).toHaveLength(1);
  });

  it('uses the tangent tolerance from config', () => {
    const segment = sample({
      previousPosition: { x: 0, y: 0.6875 },
      position: { x: 1, y: 0.6875 },
      speed: 0.02,
    });

    const exact = world({ simulation: quietWorld({ tangentTolerance: 0 }) });
    exact.sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    expect(slices(exact.sim.update(segment))).toEqual([]);

    const tolerant = world({ simulation: quietWorld({ tangentTolerance: 0.0625 }) });
    tolerant.sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    expect(slices(tolerant.sim.update(segment))).toHaveLength(1);
  });

  it('lets one slash slice two fruit and leaves the third untouched', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('a', { x: 0.3, y: 0.5 }));
    sim.spawnFruit(restingFruit('b', { x: 0.7, y: 0.5 }));
    sim.spawnFruit(restingFruit('c', { x: 0.5, y: 0.9 }));

    const events = sim.update(slashThrough(12));

    expect(slices(events)).toEqual([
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
    expect(sim.score()).toBe(2);
    expect(sim.fruits().map((fruit) => [fruit.id, fruit.lifecycle])).toEqual([
      ['a', 'sliced'],
      ['b', 'sliced'],
      ['c', 'active'],
    ]);

    expect(slices(sim.update(slashThrough(20)))).toEqual([]);
    expect(sim.score()).toBe(2);
  });

  it('promotes spawned fruit to active and emits fruit-spawned once', () => {
    const { sim } = world();
    const spawned = sim.spawnFruit(restingFruit('apple', { x: 0.2, y: 0.3 }));

    expect(spawned.lifecycle).toBe('spawned');
    expect(sim.fruits()[0]?.lifecycle).toBe('spawned');

    expect(sim.update(null)).toEqual([{ type: 'fruit-spawned', fruitId: 'apple' }]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
    expect(sim.update(null)).toEqual([]);
  });

  it('rejects a non-finite or duplicate spawn before it enters the world', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    expect(() => sim.spawnFruit(restingFruit('bad', { x: Number.NaN, y: 0.5 }))).toThrow();
    expect(() => sim.spawnFruit(restingFruit('apple', { x: 0.2, y: 0.2 }))).toThrow();
    expect(sim.fruits().map((fruit) => fruit.id)).toEqual(['apple']);
  });

  it('emits fruit-missed once and will not slice that fruit afterward', () => {
    const { clock, sim } = world({
      simulation: quietWorld({ missBelowY: 1.5, fixedStepMs: 16 }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.5, y: 1.4 }),
      velocity: { x: 0, y: 0.01 },
    });
    clock.advance(16);

    const events = sim.update(null);
    expect(events).toEqual([
      { type: 'fruit-spawned', fruitId: 'apple' },
      { type: 'fruit-missed', fruitId: 'apple' },
    ]);
    expect(sim.fruits()[0]?.lifecycle).toBe('missed');
    expect(sim.fruits()[0]?.position.y).toBeCloseTo(1.56);

    expect(sim.update(null)).toEqual([]);
    expect(slices(sim.update(sample({
      previousPosition: { x: 0, y: 1.56 },
      position: { x: 1, y: 1.56 },
      speed: 0.02,
    })))).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('missed');
  });

  it('prefers a slice over a miss when the same step would do both', () => {
    const { clock, sim } = world({
      simulation: quietWorld({ missBelowY: 1.5, fixedStepMs: 16 }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.5, y: 1.4 }),
      velocity: { x: 0, y: 0.01 },
    });
    clock.advance(16);

    const events = sim.update(
      sample({
        previousPosition: { x: 0, y: 1.56 },
        position: { x: 1, y: 1.56 },
        speed: 0.02,
        sourceTimestampMs: 16,
      }),
    );

    expect(events.map((event) => event.type)).toEqual(['fruit-spawned', 'fruit-sliced']);
    expect(sim.fruits()[0]?.lifecycle).toBe('sliced');
  });

  it('keeps integrating a sliced fruit without emitting another slice or a miss', () => {
    const { clock, sim } = world({
      simulation: quietWorld({ missBelowY: 0.5, fixedStepMs: 16 }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.5, y: 0.5 }),
      velocity: { x: 0, y: 0.001 },
    });
    sim.update(slashThrough());

    clock.advance(16);
    expect(sim.update(null)).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(sim.fruits()[0]?.position.y).toBeCloseTo(0.516);
  });

  it('removes sliced and missed fruit after the configured despawn delay', () => {
    const simulation = quietWorld({ despawnAfterMs: 32, fixedStepMs: 16, missBelowY: 1.5 });
    const sliced = world({ simulation });
    sliced.sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    sliced.sim.update(slashThrough());
    sliced.clock.advance(16);
    sliced.sim.update(null);
    expect(sliced.sim.fruits()).toHaveLength(1);
    sliced.clock.advance(16);
    sliced.sim.update(null);
    expect(sliced.sim.fruits()).toEqual([]);

    const missed = world({ simulation });
    missed.sim.spawnFruit({
      ...restingFruit('pear', { x: 0.5, y: 1.4 }),
      velocity: { x: 0, y: 0.01 },
    });
    missed.clock.advance(16);
    missed.sim.update(null);
    expect(missed.sim.fruits()[0]?.lifecycle).toBe('missed');
    missed.clock.advance(16);
    missed.sim.update(null);
    missed.clock.advance(16);
    missed.sim.update(null);
    expect(missed.sim.fruits()).toEqual([]);
  });

  it('does not let a mutated snapshot create or cancel a hit', () => {
    const { sim } = world();
    const spawned = sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    spawned.lifecycle = 'sliced';

    expect(slices(sim.update(slashThrough()))).toHaveLength(1);

    const snapshot = sim.fruits()[0];
    if (!snapshot) {
      throw new Error('expected the sliced fruit');
    }
    snapshot.lifecycle = 'active';
    snapshot.position.x = 0;

    expect(slices(sim.update(slashThrough()))).toEqual([]);
    expect(sim.score()).toBe(1);
    expect(sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(sim.fruits()[0]?.position.x).toBe(0.5);
  });

  it('drops a backward or non-finite clock sample without slicing', () => {
    const clock = new ScriptedClock(0);
    const sim: GameSimulation = createGameSimulation({
      clock,
      random: new SeededRandomSource(1),
      config: gameplayConfig(),
      simulation: quietWorld(),
    });
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    expect(sim.update(null).map((event) => event.type)).toEqual(['fruit-spawned']);

    clock.set(Number.NaN);
    expect(sim.update(slashThrough())).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');

    clock.set(-5);
    expect(sim.update(slashThrough())).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');

    clock.set(0);
    expect(slices(sim.update(slashThrough(4)))).toHaveLength(1);
  });
});
