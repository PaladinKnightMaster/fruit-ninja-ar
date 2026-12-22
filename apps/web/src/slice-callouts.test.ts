import type { FruitState, GameEvent } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import {
  calloutDurationMs,
  calloutPoolSize,
  comboWindowMs,
  createSliceCalloutTracker,
  isCriticalCenterCut,
} from './slice-callouts';

function sliceEvent(fruitId: string, x: number, y: number, timestampMs: number): GameEvent {
  return {
    type: 'fruit-sliced',
    payload: {
      fruitId,
      timestampMs,
      hitPoint: { x, y },
      slashDirection: { x: 1, y: 0 },
      slashSpeed: 1.55,
    },
  };
}

describe('slice callout tracker', () => {
  it('spawns a +1 callout on a single slice and expires it after calloutDurationMs', () => {
    const tracker = createSliceCalloutTracker();
    const first = tracker.advance([sliceEvent('fruit-1', 0.42, 0.36, 100)], 100);

    expect(first.currentStreak).toBe(1);
    expect(first.bestCombo).toBe(1);
    expect(first.comboBonusScore).toBe(0);
    expect(first.callouts).toHaveLength(1);
    expect(first.callouts[0]).toMatchObject({
      kind: 'slice',
      label: '+1',
      x: 0.42,
      y: 0.36,
      comboSize: 1,
    });

    const expired = tracker.advance([], 100 + calloutDurationMs);
    expect(expired.callouts).toHaveLength(0);
  });

  it('promotes rapid multi-fruit slices within comboWindowMs into a COMBO ×N! banner', () => {
    const tracker = createSliceCalloutTracker();
    tracker.advance([sliceEvent('fruit-1', 0.35, 0.48, 200)], 200);
    const doubleSlice = tracker.advance(
      [sliceEvent('fruit-2', 0.52, 0.44, 200 + comboWindowMs - 40)],
      200 + comboWindowMs - 40,
    );

    expect(doubleSlice.currentStreak).toBe(2);
    expect(doubleSlice.bestCombo).toBe(2);
    expect(doubleSlice.comboBonusScore).toBe(1);
    expect(doubleSlice.comboBonusAwarded).toBe(1);
    const comboCallout = doubleSlice.callouts.find((item) => item.kind === 'combo');
    expect(comboCallout?.label).toBe('COMBO ×2 +1!');

    const tripleSlice = tracker.advance(
      [sliceEvent('fruit-3', 0.64, 0.4, 200 + comboWindowMs)],
      200 + comboWindowMs,
    );
    expect(tripleSlice.currentStreak).toBe(3);
    expect(tripleSlice.bestCombo).toBe(3);
    expect(tripleSlice.comboBonusScore).toBe(2);
    expect(tripleSlice.comboBonusAwarded).toBe(1);
    const upgradedCombo = tripleSlice.callouts.filter((item) => item.kind === 'combo');
    expect(upgradedCombo).toHaveLength(1);
    expect(upgradedCombo[0]?.label).toBe('COMBO ×3 +2!');
  });

  it('resets the active streak after comboWindowMs while preserving bestCombo for the round', () => {
    const tracker = createSliceCalloutTracker();
    tracker.advance(
      [sliceEvent('fruit-1', 0.4, 0.5, 100), sliceEvent('fruit-2', 0.5, 0.5, 100)],
      100,
    );
    const afterGap = tracker.advance(
      [sliceEvent('fruit-3', 0.6, 0.5, 100 + comboWindowMs + 25)],
      100 + comboWindowMs + 25,
    );

    expect(afterGap.currentStreak).toBe(1);
    expect(afterGap.bestCombo).toBe(2);
    expect(afterGap.comboBonusScore).toBe(1);
    expect(afterGap.comboBonusAwarded).toBe(0);

    tracker.reset();
    expect(tracker.snapshot()).toEqual({
      callouts: [],
      currentStreak: 0,
      bestCombo: 0,
      criticalCount: 0,
      comboBonusScore: 0,
      comboBonusAwarded: 0,
    });
  });

  it('bounds active callouts to calloutPoolSize', () => {
    const tracker = createSliceCalloutTracker();
    const events = Array.from({ length: calloutPoolSize + 3 }, (_, index) =>
      sliceEvent(`fruit-${index + 1}`, 0.5, 0.5, 500),
    );
    const snapshot = tracker.advance(events, 500);
    expect(snapshot.callouts.length).toBeLessThanOrEqual(calloutPoolSize);

    const withStrike = tracker.noteStrike(550, 1, 3);
    expect(withStrike.callouts.at(-1)?.kind).toBe('miss');
    expect(withStrike.callouts.at(-1)?.label).toBe('✕ 1/3');

    const withBlitz = tracker.noteBlitz(580);
    expect(withBlitz.callouts.at(-1)?.kind).toBe('combo');
    expect(withBlitz.callouts.at(-1)?.label).toBe('FINAL BLITZ!');
  });

  it('awards a CRITICAL +2! bonus when a slice cuts through the bullseye center of a fruit', () => {
    expect(isCriticalCenterCut({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 0.08)).toBe(true);
    expect(isCriticalCenterCut({ x: 0.56, y: 0.5 }, { x: 0.5, y: 0.5 }, 0.08)).toBe(false);

    const tracker = createSliceCalloutTracker();
    const fruits: FruitState[] = [
      {
        id: 'fruit-1',
        type: 'target',
        lifecycle: 'sliced',
        position: { x: 0.5, y: 0.4 },
        velocity: { x: 0, y: 0 },
        rotation: 0,
        angularVelocity: 0,
        colliderRadius: 0.08,
      },
    ];
    const snap = tracker.advance([sliceEvent('fruit-1', 0.505, 0.4, 200)], 200, fruits);
    expect(snap.comboBonusScore).toBe(1);
    expect(snap.comboBonusAwarded).toBe(1);
    expect(snap.callouts[0]?.label).toBe('CRITICAL +2!');
  });

  it('emits dedicated callouts for bomb, freeze, and frenzy targets and resets streak on bomb hit', () => {
    const tracker = createSliceCalloutTracker();
    tracker.advance([sliceEvent('fruit-1', 0.4, 0.5, 100)], 100);
    expect(tracker.snapshot().currentStreak).toBe(1);

    const afterBomb = tracker.advance([sliceEvent('bomb-2', 0.5, 0.5, 140)], 140);
    expect(afterBomb.currentStreak).toBe(0);
    expect(afterBomb.callouts.at(-1)?.label).toBe('BOMB! -5');

    const afterFreeze = tracker.advance([sliceEvent('freeze-3', 0.55, 0.4, 220)], 220);
    expect(afterFreeze.callouts.at(-1)?.label).toBe('FREEZE! SLOW-MO');

    const afterFrenzy = tracker.advance([sliceEvent('frenzy-4', 0.6, 0.4, 300)], 300);
    expect(afterFrenzy.callouts.some((c) => c.label === 'FRENZY! BURST')).toBe(true);

    const bossIntro = tracker.noteBossAppear(320);
    expect(bossIntro.callouts.some((c) => c.label === 'BOSS POMEGRANATE! SLASH ×5!')).toBe(true);

    const afterBossStage2 = tracker.advance([sliceEvent('boss-stage-2-8', 0.5, 0.4, 360)], 360);
    expect(afterBossStage2.callouts.some((c) => c.label === 'BOSS 2/5!')).toBe(true);

    const afterBossFinisher = tracker.advance([sliceEvent('boss-stage-5-9', 0.5, 0.4, 420)], 420);
    expect(afterBossFinisher.callouts.some((c) => c.label === 'BOSS FINISHER! +8')).toBe(true);
  });
});
