import type { VisionObservation } from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';
import type { IndexTipVision, IndexTipVisionOptions } from './landmarker';
import { HAND_LANDMARKER_MODEL_URL, TASKS_VISION_WASM_BASE } from './landmarker';
import { parseVisionWorkerResponse } from './worker-messages';

/**
 * Worker-backed vision client (ADR-006).
 * Live play uses this client. One bitmap is transferred at a time. A second
 * `analyze` returns null and does not keep another bitmap.
 * `lastInferenceMs` is the worker's `detectForVideo` duration when the worker
 * reports it. It is not the main-thread round trip.
 */
export function createIndexTipWorkerClient(options: IndexTipVisionOptions = {}): IndexTipVision {
  let worker: Worker | null = null;
  let ready: Promise<void> | null = null;
  let busy = false;
  let finishFrame: ((result: VisionObservation | null) => void) | null = null;
  let lastInferenceMs: number | null = null;
  let inferenceStartedMs: number | null = null;

  function clearFrame(result: VisionObservation | null, inferenceMs?: number): void {
    const finish = finishFrame;
    finishFrame = null;
    busy = false;
    if (result) {
      if (inferenceMs !== undefined && Number.isFinite(inferenceMs)) {
        lastInferenceMs = inferenceMs;
      } else if (inferenceStartedMs !== null) {
        const ended = globalThis.performance?.now();
        if (typeof ended === 'number') {
          const elapsed = ended - inferenceStartedMs;
          if (Number.isFinite(elapsed)) {
            lastInferenceMs = elapsed;
          }
        }
      }
    }
    inferenceStartedMs = null;
    finish?.(result);
  }

  return {
    start(): Promise<void> {
      if (worker && ready) {
        return ready;
      }
      const next = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' });
      worker = next;
      ready = new Promise<void>((resolve, reject) => {
        next.addEventListener('message', (event: MessageEvent) => {
          const parsed = parseVisionWorkerResponse(event.data);
          if (!parsed) {
            return;
          }
          if (parsed.type === 'ready') {
            resolve();
            return;
          }
          if (parsed.type === 'error' && !finishFrame) {
            reject(new VisionAdapterError(parsed.code, parsed.message));
            return;
          }
          if (parsed.type === 'observation') {
            clearFrame(parsed.observation, parsed.inferenceMs);
            return;
          }
          if (parsed.type === 'skipped' || parsed.type === 'error') {
            clearFrame(null);
          }
        });
        next.postMessage({
          type: 'init',
          modelAssetPath: options.modelAssetPath ?? HAND_LANDMARKER_MODEL_URL,
          wasmBaseUrl: options.wasmBaseUrl ?? TASKS_VISION_WASM_BASE,
          minConfidence: options.minConfidence ?? 0.5,
        });
      });
      return ready;
    },
    stop(): Promise<void> {
      clearFrame(null);
      worker?.terminate();
      worker = null;
      ready = null;
      lastInferenceMs = null;
      return Promise.resolve();
    },
    analyze(video: HTMLVideoElement, sourceTimestampMs: number): Promise<VisionObservation | null> {
      if (!worker) {
        return Promise.reject(
          new VisionAdapterError('worker-init-failed', 'Hand tracking is not started.'),
        );
      }
      if (busy) {
        return Promise.resolve(null);
      }
      busy = true;
      const active = worker;
      return createImageBitmap(video)
        .then(
          (bitmap) =>
            new Promise<VisionObservation | null>((resolve) => {
              if (!worker) {
                bitmap.close();
                busy = false;
                resolve(null);
                return;
              }
              finishFrame = resolve;
              inferenceStartedMs = globalThis.performance?.now() ?? null;
              try {
                active.postMessage({ type: 'frame', sourceTimestampMs, bitmap }, [bitmap]);
              } catch (error) {
                finishFrame = null;
                busy = false;
                inferenceStartedMs = null;
                try {
                  bitmap.close();
                } catch {
                  // The bitmap was already detached. Nothing remains to release.
                }
                throw error;
              }
            }),
        )
        .catch((error: unknown) => {
          busy = false;
          inferenceStartedMs = null;
          throw error;
        });
    },
    lastInferenceMs(): number | null {
      return lastInferenceMs;
    },
  };
}
