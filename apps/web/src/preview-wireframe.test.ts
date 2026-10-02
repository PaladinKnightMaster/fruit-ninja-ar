import { describe, expect, it } from 'vitest';
import type { NormalizedImageVec2 } from '@camera-slice/contracts';
import {
  HAND_EDGES,
  HAND_LANDMARK_COUNT,
  INDEX_CHAIN_EDGES,
  INDEX_CHAIN_MARKS,
  isDrawable,
  handWireframe,
  wireframeToPixels,
} from './preview-wireframe';

/**
 * A plausible 21-point hand in normalized image space. Real landmark output
 * varies; this only has to be finite and correctly shaped.
 */
function fakeLandmarks(overrides: Partial<NormalizedImageVec2> = {}): NormalizedImageVec2[] {
  return Array.from({ length: HAND_LANDMARK_COUNT }, (_unused, index) => ({
    x: 0.3 + index * 0.02,
    y: 0.4 + index * 0.01,
    ...overrides,
  }));
}

describe('hand wireframe', () => {
  it('draws a full 21-point hand', () => {
    const hand = handWireframe(fakeLandmarks());
    expect(hand).not.toBeNull();
    expect(hand?.status).toBe('drawn');
    expect(hand?.points).toHaveLength(HAND_LANDMARK_COUNT);
    for (const point of hand?.points ?? []) {
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }
  });

  it('reports unmeasured rather than drawing a partial hand', () => {
    // A short array is not a hand. Drawing the 20 points that arrived would
    // present a pose the tracker did not report, so nothing is drawn.
    expect(handWireframe(fakeLandmarks().slice(0, HAND_LANDMARK_COUNT - 1))).toBeNull();
    expect(handWireframe([])).toBeNull();
    expect(handWireframe(null)).toBeNull();
    expect(handWireframe(undefined)).toBeNull();
  });

  it('refuses a hand containing a non-finite landmark', () => {
    const landmarks = fakeLandmarks();
    landmarks[8] = { x: Number.NaN, y: 0.5 };
    expect(handWireframe(landmarks)).toBeNull();
    expect(isDrawable(landmarks)).toBe(false);
  });

  it('maps into a panel of the given size', () => {
    const hand = handWireframe(fakeLandmarks());
    const pixels = wireframeToPixels(hand!, { width: 400, height: 300 });
    expect(pixels).not.toBeNull();
    for (const point of pixels?.points ?? []) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(400);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(300);
    }
  });

  it('scales linearly with the panel', () => {
    const hand = handWireframe(fakeLandmarks());
    const small = wireframeToPixels(hand!, { width: 100, height: 100 })!;
    const large = wireframeToPixels(hand!, { width: 200, height: 200 })!;
    const smallTip = small.points[8]!;
    const largeTip = large.points[8]!;
    expect(largeTip.x).toBeCloseTo(smallTip.x * 2, 10);
    expect(largeTip.y).toBeCloseTo(smallTip.y * 2, 10);
  });

  it('returns null pixels for a panel with no area', () => {
    const hand = handWireframe(fakeLandmarks());
    expect(wireframeToPixels(hand!, { width: 0, height: 100 })).toBeNull();
    expect(wireframeToPixels(hand!, { width: 100, height: 0 })).toBeNull();
  });

  it('identifies the index chain the pointer is derived from', () => {
    // Wrist -> index MCP -> index tip, the chain ADR-004 names as the pointer.
    expect(INDEX_CHAIN_MARKS.wrist).toBe(0);
    expect(INDEX_CHAIN_MARKS.indexMcp).toBe(5);
    expect(INDEX_CHAIN_MARKS.indexTip).toBe(8);
    expect(INDEX_CHAIN_EDGES).toEqual([
      [0, 5],
      [5, 8],
    ]);
  });

  it('keeps every edge inside the landmark set', () => {
    // A model change to landmark count or ordering would make the wireframe
    // silently wrong, so the topology is pinned against the count.
    for (const [from, to] of HAND_EDGES) {
      expect(from).toBeGreaterThanOrEqual(0);
      expect(from).toBeLessThan(HAND_LANDMARK_COUNT);
      expect(to).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThan(HAND_LANDMARK_COUNT);
    }
    expect(HAND_EDGES.length).toBeGreaterThan(0);
  });
});
