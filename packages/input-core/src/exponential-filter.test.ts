import { describe, expect, it } from 'vitest';
import {
  adaptiveAlpha,
  createExponentialPositionFilter,
  defaultExponentialFilterConfig,
  liveAdaptiveFilterConfig,
} from './exponential-filter';

describe('exponential position filter', () => {
  it('blends toward the new gameplay point', () => {
    const filter = createExponentialPositionFilter({ alpha: 0.5 });
    filter.reset({ x: 0, y: 0.25 });

    expect(filter.push({ x: 1, y: 0.75 })).toEqual({ x: 0.5, y: 0.5 });
  });

  it('publishes the raw point when alpha is 1', () => {
    const filter = createExponentialPositionFilter({ alpha: 1 });
    filter.reset({ x: 0.1, y: 0.2 });

    expect(filter.push({ x: 0.4, y: 0.2 })).toEqual({ x: 0.4, y: 0.2 });
  });

  it('does not blend across a cleared gap', () => {
    const filter = createExponentialPositionFilter({ alpha: 0.5 });
    filter.reset({ x: 0.2, y: 0.5 });
    filter.push({ x: 0.4, y: 0.5 });
    filter.clear();

    expect(filter.push({ x: 0.9, y: 0.5 })).toEqual({ x: 0.9, y: 0.5 });
  });

  it('suppresses stationary jitter more AND lags less on fast slashes when speed-adaptive', () => {
    const fixed = createExponentialPositionFilter(defaultExponentialFilterConfig);
    const adaptive = createExponentialPositionFilter(liveAdaptiveFilterConfig);

    // Small stationary tremor (+/- 0.004 around 0.5): adaptive uses low weight (~0.34).
    fixed.reset({ x: 0.5, y: 0.5 });
    adaptive.reset({ x: 0.5, y: 0.5 });
    let fixedSqError = 0;
    let adaptiveSqError = 0;
    for (let i = 0; i < 24; i += 1) {
      const sample = { x: 0.5 + (i % 2 === 0 ? 0.004 : -0.004), y: 0.5 };
      const fOut = fixed.push(sample);
      const aOut = adaptive.push(sample);
      fixedSqError += (fOut.x - 0.5) ** 2;
      adaptiveSqError += (aOut.x - 0.5) ** 2;
    }
    expect(adaptiveSqError).toBeLessThan(fixedSqError * 0.4);

    // Fast slash jump (0.1 -> 0.45): adaptive uses high weight (0.94) so it stays closer to raw 0.45.
    fixed.reset({ x: 0.1, y: 0.5 });
    adaptive.reset({ x: 0.1, y: 0.5 });
    const fixedSlash = fixed.push({ x: 0.45, y: 0.5 });
    const adaptiveSlash = adaptive.push({ x: 0.45, y: 0.5 });
    expect(adaptiveSlash.x).toBeGreaterThan(fixedSlash.x);
    expect(adaptiveAlpha(0.002, liveAdaptiveFilterConfig)).toBeLessThan(0.36);
    expect(adaptiveAlpha(0.05, liveAdaptiveFilterConfig)).toBeCloseTo(0.94, 5);
  });
});
