import { describe, expect, it } from 'vitest';
import { createTrackingStateMachine } from './tracking-machine';
import type { TrackingSample } from './tracking-machine';

const config = { minConfidence: 0.5, temporaryLossMs: 150 };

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
