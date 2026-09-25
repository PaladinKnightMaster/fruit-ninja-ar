import { describe, expect, it } from 'vitest';
import { feedbackAgeMs, sparkOffset } from './effects';

describe('hit flash timing', () => {
  it('ages a split from the presentation clock', () => {
    expect(feedbackAgeMs(1_140, 1_000, 450)).toBe(310);
    expect(feedbackAgeMs(Number.NaN, 1_000, 450)).toBeNull();
  });
});

describe('sparks', () => {
  it('drifts along a fixed direction and stays finite', () => {
    const offset = sparkOffset(0, 100, 0.0004);
    expect(offset).not.toBeNull();
    expect(offset && Number.isFinite(offset.x) && Number.isFinite(offset.y)).toBe(true);
    expect(sparkOffset(0, -1, 0.0004)).toBeNull();
  });
});
