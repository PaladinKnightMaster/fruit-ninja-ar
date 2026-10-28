import { describe, expect, it } from 'vitest';
import { defaultPointerDeriveConfig, derivePointerState } from './derive-pointer';
import type { NormalizedPointerObservation } from './derive-pointer';

const config = defaultPointerDeriveConfig;

function observation(
  partial: Partial<NormalizedPointerObservation> &
    Pick<NormalizedPointerObservation, 'sourceTimestampMs' | 'position'>,
  diagnostics: Partial<NormalizedPointerObservation> = {},
): NormalizedPointerObservation {
  return {
    sourceTimestampMs: partial.sourceTimestampMs,
    position: partial.position,
    confidence: partial.confidence ?? 1,
    trackingState: partial.trackingState ?? 'tracked',
    ...(partial.forceDiscontinuous === true ? { forceDiscontinuous: true } : {}),
    ...(diagnostics.tipVisibility !== undefined ? { tipVisibility: diagnostics.tipVisibility } : {}),
    ...(diagnostics.handScaleM !== undefined ? { handScaleM: diagnostics.handScaleM } : {}),
  };
}

describe('derivePointerState', () => {
  it('starts a segment with zero velocity and slash inactive', () => {
    const state = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0.2, y: 0.5 } }),
      config,
      5,
    );

    expect(state).toEqual({
      sourceTimestampMs: 0,
      processedTimestampMs: 5,
      position: { x: 0.2, y: 0.5 },
      previousPosition: { x: 0.2, y: 0.5 },
      velocity: { x: 0, y: 0 },
      speed: 0,
      confidence: 1,
      trackingState: 'tracked',
      tipVisibility: null,
      handScaleM: null,
      continuous: false,
      slashActive: false,
    });
  });

  it('computes velocity from elapsed source timestamps', () => {
    const first = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0, y: 0.5 } }),
      config,
      0,
    );
    const second = derivePointerState(
      first,
      observation({ sourceTimestampMs: 50, position: { x: 1, y: 0.5 } }),
      config,
      50,
    );

    expect(second).toMatchObject({
      previousPosition: { x: 0, y: 0.5 },
      position: { x: 1, y: 0.5 },
      velocity: { x: 0.02, y: 0 },
      speed: 0.02,
      continuous: true,
      slashActive: true,
    });
  });

  it('keeps a slow continuous move ineligible to slash', () => {
    const first = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0.5, y: 0.5 } }),
      config,
      0,
    );
    const second = derivePointerState(
      first,
      observation({ sourceTimestampMs: 100, position: { x: 0.51, y: 0.5 } }),
      config,
      100,
    );

    expect(second?.continuous).toBe(true);
    expect(second?.speed).toBeLessThan(config.minSpeed);
    expect(second?.slashActive).toBe(false);
  });

  it('breaks continuity when the sample gap exceeds the configured maximum', () => {
    const first = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0, y: 0.5 } }),
      config,
      0,
    );
    const second = derivePointerState(
      first,
      observation({ sourceTimestampMs: 101, position: { x: 1, y: 0.5 } }),
      config,
      101,
    );

    expect(second).toMatchObject({
      continuous: false,
      slashActive: false,
      velocity: { x: 0, y: 0 },
      speed: 0,
      previousPosition: { x: 1, y: 0.5 },
    });
  });

  it.each(['lost', 'temporarily-lost', 'searching'] as const)(
    'clears slash eligibility immediately when tracking is %s',
    (trackingState) => {
      const first = derivePointerState(
        null,
        observation({ sourceTimestampMs: 0, position: { x: 0, y: 0.5 } }),
        config,
        0,
      );
      const second = derivePointerState(
        first,
        observation({
          sourceTimestampMs: 16,
          position: { x: 1, y: 0.5 },
          trackingState,
        }),
        config,
        16,
      );

      expect(second?.trackingState).toBe(trackingState);
      expect(second?.continuous).toBe(false);
      expect(second?.slashActive).toBe(false);
    },
  );

  it('does not connect a sample that follows lost tracking', () => {
    const tracked = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0, y: 0.5 } }),
      config,
      0,
    );
    const lost = derivePointerState(
      tracked,
      observation({
        sourceTimestampMs: 16,
        position: { x: 0.2, y: 0.5 },
        trackingState: 'lost',
      }),
      config,
      16,
    );
    const returned = derivePointerState(
      lost,
      observation({ sourceTimestampMs: 32, position: { x: 1, y: 0.5 } }),
      config,
      32,
    );

    expect(returned?.continuous).toBe(false);
    expect(returned?.slashActive).toBe(false);
  });

  it('honors an explicit discontinuity', () => {
    const first = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0, y: 0.5 } }),
      config,
      0,
    );
    const second = derivePointerState(
      first,
      observation({
        sourceTimestampMs: 16,
        position: { x: 1, y: 0.5 },
        forceDiscontinuous: true,
      }),
      config,
      16,
    );

    expect(second?.continuous).toBe(false);
    expect(second?.slashActive).toBe(false);
  });

  it('holds the last finite position when a sample is non-finite', () => {
    const first = derivePointerState(
      null,
      observation({ sourceTimestampMs: 10, position: { x: 0.25, y: 0.75 } }),
      config,
      10,
    );
    const second = derivePointerState(
      first,
      observation({
        sourceTimestampMs: Number.NaN,
        position: { x: Number.POSITIVE_INFINITY, y: 0.75 },
      }),
      config,
      Number.NaN,
    );

    expect(second).toMatchObject({
      sourceTimestampMs: 10,
      processedTimestampMs: 10,
      position: { x: 0.25, y: 0.75 },
      previousPosition: { x: 0.25, y: 0.75 },
      velocity: { x: 0, y: 0 },
      speed: 0,
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
    });
    expect(Number.isFinite(second?.position.x)).toBe(true);
    expect(Number.isFinite(second?.position.y)).toBe(true);
  });

  it('returns null when the first sample has no finite position', () => {
    expect(
      derivePointerState(
        null,
        observation({ sourceTimestampMs: 0, position: { x: Number.NaN, y: 0.5 } }),
        config,
        0,
      ),
    ).toBeNull();
  });

  it('carries measured tip visibility and hand scale through to the pointer', () => {
    const state = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0.2, y: 0.5 } }, { tipVisibility: 0.71, handScaleM: 0.083 }),
      config,
      5,
    );

    expect(state?.tipVisibility).toBe(0.71);
    expect(state?.handScaleM).toBe(0.083);
  });

  it('records unmeasured diagnostics as null rather than zero', () => {
    const state = derivePointerState(
      null,
      observation({ sourceTimestampMs: 0, position: { x: 0.2, y: 0.5 } }),
      config,
      5,
    );

    expect(state?.tipVisibility).toBeNull();
    expect(state?.handScaleM).toBeNull();
  });

  it('does not let a non-finite diagnostic reach the pointer', () => {
    const state = derivePointerState(
      null,
      observation(
        { sourceTimestampMs: 0, position: { x: 0.2, y: 0.5 } },
        { tipVisibility: Number.NaN, handScaleM: Number.POSITIVE_INFINITY },
      ),
      config,
      5,
    );

    expect(state?.tipVisibility).toBeNull();
    expect(state?.handScaleM).toBeNull();
  });
});
