import { describe, expect, it } from 'vitest';
import { INDEX_FINGER_TIP_LANDMARK, observationFromHandResult } from './observation';
import { VisionAdapterError } from './errors';

describe('observationFromHandResult', () => {
  it('reads the index fingertip and keeps the frame timestamp', () => {
    expect(INDEX_FINGER_TIP_LANDMARK).toBe(8);
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.1, y: 0.2, z: 0 }));
    landmarks[8] = { x: 0.42, y: 0.73, z: -0.01 };
    landmarks[9] = { x: 0.1, y: 0.35, z: 0 };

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
      apparentSpan: expect.closeTo(0.15, 5),
      // ADR-018: the first hand only. The second hand in this payload is
      // ignored, exactly as its index tip is, so the wireframe and the pointer
      // always describe the same hand.
      landmarks: landmarks.map((point) => ({ x: point.x, y: point.y })),
    });
  });

  it('omits landmarks when no hand is present', () => {
    const observation = observationFromHandResult({ landmarks: [] }, 40);
    // Absent means unmeasured, never an empty array standing in for a missing
    // hand: the overlay must draw no hand at all rather than an empty one.
    expect(observation).not.toHaveProperty('landmarks');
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

  it('reads tip visibility and hand scale from the landmarker payload', () => {
    const landmarks = Array.from({ length: 21 }, () => ({
      x: 0.5,
      y: 0.5,
      z: 0,
      visibility: 0.9,
    }));
    const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));
    world[0] = { x: 0, y: 0, z: 0, visibility: 0.9 };
    world[9] = { x: 0, y: 0.09, z: 0, visibility: 0.9 };

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        worldLandmarks: [world],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      7,
    );

    expect(observation.tipVisibility).toBe(0.9);
    expect(observation.handScaleM).toBeCloseTo(0.09, 5);
  });

  it('computes 2D image-space apparentSpan between wrist (0) and middle MCP (9) for distance auto-zoom', () => {
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    landmarks[0] = { x: 0.5, y: 0.62, z: 0 };
    landmarks[9] = { x: 0.5, y: 0.44, z: 0 };

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        handedness: [[{ score: 0.92, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      15,
    );

    expect(observation.apparentSpan).toBeCloseTo(0.18, 5);
  });

  it('omits diagnostics when the payload carries no world landmarks', () => {
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.8 }));

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      8,
    );

    expect(observation.tipVisibility).toBe(0.8);
    expect(observation.handScaleM).toBeUndefined();
  });

  it('records a non-finite hand scale as absent rather than NaN', () => {
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.7 }));
    const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: Number.NaN, visibility: 0.7 }));

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        worldLandmarks: [world],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      9,
    );

    // Absent means unmeasured, which is a different claim from measured zero.
    expect(observation.handScaleM).toBeUndefined();
    expect(observation).not.toHaveProperty('handScaleM', null);
    expect(observation.handScaleM === undefined || Number.isFinite(observation.handScaleM)).toBe(true);
  });

  it('reads the world hand scale from the world array length, not the image one', () => {
    // The image hand has 21 landmarks, the world hand only 10. The guard must
    // judge the array actually being indexed, so a short world hand is absent.
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }));
    const world = Array.from({ length: 10 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));
    world[9] = { x: 0, y: 0.09, z: 0, visibility: 0.9 };

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        worldLandmarks: [world],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      11,
    );

    expect(observation.tipVisibility).toBe(0.9);
    expect(observation.handScaleM).toBeUndefined();
  });

  it('reports absent rather than a measured scale for a non-numeric world coordinate', () => {
    // `Number(null)` is 0 and `Number("0.09")` is 0.09, so a coercive reader
    // would report a confident measurement for a malformed payload.
    for (const malformed of [null, '0.09']) {
      const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }));
      const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));
      world[9] = { x: malformed as unknown as number, y: 0.09, z: 0, visibility: 0.9 };

      const observation = observationFromHandResult(
        {
          landmarks: [landmarks],
          worldLandmarks: [world],
          handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
        },
        12,
      );

      expect(observation.handScaleM).toBeUndefined();
    }
  });

  it('populates secondaryHand when maxHands = 2 (ADR-020 Dual-Blade Beta) and omits it when maxHands = 1', () => {
    const hand0 = Array.from({ length: 21 }, () => ({ x: 0.25, y: 0.5, z: 0 }));
    hand0[8] = { x: 0.28, y: 0.42, z: -0.01 };
    hand0[9] = { x: 0.25, y: 0.36, z: 0 };

    const hand1 = Array.from({ length: 21 }, () => ({ x: 0.75, y: 0.5, z: 0 }));
    hand1[8] = { x: 0.72, y: 0.44, z: -0.01 };
    hand1[9] = { x: 0.75, y: 0.34, z: 0 };

    const rawPayload = {
      landmarks: [hand0, hand1],
      handedness: [
        [{ score: 0.91, index: 0, categoryName: 'Right', displayName: 'Right' }],
        [{ score: 0.88, index: 1, categoryName: 'Left', displayName: 'Left' }],
      ],
    };

    const singleHandObs = observationFromHandResult(rawPayload, 500, 1);
    expect(singleHandObs.secondaryHand).toBeUndefined();

    const dualHandObs = observationFromHandResult(rawPayload, 500, 2);
    expect(dualHandObs.indexTip).toEqual({ x: 0.28, y: 0.42 });
    expect(dualHandObs.secondaryHand).toMatchObject({
      handPresent: true,
      confidence: 0.88,
      indexTip: { x: 0.72, y: 0.44 },
    });
    expect(dualHandObs.secondaryHand?.landmarks).toHaveLength(21);
  });
});
