import { describe, expect, it } from 'vitest';
import { createExponentialPositionFilter } from './exponential-filter';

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
});
