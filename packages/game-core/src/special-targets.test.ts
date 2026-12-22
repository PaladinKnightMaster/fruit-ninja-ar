import { describe, expect, it } from 'vitest';
import { gameplayConfig, quietWorld, restingFruit, slashThrough } from '../test/harness';
import {
  BOMB_TARGET_TYPE,
  BOSS_TARGET_TYPE,
  DeterministicClock,
  FREEZE_TARGET_TYPE,
  FRENZY_TARGET_TYPE,
  SeededRandomSource,
  bombSliceScorePenalty,
  bossFinisherBonusPoints,
  bossMaxStageHits,
  bossRehitGraceMs,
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

  it('chains a 5-stage Boss Pomegranate rapid multi-slice finisher with rebound grace and bursts on the 5th hit', () => {
    const clock = new DeterministicClock(0);
    const session = createPlayableSession({
      clock,
      random: new SeededRandomSource(33),
      config: gameplayConfig(),
      simulation: quietWorld({
        autoSpawn: false,
        gravity: 0,
        fixedStepMs: 16,
        pointsPerSlice: 1,
      }),
    });

    const initialBoss = session.triggerBossFinale();
    expect(initialBoss?.id).toBe('boss-stage-1-1');
    expect(initialBoss?.type).toBe(BOSS_TARGET_TYPE);
    // Calling triggerBossFinale a second time in the same round is a no-op.
    expect(session.triggerBossFinale()).toBeNull();

    // Move stage-1 boss to the slash line (0.5, 0.5) by spawning a stationary stage-1 boss at center
    // or slicing through y = 1.05. Here we test slicing stage 1..5 at y = 0.5:
    const bossClock = new DeterministicClock(0);
    const bossSession = createPlayableSession({
      clock: bossClock,
      random: new SeededRandomSource(44),
      config: gameplayConfig(),
      simulation: quietWorld({
        autoSpawn: false,
        gravity: 0,
        fixedStepMs: 16,
        pointsPerSlice: 1,
      }),
    });
    bossSession.spawnFruit({
      ...restingFruit('boss-stage-1-1', { x: 0.5, y: 0.5 }),
      type: BOSS_TARGET_TYPE,
    });

    for (let stage = 1; stage <= bossMaxStageHits; stage += 1) {
      const hitEvents = bossSession.update(slashThrough(bossClock.nowMs()));
      const sliced = hitEvents.filter((e) => e.type === 'fruit-sliced');
      expect(sliced).toHaveLength(1);
      expect(bossSession.specialEffectState().bossHits).toBe(stage);

      if (stage < bossMaxStageHits) {
        // Immediate same-timestamp slash before bossRehitGraceMs (64ms) does NOT slice the next stage.
        const premature = bossSession.update(slashThrough(bossClock.nowMs()));
        expect(premature.filter((e) => e.type === 'fruit-sliced')).toHaveLength(0);

        // Advance past bossRehitGraceMs so the rebounding stage promotes to 'active'.
        bossClock.advance(bossRehitGraceMs);
        bossSession.update(null);
      }
    }

    const finalState = bossSession.specialEffectState();
    expect(finalState.bossHits).toBe(bossMaxStageHits);
    expect(finalState.bossDefeated).toBe(true);
    expect(finalState.bossActive).toBe(false);
    // 5 stage slices (5 * 1) + bossFinisherBonusPoints (5) = 10 total simulation score
    expect(bossSession.score()).toBe(bossMaxStageHits + bossFinisherBonusPoints);
    // Final hit also launches the 3-fruit celebratory burst
    expect(bossSession.activeFruits()).toHaveLength(3);
  });
});
