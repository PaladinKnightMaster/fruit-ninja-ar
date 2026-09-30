import type { GameEvent, VisionObservation } from '../../packages/contracts/src/index';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
} from '../../packages/game-core/src/index';
import type { GameSimulation } from '../../packages/game-core/src/index';
import { createCameraPointerProvider } from '../../packages/input-camera/src/index';
import { describe, expect, it } from 'vitest';

function simulation(): GameSimulation {
  return createGameSimulation({
    clock: new DeterministicClock(0),
    random: new SeededRandomSource(1),
    config: {
      tracking: {
        minConfidence: 0.5,
        enterConfidence: 0.85,
        remainConfidence: 0.7,
        temporaryLossMs: 150,
        maxContinuousGapMs: 100,
        mirrorX: false,
      },
      pointerFilter: {},
      slash: { minSpeed: 0.001, pointerRadius: 0 },
    },
    simulation: {
      gravity: 0,
      fixedStepMs: 16,
      maxStepsPerAdvance: 4,
      missBelowY: 1.5,
      despawnAfterMs: 10_000,
      spawnIntervalMs: 1_000,
      autoSpawn: false,
      pointsPerSlice: 1,
      tangentTolerance: 0,
      maxSegmentLength: 2,
      fruit: {
        colliderRadius: 0.125,
        launchSpeedMin: 0,
        launchSpeedMax: 0,
        launchVelocityXMin: 0,
        launchVelocityXMax: 0,
        angularVelocityMin: 0,
        angularVelocityMax: 0,
        spawnXMin: 0.5,
        spawnXMax: 0.5,
        spawnY: 0.5,
        type: 'target',
      },
    },
  });
}

function tip(sourceTimestampMs: number, x: number, y: number): VisionObservation {
  return {
    sourceTimestampMs,
    handPresent: true,
    confidence: 1,
    indexTip: { x, y },
  };
}

function slices(events: readonly GameEvent[]): GameEvent[] {
  return events.filter((event) => event.type === 'fruit-sliced');
}

describe('camera provider feeds game-core', () => {
  it('slices a target once from an index-tip slash', async () => {
    const camera = createCameraPointerProvider({
      tracking: {
        minConfidence: 0.5,
        enterConfidence: 0.85,
        remainConfidence: 0.7,
        temporaryLossMs: 150,
        maxContinuousGapMs: 100,
        mirrorX: false,
      },
      minSpeed: 0.001,
      filter: { alpha: 1 },
      liveCamera: false,
      nowMs: () => 0,
    });
    expect(camera.kind).toBe('camera');
    await camera.start();

    const sim = simulation();
    sim.spawnFruit({
      id: 'apple',
      position: { x: 0.5, y: 0.5 },
      velocity: { x: 0, y: 0 },
      colliderRadius: 0.125,
    });
    const events = [
      ...sim.update(camera.pushObservation(tip(0, 0.1, 0.5), 0)),
      ...sim.update(camera.pushObservation(tip(20, 0.9, 0.5), 20)),
    ];

    expect(slices(events)).toEqual([
      {
        type: 'fruit-sliced',
        payload: {
          fruitId: 'apple',
          timestampMs: 20,
          hitPoint: { x: 0.5, y: 0.5 },
          slashDirection: { x: 1, y: 0 },
          slashSpeed: 0.04,
        },
      },
    ]);
    expect(sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(sim.score()).toBe(1);
  });

  it('does not draw a connecting slash when the hand leaves and returns', async () => {
    const camera = createCameraPointerProvider({
      tracking: {
        minConfidence: 0.5,
        enterConfidence: 0.85,
        remainConfidence: 0.7,
        temporaryLossMs: 150,
        maxContinuousGapMs: 100,
        mirrorX: false,
      },
      minSpeed: 0.001,
      filter: { alpha: 1 },
      liveCamera: false,
      nowMs: () => 0,
    });
    await camera.start();

    const sim = simulation();
    sim.spawnFruit({
      id: 'apple',
      position: { x: 0.5, y: 0.5 },
      velocity: { x: 0, y: 0 },
      colliderRadius: 0.125,
    });
    const entered = camera.pushObservation(tip(0, 0.1, 0.5), 0);
    const moved = camera.pushObservation(tip(20, 0.2, 0.5), 20);
    const left = camera.pushObservation(
      { sourceTimestampMs: 40, handPresent: false, confidence: 0 },
      40,
    );
    const returned = camera.pushObservation(tip(60, 0.9, 0.5), 60);
    const events = [
      ...sim.update(entered),
      ...sim.update(moved),
      ...sim.update(left),
      ...sim.update(returned),
    ];

    expect(left).toMatchObject({ continuous: false, slashActive: false, trackingState: 'temporarily-lost' });
    expect(returned).toMatchObject({
      continuous: false,
      slashActive: false,
      trackingState: 'tracked',
      position: { x: 0.9, y: 0.5 },
      previousPosition: { x: 0.9, y: 0.5 },
    });
    expect(slices(events)).toEqual([]);
    expect(sim.fruits()[0]?.lifecycle).toBe('active');
  });
});
