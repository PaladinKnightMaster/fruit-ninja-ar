import { describe, expect, it } from 'vitest';
import { defaultGameConfig } from './index';

/**
 * These values are measured, not chosen. They come from
 * `docs/05-delivery/07-tracking-measurements.md`, which maps gameplay y back to
 * the camera frame and records tracking loss per band.
 *
 * The test in `packages/input-core` that exercises the shipped numbers uses a
 * hard-coded copy, because `input-core` may not depend on `game-core`. That
 * makes it useless as a guard: it passes whether or not this file changes. This
 * suite is the real guard, so an edit here cannot silently ship unmeasured.
 */
describe('shipped tracking defaults', () => {
  const { tracking } = defaultGameConfig;

  it('insets the frame to the measured usable region', () => {
    // Measured usable frame region is y 0.06 to 0.744. Loss there is 0.0% to
    // 7.0%; immediately above 0.744 it is 79%. `top: 0.06` with a playable
    // span of about 0.68 puts the bottom of the play area at frame y 0.74.
    expect(tracking.activeRange).toEqual({ top: 0.06, right: 0.08, bottom: 0.26, left: 0.08 });

    const playableSpan = 1 - tracking.activeRange.top - tracking.activeRange.bottom;
    expect(playableSpan).toBeCloseTo(0.68, 10);
    // The bottom of the play area must not be served from past the measured
    // edge. An earlier 0.22 landed at frame y 0.78 and lost 79% of the rows in
    // the play-area band just above the bottom.
    expect(tracking.activeRange.top + playableSpan).toBeLessThanOrEqual(0.744);
  });

  it('keeps the hysteresis floors ordered and above the absent-hand value', () => {
    // Absent observations report confidence exactly 0. Present ones are at or
    // above 0.8101. The floors sit inside that band, which is the widest the
    // measurement supports.
    expect(tracking.remainConfidence).toBeLessThan(tracking.enterConfidence);
    expect(tracking.remainConfidence).toBeGreaterThan(0);
    expect(tracking.enterConfidence).toBeGreaterThan(0.8101);
  });

  it('keeps every inset within a fraction that leaves a usable rectangle', () => {
    // A degenerate rectangle divides by zero in the image transform. The
    // transform sanitises it, but a config that needs sanitising is a bug.
    for (const edge of Object.values(tracking.activeRange)) {
      expect(edge).toBeGreaterThanOrEqual(0);
      expect(edge).toBeLessThan(0.5);
    }
    expect(tracking.activeRange.top + tracking.activeRange.bottom).toBeLessThan(1);
    expect(tracking.activeRange.left + tracking.activeRange.right).toBeLessThan(1);
  });
});
