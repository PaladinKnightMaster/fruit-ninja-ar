import type {
  NormalizedImageVec2,
  PointerState,
  SecondaryHandObservation,
  TrackingConfig,
  TrackingState,
  VisionObservation,
} from '@camera-slice/contracts';
import { createVisionPointerProcessor } from '@camera-slice/input-core';
import type {
  ActiveRange,
  ComfortZoomPreset,
  ExponentialFilterConfig,
  InputQualitySnapshot,
} from '@camera-slice/input-core';
import { createCameraCapture } from './camera-capture';
import type { CameraCapture, CameraFrameCounts } from './camera-capture';
import { CameraAdapterError } from './errors';

export interface CameraPointerProviderOptions {
  tracking: TrackingConfig;
  /** Normalized gameplay units per millisecond. */
  minSpeed: number;
  filter?: ExponentialFilterConfig;
  comfortPreset?: ComfortZoomPreset;
  nowMs?: () => number;
  /**
   * Vision adapter. Live `start` opens the camera only when this is set.
   * Tests that call `pushObservation` omit it.
   */
  analyze?: (video: HTMLVideoElement, sourceTimestampMs: number) => Promise<VisionObservation | null>;
  /** Runs after the camera stream is playing and before the first analyzed frame. */
  prepare?: () => Promise<void>;
  /** Set false to keep `start` from calling `getUserMedia`. */
  liveCamera?: boolean;
  debugPreview?: boolean;
  idealFrameRate?: number;
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>;
  document?: Document;
  parent?: HTMLElement;
  createVideo?: () => HTMLVideoElement;
  onError?: (error: CameraAdapterError) => void;
  onVisionError?: (error: unknown) => void;
}

export interface CameraPointerProvider {
  readonly kind: 'camera';
  start(): Promise<void>;
  stop(): Promise<void>;
  getLatest(): PointerState | null;
  /**
   * Secondary hand pointer when Dual-Blade Beta mode (`numHands: 2`, ADR-020)
   * is active. Null in default single-hand mode or before a second hand is seen.
   */
  getSecondaryLatest(): PointerState | null;
  /**
   * The most recent hand landmarks in normalized image coordinates, or null.
   *
   * Debug only, per ADR-018: the caller draws a wireframe from these instead
   * of displaying the camera feed. Null means unmeasured, never an empty array
   * standing in for a missing hand.
   */
  latestLandmarks(): readonly NormalizedImageVec2[] | null;
  /**
   * Secondary hand landmarks in normalized image coordinates when Dual-Blade
   * Beta mode (`numHands: 2`, ADR-020) is active, or null.
   */
  latestSecondaryLandmarks(): readonly NormalizedImageVec2[] | null;
  onStateChange(listener: (state: TrackingState) => void): () => void;
  /** Publish one observation without a camera. Null when the provider is stopped. */
  pushObservation(observation: VisionObservation, processedTimestampMs?: number): PointerState | null;
  setDebugPreview(enabled: boolean): void;
  frameCounts(): CameraFrameCounts;
  /** Median and p95 of `processedTimestampMs - sourceTimestampMs`, plus tracking transitions. */
  inputQuality(): InputQualitySnapshot;
  /** Current effective activeRange (zoomed and auto-centered when comfortPreset !== 'full'). */
  activeRange(): ActiveRange;
  comfortPreset(): ComfortZoomPreset;
  comfortAnchor(): { x: number; y: number };
  comfortLocked(): boolean;
  zoomScale(): number;
  setComfortPreset(preset: ComfortZoomPreset): ActiveRange;
  recenterComfortZone(): ActiveRange;
  /**
   * Hidden capture `<video>` element, or `null` when stopped.
   * Exposed solely for opt-in player framing PiP (`#hand-radar-hud`) per ADR-019.
   */
  videoElement(): HTMLVideoElement | null;
}

/**
 * Camera `PointerProvider`.
 * Samples are the same `PointerState` the mouse provider produces. This
 * package does not import game-core. Leaving and re-entering the frame is
 * discontinuous, so the slash does not connect across the gap.
 */
export function createCameraPointerProvider(
  options: CameraPointerProviderOptions,
): CameraPointerProvider {
  const processor = createVisionPointerProcessor({
    tracking: options.tracking,
    minSpeed: options.minSpeed,
    ...(options.filter ? { filter: options.filter } : {}),
    ...(options.comfortPreset ? { comfortPreset: options.comfortPreset } : {}),
  });
  const secondaryProcessor = createVisionPointerProcessor({
    tracking: options.tracking,
    minSpeed: options.minSpeed,
    ...(options.filter ? { filter: options.filter } : {}),
    ...(options.comfortPreset ? { comfortPreset: options.comfortPreset } : {}),
  });
  const listeners = new Set<(state: TrackingState) => void>();
  let capture: CameraCapture | null = null;
  let started = false;
  let debugPreview = options.debugPreview ?? false;
  let lastSourceTimestampMs = 0;
  let requestStop: () => void = () => {};
  /**
   * The most recent hand landmarks, for the debug wireframe.
   *
   * Debug only, per ADR-018. This is a read-only projection of what the vision
   * adapter already produced: it is not part of the pointer contract, is never
   * consumed by `input-core`, and is not written into any recorded session.
   */
  let latestLandmarks: readonly NormalizedImageVec2[] | null = null;
  let latestSecondaryLandmarks: readonly NormalizedImageVec2[] | null = null;
  let lastPrimaryTip: NormalizedImageVec2 | null = null;
  let lastSecondaryTip: NormalizedImageVec2 | null = null;

  function now(): number {
    const value = options.nowMs?.();
    if (value !== undefined && Number.isFinite(value)) {
      return value;
    }
    return globalThis.performance?.now() ?? 0;
  }

  function emit(previous: TrackingState | null, next: TrackingState): void {
    if (previous === next) {
      return;
    }
    for (const listener of [...listeners]) {
      listener(next);
    }
  }

  function publish(observation: VisionObservation, processedTimestampMs: number): PointerState | null {
    if (!Number.isFinite(observation.sourceTimestampMs)) {
      return null;
    }
    lastSourceTimestampMs = observation.sourceTimestampMs;
    const previous = processor.getLatest()?.trackingState ?? null;

    let primaryObs: VisionObservation = observation;
    let secondaryObs: VisionObservation | null = null;

    if (
      observation.handPresent &&
      observation.indexTip &&
      observation.secondaryHand?.handPresent &&
      observation.secondaryHand.indexTip
    ) {
      const tip0 = observation.indexTip;
      const tip1 = observation.secondaryHand.indexTip;
      let swapSlots = false;
      if (lastPrimaryTip && lastSecondaryTip) {
        const directCost =
          Math.hypot(tip0.x - lastPrimaryTip.x, tip0.y - lastPrimaryTip.y) +
          Math.hypot(tip1.x - lastSecondaryTip.x, tip1.y - lastSecondaryTip.y);
        const swappedCost =
          Math.hypot(tip1.x - lastPrimaryTip.x, tip1.y - lastPrimaryTip.y) +
          Math.hypot(tip0.x - lastSecondaryTip.x, tip0.y - lastSecondaryTip.y);
        swapSlots = swappedCost + 0.015 < directCost;
      } else if (lastPrimaryTip && !lastSecondaryTip) {
        const d0 = Math.hypot(tip0.x - lastPrimaryTip.x, tip0.y - lastPrimaryTip.y);
        const d1 = Math.hypot(tip1.x - lastPrimaryTip.x, tip1.y - lastPrimaryTip.y);
        swapSlots = d1 + 0.025 < d0;
      }

      if (swapSlots) {
        primaryObs = promoteSecondaryToObservation(
          observation.secondaryHand,
          observation.sourceTimestampMs,
        );
        secondaryObs = demotePrimaryToObservation(observation);
      } else {
        secondaryObs = promoteSecondaryToObservation(
          observation.secondaryHand,
          observation.sourceTimestampMs,
        );
      }
    }

    const next = processor.push(primaryObs, processedTimestampMs);
    lastPrimaryTip =
      primaryObs.handPresent && primaryObs.indexTip
        ? { x: primaryObs.indexTip.x, y: primaryObs.indexTip.y }
        : null;
    latestLandmarks = primaryObs.landmarks ?? null;

    if (secondaryObs) {
      secondaryProcessor.push(secondaryObs, processedTimestampMs);
      lastSecondaryTip = secondaryObs.indexTip
        ? { x: secondaryObs.indexTip.x, y: secondaryObs.indexTip.y }
        : null;
      latestSecondaryLandmarks = secondaryObs.landmarks ?? null;
    } else if (secondaryProcessor.getLatest() !== null) {
      secondaryProcessor.push(
        {
          sourceTimestampMs: observation.sourceTimestampMs,
          handPresent: false,
          confidence: 0,
        },
        processedTimestampMs,
      );
      lastSecondaryTip = null;
      latestSecondaryLandmarks = null;
    }

    if (!next) {
      return null;
    }
    emit(previous, next.trackingState);
    return next;
  }

  function failTracking(): void {
    const previous = processor.getLatest()?.trackingState ?? null;
    const nowTime = now();
    const next = processor.fail(lastSourceTimestampMs, nowTime);
    if (secondaryProcessor.getLatest() !== null) {
      secondaryProcessor.fail(lastSourceTimestampMs, nowTime);
    }
    lastPrimaryTip = null;
    lastSecondaryTip = null;
    latestLandmarks = null;
    latestSecondaryLandmarks = null;
    if (!next) {
      return;
    }
    emit(previous, next.trackingState);
  }

  async function onFrame(frame: {
    video: HTMLVideoElement;
    sourceTimestampMs: number;
  }): Promise<void> {
    if (!started || !options.analyze) {
      return;
    }
    try {
      const observation = await options.analyze(frame.video, frame.sourceTimestampMs);
      if (!observation || !started) {
        return;
      }
      publish(withFrameTime(observation, frame.sourceTimestampMs), now());
    } catch (error) {
      if (!started) {
        return;
      }
      // A thrown analyze is a vision failure. A null result is a skipped frame.
      publish(
        {
          sourceTimestampMs: frame.sourceTimestampMs,
          handPresent: false,
          confidence: 0,
        },
        now(),
      );
      options.onVisionError?.(error);
    }
  }

  const provider: CameraPointerProvider = {
    kind: 'camera',
    async start(): Promise<void> {
      if (started) {
        return;
      }
      started = true;
      if (options.liveCamera === false || !options.analyze) {
        return;
      }
      const next = createCameraCapture({
        onFrame,
        debugPreview,
        ...(options.idealFrameRate !== undefined ? { idealFrameRate: options.idealFrameRate } : {}),
        ...(options.mediaDevices ? { mediaDevices: options.mediaDevices } : {}),
        ...(options.document ? { document: options.document } : {}),
        ...(options.parent ? { parent: options.parent } : {}),
        ...(options.createVideo ? { createVideo: options.createVideo } : {}),
        ...(options.nowMs ? { nowMs: options.nowMs } : {}),
        onError: (error) => {
          failTracking();
          options.onError?.(error);
          if (error.code === 'stream-ended') {
            requestStop();
          }
        },
      });
      capture = next;
      try {
        await next.open();
        if (!started) {
          await next.stop();
          capture = null;
          return;
        }
        if (options.prepare) {
          try {
            await options.prepare();
          } catch (error) {
            // Detector init runs here, before the first frame. Surface it, then
            // let start() reject so the shell can leave the camera.
            failTracking();
            options.onVisionError?.(error);
            throw error;
          }
        }
        if (!started) {
          await next.stop();
          capture = null;
          return;
        }
        next.watch();
      } catch (error) {
        started = false;
        await next.stop();
        if (capture === next) {
          capture = null;
        }
        throw error;
      }
    },
    async stop(): Promise<void> {
      const wasStarted = started;
      started = false;
      const active = capture;
      capture = null;
      if (active) {
        await active.stop();
      }
      if (!wasStarted) {
        return;
      }
      const latest = processor.getLatest();
      const latestSecondary = secondaryProcessor.getLatest();
      if (
        (latest && (latest.trackingState !== 'lost' || latest.slashActive || latest.continuous)) ||
        (latestSecondary &&
          (latestSecondary.trackingState !== 'lost' ||
            latestSecondary.slashActive ||
            latestSecondary.continuous))
      ) {
        failTracking();
      }
    },
    getLatest(): PointerState | null {
      return processor.getLatest();
    },
    getSecondaryLatest(): PointerState | null {
      return secondaryProcessor.getLatest();
    },
    latestLandmarks(): readonly NormalizedImageVec2[] | null {
      return latestLandmarks;
    },
    latestSecondaryLandmarks(): readonly NormalizedImageVec2[] | null {
      return latestSecondaryLandmarks;
    },
    onStateChange(listener: (state: TrackingState) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    pushObservation(observation: VisionObservation, processedTimestampMs?: number): PointerState | null {
      if (!started) {
        return null;
      }
      const processed =
        processedTimestampMs !== undefined && Number.isFinite(processedTimestampMs)
          ? processedTimestampMs
          : now();
      return publish(observation, processed);
    },
    setDebugPreview(enabled: boolean): void {
      debugPreview = enabled;
      capture?.setDebugPreview(enabled);
    },
    frameCounts(): CameraFrameCounts {
      return capture?.frameCounts() ?? { submitted: 0, skipped: 0, maxInFlight: 0, inFlight: false };
    },
    inputQuality(): InputQualitySnapshot {
      return processor.inputQuality();
    },
    activeRange(): ActiveRange {
      return processor.activeRange();
    },
    comfortPreset(): ComfortZoomPreset {
      return processor.comfortPreset();
    },
    comfortAnchor(): { x: number; y: number } {
      return processor.comfortAnchor();
    },
    comfortLocked(): boolean {
      return processor.comfortLocked();
    },
    zoomScale(): number {
      return processor.zoomScale();
    },
    setComfortPreset(preset: ComfortZoomPreset): ActiveRange {
      secondaryProcessor.setComfortPreset(preset);
      return processor.setComfortPreset(preset);
    },
    recenterComfortZone(): ActiveRange {
      secondaryProcessor.recenterComfortZone();
      return processor.recenterComfortZone();
    },
    videoElement(): HTMLVideoElement | null {
      return capture?.video ?? null;
    },
  };
  requestStop = () => {
    void provider.stop();
  };
  return provider;
}

function withFrameTime(observation: VisionObservation, sourceTimestampMs: number): VisionObservation {
  const next: VisionObservation = {
    sourceTimestampMs,
    handPresent: observation.handPresent,
    confidence: observation.confidence,
  };
  if (observation.indexTip) {
    next.indexTip = { x: observation.indexTip.x, y: observation.indexTip.y };
  }
  if (observation.tipVisibility !== undefined) {
    next.tipVisibility = observation.tipVisibility;
  }
  if (observation.handScaleM !== undefined) {
    next.handScaleM = observation.handScaleM;
  }
  if (observation.apparentSpan !== undefined) {
    next.apparentSpan = observation.apparentSpan;
  }
  // ADR-018's debug landmarks. This function rebuilds the observation field by
  // field, and it has already silently dropped `tipVisibility` once, so the
  // copy is pinned by a test rather than trusted. Copied by reference, not
  // cloned: the array is created once in the worker and this is a debug-only
  // passthrough, so cloning 21 points per frame would buy nothing.
  if (observation.landmarks) {
    next.landmarks = observation.landmarks;
  }
  if (observation.secondaryHand) {
    next.secondaryHand = observation.secondaryHand;
  }
  return next;
}

function promoteSecondaryToObservation(
  secondary: SecondaryHandObservation,
  sourceTimestampMs: number,
): VisionObservation {
  const obs: VisionObservation = {
    sourceTimestampMs,
    handPresent: secondary.handPresent,
    confidence: secondary.confidence,
  };
  if (secondary.indexTip) {
    obs.indexTip = { x: secondary.indexTip.x, y: secondary.indexTip.y };
  }
  if (secondary.tipVisibility !== undefined) {
    obs.tipVisibility = secondary.tipVisibility;
  }
  if (secondary.handScaleM !== undefined) {
    obs.handScaleM = secondary.handScaleM;
  }
  if (secondary.apparentSpan !== undefined) {
    obs.apparentSpan = secondary.apparentSpan;
  }
  if (secondary.landmarks) {
    obs.landmarks = secondary.landmarks;
  }
  return obs;
}

function demotePrimaryToObservation(observation: VisionObservation): VisionObservation {
  const obs: VisionObservation = {
    sourceTimestampMs: observation.sourceTimestampMs,
    handPresent: observation.handPresent,
    confidence: observation.confidence,
  };
  if (observation.indexTip) {
    obs.indexTip = { x: observation.indexTip.x, y: observation.indexTip.y };
  }
  if (observation.tipVisibility !== undefined) {
    obs.tipVisibility = observation.tipVisibility;
  }
  if (observation.handScaleM !== undefined) {
    obs.handScaleM = observation.handScaleM;
  }
  if (observation.apparentSpan !== undefined) {
    obs.apparentSpan = observation.apparentSpan;
  }
  if (observation.landmarks) {
    obs.landmarks = observation.landmarks;
  }
  return obs;
}

