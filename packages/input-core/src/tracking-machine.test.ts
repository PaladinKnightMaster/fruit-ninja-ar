import { describe, expect, it } from 'vitest';
import { createTrackingStateMachine } from './tracking-machine';
import type { TrackingMachineConfig, TrackingSample } from './tracking-machine';
import type { TrackingState } from '@camera-slice/contracts';

/**
 * The two floors are equal here, so this config is exactly the old
 * single-threshold behaviour. It keeps the lifecycle assertions below
 * describing the same thing they described before hysteresis existed.
 */
const config = {
  minConfidence: 0.5,
  enterConfidence: 0.5,
  remainConfidence: 0.5,
  temporaryLossMs: 150,
};

/** A band wide enough to tell the acquire floor from the remain floor. */
const hysteresisConfig = {
  minConfidence: 0.5,
  enterConfidence: 0.55,
  remainConfidence: 0.35,
  temporaryLossMs: 150,
};

function sample(partial: Partial<TrackingSample> & Pick<TrackingSample, 'sourceTimestampMs'>): TrackingSample {
  return {
    sourceTimestampMs: partial.sourceTimestampMs,
    handPresent: partial.handPresent ?? true,
    confidence: partial.confidence ?? 1,
    tipFinite: partial.tipFinite ?? true,
  };
}

describe('tracking state machine', () => {
  it('starts searching and becomes tracked on the first valid hand', () => {
    const machine = createTrackingStateMachine(config);

    expect(machine.state()).toBe('searching');
    expect(machine.push(sample({ sourceTimestampMs: 0, handPresent: false, tipFinite: false })).trackingState).toBe(
      'searching',
    );
    expect(machine.push(sample({ sourceTimestampMs: 16 }))).toEqual({
      trackingState: 'tracked',
      reacquired: true,
    });
  });

  it('leaves tracked immediately and returns to lost only after the grace period', () => {
    const machine = createTrackingStateMachine(config);
    machine.push(sample({ sourceTimestampMs: 0 }));

    expect(machine.push(sample({ sourceTimestampMs: 20, handPresent: false, tipFinite: false }))).toEqual({
      trackingState: 'temporarily-lost',
      reacquired: false,
    });
    expect(
      machine.push(sample({ sourceTimestampMs: 169, handPresent: false, tipFinite: false })).trackingState,
    ).toBe('temporarily-lost');
    expect(
      machine.push(sample({ sourceTimestampMs: 170, handPresent: false, tipFinite: false })).trackingState,
    ).toBe('lost');
  });

  it('marks the first valid sample after a gap as reacquired', () => {
    const machine = createTrackingStateMachine(config);
    machine.push(sample({ sourceTimestampMs: 0 }));
    machine.push(sample({ sourceTimestampMs: 20, handPresent: false, tipFinite: false }));

    expect(machine.push(sample({ sourceTimestampMs: 40 }))).toEqual({
      trackingState: 'tracked',
      reacquired: true,
    });
    expect(machine.push(sample({ sourceTimestampMs: 56 })).reacquired).toBe(false);
  });

  it('treats low confidence and a non-finite tip as missing', () => {
    const machine = createTrackingStateMachine(config);
    machine.push(sample({ sourceTimestampMs: 0 }));

    expect(machine.push(sample({ sourceTimestampMs: 16, confidence: 0.49 })).trackingState).toBe(
      'temporarily-lost',
    );
    const again = createTrackingStateMachine(config);
    again.push(sample({ sourceTimestampMs: 0 }));
    expect(again.push(sample({ sourceTimestampMs: 16, tipFinite: false })).trackingState).toBe(
      'temporarily-lost',
    );
  });

  it('enters lost from any state on failure', () => {
    const machine = createTrackingStateMachine(config);
    machine.push(sample({ sourceTimestampMs: 0 }));

    expect(machine.fail()).toEqual({ trackingState: 'lost', reacquired: false });
    expect(machine.push(sample({ sourceTimestampMs: 30 }))).toEqual({
      trackingState: 'tracked',
      reacquired: true,
    });
  });
});

describe('confidence hysteresis', () => {
  it('keeps a tracked hand tracked between the two thresholds', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);
    machine.push(sample({ sourceTimestampMs: 0, confidence: 0.9 }));

    expect(machine.push(sample({ sourceTimestampMs: 16, confidence: 0.4 }))).toEqual({
      trackingState: 'tracked',
      reacquired: false,
    });
  });

  it('cannot acquire tracking between the two thresholds', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);

    expect(machine.push(sample({ sourceTimestampMs: 0, confidence: 0.4 })).trackingState).toBe('searching');
  });

  it('drops below the remain threshold', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);
    machine.push(sample({ sourceTimestampMs: 0, confidence: 0.9 }));

    expect(
      machine.push(sample({ sourceTimestampMs: 16, confidence: 0.2 })).trackingState,
    ).toBe('temporarily-lost');
  });

  it('acquires again at the enter threshold, not at the remain threshold', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);
    machine.push(sample({ sourceTimestampMs: 0, confidence: 0.9 }));
    machine.push(sample({ sourceTimestampMs: 16, confidence: 0.2 }));

    // 0.4 clears the remain floor but not the enter floor, so recovery
    // continues to be gated by the stricter of the two.
    expect(machine.push(sample({ sourceTimestampMs: 32, confidence: 0.4 })).trackingState).toBe(
      'temporarily-lost',
    );
    expect(machine.push(sample({ sourceTimestampMs: 48, confidence: 0.6 })).trackingState).toBe(
      'tracked',
    );
  });
});

describe('threshold fallback', () => {
  /**
   * The gate depends on the state: `enterConfidence` while searching,
   * `remainConfidence` once tracked. Whichever one is selected falls back to
   * `minConfidence` if that value is non-finite, so a partially filled config
   * keeps the previous single-threshold behaviour rather than gating out every
   * observation.
   */
  const fallbackConfig = (enterConfidence: number, remainConfidence: number) => ({
    minConfidence: 0.5,
    enterConfidence,
    remainConfidence,
    temporaryLossMs: 150,
  });

  /** Push one sample into a fresh machine, optionally after acquiring tracking. */
  function pushConfidence(
    config: TrackingMachineConfig,
    confidence: number,
    acquireFirst = false,
  ): TrackingState {
    const machine = createTrackingStateMachine(config);
    if (acquireFirst) {
      // 1 clears any finite gate, so this always acquires and leaves the
      // machine tracked for the sample under test.
      machine.push(sample({ sourceTimestampMs: 0, confidence: 1 }));
    }
    return machine.push(sample({ sourceTimestampMs: 16, confidence })).trackingState;
  }

  it('acquires on minConfidence when enterConfidence is non-finite', () => {
    const config = fallbackConfig(Number.NaN, 0.35);

    expect(pushConfidence(config, 0.6)).toBe('tracked');
    expect(pushConfidence(config, 0.4)).toBe('searching');
  });

  it('stays tracked on minConfidence when remainConfidence is non-finite', () => {
    const config = fallbackConfig(0.55, Number.POSITIVE_INFINITY);

    expect(pushConfidence(config, 0.6, true)).toBe('tracked');
    expect(pushConfidence(config, 0.4, true)).toBe('temporarily-lost');
  });

  it('falls back on both floors when both are non-finite', () => {
    const config = fallbackConfig(Number.NaN, Number.NaN);

    expect(pushConfidence(config, 0.6)).toBe('tracked');
    expect(pushConfidence(config, 0.4)).toBe('searching');
    expect(pushConfidence(config, 0.6, true)).toBe('tracked');
    expect(pushConfidence(config, 0.4, true)).toBe('temporarily-lost');
  });

  it('uses the finite gate rather than the fallback', () => {
    // The fallback is per gate, not a single all-or-nothing switch. A finite
    // remainConfidence of 0.35 is below the 0.5 fallback, so this 0.4 sample
    // stays tracked — which is the whole point of the remain floor.
    const config = fallbackConfig(Number.NaN, 0.35);

    expect(pushConfidence(config, 0.4, true)).toBe('tracked');
  });

  it('gates every sample out when no threshold is finite', () => {
    const config = fallbackConfig(Number.NaN, Number.NaN);
    const everywhere: TrackingMachineConfig = { ...config, minConfidence: Number.NaN };

    expect(pushConfidence(everywhere, 1)).toBe('searching');
    expect(pushConfidence(everywhere, 1, true)).toBe('searching');
  });
});
