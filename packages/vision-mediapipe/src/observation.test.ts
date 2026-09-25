import { describe, expect, it } from 'vitest';
import { INDEX_FINGER_TIP_LANDMARK, observationFromHandResult } from './observation';
import { VisionAdapterError } from './errors';

describe('observationFromHandResult', () => {
  it('reads the index fingertip and keeps the frame timestamp', () => {
    expect(INDEX_FINGER_TIP_LANDMARK).toBe(8);
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.1, y: 0.2, z: 0 }));
    landmarks[8] = { x: 0.42, y: 0.73, z: -0.01 };

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks, [{ x: 0.9, y: 0.9, z: 0 }]],
        handedness: [[{ score: 0.81, index: 1, categoryName: 'Right', displayName: 'Right' }]],
      },
      1234.5,
    );

    expect(observation).toEqual({
      sourceTimestampMs: 1234.5,
      handPresent: true,
      confidence: 0.81,
      indexTip: { x: 0.42, y: 0.73 },
    });
  });

  it('reports an empty result as no hand at the same timestamp', () => {
    expect(observationFromHandResult({ landmarks: [] }, 40)).toEqual({
      sourceTimestampMs: 40,
      handPresent: false,
      confidence: 0,
    });
  });

  it('rejects a result that is not a landmarker payload', () => {
    expect(() => observationFromHandResult(null, 10)).toThrow(VisionAdapterError);
    expect(() => observationFromHandResult({ landmarks: 'nope' }, 10)).toThrowError(
      expect.objectContaining({ code: 'malformed-result' }),
    );
  });
});
