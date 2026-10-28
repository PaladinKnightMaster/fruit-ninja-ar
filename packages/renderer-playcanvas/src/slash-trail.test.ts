import type { PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { presentSlashTrail, trailSegmentPose } from './slash-trail';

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

  it('computes oriented midpoint, length, angle, and taper for trail segments', () => {
    const points = [
      { x: 0.2, y: 0.5 },
      { x: 0.4, y: 0.5 },
      { x: 0.4, y: 0.3 },
    ];
    const tail = trailSegmentPose(points, 0, 1);
    const horizontal = trailSegmentPose(points, 1, 1);
    const upward = trailSegmentPose(points, 2, 1);

    expect(tail).toEqual({
      midpoint: { x: 0.2, y: 0.5 },
      length: 0,
      angleDeg: 0,
      taper: 1 / 3,
    });
    expect(horizontal?.midpoint.x).toBeCloseTo(0.3, 8);
    expect(horizontal?.midpoint.y).toBeCloseTo(0.5, 8);
    expect(horizontal?.length).toBeCloseTo(0.2, 8);
    expect(horizontal?.angleDeg).toBeCloseTo(0, 8);
    expect(horizontal?.taper).toBeCloseTo(2 / 3, 8);

    // Moving from y=0.5 to y=0.3 is upward on screen (+Y in world space), so +90 deg.
    expect(upward?.midpoint.x).toBeCloseTo(0.4, 8);
    expect(upward?.midpoint.y).toBeCloseTo(0.4, 8);
    expect(upward?.length).toBeCloseTo(0.2, 8);
    expect(upward?.angleDeg).toBeCloseTo(90, 8);
    expect(upward?.taper).toBeCloseTo(1, 8);
    expect(trailSegmentPose(points, 3, 1)).toBeNull();
  });
});
