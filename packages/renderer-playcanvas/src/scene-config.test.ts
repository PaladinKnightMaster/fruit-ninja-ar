import { describe, expect, it } from 'vitest';
import {
  backdropSlotName,
  bladePaletteForStreak,
  comboTrailColor,
  flashPoolSize,
  flashSlotNames,
  fruitPoolSize,
  fruitSlotNames,
  hitFeedbackPoolSize,
  hitSlotNames,
  pointerSlotName,
  pooledVisualSlots,
  sparkPoolSize,
  sparkSlotNames,
  sparksPerHit,
  splatterPoolSize,
  splatterSlotNames,
  trailColor,
  trailPoolSize,
  trailSlotNames,
} from './scene-config';

describe('pooled visuals', () => {
  it('keeps a fixed set of presentation slots', () => {
    expect(fruitPoolSize).toBe(8);
    expect(hitFeedbackPoolSize).toBe(8);
    expect(flashPoolSize).toBe(hitFeedbackPoolSize);
    expect(splatterPoolSize).toBe(hitFeedbackPoolSize);
    expect(sparksPerHit).toBe(6);
    expect(sparkPoolSize).toBe(hitFeedbackPoolSize * sparksPerHit);
    expect(trailPoolSize).toBe(12);
    expect([...pooledVisualSlots]).toEqual([
      backdropSlotName,
      ...fruitSlotNames,
      ...hitSlotNames.flat(),
      pointerSlotName,
      ...trailSlotNames,
      ...flashSlotNames,
      ...splatterSlotNames,
      ...sparkSlotNames,
    ]);
    expect(new Set(pooledVisualSlots).size).toBe(pooledVisualSlots.length);
    expect(pooledVisualSlots.length).toBe(
      1 +
        fruitPoolSize +
        hitFeedbackPoolSize * 2 +
        1 +
        trailPoolSize +
        flashPoolSize +
        splatterPoolSize +
        sparkPoolSize,
    );
  });

  it('shifts the blade palette from ice-cyan to fiery gold during active combo streaks', () => {
    const solo = bladePaletteForStreak(1);
    const doubleCombo = bladePaletteForStreak(2);
    const quadCombo = bladePaletteForStreak(4);

    expect(solo.comboActive).toBe(false);
    expect(solo.trailColor).toEqual(trailColor);
    expect(solo.widthBoost).toBe(1);

    expect(doubleCombo.comboActive).toBe(true);
    expect(doubleCombo.trailColor).toEqual(comboTrailColor);
    expect(doubleCombo.widthBoost).toBeGreaterThan(1);
    expect(quadCombo.widthBoost).toBeGreaterThan(doubleCombo.widthBoost);
  });
});
