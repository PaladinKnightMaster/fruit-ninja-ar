import type { ImageSource } from '@mediapipe/tasks-vision';
import type { VisionObservation } from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';
import { observationFromHandResult } from './observation';

/** Pinned to the tasks-vision dependency. Wasm is loaded from this package version. */
export const TASKS_VISION_WASM_BASE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm';

/** Official Hand Landmarker float16 asset. Frames are not uploaded with it. */
export const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface HandDetectorOptions {
  modelAssetPath?: string;
  wasmBaseUrl?: string;
  minConfidence?: number;
}

/**
 * One in-flight detector. `detect` is synchronous MediaPipe VIDEO mode.
 * The timestamp passed into MediaPipe is made strictly increasing because
 * VIDEO mode requires that. The observation still carries `sourceTimestampMs`.
 */
export interface HandDetector {
  detect(image: ImageSource, sourceTimestampMs: number): VisionObservation;
  close(): void;
}

/**
 * Load the one-hand landmarker on the CPU delegate.
 * The game canvas already owns a WebGL context, so this spike does not create
 * a second GPU delegate canvas.
 */
export async function createHandDetector(options: HandDetectorOptions = {}): Promise<HandDetector> {
  const minConfidence = options.minConfidence ?? 0.5;
  if (!Number.isFinite(minConfidence)) {
    throw new VisionAdapterError('model-load-failed', 'Hand tracking confidence is not finite.');
  }
  try {
    const tasks = await import('@mediapipe/tasks-vision');
    const fileset = await tasks.FilesetResolver.forVisionTasks(
      options.wasmBaseUrl ?? TASKS_VISION_WASM_BASE,
    );
    const landmarker = await tasks.HandLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: options.modelAssetPath ?? HAND_LANDMARKER_MODEL_URL,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: minConfidence,
      minHandPresenceConfidence: minConfidence,
      minTrackingConfidence: minConfidence,
    });
    let lastDetectMs = Number.NEGATIVE_INFINITY;
    return {
      detect(image: ImageSource, sourceTimestampMs: number): VisionObservation {
        const detectMs = sourceTimestampMs > lastDetectMs ? sourceTimestampMs : lastDetectMs + 1;
        lastDetectMs = detectMs;
        try {
          const result = landmarker.detectForVideo(image, detectMs);
          return observationFromHandResult(result, sourceTimestampMs);
        } catch (error) {
          if (error instanceof VisionAdapterError) {
            throw error;
          }
          throw new VisionAdapterError('malformed-result', 'Hand Landmarker returned an unusable frame.', {
            cause: error,
          });
        }
      },
      close(): void {
        landmarker.close();
      },
    };
  } catch (error) {
    if (error instanceof VisionAdapterError) {
      throw error;
    }
    throw new VisionAdapterError('model-load-failed', 'Hand Landmarker could not be loaded.', {
      cause: error,
    });
  }
}

export type IndexTipVisionOptions = HandDetectorOptions;

export interface IndexTipVision {
  start(): Promise<void>;
  stop(): Promise<void>;
  /**
   * Read one frame. Null means this call was skipped because a frame is
   * already in flight. Callers must not queue the skipped frame.
   */
  analyze(video: HTMLVideoElement, sourceTimestampMs: number): Promise<VisionObservation | null>;
  /** Last `detectForVideo` duration. Null until a frame is actually detected. */
  lastInferenceMs(): number | null;
}

/**
 * Main-thread Hand Landmarker. One analyze call at a time.
 * A second call returns null instead of storing the frame.
 */
export function createIndexTipVision(options: IndexTipVisionOptions = {}): IndexTipVision {
  let detector: HandDetector | null = null;
  let inflight = false;
  let generation = 0;
  let starting: Promise<void> | null = null;
  let lastInferenceMs: number | null = null;

  return {
    start(): Promise<void> {
      if (detector) {
        return Promise.resolve();
      }
      if (starting) {
        return starting;
      }
      const current = generation;
      starting = createHandDetector(options)
        .then((created) => {
          if (current !== generation) {
            created.close();
            return;
          }
          detector = created;
        })
        .finally(() => {
          if (current === generation) {
            starting = null;
          }
        });
      return starting;
    },
    stop(): Promise<void> {
      generation += 1;
      starting = null;
      detector?.close();
      detector = null;
      inflight = false;
      lastInferenceMs = null;
      return Promise.resolve();
    },
    analyze(video: HTMLVideoElement, sourceTimestampMs: number): Promise<VisionObservation | null> {
      if (!detector) {
        return Promise.reject(
          new VisionAdapterError('worker-init-failed', 'Hand tracking is not started.'),
        );
      }
      if (inflight) {
        return Promise.resolve(null);
      }
      inflight = true;
      // Yield once so a re-entrant caller observes the in-flight flag and
      // drops the extra frame instead of queueing it behind this one.
      return Promise.resolve()
        .then(() => {
          if (!detector) {
            return null;
          }
          const started = globalThis.performance?.now();
          try {
            return detector.detect(video, sourceTimestampMs);
          } finally {
            const ended = globalThis.performance?.now();
            if (typeof started === 'number' && typeof ended === 'number') {
              const elapsed = ended - started;
              if (Number.isFinite(elapsed)) {
                lastInferenceMs = elapsed;
              }
            }
          }
        })
        .finally(() => {
          inflight = false;
        });
    },
    lastInferenceMs(): number | null {
      return lastInferenceMs;
    },
  };
}
