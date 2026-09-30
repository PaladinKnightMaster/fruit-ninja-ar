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
    const options = {
      mirrorX: true,
      activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 },
    };

    expect(imageLandmarkToNormalizedGameplay({ x: 0.1, y: 0.45 }, options)).toEqual({ x: 1, y: 0.5 });
  });

  it('keeps a degenerate rectangle finite', () => {
    // top + bottom === 1 makes the mapped height zero, so a naive divide
    // yields Infinity. Invariant 4 says a non-finite coordinate must never
    // reach collision.
    const options = {
      mirrorX: false,
      activeRange: { top: 0.5, right: 0.1, bottom: 0.5, left: 0.1 },
    };

    const mapped = imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.5 }, options);
    expect(mapped).not.toBeNull();
    expect(Number.isFinite(mapped?.x ?? Number.NaN)).toBe(true);
    expect(Number.isFinite(mapped?.y ?? Number.NaN)).toBe(true);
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
