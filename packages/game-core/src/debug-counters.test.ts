import type { GameEvent, PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit, sample, slashThrough } from '../test/harness';
import { DeterministicClock, SeededRandomSource, createGameSimulation } from './index';
import type { GameDebugCounters, SlashRejectReason } from './index';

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

function rejectedTotal(counters: GameDebugCounters): number {
  return Object.values(counters.slashSegmentsRejected).reduce((sum, count) => sum + count, 0);
}

const rejectionCases: readonly { reason: SlashRejectReason; pointer: PointerState; maxSegmentLength?: number }[] =
  [
    { reason: 'tracking-not-tracked', pointer: slashThrough(0, 'lost') },
    {
      reason: 'slash-inactive',
      pointer: sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: 1, y: 0.5 },
        slashActive: false,
        speed: 0.02,
      }),
    },
    {
      reason: 'below-min-speed',
      pointer: sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: 1, y: 0.5 },
        speed: 0.0001,
        slashActive: true,
      }),
    },
    {
      reason: 'non-finite',
      pointer: sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: Number.NaN, y: 0.5 },
      }),
    },
    { reason: 'segment-too-long', pointer: slashThrough(), maxSegmentLength: 0.4 },
  ];

describe('debug counters', () => {
  it('starts at zero and ignores a null sample', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    expect(sim.update(null).map((event) => event.type)).toEqual(['fruit-spawned']);
    expect(sim.debugCounters()).toEqual({
      slashSegmentsConsidered: 0,
      slashSegmentsRejected: {
        'non-finite': 0,
        discontinuous: 0,
        'tracking-not-tracked': 0,
        'slash-inactive': 0,
        'below-min-speed': 0,
        'segment-too-long': 0,
      },
      discontinuities: 0,
      fruitsSpawned: 1,
      fruitsSliced: 0,
      fruitsMissed: 0,
      duplicateHitAttemptsPrevented: 0,
    });
  });

  it('increments the discontinuous counter when a crossing slash is rejected', () => {
    const { sim } = world({ simulation: quietWorld({ maxSegmentLength: 100 }) });
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    sim.update(null);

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
    const counters = sim.debugCounters();
    expect(counters.slashSegmentsConsidered).toBe(1);
    expect(counters.slashSegmentsRejected.discontinuous).toBe(1);
    expect(counters.discontinuities).toBe(1);
    expect(rejectedTotal(counters)).toBe(1);
    expect(counters.fruitsSliced).toBe(0);
  });

  it.each(rejectionCases)(
    'increments the $reason rejection counter and does not slice',
    ({ reason, pointer, maxSegmentLength }) => {
      const { sim } = world({
        simulation: quietWorld({ maxSegmentLength: maxSegmentLength ?? 2 }),
      });
      sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
      sim.update(null);

      expect(slices(sim.update(pointer))).toEqual([]);
      const counters = sim.debugCounters();
      expect(counters.slashSegmentsConsidered).toBe(1);
      expect(counters.slashSegmentsRejected[reason]).toBe(1);
      expect(rejectedTotal(counters)).toBe(1);
      expect(counters.fruitsSliced).toBe(0);
      expect(sim.fruits()[0]?.lifecycle).toBe('active');
    },
  );

  it('counts a discontinuity even when a non-finite sample is rejected first', () => {
    const { sim } = world();
    sim.update(
      sample({
        previousPosition: { x: 0, y: 0.5 },
        position: { x: Number.NaN, y: 0.5 },
        continuous: false,
      }),
    );

    const counters = sim.debugCounters();
    expect(counters.slashSegmentsRejected['non-finite']).toBe(1);
    expect(counters.slashSegmentsRejected.discontinuous).toBe(0);
    expect(counters.discontinuities).toBe(1);
  });

  it('counts a valid miss without a rejection and a slice without a second event', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    sim.update(null);

    expect(
      slices(
        sim.update(
          sample({
            previousPosition: { x: 0, y: 0.2 },
            position: { x: 1, y: 0.2 },
            speed: 0.02,
          }),
        ),
      ),
    ).toEqual([]);
    expect(rejectedTotal(sim.debugCounters())).toBe(0);
    expect(sim.debugCounters().slashSegmentsConsidered).toBe(1);

    expect(slices(sim.update(slashThrough(25)))).toHaveLength(1);
    expect(sim.debugCounters().fruitsSliced).toBe(1);
    expect(sim.debugCounters().slashSegmentsConsidered).toBe(2);

    expect(sim.update(slashThrough(40))).toEqual([]);
    expect(sim.debugCounters().duplicateHitAttemptsPrevented).toBe(1);
    expect(sim.debugCounters().fruitsSliced).toBe(1);
    expect(sim.score()).toBe(1);
  });

  it('counts one prevented duplicate for each already-sliced fruit the segment hits', () => {
    const { sim } = world();
    sim.spawnFruit(restingFruit('a', { x: 0.3, y: 0.5 }));
    sim.spawnFruit(restingFruit('b', { x: 0.7, y: 0.5 }));
    sim.update(slashThrough(12));
    sim.update(slashThrough(20));

    expect(sim.debugCounters().fruitsSliced).toBe(2);
    expect(sim.debugCounters().duplicateHitAttemptsPrevented).toBe(2);
    expect(sim.score()).toBe(2);
  });

  it('increments fruits missed once when a fruit falls through', () => {
    const { clock, sim } = world({
      simulation: quietWorld({ missBelowY: 1.5, fixedStepMs: 16 }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.5, y: 1.4 }),
      velocity: { x: 0, y: 0.01 },
    });
    clock.advance(16);

    expect(sim.update(null).map((event) => event.type)).toEqual(['fruit-spawned', 'fruit-missed']);
    expect(sim.debugCounters().fruitsMissed).toBe(1);
    expect(sim.debugCounters().slashSegmentsConsidered).toBe(0);

    expect(sim.update(null)).toEqual([]);
    expect(sim.debugCounters().fruitsMissed).toBe(1);
  });

  it('returns a copy so a caller cannot change the next read', () => {
    const { sim } = world();
    const first = sim.debugCounters();
    first.slashSegmentsConsidered = 9;
    first.slashSegmentsRejected.discontinuous = 4;
    expect(sim.debugCounters().slashSegmentsConsidered).toBe(0);
    expect(sim.debugCounters().slashSegmentsRejected.discontinuous).toBe(0);
  });

  it('does not count a segment when the clock sample is dropped', () => {
    let nowMs = 0;
    const sim = createGameSimulation({
      clock: { nowMs: () => nowMs },
      random: new SeededRandomSource(1),
      config: gameplayConfig(),
      simulation: quietWorld(),
    });
    sim.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));
    expect(sim.update(null).map((event) => event.type)).toEqual(['fruit-spawned']);

    nowMs = Number.NaN;
    expect(sim.update(slashThrough())).toEqual([]);
    nowMs = -5;
    expect(sim.update(slashThrough())).toEqual([]);
    expect(sim.debugCounters().slashSegmentsConsidered).toBe(0);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
  });
});
