import { describe, expect, it } from 'vitest';
import { imageLandmarkToNormalizedGameplay } from './mirror';

describe('imageLandmarkToNormalizedGameplay', () => {
  it('mirrors image x so a front camera matches the hand', () => {
    expect(imageLandmarkToNormalizedGameplay({ x: 0.2, y: 0.4 }, { mirrorX: true })).toEqual({
      x: 0.8,
      y: 0.4,
    });
  });

  it('keeps image x when mirroring is off', () => {
    expect(imageLandmarkToNormalizedGameplay({ x: 0.2, y: 0.4 }, { mirrorX: false })).toEqual({
      x: 0.2,
      y: 0.4,
    });
  });

  it('returns null for a non-finite landmark', () => {
    expect(
      imageLandmarkToNormalizedGameplay({ x: Number.NaN, y: 0.4 }, { mirrorX: true }),
    ).toBeNull();
  });

  it('maps the active rectangle corners onto the full play area', () => {
    const options = {
      mirrorX: false,
      activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 },
    };

    expect(imageLandmarkToNormalizedGameplay({ x: 0.1, y: 0.1 }, options)).toEqual({ x: 0, y: 0 });
    expect(imageLandmarkToNormalizedGameplay({ x: 0.9, y: 0.1 }, options)).toEqual({ x: 1, y: 0 });
    expect(imageLandmarkToNormalizedGameplay({ x: 0.1, y: 0.8 }, options)).toEqual({ x: 0, y: 1 });
    expect(imageLandmarkToNormalizedGameplay({ x: 0.9, y: 0.8 }, options)).toEqual({ x: 1, y: 1 });
  });

  it('clamps a point below the active rectangle instead of rejecting it', () => {
    const options = {
      mirrorX: false,
      activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 },
    };

    // The whole point of the bottom inset. A hand past the dead zone must
    // still produce a held position at the bottom of the play area, not a
    // null that the tracking machine reads as the hand leaving the frame.
    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 1.4 }, options)).toEqual({ x: 0.5, y: 1 });
  });

  it('mirrors after mapping so the active rectangle stays symmetric', () => {
    // Asymmetric insets, or the test cannot tell the two orders apart: with
    // `left === right` a mirror before and after the map give the same x.
    const options = {
      mirrorX: true,
      activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.3 },
    };

    // Map first: (0.4 - 0.3) / 0.6 = 0.1666…, mirrored to 0.8333….
    // Mirror first: 1 - 0.4 = 0.6, mapped to (0.6 - 0.3) / 0.6 = 0.5.
    // `toBeCloseTo` because (0.4 - 0.3) / 0.6 is not exactly 1 / 6 in binary
    // floating point. 0.5 is three orders of magnitude away, so the assertion
    // still separates the two orderings.
    const mapped = imageLandmarkToNormalizedGameplay({ x: 0.4, y: 0.45 }, options);
    expect(mapped?.x).toBeCloseTo(1 - 1 / 6, 12);
    expect(mapped?.x).not.toBeCloseTo(0.5, 3);
    expect(mapped?.y).toBe(0.5);
  });

  it('keeps a degenerate rectangle finite and in gameplay space', () => {
    // top + bottom === 1 leaves no vertical extent, so a naive divide yields
    // Infinity or NaN. Invariant 4 says a non-finite coordinate must never
    // reach collision, and the insets that consume it assume gameplay space,
    // so the exact value is what is asserted: the insets are shrunk to a thin
    // valid range rather than the raw image-space landmark passing through.
    const options = {
      mirrorX: false,
      activeRange: { top: 0.5, right: 0.1, bottom: 0.5, left: 0.1 },
    };

    const mapped = imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.9 }, options);
    expect(mapped).not.toBeNull();
    expect(Number.isFinite(mapped?.x ?? Number.NaN)).toBe(true);
    expect(Number.isFinite(mapped?.y ?? Number.NaN)).toBe(true);
    // A thin range pins the landmark at an edge of the play area, which is
    // where a 0.9 landmark in a 0.495-0.505 vertical range belongs. Passing the
    // raw landmark through would instead leave y at 0.9.
    expect(mapped?.y).toBe(1);
  });

  it('degrades a half-degenerate range without rejecting the sample', () => {
    // Only the vertical pair is broken here, so the horizontal axis must still
    // map normally rather than the whole transform falling back.
    const options = {
      mirrorX: false,
      activeRange: { top: 0.6, right: 0.1, bottom: 0.5, left: 0.1 },
    };

    const mapped = imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.55 }, options);
    expect(mapped).not.toBeNull();
    expect(mapped?.x).toBeCloseTo(0.5, 12);
    expect(mapped?.y).toBe(1);
  });

  it('keeps a non-finite inset from reaching the output', () => {
    // A NaN inset would poison the extent and every coordinate derived from
    // it. It sanitises to no inset rather than propagating.
    const options = {
      mirrorX: false,
      activeRange: { top: Number.NaN, right: 0.1, bottom: Number.NaN, left: 0.1 },
    };

    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.45 }, options)).toEqual({ x: 0.5, y: 0.45 });
  });

  it('maps the shipped default so the play area bottom lands above the dead zone', () => {
    // Hard-coded rather than imported: input-core must not depend on game-core,
    // and the package boundary covers test files too. These are the values of
    // `DEFAULT_ACTIVE_RANGE` in packages/game-core/src/config.ts, which is the
    // single place they are defined. Asserted here because no other test in
    // the suite exercises the shipped numbers.
    const options = {
      mirrorX: false,
      activeRange: { top: 0.06, right: 0.08, bottom: 0.26, left: 0.08 },
    };

    // Each edge is pinned from a landmark sitting exactly on it, plus a
    // midpoint of each span, so all four insets are load-bearing. The edge
    // anchors alone hold for a wide range of insets; the midpoints are what pin
    // the value, since only the exact insets map a span's centre to 0.5. y is
    // exact in binary floating point; x is not, so x is compared with a
    // tolerance tight enough to still fail on any real lateral change.
    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.06 }, options)?.y).toBe(0);
    // y is compared with a tolerance: the span centre divides to
    // 0.5000000000000001 in binary floating point, not exactly 0.5.
    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.40 }, options)?.y).toBeCloseTo(0.5, 12);
    // Measured usable frame region is y 0.06-0.744, so the bottom of the play
    // area is served from frame y = 0.74. Above that, loss rises sharply: the
    // band just past the edge lost 79% of its rows at an inset of 0.22, which
    // is why the inset is 0.26 and not 0.22. Past the frame, the overshoot
    // clamps to the same edge rather than being rejected.
    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.74 }, options)?.y).toBe(1);
    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 1.0 }, options)?.y).toBe(1);
    expect(imageLandmarkToNormalizedGameplay({ x: 0.08, y: 0.5 }, options)?.x).toBe(0);
    expect(imageLandmarkToNormalizedGameplay({ x: 0.92, y: 0.5 }, options)?.x).toBe(1);
    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.40 }, options)?.x).toBeCloseTo(0.5, 12);
  });

  it('maps the whole frame onto the play area when no active range is given', () => {
    // The active range is optional so a provider without one keeps the
    // previous whole-frame behaviour rather than silently collapsing.
    expect(imageLandmarkToNormalizedGameplay({ x: 0.25, y: 0.75 }, { mirrorX: false })).toEqual({
      x: 0.25,
      y: 0.75,
    });
  });
});
