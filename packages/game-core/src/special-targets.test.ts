import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit, slashThrough } from '../test/harness';
import {
  BOMB_TARGET_TYPE,
  DeterministicClock,
  FREEZE_TARGET_TYPE,
  FRENZY_TARGET_TYPE,
  SeededRandomSource,
  bombSliceScorePenalty,
  createPlayableSession,
  freezeTimeScale,
} from './index';

describe('special targets: dojo bombs, freeze slow-mo, and frenzy bursts', () => {
  it('deducts points on bomb slice (clamped at 0) and never emits fruit-missed when a bomb falls unsliced', () => {
    const clock = new DeterministicClock(0);
    const session = createPlayableSession({
      clock,
      random: new SeededRandomSource(11),
      config: gameplayConfig(),
      simulation: quietWorld({
        autoSpawn: false,
        pointsPerSlice: 3,
        gravity: 0,
        missBelowY: 1.25,
        fixedStepMs: 16,
      }),
    });

    session.spawnFruit(restingFruit('fruit-a', { x: 0.25, y: 0.5 }));
    session.spawnFruit(restingFruit('fruit-b', { x: 0.45, y: 0.5 }));
    session.spawnFruit({
      ...restingFruit('bomb-1', { x: 0.75, y: 0.5 }),
      type: BOMB_TARGET_TYPE,
    });
    session.spawnFruit({
      ...restingFruit('bomb-falling', { x: 0.5, y: 1.2 }),
      type: BOMB_TARGET_TYPE,
      velocity: { x: 0, y: 0.02 },
    });

    // Slice 2 fruits (+6) and 1 bomb (-5) -> net score 1
    const sliceEvents = session.update(slashThrough(12));
    expect(sliceEvents.filter((e) => e.type === 'fruit-sliced')).toHaveLength(3);
    expect(session.score()).toBe(6 - bombSliceScorePenalty);

    // Advance so `bomb-falling` drops past `missBelowY`: must NOT emit `fruit-missed`
    clock.advance(16);
    const fallEvents = session.update(null);
    expect(fallEvents.filter((e) => e.type === 'fruit-missed')).toEqual([]);
    expect(session.debugCounters().fruitsMissed).toBe(0);
  });

  it('activates slow-motion timeScale on freeze slice and spawns an immediate 3-fruit burst on frenzy slice', () => {
    const clock = new DeterministicClock(0);
    const session = createPlayableSession({
      clock,
      random: new SeededRandomSource(21),
      config: gameplayConfig(),
      simulation: quietWorld({
        autoSpawn: false,
        gravity: 0.0000025,
        fixedStepMs: 16,
      }),
    });

    session.spawnFruit({
      ...restingFruit('freeze-1', { x: 0.35, y: 0.5 }),
      type: FREEZE_TARGET_TYPE,
    });
    session.spawnFruit({
      ...restingFruit('frenzy-1', { x: 0.65, y: 0.5 }),
      type: FRENZY_TARGET_TYPE,
    });

    expect(session.specialEffectState().freezeActive).toBe(false);
    expect(session.specialEffectState().frenzyActive).toBe(false);

    const events = session.update(slashThrough(16));
    const state = session.specialEffectState();

    expect(state.freezeActive).toBe(true);
    expect(state.frenzyActive).toBe(true);
    expect(state.timeScale).toBe(freezeTimeScale);
    // Frenzy slice spawns 3 immediate bonus fruits in addition to the 2 initial spawns
    const spawned = events.filter((e) => e.type === 'fruit-spawned');
    expect(spawned.length).toBe(5);
    expect(session.activeFruits()).toHaveLength(3);
  });
});
