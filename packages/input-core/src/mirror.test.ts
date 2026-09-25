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
});
