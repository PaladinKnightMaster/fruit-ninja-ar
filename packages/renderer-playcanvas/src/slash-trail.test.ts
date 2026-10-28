import type { PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { presentSlashTrail } from './slash-trail';

function pointer(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 10,
    processedTimestampMs: 12,
    position: { x: 0.2, y: 0.3 },
    previousPosition: { x: 0.1, y: 0.3 },
    velocity: { x: 0.01, y: 0 },
    speed: 0.01,
    confidence: 1,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

describe('presentSlashTrail', () => {
  it('extends a live slash and drops the oldest point when the pool is full', () => {
    const first = presentSlashTrail([], pointer(), 2);
    const second = presentSlashTrail(first, pointer({ position: { x: 0.4, y: 0.3 } }), 2);
    const third = presentSlashTrail(second, pointer({ position: { x: 0.6, y: 0.3 } }), 2);
    expect(third).toEqual([
      { x: 0.4, y: 0.3 },
      { x: 0.6, y: 0.3 },
    ]);
  });

  it('clears the ribbon when tracking is lost', () => {
    const previous = presentSlashTrail([], pointer(), 4);
    expect(
      presentSlashTrail(previous, pointer({ trackingState: 'lost', continuous: false, slashActive: false }), 4),
    ).toEqual([]);
  });

  it('does not connect a discontinuous sample', () => {
    const previous = presentSlashTrail([], pointer(), 4);
    expect(presentSlashTrail(previous, pointer({ continuous: false, slashActive: false }), 4)).toEqual([]);
  });

  it('does not keep a trail when the slash is inactive', () => {
    const previous = presentSlashTrail([], pointer(), 4);
    expect(presentSlashTrail(previous, pointer({ slashActive: false, speed: 0 }), 4)).toEqual([]);
  });

  it('drops a non-finite point instead of extending the ribbon', () => {
    const previous = presentSlashTrail([], pointer(), 4);
    expect(presentSlashTrail(previous, pointer({ position: { x: Number.NaN, y: 0.2 } }), 4)).toEqual([]);
  });
});
