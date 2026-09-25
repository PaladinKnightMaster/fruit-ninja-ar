import { describe, expect, it } from 'vitest';
import { pooledVisualSlots } from './scene-config';

describe('pooled visuals', () => {
  it('keeps a fixed set of presentation slots', () => {
    expect([...pooledVisualSlots]).toEqual(['target', 'slice-half-a', 'slice-half-b', 'pointer']);
    expect(new Set(pooledVisualSlots).size).toBe(pooledVisualSlots.length);
  });
});
