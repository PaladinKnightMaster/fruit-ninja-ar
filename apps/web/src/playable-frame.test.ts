import type { GameConfig, PointerState } from '@camera-slice/contracts';
import {
  DeterministicClock,
  SeededRandomSource,
  createPlayableSession,
  defaultGameConfig,
  defaultSimulationConfig,
} from '@camera-slice/game-core';
import type { PlayableSession } from '@camera-slice/game-core';
import { describe, expect, it } from 'vitest';
import { advancePlayableFrame } from './playable-frame';

function sessionWith(pointsPerSlice = 1): { clock: DeterministicClock; session: PlayableSession } {
  const clock = new DeterministicClock(0);
  const config: GameConfig = {
    ...defaultGameConfig,
    slash: { minSpeed: 0.001, pointerRadius: 0.01 },
  };
  const session = createPlayableSession({
    clock,
    random: new SeededRandomSource(1),
    config,
    simulation: {
      ...defaultSimulationConfig,
      autoSpawn: false,
      gravity: 0,
      missBelowY: 1.2,
      pointsPerSlice,
      fruit: { ...defaultSimulationConfig.fruit },
    },
  });
  return { clock, session };
}

function slash(): PointerState {
  return {
    sourceTimestampMs: 16,
    processedTimestampMs: 16,
    position: { x: 1, y: 0.5 },
    previousPosition: { x: 0, y: 0.5 },
    velocity: { x: 0.02, y: 0 },
    speed: 0.02,
    confidence: 1,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
  };
}

describe('advancePlayableFrame', () => {
  it('drops a missed fruit from the drawn set and leaves the score unchanged', () => {
    const { session } = sessionWith();
    session.spawnFruit({
      id: 'fallen',
      position: { x: 0.4, y: 1.4 },
      velocity: { x: 0, y: 0 },
    });
    session.spawnFruit({
      id: 'aloft',
      position: { x: 0.6, y: 0.4 },
      velocity: { x: 0, y: 0 },
    });

    const advanced = advancePlayableFrame(session, null, 16);

    expect(advanced.frame.activeFruits.map((fruit) => fruit.id)).toEqual(['aloft']);
    expect(advanced.frame.events.some((event) => event.type === 'fruit-missed')).toBe(true);
    expect(advanced.frame.events.some((event) => event.type === 'fruit-sliced')).toBe(false);
    expect(advanced.score).toBe(0);
    expect(session.score()).toBe(0);
    expect(session.fruits().some((fruit) => fruit.lifecycle === 'missed')).toBe(true);
  });

  it('reads score from the session and forwards each fruit-sliced event', () => {
    const { session } = sessionWith(5);
    session.spawnFruit({
      id: 'a',
      position: { x: 0.3, y: 0.5 },
      velocity: { x: 0, y: 0 },
    });
    session.spawnFruit({
      id: 'b',
      position: { x: 0.7, y: 0.5 },
      velocity: { x: 0, y: 0 },
    });

    const advanced = advancePlayableFrame(session, slash(), 16);

    expect(advanced.frame.activeFruits).toEqual([]);
    const slicedIds = advanced.frame.events.flatMap((event) =>
      event.type === 'fruit-sliced' ? [event.payload.fruitId] : [],
    );
    expect(slicedIds).toEqual(['a', 'b']);
    expect(advanced.score).toBe(10);
    expect(advanced.score).toBe(session.score());
  });

  it('evaluates simultaneous primary and secondary pointers in Dual-Blade mode (ADR-020) without double-stepping kinematics', () => {
    const { session } = sessionWith(3);
    session.spawnFruit({
      id: 'left-fruit',
      position: { x: 0.25, y: 0.3 },
      velocity: { x: 0, y: 0 },
    });
    session.spawnFruit({
      id: 'right-fruit',
      position: { x: 0.75, y: 0.7 },
      velocity: { x: 0, y: 0 },
    });

    const leftSlash: PointerState = {
      ...slash(),
      previousPosition: { x: 0.1, y: 0.3 },
      position: { x: 0.4, y: 0.3 },
    };
    const rightSlash: PointerState = {
      ...slash(),
      previousPosition: { x: 0.6, y: 0.7 },
      position: { x: 0.9, y: 0.7 },
    };

    const advanced = advancePlayableFrame(session, leftSlash, 16, rightSlash);
    const slicedIds = advanced.frame.events.flatMap((event) =>
      event.type === 'fruit-sliced' ? [event.payload.fruitId] : [],
    );
    expect(slicedIds).toEqual(['left-fruit', 'right-fruit']);
    expect(advanced.score).toBe(6);
    expect(advanced.frame.secondaryPointer).toEqual(rightSlash);
  });
});
