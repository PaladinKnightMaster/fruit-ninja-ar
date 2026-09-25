import type { PointerProvider, PointerState, TrackingState } from '@camera-slice/contracts';
import {
  copyPointerState,
  defaultPointerDeriveConfig,
  derivePointerState,
} from '@camera-slice/input-core';
import type { NormalizedPointerObservation, PointerDeriveConfig } from '@camera-slice/input-core';
import { loadReplayFixture, parseReplaySamples } from './fixture';
import type { ReplayFixture, ReplayPointerSample } from './fixture';

export interface ReplayPointerProviderOptions {
  fixture?: ReplayFixture | readonly ReplayPointerSample[];
  /** Clock for playback and `processedTimestampMs`. Step mode does not require it. */
  nowMs?: () => number;
  maxContinuousGapMs?: number;
  minSpeed?: number;
  /** Confidence below this is `lost` unless the sample sets `trackingState`. */
  minConfidence?: number;
  /**
   * Scales elapsed clock time into fixture time for `poll`.
   * `step` still publishes one sample per call. Must be finite and greater than 0.
   */
  playbackRate?: number;
}

export interface ReplayPointerProvider extends PointerProvider {
  readonly kind: 'replay';
  /** Replace the sample sequence and rewind. Accepts a fixture object or a sample array. */
  load(sequence: unknown): void;
  /** Publish the next sample. Null when stopped, empty, or finished. */
  step(): PointerState | null;
  /**
   * Publish every not-yet-published sample with `t` less than or equal to
   * `fixtureTimeMs`. Returns the latest sample, or null if none has been published.
   */
  advanceTo(fixtureTimeMs: number): PointerState | null;
  /** Change the clock-to-fixture scale used by `poll`. */
  setPlaybackRate(rate: number): void;
  /**
   * Publish samples whose fixture time is at most
   * `(nowMs - startNowMs) * playbackRate`.
   */
  poll(): PointerState | null;
}

/**
 * Replay `PointerProvider`.
 * Tests load a timestamped sequence and step it. Playback derives velocity
 * from those timestamps. It does not decide fruit hits.
 */
export function createReplayPointerProvider(
  options: ReplayPointerProviderOptions = {},
): ReplayPointerProvider {
  const deriveConfig: PointerDeriveConfig = {
    maxContinuousGapMs: options.maxContinuousGapMs ?? defaultPointerDeriveConfig.maxContinuousGapMs,
    minSpeed: options.minSpeed ?? defaultPointerDeriveConfig.minSpeed,
  };
  const minConfidence = options.minConfidence ?? defaultMinConfidence;
  const listeners = new Set<(state: TrackingState) => void>();

  let samples: readonly ReplayPointerSample[] = [];
  let index = 0;
  let latest: PointerState | null = null;
  let started = false;
  let startedAtMs = 0;
  let playbackRate = 1;

  if (options.fixture) {
    samples = sequenceFrom(options.fixture);
  }
  if (options.playbackRate !== undefined) {
    playbackRate = assertPlaybackRate(options.playbackRate);
  }

  function processedNow(sourceTimestampMs: number): number {
    if (!options.nowMs) {
      return sourceTimestampMs;
    }
    const now = options.nowMs();
    return Number.isFinite(now) ? now : sourceTimestampMs;
  }

  function emitTracking(previous: TrackingState | null, next: TrackingState): void {
    if (previous === next) {
      return;
    }
    for (const listener of [...listeners]) {
      listener(next);
    }
  }

  function emit(sample: ReplayPointerSample): PointerState {
    const previousTracking = latest?.trackingState ?? null;
    const next = derivePointerState(
      latest,
      observationFromSample(sample, minConfidence),
      deriveConfig,
      processedNow(sample.t),
    );
    if (!next) {
      throw new Error('Replay sample did not produce a finite pointer state');
    }
    latest = next;
    emitTracking(previousTracking, next.trackingState);
    return copyPointerState(next);
  }

  function advance(fixtureTimeMs: number): PointerState | null {
    if (!started || !Number.isFinite(fixtureTimeMs)) {
      return null;
    }
    while (index < samples.length) {
      const sample = samples[index];
      if (!sample || sample.t > fixtureTimeMs) {
        break;
      }
      index += 1;
      emit(sample);
    }
    return latest ? copyPointerState(latest) : null;
  }

  function rewind(): void {
    index = 0;
    const previousTracking = latest?.trackingState ?? null;
    latest = null;
    if (previousTracking && previousTracking !== 'lost') {
      emitTracking(previousTracking, 'lost');
    }
  }

  function disableSlash(): void {
    if (!latest || (latest.trackingState === 'lost' && !latest.slashActive && !latest.continuous)) {
      return;
    }
    const previousTracking = latest.trackingState;
    const next = derivePointerState(
      latest,
      {
        sourceTimestampMs: latest.sourceTimestampMs,
        position: { x: latest.position.x, y: latest.position.y },
        confidence: 0,
        trackingState: 'lost',
        forceDiscontinuous: true,
      },
      deriveConfig,
      processedNow(latest.sourceTimestampMs),
    );
    if (!next) {
      return;
    }
    latest = next;
    emitTracking(previousTracking, next.trackingState);
  }

  return {
    kind: 'replay',
    start(): Promise<void> {
      started = true;
      rewind();
      startedAtMs = playbackOrigin(options.nowMs);
      return Promise.resolve();
    },
    stop(): Promise<void> {
      started = false;
      disableSlash();
      return Promise.resolve();
    },
    getLatest(): PointerState | null {
      return latest ? copyPointerState(latest) : null;
    },
    onStateChange(listener: (state: TrackingState) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load(sequence: unknown): void {
      samples = sequenceFrom(sequence);
      rewind();
      if (started) {
        startedAtMs = playbackOrigin(options.nowMs);
      }
    },
    step(): PointerState | null {
      if (!started) {
        return null;
      }
      const sample = samples[index];
      if (!sample) {
        return null;
      }
      index += 1;
      return emit(sample);
    },
    advanceTo(fixtureTimeMs: number): PointerState | null {
      return advance(fixtureTimeMs);
    },
    setPlaybackRate(rate: number): void {
      playbackRate = assertPlaybackRate(rate);
    },
    poll(): PointerState | null {
      if (!started) {
        return null;
      }
      const now = options.nowMs?.() ?? startedAtMs;
      if (!Number.isFinite(now)) {
        return latest ? copyPointerState(latest) : null;
      }
      const elapsed = (now - startedAtMs) * playbackRate;
      return advance(elapsed);
    },
  };
}

/** Baseline `TrackingConfig.minConfidence`. Samples may override it. */
const defaultMinConfidence = 0.5;

function playbackOrigin(nowMs: (() => number) | undefined): number {
  const origin = nowMs?.() ?? 0;
  return Number.isFinite(origin) ? origin : 0;
}

function observationFromSample(
  sample: ReplayPointerSample,
  minConfidence: number,
): NormalizedPointerObservation {
  const confidence = sample.confidence ?? 1;
  const trackingState = sample.trackingState ?? (confidence >= minConfidence ? 'tracked' : 'lost');
  const observation: NormalizedPointerObservation = {
    sourceTimestampMs: sample.t,
    position: { x: sample.x, y: sample.y },
    confidence,
    trackingState,
  };
  if (sample.continuous === false) {
    observation.forceDiscontinuous = true;
  }
  return observation;
}

function sequenceFrom(sequence: unknown): readonly ReplayPointerSample[] {
  if (Array.isArray(sequence)) {
    return parseReplaySamples(sequence);
  }
  if (isFixture(sequence)) {
    return loadReplayFixture(sequence).samples;
  }
  throw new Error('Replay sequence must be a fixture object or a sample array');
}

function isFixture(sequence: unknown): sequence is ReplayFixture {
  return typeof sequence === 'object' && sequence !== null && !Array.isArray(sequence);
}

function assertPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('Replay playbackRate must be a finite number greater than 0');
  }
  return rate;
}
