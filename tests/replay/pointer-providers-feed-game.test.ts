// tests/ is not a workspace package, so this file reaches the package entries by path.
import type { GameEvent, PointerState } from '../../packages/contracts/src/index';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
} from '../../packages/game-core/src/index';
import type { GameSimulation } from '../../packages/game-core/src/index';
import { createMousePointerProvider } from '../../packages/input-mouse/src/index';
import { createReplayPointerProvider } from '../../packages/input-replay/src/index';
import { createTouchPointerProvider } from '../../packages/input-touch/src/index';
import { describe, expect, it } from 'vitest';

const slashSamples = [
  { t: 0, x: 0.1, y: 0.5, confidence: 0.98, continuous: false },
  { t: 20, x: 0.9, y: 0.5, confidence: 0.99 },
  { t: 40, x: 1, y: 0.5 },
];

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
        // Identity inset, and inert here. game-core never reads this field, so
        // it only needs to satisfy `TrackingConfig`.
        activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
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

function slices(events: readonly GameEvent[]): GameEvent[] {
  return events.filter((event) => event.type === 'fruit-sliced');
}

function play(states: readonly PointerState[]): { events: GameEvent[]; sim: GameSimulation } {
  for (const state of states) {
    expect(Number.isFinite(state.position.x)).toBe(true);
    expect(Number.isFinite(state.position.y)).toBe(true);
    expect(Number.isFinite(state.previousPosition.x)).toBe(true);
    expect(Number.isFinite(state.previousPosition.y)).toBe(true);
  }
  const sim = simulation();
  sim.spawnFruit({
    id: 'apple',
    position: { x: 0.5, y: 0.5 },
    velocity: { x: 0, y: 0 },
    colliderRadius: 0.125,
  });
  const events: GameEvent[] = [];
  for (const state of states) {
    events.push(...sim.update(state));
  }
  return { events, sim };
}

async function replayStates(
  samples: readonly {
    t: number;
    x: number;
    y: number;
    confidence?: number;
    continuous?: boolean;
    trackingState?: 'tracked' | 'lost' | 'temporarily-lost' | 'searching';
  }[],
): Promise<PointerState[]> {
  const replay = createReplayPointerProvider({
    maxContinuousGapMs: 100,
    minSpeed: 0.001,
    minConfidence: 0.5,
  });
  replay.load({ version: 1, coordinateSpace: 'normalized-game', samples });
  await replay.start();
  const states: PointerState[] = [];
  for (;;) {
    const next = replay.step();
    if (!next) {
      break;
    }
    states.push(next);
  }
  return states;
}

async function mouseStates(): Promise<PointerState[]> {
  const mouse = createMousePointerProvider({
    rect: { left: 0, top: 0, width: 100, height: 100 },
    maxContinuousGapMs: 100,
    minSpeed: 0.001,
    mirrorX: false,
  });
  await mouse.start();
  const samples = [
    { clientX: 10, clientY: 50, timeStampMs: 0 },
    { clientX: 90, clientY: 50, timeStampMs: 20 },
    { clientX: 100, clientY: 50, timeStampMs: 40 },
  ];
  const states: PointerState[] = [];
  for (const sample of samples) {
    const state = mouse.pushClientSample({ ...sample, inside: true });
    if (!state) {
      throw new Error('expected a mouse pointer sample');
    }
    states.push(state);
  }
  return states;
}

describe('mouse and replay providers feed game-core', () => {
  it('slices a target once from a replayed slash and repeats that result', async () => {
    const first = play(await replayStates(slashSamples));
    const second = play(await replayStates(slashSamples));

    expect(slices(first.events)).toEqual([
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
    expect(first.sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(first.sim.score()).toBe(1);
    expect(second.events).toEqual(first.events);
  });

  it('slices the same target from equivalent mouse and touch samples', async () => {
    const replayed = play(await replayStates(slashSamples));
    const mouse = play(await mouseStates());
    const touchProvider = createTouchPointerProvider({
      rect: { left: 0, top: 0, width: 100, height: 100 },
      maxContinuousGapMs: 100,
      minSpeed: 0.001,
    });
    await touchProvider.start();
    const touchSamples = [
      touchProvider.pushTouchSample({ phase: 'start', clientX: 10, clientY: 50, timeStampMs: 0 }),
      touchProvider.pushTouchSample({ phase: 'move', clientX: 90, clientY: 50, timeStampMs: 20 }),
      touchProvider.pushTouchSample({ phase: 'move', clientX: 100, clientY: 50, timeStampMs: 40 }),
    ].filter((s): s is PointerState => s !== null);
    const touch = play(touchSamples);

    expect(slices(mouse.events)).toEqual(slices(replayed.events));
    expect(slices(touch.events)).toEqual(slices(replayed.events));
    expect(mouse.sim.score()).toBe(1);
    expect(touch.sim.score()).toBe(1);
    expect(mouse.sim.fruits()[0]?.lifecycle).toBe('sliced');
    expect(touch.sim.fruits()[0]?.lifecycle).toBe('sliced');
  });

  it('does not slice when the crossing sample is discontinuous or tracking is lost', async () => {
    const broken = play(
      await replayStates([
        { t: 0, x: 0.1, y: 0.5 },
        { t: 20, x: 0.9, y: 0.5, continuous: false },
      ]),
    );
    const lost = play(
      await replayStates([
        { t: 0, x: 0.1, y: 0.5 },
        { t: 20, x: 0.9, y: 0.5, trackingState: 'lost' },
      ]),
    );

    expect(slices(broken.events)).toEqual([]);
    expect(broken.sim.fruits()[0]?.lifecycle).toBe('active');
    expect(slices(lost.events)).toEqual([]);
    expect(lost.sim.fruits()[0]?.lifecycle).toBe('active');
  });
});
