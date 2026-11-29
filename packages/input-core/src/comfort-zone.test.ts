import { describe, expect, it } from 'vitest';
import {
  comfortZoomScales,
  computeZoomedActiveRange,
  createComfortZoneTracker,
  maxAutoZoomScale,
  minAutoZoomScale,
  targetZoomForApparentSpan,
} from './comfort-zone';

const baseRange = { top: 0.06, right: 0.08, bottom: 0.26, left: 0.08 };

describe('comfort zone tracker', () => {
  it('preserves the exact base activeRange in full (1.0x) preset', () => {
    const tracker = createComfortZoneTracker({
      baseRange,
      preset: 'full',
    });

    expect(tracker.zoomScale()).toBe(1);
    expect(tracker.currentRange()).toEqual(baseRange);
    expect(tracker.update({ x: 0.25, y: 0.3 }, true)).toEqual(baseRange);
  });

  it('zooms the activeRange and drifts the anchor toward slow hand movement while clamping inside baseRange', () => {
    const tracker = createComfortZoneTracker({
      baseRange,
      preset: 'comfort',
      anchorAlpha: 0.2,
    });

    expect(tracker.zoomScale()).toBe(comfortZoomScales.comfort);
    const initial = tracker.currentRange();
    const initialWidth = 1 - initial.left - initial.right;
    const baseWidth = 1 - baseRange.left - baseRange.right;
    expect(initialWidth).toBeCloseTo(baseWidth / comfortZoomScales.comfort, 4);

    // Slow movement toward upper-left drifts the comfort window left and up.
    tracker.update({ x: 0.3, y: 0.25 }, true);
    const shifted = tracker.update({ x: 0.295, y: 0.245 }, true);
    expect(tracker.locked()).toBe(false);
    expect(shifted.left).toBeLessThan(initial.left);
    expect(shifted.top).toBeLessThan(initial.top);

    // Extreme anchor still clamps strictly within baseRange (never enters bottom dead band).
    const clamped = computeZoomedActiveRange(baseRange, 1.65, { x: 0.99, y: 0.99 });
    expect(clamped.bottom).toBeGreaterThanOrEqual(baseRange.bottom);
    expect(clamped.right).toBeGreaterThanOrEqual(baseRange.right);
    expect(clamped.left).toBeGreaterThanOrEqual(baseRange.left);
    expect(clamped.top).toBeGreaterThanOrEqual(baseRange.top);
  });

  it('locks the comfort-zone window during fast slash motion so coordinates do not shift mid-cut', () => {
    const tracker = createComfortZoneTracker({
      baseRange,
      preset: 'wrist',
      anchorAlpha: 0.25,
    });

    const beforeSlash = tracker.update({ x: 0.45, y: 0.4 }, true);
    // Fast jump across the frame locks the anchor.
    const duringSlash = tracker.update({ x: 0.75, y: 0.4 }, true);
    expect(tracker.locked()).toBe(true);
    expect(duringSlash).toEqual(beforeSlash);
  });

  it('auto-zooms out for close hands and zooms in for far hands using apparentSpan while locking during slashes', () => {
    expect(targetZoomForApparentSpan(0.24)).toBeCloseTo(minAutoZoomScale, 4);
    expect(targetZoomForApparentSpan(0.06)).toBeCloseTo(maxAutoZoomScale, 4);
    expect(targetZoomForApparentSpan(0.14)).toBeGreaterThan(1.3);
    expect(targetZoomForApparentSpan(0.14)).toBeLessThan(1.65);

    const tracker = createComfortZoneTracker({
      baseRange,
      preset: 'auto',
      autoZoomAlpha: 0.25,
    });

    // First sample snaps to initial distance scale (close hand -> 1.0x wide view).
    const closeRange = tracker.update({ x: 0.5, y: 0.4 }, true, 0.24);
    expect(tracker.zoomScale()).toBeCloseTo(1.0, 3);
    expect(closeRange).toEqual(baseRange);

    // Stepping back shrinks apparentSpan -> smoothly zooms in around the resting hand.
    for (let i = 0; i < 12; i += 1) {
      tracker.update({ x: 0.5, y: 0.42 }, true, 0.085);
    }
    expect(tracker.zoomScale()).toBeGreaterThan(1.55);
    const farZoom = tracker.zoomScale();

    // Fast slash locks both zoom scale and anchor even if apparentSpan changes mid-swipe.
    tracker.update({ x: 0.82, y: 0.42 }, true, 0.25);
    expect(tracker.locked()).toBe(true);
    expect(tracker.zoomScale()).toBeCloseTo(farZoom, 5);
  });
});
