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
import { clientPixelsToNormalizedGameplay } from './normalize';
import type { MouseClientRect } from './normalize';

export type MousePointerEventType =
  | 'pointerdown'
  | 'pointermove'
  | 'pointerup'
  | 'pointercancel'
  | 'pointerleave';

/** Fields read from a pointer event. DOM events satisfy this structurally. */
export interface MousePointerEvent {
  clientX: number;
  clientY: number;
  /** DOM event time in milliseconds. */
  timeStamp: number;
}

/**
 * Element that receives pointer events and reports its client rectangle.
 * `mouseTargetFromElement` adapts an `HTMLElement`.
 */
export interface MousePointerTarget {
  getBoundingClientRect(): MouseClientRect;
  addEventListener(
    type: MousePointerEventType,
    listener: (event: MousePointerEvent) => void,
  ): void;
  removeEventListener(
    type: MousePointerEventType,
    listener: (event: MousePointerEvent) => void,
  ): void;
}

/** Client-pixel sample. `inside` is false when the pointer has left the gameplay element. */
export interface MouseClientSample {
  clientX: number;
  clientY: number;
  timeStampMs: number;
  inside: boolean;
}

export interface MousePointerProviderOptions {
  /** Event source. Omit it in tests that call `pushClientSample`. */
  target?: MousePointerTarget;
  /** Rectangle used when `target` is omitted. */
  rect?: MouseClientRect | (() => MouseClientRect);
  /** Clock for `processedTimestampMs`. Defaults to the sample time. */
  nowMs?: () => number;
  maxContinuousGapMs?: number;
  minSpeed?: number;
  /**
   * Reflect normalized x. Defaults to false because a mouse cursor already
   * matches the screen.
   */
  mirrorX?: boolean;
}

export interface MousePointerProvider extends PointerProvider {
  readonly kind: 'mouse';
  /** Publish one client-pixel sample. Returns null when the provider is stopped. */
  pushClientSample(sample: MouseClientSample): PointerState | null;
  /** Median and p95 of `processedTimestampMs - sourceTimestampMs`, plus tracking transitions. */
  inputQuality(): InputQualitySnapshot;
}

const insideEvents: readonly MousePointerEventType[] = ['pointerdown', 'pointermove', 'pointerup'];
const leaveEvents: readonly MousePointerEventType[] = ['pointercancel', 'pointerleave'];

/**
 * Mouse `PointerProvider`.
 * Samples inside the gameplay rectangle are tracked. Leaving the element,
 * a cancel, or `stop()` drops tracking and clears slash eligibility immediately.
 * This provider does not decide fruit hits.
 */
export function createMousePointerProvider(
  options: MousePointerProviderOptions = {},
): MousePointerProvider {
  const deriveConfig: PointerDeriveConfig = {
    maxContinuousGapMs: options.maxContinuousGapMs ?? defaultPointerDeriveConfig.maxContinuousGapMs,
    minSpeed: options.minSpeed ?? defaultPointerDeriveConfig.minSpeed,
  };
  const mirrorX = options.mirrorX ?? false;
  const listeners = new Set<(state: TrackingState) => void>();
  const bindings: { type: MousePointerEventType; listener: (event: MousePointerEvent) => void }[] =
    [];

  const quality = createInputQualityTracker();
  let started = false;
  let latest: PointerState | null = null;

  function processedNow(sourceTimestampMs: number): number {
    if (!options.nowMs) {
      return sourceTimestampMs;
    }
    const now = options.nowMs();
    return Number.isFinite(now) ? now : sourceTimestampMs;
  }

  function readRect(): MouseClientRect | null {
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
    const next = derivePointerState(latest, observation, deriveConfig, processedNow(observation.sourceTimestampMs));
    if (!next) {
      return null;
    }
    latest = next;
    quality.noteTrackingState(next.trackingState);
    quality.recordAge(next.processedTimestampMs - next.sourceTimestampMs);
    emitTracking(previousTracking, next.trackingState);
    return copyPointerState(next);
  }

  function apply(sample: MouseClientSample): PointerState | null {
    if (!started) {
      return null;
    }
    const rect = readRect();
    const normalized = rect
      ? clientPixelsToNormalizedGameplay(sample.clientX, sample.clientY, rect, mirrorX)
      : null;
    const position = normalized ?? (latest ? { x: latest.position.x, y: latest.position.y } : null);
    if (!position) {
      return null;
    }
    const trackingState: TrackingState = sample.inside && normalized ? 'tracked' : 'lost';
    const observation: NormalizedPointerObservation = {
      sourceTimestampMs: sample.timeStampMs,
      position,
      confidence: trackingState === 'tracked' ? 1 : 0,
      trackingState,
    };
    if (trackingState !== 'tracked') {
      observation.forceDiscontinuous = true;
    }
    return publish(observation);
  }

  function bind(type: MousePointerEventType, inside: boolean): void {
    const target = options.target;
    if (!target) {
      return;
    }
    const listener = (event: MousePointerEvent) => {
      apply({
        clientX: event.clientX,
        clientY: event.clientY,
        timeStampMs: event.timeStamp,
        inside,
      });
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
    kind: 'mouse',
    start(): Promise<void> {
      if (started) {
        return Promise.resolve();
      }
      started = true;
      for (const type of insideEvents) {
        bind(type, true);
      }
      for (const type of leaveEvents) {
        bind(type, false);
      }
      return Promise.resolve();
    },
    stop(): Promise<void> {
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
    pushClientSample(sample: MouseClientSample): PointerState | null {
      return apply(sample);
    },
    inputQuality(): InputQualitySnapshot {
      return quality.snapshot();
    },
  };
}

/**
 * Adapt an element to `MousePointerTarget`.
 * Listener identity is preserved so `stop()` removes the same wrappers it added.
 */
export function mouseTargetFromElement(element: HTMLElement): MousePointerTarget {
  const wrapped = new Map<(event: MousePointerEvent) => void, EventListener>();

  function wrap(listener: (event: MousePointerEvent) => void): EventListener {
    const existing = wrapped.get(listener);
    if (existing) {
      return existing;
    }
    const next: EventListener = (event) => {
      if (!isMousePointerEvent(event)) {
        return;
      }
      listener(event);
    };
    wrapped.set(listener, next);
    return next;
  }

  return {
    getBoundingClientRect(): MouseClientRect {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    },
    addEventListener(type, listener) {
      element.addEventListener(type, wrap(listener));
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

function isMousePointerEvent(event: Event): event is Event & MousePointerEvent {
  if (!('clientX' in event) || !('clientY' in event)) {
    return false;
  }
  const clientX = event.clientX;
  const clientY = event.clientY;
  return typeof clientX === 'number' && typeof clientY === 'number';
}
