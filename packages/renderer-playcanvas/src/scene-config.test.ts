import { describe, expect, it } from 'vitest';
import {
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
  trailPoolSize,
  trailSlotNames,
} from './scene-config';

describe('pooled visuals', () => {
  it('keeps a fixed set of presentation slots', () => {
    expect(fruitPoolSize).toBe(8);
    expect(hitFeedbackPoolSize).toBe(8);
    expect(flashPoolSize).toBe(hitFeedbackPoolSize);
    expect(sparkPoolSize).toBe(hitFeedbackPoolSize * sparksPerHit);
    expect(trailPoolSize).toBe(12);
    expect([...pooledVisualSlots]).toEqual([
      ...fruitSlotNames,
      ...hitSlotNames.flat(),
      pointerSlotName,
      ...trailSlotNames,
      ...flashSlotNames,
      ...sparkSlotNames,
    ]);
    expect(new Set(pooledVisualSlots).size).toBe(pooledVisualSlots.length);
    expect(pooledVisualSlots.length).toBe(
      fruitPoolSize + hitFeedbackPoolSize * 2 + 1 + trailPoolSize + flashPoolSize + sparkPoolSize,
    );
  });
});
