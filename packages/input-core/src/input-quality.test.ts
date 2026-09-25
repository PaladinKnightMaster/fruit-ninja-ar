import { describe, expect, it } from 'vitest';
import { createInputQualityTracker } from './input-quality';

/**
 * Scripted processing delays for the Phase 2 input-age record.
 * Each value is `processedTimestampMs - sourceTimestampMs` in milliseconds.
 * Median of an even count is the mean of the two central samples.
 * p95 is the nearest rank `ceil(0.95 * n)`.
 */
const scriptedInputAgesMs = [
  8, 10, 11, 12, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 60, 90,
] as const;

describe('input quality', () => {
  it('reports a null input age until a finite sample arrives', () => {
    const quality = createInputQualityTracker();
    quality.recordAge(Number.NaN);
    quality.recordAge(Number.POSITIVE_INFINITY);

    expect(quality.snapshot()).toEqual({
      inputAgeMedianMs: null,
      inputAgeP95Ms: null,
      sampleCount: 0,
      trackingTransitions: 0,
    });
  });

  it('reports the scripted input-age median and p95', () => {
    const quality = createInputQualityTracker();
    for (const ageMs of scriptedInputAgesMs) {
      quality.recordAge(ageMs);
    }

    expect(quality.snapshot()).toMatchObject({
      inputAgeMedianMs: 19,
      inputAgeP95Ms: 60,
      sampleCount: scriptedInputAgesMs.length,
      trackingTransitions: 0,
    });
  });

  it('drops ages that have left the bounded window', () => {
    const quality = createInputQualityTracker(4);
    for (const ageMs of [10, 20, 30, 40, 50]) {
      quality.recordAge(ageMs);
    }

    expect(quality.snapshot()).toMatchObject({
      inputAgeMedianMs: 35,
      inputAgeP95Ms: 50,
      sampleCount: 4,
    });
  });

  it('counts each tracking-state change once', () => {
    const quality = createInputQualityTracker();
    quality.noteTrackingState('searching');
    quality.noteTrackingState('tracked');
    quality.noteTrackingState('tracked');
    quality.noteTrackingState('temporarily-lost');
    quality.noteTrackingState('lost');
    quality.noteTrackingState('tracked');

    expect(quality.snapshot().trackingTransitions).toBe(4);

    quality.reset();
    expect(quality.snapshot()).toEqual({
      inputAgeMedianMs: null,
      inputAgeP95Ms: null,
      sampleCount: 0,
      trackingTransitions: 0,
    });
  });
});
