/** Package identity for the vision-mediapipe boundary. */
export const packageId = '@camera-slice/vision-mediapipe' as const;

export { VisionAdapterError, visionErrorMessage } from './errors';
export type { VisionErrorCode } from './errors';
export {
  HAND_LANDMARK_COUNT,
  INDEX_FINGER_TIP_LANDMARK,
  observationFromHandResult,
} from './observation';
export {
  HAND_LANDMARKER_MODEL_URL,
  TASKS_VISION_WASM_BASE,
  createHandDetector,
  createIndexTipVision,
} from './landmarker';
export type { HandDetector, IndexTipVision, IndexTipVisionOptions } from './landmarker';
export { createIndexTipWorkerClient } from './worker-client';
export { attachIndexTipWorker } from './worker-host';
export type { IndexTipWorkerHost, WorkerDetectorFactory } from './worker-host';
export { parseVisionWorkerRequest, parseVisionWorkerResponse } from './worker-messages';
export type { VisionWorkerRequest, VisionWorkerResponse } from './worker-messages';
