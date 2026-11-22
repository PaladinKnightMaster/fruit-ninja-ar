import type { PointerProvider, PointerState, TrackingState } from '@camera-slice/contracts';
import {
  copyPointerState,
  createInputQualityTracker,
  defaultPointerDeriveConfig,
  derivePointerState,
} from '@camera-slice/input-core';
import type {
  InputQualitySnapshot,
  NormalizedPointerObservation,
  PointerDeriveConfig,
} from '@camera-slice/input-core';
import { touchPixelsToNormalizedGameplay } from './normalize';
import type { TouchClientRect } from './normalize';

export type TouchEventType = 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel';

export interface TouchContactPoint {
  identifier: number;
  clientX: number;
  clientY: number;
}

export interface TouchPointerEvent {
  changedTouches: ArrayLike<TouchContactPoint>;
  timeStamp: number;
  preventDefault?(): void;
}

export interface TouchPointerTarget {
  getBoundingClientRect(): TouchClientRect;
  addEventListener(type: TouchEventType, listener: (event: TouchPointerEvent) => void): void;
  removeEventListener(type: TouchEventType, listener: (event: TouchPointerEvent) => void): void;
}

export interface TouchClientSample {
  phase: 'start' | 'move' | 'end' | 'cancel';
  identifier?: number;
  clientX: number;
  clientY: number;
  timeStampMs: number;
}

export interface TouchPointerProviderOptions {
  target?: TouchPointerTarget;
  rect?: TouchClientRect | (() => TouchClientRect);
  nowMs?: () => number;
  maxContinuousGapMs?: number;
  minSpeed?: number;
  mirrorX?: boolean;
}

export interface TouchPointerProvider extends PointerProvider {
  readonly kind: 'touch';
  pushTouchSample(sample: TouchClientSample): PointerState | null;
  inputQuality(): InputQualitySnapshot;
}

/**
 * Single-touch `PointerProvider` (`FR-017`).
 * Locks onto one primary touch contact at a time, forces `continuous = false`
 * on every new `touchstart` so separate taps never connect into a slash, and
 * drops tracking immediately on `touchend`, `touchcancel`, or `stop()`.
 */
export function createTouchPointerProvider(
  options: TouchPointerProviderOptions = {},
): TouchPointerProvider {
  const deriveConfig: PointerDeriveConfig = {
    maxContinuousGapMs: options.maxContinuousGapMs ?? defaultPointerDeriveConfig.maxContinuousGapMs,
    minSpeed: options.minSpeed ?? defaultPointerDeriveConfig.minSpeed,
  };
  const mirrorX = options.mirrorX ?? false;
  const listeners = new Set<(state: TrackingState) => void>();
  const bindings: { type: TouchEventType; listener: (event: TouchPointerEvent) => void }[] = [];
  const quality = createInputQualityTracker();

  let started = false;
  let activeTouchId: number | null = null;
  let latest: PointerState | null = null;

  function processedNow(sourceTimestampMs: number): number {
    if (!options.nowMs) {
      return sourceTimestampMs;
    }
    const now = options.nowMs();
    return Number.isFinite(now) ? now : sourceTimestampMs;
  }

  function readRect(): TouchClientRect | null {
    if (options.target) {
      return options.target.getBoundingClientRect();
    }
    if (!options.rect) {
      return null;
    }
    return typeof options.rect === 'function' ? options.rect() : options.rect;
  }

  function emitTracking(previous: TrackingState | null, next: TrackingState): void {
    if (previous === next) {
      return;
    }
    for (const listener of [...listeners]) {
      listener(next);
    }
  }

  function publish(observation: NormalizedPointerObservation): PointerState | null {
    const previousTracking = latest?.trackingState ?? null;
    const next = derivePointerState(
      latest,
      observation,
      deriveConfig,
      processedNow(observation.sourceTimestampMs),
    );
    if (!next) {
      return null;
    }
    latest = next;
    quality.noteTrackingState(next.trackingState);
    quality.recordAge(next.processedTimestampMs - next.sourceTimestampMs);
    emitTracking(previousTracking, next.trackingState);
    return copyPointerState(next);
  }

  function applySample(sample: TouchClientSample): PointerState | null {
    if (!started) {
      return null;
    }
    const id = sample.identifier ?? 0;

    if (sample.phase === 'start') {
      if (activeTouchId !== null && activeTouchId !== id) {
        return null;
      }
      activeTouchId = id;
    } else if (activeTouchId === null || activeTouchId !== id) {
      return null;
    }

    const rect = readRect();
    const normalized = rect
      ? touchPixelsToNormalizedGameplay(sample.clientX, sample.clientY, rect, mirrorX)
      : null;

    if (sample.phase === 'end' || sample.phase === 'cancel') {
      activeTouchId = null;
      const position = normalized ?? (latest ? { x: latest.position.x, y: latest.position.y } : null);
      if (!position) {
        return null;
      }
      return publish({
        sourceTimestampMs: sample.timeStampMs,
        position,
        confidence: 0,
        trackingState: 'lost',
        forceDiscontinuous: true,
      });
    }

    if (!normalized) {
      if (!latest) {
        return null;
      }
      return publish({
        sourceTimestampMs: sample.timeStampMs,
        position: { x: latest.position.x, y: latest.position.y },
        confidence: 0,
        trackingState: 'lost',
        forceDiscontinuous: true,
      });
    }

    const observation: NormalizedPointerObservation = {
      sourceTimestampMs: sample.timeStampMs,
      position: normalized,
      confidence: 1,
      trackingState: 'tracked',
    };
    if (sample.phase === 'start') {
      observation.forceDiscontinuous = true;
    }
    return publish(observation);
  }

  function bind(type: TouchEventType, phase: TouchClientSample['phase']): void {
    const target = options.target;
    if (!target) {
      return;
    }
    const listener = (event: TouchPointerEvent) => {
      event.preventDefault?.();
      const touches = event.changedTouches;
      for (let index = 0; index < touches.length; index += 1) {
        const touch = touches[index];
        if (!touch) {
          continue;
        }
        applySample({
          phase,
          identifier: touch.identifier,
          clientX: touch.clientX,
          clientY: touch.clientY,
          timeStampMs: event.timeStamp,
        });
      }
    };
    bindings.push({ type, listener });
    target.addEventListener(type, listener);
  }

  function unbind(): void {
    const target = options.target;
    if (!target) {
      bindings.length = 0;
      return;
    }
    for (const binding of bindings) {
      target.removeEventListener(binding.type, binding.listener);
    }
    bindings.length = 0;
  }

  return {
    kind: 'touch',
    start(): Promise<void> {
      if (started) {
        return Promise.resolve();
      }
      started = true;
      bind('touchstart', 'start');
      bind('touchmove', 'move');
      bind('touchend', 'end');
      bind('touchcancel', 'cancel');
      return Promise.resolve();
    },
    stop(): Promise<void> {
      activeTouchId = null;
      if (!started && latest?.trackingState === 'lost' && latest.slashActive === false) {
        return Promise.resolve();
      }
      started = false;
      unbind();
      if (latest && (latest.trackingState !== 'lost' || latest.slashActive || latest.continuous)) {
        publish({
          sourceTimestampMs: latest.sourceTimestampMs,
          position: { x: latest.position.x, y: latest.position.y },
          confidence: 0,
          trackingState: 'lost',
          forceDiscontinuous: true,
        });
      }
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
    pushTouchSample(sample: TouchClientSample): PointerState | null {
      return applySample(sample);
    },
    inputQuality(): InputQualitySnapshot {
      return quality.snapshot();
    },
  };
}

/**
 * Adapt an `HTMLElement` to `TouchPointerTarget`.
 */
export function touchTargetFromElement(element: HTMLElement): TouchPointerTarget {
  const wrapped = new Map<(event: TouchPointerEvent) => void, EventListener>();

  function wrap(listener: (event: TouchPointerEvent) => void): EventListener {
    const existing = wrapped.get(listener);
    if (existing) {
      return existing;
    }
    const next: EventListener = (event) => {
      if (!('changedTouches' in event)) {
        return;
      }
      listener(event as unknown as TouchPointerEvent);
    };
    wrapped.set(listener, next);
    return next;
  }

  return {
    getBoundingClientRect(): TouchClientRect {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    },
    addEventListener(type, listener) {
      element.addEventListener(type, wrap(listener), { passive: false });
    },
    removeEventListener(type, listener) {
      const next = wrapped.get(listener);
      if (!next) {
        return;
      }
      element.removeEventListener(type, next);
      wrapped.delete(listener);
    },
  };
}
