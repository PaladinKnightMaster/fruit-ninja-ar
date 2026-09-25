import { describe, expect, it } from 'vitest';
import { createCameraPointerProvider } from './camera-provider';

describe('camera pointer quality', () => {
  it('reports input age as processed time minus source time', async () => {
    const camera = createCameraPointerProvider({
      tracking: {
        minConfidence: 0.5,
        temporaryLossMs: 150,
        maxContinuousGapMs: 100,
        mirrorX: false,
      },
      minSpeed: 0.001,
      liveCamera: false,
    });
    await camera.start();
    camera.pushObservation(
      {
        sourceTimestampMs: 100,
        handPresent: true,
        confidence: 1,
        indexTip: { x: 0.2, y: 0.5 },
      },
      119,
    );

    expect(camera.inputQuality()).toEqual({
      inputAgeMedianMs: 19,
      inputAgeP95Ms: 19,
      sampleCount: 1,
      trackingTransitions: 1,
    });
  });
});
