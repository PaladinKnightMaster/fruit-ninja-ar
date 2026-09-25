import type { TrackingState } from '@camera-slice/contracts';

/**
 * One timestamped pointer sample in normalized gameplay coordinates.
 * `t` is milliseconds. `x` and `y` use the `normalized-game` space from ADR-014.
 */
export interface ReplayPointerSample {
  t: number;
  x: number;
  y: number;
  /** Range [0, 1]. Defaults to 1 when omitted. */
  confidence?: number;
  /**
   * `false` forces a discontinuity. `true` or omission still follows the
   * timestamp and tracking rules, so a fixture cannot invent a slash segment.
   */
  continuous?: boolean;
  trackingState?: TrackingState;
}

/** Versioned normalized-pointer fixture. ADR-014. */
export interface ReplayFixture {
  version: 1;
  coordinateSpace: 'normalized-game';
  samples: readonly ReplayPointerSample[];
}

const trackingStates: readonly TrackingState[] = [
  'searching',
  'tracked',
  'temporarily-lost',
  'lost',
];

/**
 * Validate an external fixture payload.
 * Rejects unknown versions, other coordinate spaces, and non-finite samples
 * so those values never become gameplay pointer state.
 */
export function loadReplayFixture(payload: unknown): ReplayFixture {
  if (!isRecord(payload)) {
    throw new Error('Replay fixture must be an object');
  }
  if (payload.version !== 1) {
    throw new Error('Replay fixture version must be 1');
  }
  if (payload.coordinateSpace !== 'normalized-game') {
    throw new Error('Replay fixture coordinateSpace must be "normalized-game"');
  }
  if (!Array.isArray(payload.samples)) {
    throw new Error('Replay fixture samples must be an array');
  }
  return {
    version: 1,
    coordinateSpace: 'normalized-game',
    samples: parseReplaySamples(payload.samples),
  };
}

/** Validate a bare sample list and copy it. */
export function parseReplaySamples(samples: readonly unknown[]): ReplayPointerSample[] {
  const parsed = samples.map((sample, index) => parseSample(sample, index));
  for (let index = 1; index < parsed.length; index += 1) {
    const previous = parsed[index - 1];
    const current = parsed[index];
    if (previous && current && current.t < previous.t) {
      throw new Error(`Replay sample ${index} time moves backward`);
    }
  }
  return parsed;
}

function parseSample(sample: unknown, index: number): ReplayPointerSample {
  if (!isRecord(sample)) {
    throw new Error(`Replay sample ${index} must be an object`);
  }
  const t = finiteNumber(sample.t, `Replay sample ${index} time`);
  const x = finiteNumber(sample.x, `Replay sample ${index} x`);
  const y = finiteNumber(sample.y, `Replay sample ${index} y`);
  const parsed: ReplayPointerSample = { t, x, y };

  if ('confidence' in sample && sample.confidence !== undefined) {
    const confidence = finiteNumber(sample.confidence, `Replay sample ${index} confidence`);
    if (confidence < 0 || confidence > 1) {
      throw new Error(`Replay sample ${index} confidence must be in [0, 1]`);
    }
    parsed.confidence = confidence;
  }
  if ('continuous' in sample && sample.continuous !== undefined) {
    if (typeof sample.continuous !== 'boolean') {
      throw new Error(`Replay sample ${index} continuous must be a boolean`);
    }
    parsed.continuous = sample.continuous;
  }
  if ('trackingState' in sample && sample.trackingState !== undefined) {
    if (!isTrackingState(sample.trackingState)) {
      throw new Error(`Replay sample ${index} trackingState is invalid`);
    }
    parsed.trackingState = sample.trackingState;
  }
  return parsed;
}

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }
  return value;
}

function isTrackingState(value: unknown): value is TrackingState {
  return typeof value === 'string' && trackingStates.some((state) => state === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
