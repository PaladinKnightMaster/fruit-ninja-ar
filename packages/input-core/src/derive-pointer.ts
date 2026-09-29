import type {
  NormalizedGameplayVec2,
  PointerState,
  TrackingState,
} from '@camera-slice/contracts';

/**
 * Tunables for turning normalized-gameplay samples into `PointerState`.
 * Durations are milliseconds. `minSpeed` is normalized gameplay units per millisecond.
 */
export interface PointerDeriveConfig {
  /** Sample gap beyond which the next segment is discontinuous. */
  maxContinuousGapMs: number;
  /** Speed required before `slashActive` can be true. */
  minSpeed: number;
}

/**
 * Baseline gap and slash speed.
 * These match the documented `TrackingConfig.maxContinuousGapMs` and
 * `SlashConfig.minSpeed` units. A session with its own `GameConfig` should
 * pass those values instead of relying on this baseline.
 */
export const defaultPointerDeriveConfig: PointerDeriveConfig = {
  maxContinuousGapMs: 100,
  minSpeed: 0.001,
};

/**
 * One sample already expressed in normalized gameplay coordinates.
 * Mouse pixels and replay fixture fields are converted before this point.
 */
export interface NormalizedPointerObservation {
  sourceTimestampMs: number;
  position: NormalizedGameplayVec2;
  confidence: number;
  trackingState: TrackingState;
  /** When true, this sample cannot form a slash segment. */
  forceDiscontinuous?: boolean;
  /** Measured tip visibility. Absent means unmeasured, never a measured zero. */
  tipVisibility?: number;
  /** Measured wrist-to-middle-MCP span in metres. Absent means unmeasured. */
  handScaleM?: number;
}

/**
 * Next gameplay pointer.
 *
 * Velocity is the position change divided by the elapsed source timestamps.
 * A non-positive gap, a break in `tracked`, a forced discontinuity, or a
 * non-finite position yields zero velocity and `continuous=false`.
 * Leaving `tracked` clears `slashActive` on this sample.
 * Non-finite coordinates are not copied into the result. With no finite
 * position to hold, the function returns null so collision never sees them.
 */
export function derivePointerState(
  previous: PointerState | null,
  observation: NormalizedPointerObservation,
  config: PointerDeriveConfig,
  processedTimestampMs: number,
): PointerState | null {
  const observedFinite = isFiniteVec(observation.position);
  const sourceFinite = Number.isFinite(observation.sourceTimestampMs);
  const anchor = observedFinite
    ? copyVec(observation.position)
    : previous && isFiniteVec(previous.position)
      ? copyVec(previous.position)
      : null;
  if (!anchor) {
    return null;
  }

  const trackingState: TrackingState =
    observedFinite && sourceFinite ? observation.trackingState : 'lost';
  const sourceTimestampMs = sourceFinite
    ? observation.sourceTimestampMs
    : (previous?.sourceTimestampMs ?? 0);
  const processed = Number.isFinite(processedTimestampMs)
    ? processedTimestampMs
    : sourceTimestampMs;

  const elapsed =
    previous && sourceFinite ? sourceTimestampMs - previous.sourceTimestampMs : Number.NaN;
  const segmentOk =
    previous !== null &&
    previous.trackingState === 'tracked' &&
    isFiniteVec(previous.position) &&
    trackingState === 'tracked' &&
    observedFinite &&
    observation.forceDiscontinuous !== true &&
    Number.isFinite(elapsed) &&
    elapsed > 0 &&
    Number.isFinite(config.maxContinuousGapMs) &&
    elapsed <= config.maxContinuousGapMs;

  let previousPosition = copyVec(anchor);
  let velocity: NormalizedGameplayVec2 = { x: 0, y: 0 };
  let speed = 0;
  let continuous = false;

  if (segmentOk && previous) {
    previousPosition = copyVec(previous.position);
    const nextVelocity = {
      x: (anchor.x - previous.position.x) / elapsed,
      y: (anchor.y - previous.position.y) / elapsed,
    };
    const nextSpeed = Math.hypot(nextVelocity.x, nextVelocity.y);
    if (Number.isFinite(nextSpeed) && Number.isFinite(nextVelocity.x) && Number.isFinite(nextVelocity.y)) {
      velocity = nextVelocity;
      speed = nextSpeed;
      continuous = true;
    }
  }

  const slashActive =
    trackingState === 'tracked' &&
    continuous &&
    Number.isFinite(config.minSpeed) &&
    speed >= config.minSpeed;

  return {
    sourceTimestampMs,
    processedTimestampMs: processed,
    position: anchor,
    previousPosition,
    velocity,
    speed,
    confidence: Number.isFinite(observation.confidence) ? observation.confidence : 0,
    trackingState,
    tipVisibility: finiteOrNull(observation.tipVisibility),
    handScaleM: finiteOrNull(observation.handScaleM),
    continuous,
    slashActive,
  };
}

/** Copy a pointer so callers cannot mutate the provider's latest sample. */
export function copyPointerState(state: PointerState): PointerState {
  return {
    sourceTimestampMs: state.sourceTimestampMs,
    processedTimestampMs: state.processedTimestampMs,
    position: copyVec(state.position),
    previousPosition: copyVec(state.previousPosition),
    velocity: copyVec(state.velocity),
    speed: state.speed,
    confidence: state.confidence,
    trackingState: state.trackingState,
    tipVisibility: state.tipVisibility,
    handScaleM: state.handScaleM,
    continuous: state.continuous,
    slashActive: state.slashActive,
  };
}

function isFiniteVec(value: NormalizedGameplayVec2): boolean {
  return Number.isFinite(value.x) && Number.isFinite(value.y);
}

/** Unmeasured and non-finite are both `null`, so a zero always means a real zero. */
function finiteOrNull(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function copyVec(value: NormalizedGameplayVec2): NormalizedGameplayVec2 {
  return { x: value.x, y: value.y };
}
