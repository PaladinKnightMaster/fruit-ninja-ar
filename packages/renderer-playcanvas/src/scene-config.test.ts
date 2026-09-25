import { describe, expect, it } from 'vitest';
import {
  fruitPoolSize,
  fruitSlotNames,
  hitFeedbackPoolSize,
  hitSlotNames,
  pointerSlotName,
  pooledVisualSlots,
} from './scene-config';

describe('pooled visuals', () => {
  it('keeps a fixed set of presentation slots', () => {
    expect(fruitPoolSize).toBe(8);
    expect(hitFeedbackPoolSize).toBe(8);
    expect([...pooledVisualSlots]).toEqual([
      ...fruitSlotNames,
      ...hitSlotNames.flat(),
      pointerSlotName,
    ]);
    expect(new Set(pooledVisualSlots).size).toBe(pooledVisualSlots.length);
    expect(pooledVisualSlots.length).toBe(fruitPoolSize + hitFeedbackPoolSize * 2 + 1);
  });
});
