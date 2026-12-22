import { describe, expect, it } from 'vitest';
import {
  backdropSlotName,
  bladePaletteForStreak,
  bladeStyleIds,
  bladeStyles,
  cameraParallaxOffset,
  comboTrailColor,
  flashPoolSize,
  flashSlotNames,
  fruitPoolSize,
  fruitSlotNames,
  hitFeedbackPoolSize,
  hitSlotNames,
  isBladeStyleUnlocked,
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

    // Custom Dojo blade styles use their own trail/pointer palettes when not in combo overdrive.
    const sakuraSolo = bladePaletteForStreak(1, 'sakura');
    expect(sakuraSolo.comboActive).toBe(false);
    expect(sakuraSolo.bladeStyle).toBe('sakura');
    expect(sakuraSolo.trailColor).toEqual(bladeStyles.sakura.trailColor);

    // Unlock thresholds gate Sakura (15), Glacier (30), and Dragon (50).
    expect(bladeStyleIds).toEqual(['steel', 'bamboo', 'sakura', 'frost', 'dragon']);
    expect(isBladeStyleUnlocked('steel', 0)).toBe(true);
    expect(isBladeStyleUnlocked('bamboo', 0)).toBe(true);
    expect(isBladeStyleUnlocked('sakura', 14)).toBe(false);
    expect(isBladeStyleUnlocked('sakura', 15)).toBe(true);
    expect(isBladeStyleUnlocked('frost', 29)).toBe(false);
    expect(isBladeStyleUnlocked('frost', 30)).toBe(true);
    expect(isBladeStyleUnlocked('dragon', 49)).toBe(false);
    expect(isBladeStyleUnlocked('dragon', 50)).toBe(true);
  });

  it('computes bounded 3D camera parallax sway for tracked pointers and zeroes out when lost', () => {
    expect(cameraParallaxOffset(null, 1.77)).toEqual({ x: 0, y: 0 });
    expect(
      cameraParallaxOffset({ position: { x: 0.9, y: 0.2 }, trackingState: 'lost' }, 1.5),
    ).toEqual({ x: 0, y: 0 });

    const tracked = cameraParallaxOffset(
      { position: { x: 0.8, y: 0.2 }, trackingState: 'tracked' },
      1.5,
    );
    expect(tracked.x).toBeGreaterThan(0);
    expect(tracked.y).toBeGreaterThan(0);
    expect(tracked.x).toBeLessThan(0.02);
  });
});
