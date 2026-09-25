import { describe, expect, it } from 'vitest';
import { sweptSegmentCircle } from './index';

const center = { x: 0.5, y: 0.5 };
const radius = 0.125;

describe('swept segment-circle collision', () => {
  it('hits when both endpoints are outside and the segment crosses the center', () => {
    const start = { x: 0, y: 0.5 };
    const end = { x: 1, y: 0.5 };

    expect(Math.hypot(start.x - center.x, start.y - center.y)).toBeGreaterThan(radius);
    expect(Math.hypot(end.x - center.x, end.y - center.y)).toBeGreaterThan(radius);

    const hit = sweptSegmentCircle(start, end, center, radius, 0);
    expect(hit.intersects).toBe(true);
    expect(hit.closestPoint).toEqual(center);
    expect(hit.distance).toBe(0);
  });

  it('misses when the segment stops before the radius', () => {
    const hit = sweptSegmentCircle({ x: 0, y: 0.5 }, { x: 0.25, y: 0.5 }, center, radius, 0);
    expect(hit.intersects).toBe(false);
    expect(hit.closestPoint).toEqual({ x: 0.25, y: 0.5 });
    expect(hit.distance).toBe(0.25);
  });

  it('treats an exact tangent as a hit', () => {
    const hit = sweptSegmentCircle({ x: 0, y: 0.625 }, { x: 1, y: 0.625 }, center, radius, 0);
    expect(hit.distance).toBe(radius);
    expect(hit.intersects).toBe(true);
    expect(hit.closestPoint).toEqual({ x: 0.5, y: 0.625 });
  });

  it('misses when the gap is farther than radius plus tolerance', () => {
    const tolerance = 0.0625;
    const hit = sweptSegmentCircle({ x: 0, y: 0.75 }, { x: 1, y: 0.75 }, center, radius, tolerance);
    expect(hit.distance).toBe(0.25);
    expect(hit.distance).toBeGreaterThan(radius + tolerance);
    expect(hit.intersects).toBe(false);
  });

  it('hits a tangent that falls within the configured tolerance', () => {
    const tolerance = 0.0625;
    const hit = sweptSegmentCircle(
      { x: 0, y: 0.6875 },
      { x: 1, y: 0.6875 },
      center,
      radius,
      tolerance,
    );
    expect(hit.distance).toBe(radius + tolerance);
    expect(hit.intersects).toBe(true);
  });

  it('reports a geometric intersection for a zero-length segment inside the circle', () => {
    const point = { x: 0.5, y: 0.5 };
    const hit = sweptSegmentCircle(point, point, center, radius, 0);
    expect(hit.intersects).toBe(true);
    expect(hit.closestPoint).toEqual(point);
    expect(hit.distance).toBe(0);
  });

  it('misses a zero-length segment outside the circle', () => {
    const point = { x: 0.1, y: 0.1 };
    const hit = sweptSegmentCircle(point, point, center, radius, 0);
    expect(hit.intersects).toBe(false);
    expect(hit.closestPoint).toEqual(point);
  });

  it('hits a diagonal segment through the center', () => {
    const hit = sweptSegmentCircle({ x: 0, y: 0 }, { x: 1, y: 1 }, center, radius, 0);
    expect(hit.intersects).toBe(true);
    expect(hit.closestPoint).toEqual(center);
    expect(hit.distance).toBe(0);
  });

  it('hits a zero-radius target only when the segment reaches the center', () => {
    expect(
      sweptSegmentCircle({ x: 0, y: 0.5 }, { x: 1, y: 0.5 }, center, 0, 0).intersects,
    ).toBe(true);
    expect(
      sweptSegmentCircle({ x: 0, y: 0.625 }, { x: 1, y: 0.625 }, center, 0, 0).intersects,
    ).toBe(false);
  });

  it('does not intersect when the radius is negative', () => {
    expect(
      sweptSegmentCircle({ x: 0, y: 0.5 }, { x: 1, y: 0.5 }, center, -0.125, 0).intersects,
    ).toBe(false);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'does not intersect when a coordinate is %s',
    (bad) => {
      expect(
        sweptSegmentCircle({ x: bad, y: 0.5 }, { x: 1, y: 0.5 }, center, radius, 0).intersects,
      ).toBe(false);
      expect(
        sweptSegmentCircle({ x: 0, y: 0.5 }, { x: bad, y: 0.5 }, center, radius, 0).intersects,
      ).toBe(false);
      expect(
        sweptSegmentCircle({ x: 0, y: 0.5 }, { x: 1, y: 0.5 }, { x: bad, y: 0.5 }, radius, 0)
          .intersects,
      ).toBe(false);
      expect(
        sweptSegmentCircle({ x: 0, y: 0.5 }, { x: 1, y: 0.5 }, center, bad, 0).intersects,
      ).toBe(false);
      expect(
        sweptSegmentCircle({ x: 0, y: 0.5 }, { x: 1, y: 0.5 }, center, radius, bad).intersects,
      ).toBe(false);
    },
  );
});
