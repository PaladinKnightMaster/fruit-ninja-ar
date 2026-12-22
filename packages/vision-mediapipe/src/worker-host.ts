import type { VisionObservation } from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';
import { parseVisionWorkerRequest } from './worker-messages';
import type { VisionWorkerRequest, VisionWorkerResponse } from './worker-messages';

export interface IndexTipWorkerHost {
  postMessage(message: VisionWorkerResponse): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

export interface WorkerHandDetector {
  detect(bitmap: ImageBitmap, sourceTimestampMs: number): VisionObservation;
  close(): void;
}

export interface WorkerDetectorFactory {
  createDetector(
    init: Extract<VisionWorkerRequest, { type: 'init' }>,
  ): Promise<WorkerHandDetector>;
}

/**
 * Worker-side session. One frame is detected at a time. A frame that arrives
 * while detection is running is closed and skipped. Nothing is queued.
 * The posted observation keeps the frame's `sourceTimestampMs`.
 */
export function attachIndexTipWorker(host: IndexTipWorkerHost, factory: WorkerDetectorFactory): void {
  let detector: WorkerHandDetector | null = null;
  let busy = false;

  host.addEventListener('message', (event: MessageEvent) => {
    void handle(event.data);
  });

  async function handle(data: unknown): Promise<void> {
    const message = parseVisionWorkerRequest(data);
    if (!message) {
      closeLooseBitmap(data);
      host.postMessage({
        type: 'error',
        code: 'malformed-result',
        message: 'Unrecognized vision worker message.',
      });
      return;
    }
    if (message.type === 'init') {
      try {
        detector?.close();
        detector = await factory.createDetector(message);
        host.postMessage({ type: 'ready' });
      } catch (error) {
        host.postMessage({
          type: 'error',
          code: error instanceof VisionAdapterError ? error.code : 'model-load-failed',
          message: workerFailureMessage(error, 'Hand Landmarker could not be loaded.'),
        });
      }
      return;
    }
    if (!detector) {
      closeBitmap(message.bitmap);
      host.postMessage({
        type: 'error',
        code: 'worker-init-failed',
        message: 'Vision worker is not ready.',
      });
      return;
    }
    if (busy) {
      closeBitmap(message.bitmap);
      host.postMessage({ type: 'skipped' });
      return;
    }
    busy = true;
    try {
      const started = globalThis.performance?.now();
      const detected = detector.detect(message.bitmap, message.sourceTimestampMs);
      const ended = globalThis.performance?.now();
      const elapsed = typeof started === 'number' && typeof ended === 'number' ? ended - started : Number.NaN;
      host.postMessage({
        type: 'observation',
        observation: stamped(detected, message.sourceTimestampMs),
        ...(Number.isFinite(elapsed) ? { inferenceMs: elapsed } : {}),
      });
    } catch (error) {
      host.postMessage({
        type: 'error',
        code: error instanceof VisionAdapterError ? error.code : 'malformed-result',
        message: 'Hand Landmarker returned an unusable frame.',
      });
    } finally {
      busy = false;
      closeBitmap(message.bitmap);
    }
  }
}

function stamped(observation: VisionObservation, sourceTimestampMs: number): VisionObservation {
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
  if (observation.landmarks) {
    next.landmarks = observation.landmarks.map((point) => ({ x: point.x, y: point.y }));
  }
  if (observation.secondaryHand) {
    const sec = observation.secondaryHand;
    next.secondaryHand = {
      handPresent: sec.handPresent,
      confidence: sec.confidence,
      ...(sec.indexTip ? { indexTip: { x: sec.indexTip.x, y: sec.indexTip.y } } : {}),
      ...(sec.tipVisibility !== undefined ? { tipVisibility: sec.tipVisibility } : {}),
      ...(sec.handScaleM !== undefined ? { handScaleM: sec.handScaleM } : {}),
      ...(sec.apparentSpan !== undefined ? { apparentSpan: sec.apparentSpan } : {}),
      ...(sec.landmarks
        ? { landmarks: sec.landmarks.map((point) => ({ x: point.x, y: point.y })) }
        : {}),
    };
  }
  return next;
}

function workerFailureMessage(error: unknown, fallback: string): string {
  const detail = errorDetail(error);
  if (!detail || detail === fallback) {
    return fallback;
  }
  return `${fallback} ${detail}`;
}

function errorDetail(error: unknown): string | null {
  if (!(error instanceof Error)) {
    return null;
  }
  const nested = error.cause instanceof Error ? error.cause.message : '';
  const detail = nested || error.message;
  if (!detail) {
    return null;
  }
  return detail.slice(0, 300);
}

function closeBitmap(bitmap: ImageBitmap): void {
  bitmap.close();
}

function closeLooseBitmap(data: unknown): void {
  if (typeof data !== 'object' || data === null || !('bitmap' in data)) {
    return;
  }
  const bitmap = data.bitmap;
  if (typeof bitmap === 'object' && bitmap !== null && 'close' in bitmap && typeof bitmap.close === 'function') {
    bitmap.close();
  }
}
