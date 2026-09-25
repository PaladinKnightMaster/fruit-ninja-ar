import type { FruitState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit } from '../test/harness';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
  integrateFruitMotion,
} from './index';

function movingFruit(): FruitState {
  return {
    id: 'apple',
    type: 'target',
    lifecycle: 'active',
    position: { x: 0.2, y: 0.8 },
    velocity: { x: 0.001, y: -0.001 },
    rotation: 0.1,
    angularVelocity: 0.002,
    colliderRadius: 0.125,
  };
}

describe('fruit kinematics', () => {
  it('integrates with semi-implicit Euler over the elapsed milliseconds', () => {
    const gravity = 0.000002;
    const fruit = movingFruit();
    integrateFruitMotion(fruit, 100, gravity);

    // Accelerate, then displace with the updated velocity. +y is downward.
    let velocityY = -0.001;
    let y = 0.8;
    let x = 0.2;
    let rotation = 0.1;
    velocityY += gravity * 100;
    x += 0.001 * 100;
    y += velocityY * 100;
    rotation += 0.002 * 100;

    expect(fruit.velocity.y).toBe(velocityY);
    expect(fruit.position).toEqual({ x, y });
    expect(fruit.rotation).toBe(rotation);
    expect(y).toBeLessThan(0.8);

    integrateFruitMotion(fruit, 1000, gravity);
    velocityY += gravity * 1000;
    y += velocityY * 1000;
    expect(fruit.velocity.y).toBe(velocityY);
    expect(fruit.position.y).toBe(y);
    expect(y).toBeGreaterThan(0.8);
  });

  it('uses each elapsed interval instead of a hidden fixed frame', () => {
    const gravity = 0.000002;
    const once = movingFruit();
    integrateFruitMotion(once, 100, gravity);

    const split = movingFruit();
    integrateFruitMotion(split, 50, gravity);
    integrateFruitMotion(split, 50, gravity);

    expect(once.position.x).toBeCloseTo(split.position.x, 10);
    expect(once.position.y).not.toBeCloseTo(split.position.y, 3);

    const coastOnce = movingFruit();
    coastOnce.velocity.y = 0;
    const coastSplit = movingFruit();
    coastSplit.velocity.y = 0;
    integrateFruitMotion(coastOnce, 40, 0);
    integrateFruitMotion(coastSplit, 16, 0);
    integrateFruitMotion(coastSplit, 24, 0);
    expect(coastOnce.position.x).toBeCloseTo(coastSplit.position.x, 10);
    expect(coastOnce.position.y).toBeCloseTo(coastSplit.position.y, 10);
    expect(coastOnce.position.x).toBeGreaterThan(0.2);
  });

  it('leaves the fruit in place when elapsed time or gravity is not usable', () => {
    for (const elapsed of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const fruit = movingFruit();
      integrateFruitMotion(fruit, elapsed, 0.000002);
      expect(fruit.position).toEqual({ x: 0.2, y: 0.8 });
      expect(fruit.velocity).toEqual({ x: 0.001, y: -0.001 });
    }

    const fruit = movingFruit();
    integrateFruitMotion(fruit, 16, Number.NaN);
    expect(fruit.position).toEqual({ x: 0.2, y: 0.8 });
  });

  it('rises and then falls when the simulation steps a launch under gravity', () => {
    const gravity = 0.000002;
    const clock = new DeterministicClock(0);
    const sim = createGameSimulation({
      clock,
      random: new SeededRandomSource(1),
      config: gameplayConfig(),
      simulation: quietWorld({
        gravity,
        fixedStepMs: 16,
        maxStepsPerAdvance: 4,
        missBelowY: 5,
        despawnAfterMs: 100_000,
      }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.5, y: 0.9 }),
      velocity: { x: 0, y: -0.001 },
    });

    let previousY = 0.9;
    let rose = false;
    let fell = false;
    for (let step = 0; step < 80; step += 1) {
      clock.advance(16);
      sim.update(null);
      const fruit = sim.fruits()[0];
      if (!fruit) {
        throw new Error('fruit despawned before the arc completed');
      }
      if (fruit.position.y < previousY) {
        rose = true;
      }
      if (rose && fruit.position.y > previousY) {
        fell = true;
      }
      previousY = fruit.position.y;
    }

    expect(rose).toBe(true);
    expect(fell).toBe(true);
  });

  it('matches integrateFruitMotion for each fixed step and keeps a short remainder', () => {
    const gravity = 0.000002;
    const clock = new DeterministicClock(0);
    const sim = createGameSimulation({
      clock,
      random: new SeededRandomSource(3),
      config: gameplayConfig(),
      simulation: quietWorld({ gravity, fixedStepMs: 16, maxStepsPerAdvance: 8 }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.2, y: 0.8 }),
      velocity: { x: 0.001, y: -0.001 },
      angularVelocity: 0.002,
      rotation: 0.1,
    });

    clock.advance(40);
    sim.update(null);

    const expected = movingFruit();
    integrateFruitMotion(expected, 16, gravity);
    integrateFruitMotion(expected, 16, gravity);
    expect(sim.fruits()[0]?.position).toEqual(expected.position);
    expect(sim.fruits()[0]?.velocity).toEqual(expected.velocity);
    expect(sim.fruits()[0]?.rotation).toBe(expected.rotation);

    clock.advance(8);
    sim.update(null);
    integrateFruitMotion(expected, 16, gravity);
    expect(sim.fruits()[0]?.position).toEqual(expected.position);
  });

  it('caps a stall at maxStepsPerAdvance and discards the rest', () => {
    const clock = new DeterministicClock(0);
    const sim = createGameSimulation({
      clock,
      random: new SeededRandomSource(3),
      config: gameplayConfig(),
      simulation: quietWorld({
        gravity: 0,
        fixedStepMs: 10,
        maxStepsPerAdvance: 2,
      }),
    });
    sim.spawnFruit({
      ...restingFruit('apple', { x: 0.5, y: 0.5 }),
      velocity: { x: 0.001, y: 0 },
    });

    clock.advance(1000);
    sim.update(null);
    expect(sim.fruits()[0]?.position.x).toBeCloseTo(0.52);

    clock.advance(10);
    sim.update(null);
    expect(sim.fruits()[0]?.position.x).toBeCloseTo(0.53);
  });
});
