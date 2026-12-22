import type {
  NormalizedGameplayVec2,
  PointerState,
  TrackingConfig,
  TrackingState,
  VisionObservation,
} from '@camera-slice/contracts';
import { createComfortZoneTracker } from './comfort-zone';
import type { ComfortZoomPreset } from './comfort-zone';
import { copyPointerState, derivePointerState } from './derive-pointer';
import type { NormalizedPointerObservation, PointerDeriveConfig } from './derive-pointer';
import {
  createExponentialPositionFilter,
  defaultExponentialFilterConfig,
} from './exponential-filter';
import type { ExponentialFilterConfig } from './exponential-filter';
import { createInputQualityTracker } from './input-quality';
import type { InputQualitySnapshot } from './input-quality';
import { imageLandmarkToNormalizedGameplay } from './mirror';
import type { ActiveRange } from './mirror';
import { createTrackingStateMachine } from './tracking-machine';
import type { TrackingDecision } from './tracking-machine';

export interface VisionPointerProcessorOptions {
  tracking: TrackingConfig;
  /** Normalized gameplay units per millisecond. Same unit as `SlashConfig.minSpeed`. */
  minSpeed: number;
  filter?: ExponentialFilterConfig;
  comfortPreset?: ComfortZoomPreset;
}

export interface VisionPointerProcessor {
  reset(): void;
  /**
   * Fold one vision observation into a gameplay pointer.
   * Lost tracking and the first sample after re-entry are discontinuous,
   * so the segment does not connect across the gap.
   */
  push(observation: VisionObservation, processedTimestampMs: number): PointerState | null;
  /** Fatal camera or vision failure. Slash eligibility ends immediately. */
  fail(sourceTimestampMs: number, processedTimestampMs: number): PointerState | null;
  getLatest(): PointerState | null;
  /** Median and p95 input age, plus the count of tracking-state changes. */
  inputQuality(): InputQualitySnapshot;
  /** Current effective activeRange (zoomed and auto-centered when comfortPreset !== 'full'). */
  activeRange(): ActiveRange;
  comfortPreset(): ComfortZoomPreset;
  comfortAnchor(): { x: number; y: number };
  comfortLocked(): boolean;
  zoomScale(): number;
  setComfortPreset(preset: ComfortZoomPreset): ActiveRange;
  recenterComfortZone(): ActiveRange;
}

/**
 * The only place a `VisionObservation` becomes `PointerState`.
 * Active-range map, mirror, the tracking machine, one exponential filter,
 * then timestamp velocity.
 */
export function createVisionPointerProcessor(
  options: VisionPointerProcessorOptions,
): VisionPointerProcessor {
  const deriveConfig: PointerDeriveConfig = {
    maxContinuousGapMs: options.tracking.maxContinuousGapMs,
    minSpeed: options.minSpeed,
  };
  const machine = createTrackingStateMachine({
    minConfidence: options.tracking.minConfidence,
    enterConfidence: options.tracking.enterConfidence,
    remainConfidence: options.tracking.remainConfidence,
    temporaryLossMs: options.tracking.temporaryLossMs,
  });
  const filter = createExponentialPositionFilter(options.filter ?? defaultExponentialFilterConfig);
  const quality = createInputQualityTracker();
  const mirrorX = options.tracking.mirrorX;
  const comfortZone = createComfortZoneTracker({
    baseRange: options.tracking.activeRange,
    preset: options.comfortPreset ?? 'full',
  });
  let latest: PointerState | null = null;
  let held: NormalizedGameplayVec2 | null = null;

  function observe(decisionState: TrackingState, state: PointerState | null): PointerState | null {
    quality.noteTrackingState(state?.trackingState ?? decisionState);
    if (state) {
      quality.recordAge(state.processedTimestampMs - state.sourceTimestampMs);
    }
    return state;
  }

  function processedNow(sourceTimestampMs: number, processedTimestampMs: number): number {
    return Number.isFinite(processedTimestampMs) ? processedTimestampMs : sourceTimestampMs;
  }

  function publish(
    position: NormalizedGameplayVec2,
    observation: Pick<VisionObservation, 'sourceTimestampMs' | 'confidence' | 'tipVisibility' | 'handScaleM'>,
    decision: TrackingDecision,
    processedTimestampMs: number,
  ): PointerState | null {
    const sample: NormalizedPointerObservation = {
      sourceTimestampMs: observation.sourceTimestampMs,
      position,
      confidence: observation.confidence,
      trackingState: decision.trackingState,
    };
    // Absent means the vision adapter never measured it. A measured zero is a
    // real value, so the two must not collapse into the same field.
    if (observation.tipVisibility !== undefined) {
      sample.tipVisibility = observation.tipVisibility;
    }
    if (observation.handScaleM !== undefined) {
      sample.handScaleM = observation.handScaleM;
    }
    if (decision.trackingState !== 'tracked' || decision.reacquired) {
      sample.forceDiscontinuous = true;
    }
    const next = derivePointerState(
      latest,
      sample,
      deriveConfig,
      processedNow(observation.sourceTimestampMs, processedTimestampMs),
    );
    if (!next) {
      return null;
    }
    latest = next;
    held = { x: next.position.x, y: next.position.y };
    return copyPointerState(next);
  }

  function holdLost(
    sourceTimestampMs: number,
    processedTimestampMs: number,
    trackingState: TrackingState,
    confidence: number,
  ): PointerState | null {
    filter.clear();
    if (!held) {
      latest = latest
        ? {
            ...copyPointerState(latest),
            sourceTimestampMs: Number.isFinite(sourceTimestampMs)
              ? sourceTimestampMs
              : latest.sourceTimestampMs,
            processedTimestampMs: processedNow(sourceTimestampMs, processedTimestampMs),
            trackingState,
            confidence,
            velocity: { x: 0, y: 0 },
            speed: 0,
            continuous: false,
            slashActive: false,
            previousPosition: { x: latest.position.x, y: latest.position.y },
          }
        : null;
      return latest ? copyPointerState(latest) : null;
    }
    return publish(
      held,
      { sourceTimestampMs, confidence },
      { trackingState, reacquired: false },
      processedTimestampMs,
    );
  }

  return {
    reset(): void {
      machine.reset();
      filter.clear();
      comfortZone.recenter(null);
      latest = null;
      held = null;
      quality.reset();
    },
    push(observation: VisionObservation, processedTimestampMs: number): PointerState | null {
      const dynamicRange = comfortZone.update(
        observation.indexTip ?? null,
        observation.handPresent,
        observation.apparentSpan,
      );
      const gameplay = observation.indexTip
        ? imageLandmarkToNormalizedGameplay(observation.indexTip, {
            mirrorX,
            activeRange: dynamicRange,
          })
        : null;
      const decision = machine.push({
        sourceTimestampMs: observation.sourceTimestampMs,
        handPresent: observation.handPresent && gameplay !== null,
        confidence: observation.confidence,
        tipFinite: gameplay !== null,
      });
      if (decision.trackingState === 'tracked' && gameplay) {
        const filtered = decision.reacquired ? filter.reset(gameplay) : filter.push(gameplay);
        return observe(
          decision.trackingState,
          publish(filtered, observation, decision, processedTimestampMs),
        );
      }
      return observe(
        decision.trackingState,
        holdLost(
          observation.sourceTimestampMs,
          processedTimestampMs,
          decision.trackingState,
          Number.isFinite(observation.confidence) ? observation.confidence : 0,
        ),
      );
    },
    fail(sourceTimestampMs: number, processedTimestampMs: number): PointerState | null {
      const decision = machine.fail();
      return observe(
        decision.trackingState,
        holdLost(sourceTimestampMs, processedTimestampMs, decision.trackingState, 0),
      );
    },
    getLatest(): PointerState | null {
      return latest ? copyPointerState(latest) : null;
    },
    inputQuality(): InputQualitySnapshot {
      return quality.snapshot();
    },
    activeRange(): ActiveRange {
      return comfortZone.currentRange();
    },
    comfortPreset(): ComfortZoomPreset {
      return comfortZone.preset();
    },
    comfortAnchor(): { x: number; y: number } {
      return comfortZone.anchor();
    },
    comfortLocked(): boolean {
      return comfortZone.locked();
    },
    zoomScale(): number {
      return comfortZone.zoomScale();
    },
    setComfortPreset(preset: ComfortZoomPreset): ActiveRange {
      filter.clear();
      return comfortZone.setPreset(preset);
    },
    recenterComfortZone(): ActiveRange {
      filter.clear();
      return comfortZone.recenter();
    },
  };
}
