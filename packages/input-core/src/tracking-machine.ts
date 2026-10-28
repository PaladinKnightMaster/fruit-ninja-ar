import type { TrackingState } from '@camera-slice/contracts';

/**
 * Tunables for the tracking lifecycle. Durations are milliseconds.
 * Confidence is the observation score in [0, 1].
 */
export interface TrackingMachineConfig {
  /**
   * Fallback floor. Used whenever `enterConfidence` or `remainConfidence` is
   * non-finite, so a partially filled config keeps the single-threshold
   * behaviour rather than gating out every observation.
   */
  minConfidence: number;
  /** Floor to acquire `tracked`. Falls back to `minConfidence` if non-finite. */
  enterConfidence: number;
  /** Floor to stay `tracked`. Falls back to `minConfidence` if non-finite. */
  remainConfidence: number;
  /** Time in `temporarily-lost` before the machine enters `lost`. */
  temporaryLossMs: number;
}

/** One vision sample, already checked for a usable image tip. */
export interface TrackingSample {
  sourceTimestampMs: number;
  handPresent: boolean;
  confidence: number;
  tipFinite: boolean;
}

export interface TrackingDecision {
  trackingState: TrackingState;
  /**
   * True for the first `tracked` sample after `searching`, `temporarily-lost`,
   * or `lost`. That sample must not connect to the pre-gap position.
   */
  reacquired: boolean;
}

export interface TrackingStateMachine {
  state(): TrackingState;
  reset(): void;
  push(sample: TrackingSample): TrackingDecision;
  /** Camera or vision failure. Slash eligibility ends on this transition. */
  fail(): TrackingDecision;
}

/**
 * Tracking lifecycle from the state diagram in
 * `docs/02-architecture/05-tracking-state-machine.md`.
 *
 * An invalid sample leaves `tracked` immediately. The grace timer starts on
 * that sample and expires on a later invalid sample, so the first miss is
 * `temporarily-lost` rather than `lost`.
 */
export function createTrackingStateMachine(config: TrackingMachineConfig): TrackingStateMachine {
  let state: TrackingState = 'searching';
  let lossStartedAtMs: number | null = null;

  function tracked(previous: TrackingState): TrackingDecision {
    state = 'tracked';
    lossStartedAtMs = null;
    return { trackingState: 'tracked', reacquired: previous !== 'tracked' };
  }

  function invalid(sample: TrackingSample): TrackingDecision {
    if (state === 'searching') {
      return { trackingState: 'searching', reacquired: false };
    }
    if (state === 'lost') {
      return { trackingState: 'lost', reacquired: false };
    }
    if (state === 'tracked') {
      state = 'temporarily-lost';
      lossStartedAtMs = Number.isFinite(sample.sourceTimestampMs) ? sample.sourceTimestampMs : null;
      return { trackingState: 'temporarily-lost', reacquired: false };
    }
    const elapsed =
      lossStartedAtMs === null ? Number.NaN : sample.sourceTimestampMs - lossStartedAtMs;
    if (
      Number.isFinite(config.temporaryLossMs) &&
      Number.isFinite(elapsed) &&
      elapsed >= config.temporaryLossMs
    ) {
      state = 'lost';
      lossStartedAtMs = null;
      return { trackingState: 'lost', reacquired: false };
    }
    return { trackingState: 'temporarily-lost', reacquired: false };
  }

  return {
    state(): TrackingState {
      return state;
    },
    reset(): void {
      state = 'searching';
      lossStartedAtMs = null;
    },
    push(sample: TrackingSample): TrackingDecision {
      // Two floors, not one: a stricter bar to acquire tracking than to keep it.
      // The gate is picked by current state, and whichever one is picked falls
      // back to `minConfidence` if that value is non-finite, rather than
      // comparing confidence against NaN and gating out every sample.
      const configured =
        state === 'tracked' ? config.remainConfidence : config.enterConfidence;
      const floor = Number.isFinite(configured) ? configured : config.minConfidence;
      const usable =
        sample.handPresent &&
        sample.tipFinite &&
        Number.isFinite(sample.confidence) &&
        Number.isFinite(floor) &&
        sample.confidence >= floor &&
        Number.isFinite(sample.sourceTimestampMs);
      if (!usable) {
        return invalid(sample);
      }
      return tracked(state);
    },
    fail(): TrackingDecision {
      state = 'lost';
      lossStartedAtMs = null;
      return { trackingState: 'lost', reacquired: false };
    },
  };
}
