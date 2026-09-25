import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameEvent } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit, sample, slashThrough } from '../test/harness';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
  defaultGameConfig,
  defaultSimulationConfig,
  packageId,
} from './index';

describe('deterministic clock and seeded random', () => {
  it('identifies the game-core package', () => {
    expect(packageId).toBe('@camera-slice/game-core');
  });

  it('moves the clock only when advance is called', () => {
    const clock = new DeterministicClock(10);
    expect(clock.nowMs()).toBe(10);
    clock.advance(5);
    expect(clock.nowMs()).toBe(15);
    clock.advance(0);
    expect(clock.nowMs()).toBe(15);
    expect(() => clock.advance(-1)).toThrow();
    expect(() => clock.advance(Number.NaN)).toThrow();
    expect(clock.nowMs()).toBe(15);
    expect(() => new DeterministicClock(Number.NaN)).toThrow();
  });

  it('repeats a seed and stays inside [0, 1)', () => {
    const first = new SeededRandomSource(1);
    const repeat = new SeededRandomSource(1);
    const other = new SeededRandomSource(2);

    expect(first.next()).toBe(0.6270739405881613);
    expect(first.next()).toBe(0.002735721180215478);
    expect(first.next()).toBe(0.5274470399599522);
    expect(repeat.next()).toBe(0.6270739405881613);
    expect(repeat.next()).toBe(0.002735721180215478);
    expect(other.next()).not.toBe(0.6270739405881613);

    const probe = new SeededRandomSource(99);
    for (let i = 0; i < 1000; i += 1) {
      const value = probe.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(() => new SeededRandomSource(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('publishes positive slash and step defaults', () => {
    expect(defaultGameConfig.slash.minSpeed).toBeGreaterThan(0);
    expect(defaultGameConfig.slash.pointerRadius).toBeGreaterThan(0);
    expect(defaultSimulationConfig.fixedStepMs).toBeGreaterThan(0);
    expect(defaultSimulationConfig.gravity).toBeGreaterThan(0);
    expect(defaultSimulationConfig.maxSegmentLength).toBeGreaterThan(Math.SQRT2);
    expect(defaultSimulationConfig.autoSpawn).toBe(false);
  });
});

describe('repeatable simulation', () => {
  it('produces the same collision output for the same samples, seed, and config', () => {
    const play = () => {
      const clock = new DeterministicClock(0);
      const sim = createGameSimulation({
        clock,
        random: new SeededRandomSource(7),
        config: gameplayConfig(),
        simulation: quietWorld({ pointsPerSlice: 3 }),
      });
      sim.spawnFruit(restingFruit('target', { x: 0.5, y: 0.5 }));
      const events: GameEvent[] = [];
      events.push(
        ...sim.update(
          sample({
            previousPosition: { x: 0, y: 0.2 },
            position: { x: 0.1, y: 0.2 },
            speed: 0.0001,
            slashActive: false,
            sourceTimestampMs: 0,
          }),
        ),
      );
      clock.advance(16);
      events.push(...sim.update(slashThrough(16)));
      clock.advance(16);
      events.push(...sim.update(slashThrough(32)));
      return { events, score: sim.score(), fruits: sim.fruits() };
    };

    const first = play();
    expect(first.events.map((event) => event.type)).toEqual([
      'fruit-spawned',
      'fruit-sliced',
    ]);
    expect(first.score).toBe(3);
    expect(play()).toEqual(first);
  });

  it('spawns the same fruit from the same seed and a different layout from another seed', () => {
    const play = (seed: number) => {
      const clock = new DeterministicClock(0);
      const sim = createGameSimulation({
        clock,
        random: new SeededRandomSource(seed),
        config: defaultGameConfig,
        simulation: {
          ...defaultSimulationConfig,
          autoSpawn: true,
          spawnIntervalMs: 100,
          fixedStepMs: 50,
          maxStepsPerAdvance: 8,
        },
      });
      clock.advance(200);
      const events = sim.update(null);
      clock.advance(50);
      const later = sim.update(null);
      return { events, later, fruits: sim.fruits() };
    };

    const first = play(42);
    expect(first.events).toEqual([
      { type: 'fruit-spawned', fruitId: 'fruit-1' },
      { type: 'fruit-spawned', fruitId: 'fruit-2' },
    ]);
    expect(first.later.filter((event) => event.type === 'fruit-spawned')).toEqual([]);
    expect(first.fruits.map((fruit) => fruit.id)).toEqual(['fruit-1', 'fruit-2']);
    expect(first.fruits.every((fruit) => fruit.lifecycle === 'active')).toBe(true);
    expect(play(42)).toEqual(first);
    expect(play(99).fruits.map((fruit) => fruit.position)).not.toEqual(
      first.fruits.map((fruit) => fruit.position),
    );
  });

  it('does not call Date.now or Math.random from simulation sources', () => {
    const srcDir = fileURLToPath(new URL('.', import.meta.url));
    const sources = readdirSync(srcDir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .map((name) => readFileSync(join(srcDir, name), 'utf8'));

    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(source).not.toContain('Date.now');
      expect(source).not.toContain('Math.random');
    }
  });
});
