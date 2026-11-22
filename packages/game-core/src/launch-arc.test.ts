import { describe, expect, it } from 'vitest';
import { gameplayConfig, restingFruit } from '../test/harness';
import {
  DeterministicClock,
  SeededRandomSource,
  createPlayableSession,
  defaultSimulationConfig,
  spawnApexSampleCap,
} from './index';
import type { PlayableSession, SpawnApexRecord } from './index';

/**
 * Speeds across the closed live band, including both endpoints.
 * The session steps `fixedStepMs`, so each sample is the real integrator.
 */
function bandSpeeds(): number[] {
  const { launchSpeedMin, launchSpeedMax } = defaultSimulationConfig.fruit;
  const steps = 32;
  const speeds = [launchSpeedMin];
  for (let step = 1; step < steps; step += 1) {
    speeds.push(launchSpeedMin + ((launchSpeedMax - launchSpeedMin) * step) / steps);
  }
  speeds.push(launchSpeedMax);
  return speeds;
}

function sessionForToss(): { clock: DeterministicClock; session: PlayableSession } {
  const clock = new DeterministicClock(0);
  const session = createPlayableSession({
    clock,
    random: new SeededRandomSource(1),
    config: gameplayConfig(),
    simulation: {
      ...defaultSimulationConfig,
      autoSpawn: false,
      fruit: { ...defaultSimulationConfig.fruit },
    },
  });
  return { clock, session };
}

/** Step the live fixed timestep until the toss has peaked and fallen past y = 1. */
function flyToss(speed: number): { apexY: number; exitedBottom: boolean; recorded: SpawnApexRecord } {
  const { clock, session } = sessionForToss();
  const spawnY = defaultSimulationConfig.fruit.spawnY;
  session.spawnFruit({
    id: 'toss',
    position: { x: 0.5, y: spawnY },
    velocity: { x: 0, y: -speed },
  });

  let apexY = spawnY;
  let exitedBottom = false;
  const stepMs = defaultSimulationConfig.fixedStepMs;
  for (let step = 0; step < 500 && !exitedBottom; step += 1) {
    clock.advance(stepMs);
    session.update(null);
    const fruit = session.fruits()[0];
    if (!fruit) {
      break;
    }
    apexY = Math.min(apexY, fruit.position.y);
    exitedBottom = apexY < fruit.position.y && fruit.position.y > 1;
  }

  const recorded = session.spawnApexes().find((row) => row.fruitId === 'toss');
  if (!recorded) {
    throw new Error('spawn apex was not recorded');
  }
  return { apexY, exitedBottom, recorded };
}

describe('live launch arc', () => {
  it('keeps spawn below the screen and gravity pulling downward', () => {
    expect(defaultSimulationConfig.fruit.spawnY).toBe(1.05);
    expect(defaultSimulationConfig.gravity).toBe(0.0000025);
    expect(defaultSimulationConfig.fruit.launchSpeedMin).toBeLessThan(
      defaultSimulationConfig.fruit.launchSpeedMax,
    );
  });

  it('peaks the slow toss near y = 0.40 and the fast toss near y = 0.25', () => {
    const { launchSpeedMin, launchSpeedMax } = defaultSimulationConfig.fruit;
    const low = flyToss(launchSpeedMin);
    const high = flyToss(launchSpeedMax);

    expect(low.apexY).toBeCloseTo(0.4, 2);
    expect(high.apexY).toBeCloseTo(0.25, 2);
    expect(low.recorded.apexY).toBe(low.apexY);
    expect(high.recorded.apexY).toBe(high.apexY);
  });

  it('peaks every launch in the band above center and then past the bottom', () => {
    for (const speed of bandSpeeds()) {
      const tossed = flyToss(speed);
      expect(tossed.apexY, `speed ${speed}`).toBeLessThan(0.5);
      expect(tossed.exitedBottom, `speed ${speed}`).toBe(true);
      expect(tossed.recorded.apexY).toBe(tossed.apexY);
    }
  });

  it('records an apex for every auto-spawned toss in a seeded round', () => {
    const clock = new DeterministicClock(0);
    const session = createPlayableSession({
      clock,
      random: new SeededRandomSource(7),
    });
    const seen = new Map<string, { apexY: number; exitedBottom: boolean; bornAtMs: number }>();
    const stepMs = defaultSimulationConfig.fixedStepMs;
    // Longer than one rise-and-fall so early tosses finish. Later tosses are still in flight.
    const flightMs = 2_200;
    const totalMs = defaultSimulationConfig.spawnIntervalMs * 3 + flightMs;
    let nowMs = 0;

    while (nowMs < totalMs) {
      clock.advance(stepMs);
      nowMs += stepMs;
      session.update(null);
      for (const fruit of session.fruits()) {
        const row = seen.get(fruit.id) ?? {
          apexY: fruit.position.y,
          exitedBottom: false,
          bornAtMs: nowMs,
        };
        row.apexY = Math.min(row.apexY, fruit.position.y);
        if (row.apexY < fruit.position.y && fruit.position.y > 1) {
          row.exitedBottom = true;
        }
        seen.set(fruit.id, row);
      }
    }

    expect(seen.size).toBeGreaterThan(1);
    expect(session.debugCounters().fruitsSpawned).toBe(seen.size);
    const recorded = session.spawnApexes();
    expect(recorded.map((row) => row.fruitId)).toEqual([...seen.keys()]);

    let finished = 0;
    for (const [fruitId, row] of seen) {
      expect(recorded.find((entry) => entry.fruitId === fruitId)?.apexY).toBe(row.apexY);
      if (nowMs - row.bornAtMs < flightMs) {
        continue;
      }
      finished += 1;
      expect(row.apexY, fruitId).toBeLessThan(0.5);
      expect(row.exitedBottom, fruitId).toBe(true);
    }
    expect(finished).toBeGreaterThan(1);
  });

  it('keeps the apex after the fruit falls and ignores a later lower point on the way down', () => {
    const { clock, session } = sessionForToss();
    const speed = defaultSimulationConfig.fruit.launchSpeedMin;
    session.spawnFruit({
      id: 'toss',
      position: { x: 0.5, y: defaultSimulationConfig.fruit.spawnY },
      velocity: { x: 0, y: -speed },
    });

    let peak = defaultSimulationConfig.fruit.spawnY;
    let peaked = false;
    const stepMs = defaultSimulationConfig.fixedStepMs;
    for (let step = 0; step < 500 && !peaked; step += 1) {
      clock.advance(stepMs);
      session.update(null);
      const fruit = session.fruits()[0];
      if (!fruit) {
        break;
      }
      const nextPeak = Math.min(peak, fruit.position.y);
      peaked = nextPeak < fruit.position.y && nextPeak < 0.5;
      peak = nextPeak;
    }

    expect(session.spawnApexes()[0]?.apexY).toBe(peak);
    clock.advance(stepMs * 10);
    session.update(null);
    expect(session.spawnApexes()[0]?.apexY).toBe(peak);
    expect(session.fruits()[0]?.position.y).toBeGreaterThan(peak);
  });

  it('counts a manual spawn and keeps the apex record after the caller mutates the copy', () => {
    const { session } = sessionForToss();
    expect(session.debugCounters().fruitsSpawned).toBe(0);
    expect(session.spawnApexes()).toEqual([]);

    session.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.8 }));
    expect(session.debugCounters().fruitsSpawned).toBe(1);
    expect(session.spawnApexes()).toEqual([{ fruitId: 'apple', apexY: 0.8 }]);

    const copy = session.spawnApexes();
    copy[0]!.apexY = 0;
    (copy as SpawnApexRecord[]).push({ fruitId: 'extra', apexY: 0 });
    expect(session.spawnApexes()).toEqual([{ fruitId: 'apple', apexY: 0.8 }]);
    expect(session.debugCounters().fruitsSpawned).toBe(1);
  });

  it('does not count or record a spawn that is rejected', () => {
    const { session } = sessionForToss();
    session.spawnFruit(restingFruit('apple', { x: 0.5, y: 0.5 }));

    expect(() => session.spawnFruit(restingFruit('apple', { x: 0.2, y: 0.2 }))).toThrow(
      /already exists/,
    );
    expect(session.debugCounters().fruitsSpawned).toBe(1);
    expect(session.spawnApexes()).toEqual([{ fruitId: 'apple', apexY: 0.5 }]);
    expect(session.spawnApexAggregates()).toEqual({
      fruitsSpawned: 1,
      apexesCrossedCenter: 0,
      apexesAtOrBelowCenter: 1,
    });
  });

  it('keeps the last apex samples and the round counts after older rows drop', () => {
    expect(spawnApexSampleCap).toBe(4096);
    const { clock, session } = sessionForToss();
    const stepMs = defaultSimulationConfig.fixedStepMs;

    session.spawnFruit({
      id: 'short',
      position: { x: 0.5, y: 0.8 },
      velocity: { x: 0, y: 0 },
    });
    session.spawnFruit({
      id: 'riser',
      position: { x: 0.4, y: 0.9 },
      velocity: { x: 0, y: -defaultSimulationConfig.fruit.launchSpeedMax },
    });
    expect(session.spawnApexAggregates()).toEqual({
      fruitsSpawned: 2,
      apexesCrossedCenter: 0,
      apexesAtOrBelowCenter: 2,
    });

    for (let index = 0; index < spawnApexSampleCap; index += 1) {
      session.spawnFruit({
        id: `later-${index}`,
        position: { x: 0.5, y: 0.2 },
        velocity: { x: 0, y: 0 },
      });
    }

    const retained = session.spawnApexes();
    expect(retained).toHaveLength(spawnApexSampleCap);
    expect(retained[0]?.fruitId).toBe('later-0');
    expect(retained.at(-1)?.fruitId).toBe(`later-${spawnApexSampleCap - 1}`);
    expect(retained.some((row) => row.fruitId === 'short' || row.fruitId === 'riser')).toBe(false);
    expect(session.spawnApexAggregates()).toEqual({
      fruitsSpawned: spawnApexSampleCap + 2,
      apexesCrossedCenter: spawnApexSampleCap,
      apexesAtOrBelowCenter: 2,
    });
    expect(session.debugCounters().fruitsSpawned).toBe(spawnApexSampleCap + 2);

    let roseAboveCenter = false;
    for (let step = 0; step < 80 && !roseAboveCenter; step += 1) {
      clock.advance(stepMs);
      session.update(null);
      const riser = session.fruits().find((fruit) => fruit.id === 'riser');
      roseAboveCenter = riser !== undefined && riser.position.y < 0.5;
    }

    expect(roseAboveCenter).toBe(true);
    expect(session.spawnApexes().some((row) => row.fruitId === 'riser' || row.fruitId === 'short')).toBe(
      false,
    );
    expect(session.spawnApexAggregates()).toEqual({
      fruitsSpawned: spawnApexSampleCap + 2,
      apexesCrossedCenter: spawnApexSampleCap + 1,
      apexesAtOrBelowCenter: 1,
    });

    const copy = session.spawnApexAggregates();
    copy.apexesAtOrBelowCenter = 0;
    copy.fruitsSpawned = 0;
    expect(session.spawnApexAggregates().apexesAtOrBelowCenter).toBe(1);
    expect(session.spawnApexAggregates().fruitsSpawned).toBe(spawnApexSampleCap + 2);
  });
});
