import type {
  NormalizedImageVec2,
  SecondaryHandObservation,
  VisionObservation,
} from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';
import { HAND_LANDMARK_COUNT } from './observation';

export type VisionWorkerRequest =
  | {
      type: 'init';
      modelAssetPath: string;
      wasmBaseUrl: string;
      minConfidence: number;
      numHands?: 1 | 2;
    }
  | {
      type: 'frame';
      sourceTimestampMs: number;
      bitmap: ImageBitmap;
    };

export type VisionWorkerResponse =
  | { type: 'ready' }
  | { type: 'observation'; observation: VisionObservation; inferenceMs?: number }
  | { type: 'skipped' }
  | { type: 'error'; code: VisionAdapterError['code']; message: string };

export function parseVisionWorkerRequest(data: unknown): VisionWorkerRequest | null {
  if (typeof data !== 'object' || data === null || !('type' in data)) {
    return null;
  }
  if (data.type === 'init') {
    if (
      !('modelAssetPath' in data) ||
      !('wasmBaseUrl' in data) ||
      !('minConfidence' in data) ||
      typeof data.modelAssetPath !== 'string' ||
      typeof data.wasmBaseUrl !== 'string' ||
      typeof data.minConfidence !== 'number' ||
      !Number.isFinite(data.minConfidence)
    ) {
      return null;
    }
    return {
      type: 'init',
      modelAssetPath: data.modelAssetPath,
      wasmBaseUrl: data.wasmBaseUrl,
      minConfidence: data.minConfidence,
      ...('numHands' in data && (data.numHands === 1 || data.numHands === 2)
        ? { numHands: data.numHands }
        : {}),
    };
  }
  if (data.type === 'frame') {
    if (
      !('sourceTimestampMs' in data) ||
      !('bitmap' in data) ||
      typeof data.sourceTimestampMs !== 'number' ||
      !Number.isFinite(data.sourceTimestampMs) ||
      !isBitmap(data.bitmap)
    ) {
      return null;
    }
    return {
      type: 'frame',
      sourceTimestampMs: data.sourceTimestampMs,
      bitmap: data.bitmap,
    };
  }
  return null;
}

export function parseVisionWorkerResponse(data: unknown): VisionWorkerResponse | null {
  if (typeof data !== 'object' || data === null || !('type' in data)) {
    return null;
  }
  if (data.type === 'ready' || data.type === 'skipped') {
    return { type: data.type };
  }
  if (data.type === 'observation' && 'observation' in data) {
    const observation = readObservation(data.observation);
    if (!observation) {
      return null;
    }
    const response: VisionWorkerResponse = { type: 'observation', observation };
    if (
      'inferenceMs' in data &&
      typeof data.inferenceMs === 'number' &&
      Number.isFinite(data.inferenceMs)
    ) {
      return { type: 'observation', observation, inferenceMs: data.inferenceMs };
    }
    return response;
  }
  if (
    data.type === 'error' &&
    'code' in data &&
    'message' in data &&
    typeof data.message === 'string' &&
    (data.code === 'model-load-failed' ||
      data.code === 'worker-init-failed' ||
      data.code === 'malformed-result')
  ) {
    return { type: 'error', code: data.code, message: data.message };
  }
  return null;
}

function readObservation(value: unknown): VisionObservation | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  if (
    !('sourceTimestampMs' in value) ||
    !('handPresent' in value) ||
    !('confidence' in value) ||
    typeof value.sourceTimestampMs !== 'number' ||
    typeof value.handPresent !== 'boolean' ||
    typeof value.confidence !== 'number'
  ) {
    return null;
  }
  const observation: VisionObservation = {
    sourceTimestampMs: value.sourceTimestampMs,
    handPresent: value.handPresent,
    confidence: value.confidence,
  };
  if ('indexTip' in value && typeof value.indexTip === 'object' && value.indexTip !== null) {
    const tip = value.indexTip;
    if (
      'x' in tip &&
      'y' in tip &&
      typeof tip.x === 'number' &&
      typeof tip.y === 'number' &&
      Number.isFinite(tip.x) &&
      Number.isFinite(tip.y)
    ) {
      observation.indexTip = { x: tip.x, y: tip.y };
    }
  }
  if (
    'tipVisibility' in value &&
    typeof value.tipVisibility === 'number' &&
    Number.isFinite(value.tipVisibility)
  ) {
    observation.tipVisibility = value.tipVisibility;
  }
  if ('handScaleM' in value && typeof value.handScaleM === 'number' && Number.isFinite(value.handScaleM)) {
    observation.handScaleM = value.handScaleM;
  }
  if ('apparentSpan' in value && typeof value.apparentSpan === 'number' && Number.isFinite(value.apparentSpan)) {
    observation.apparentSpan = value.apparentSpan;
  }
  if ('landmarks' in value && Array.isArray(value.landmarks)) {
    const landmarks = readLandmarks(value.landmarks);
    if (landmarks) {
      observation.landmarks = landmarks;
    }
  }
  if ('secondaryHand' in value && typeof value.secondaryHand === 'object' && value.secondaryHand !== null) {
    const secondary = readSecondaryHand(value.secondaryHand);
    if (secondary) {
      observation.secondaryHand = secondary;
    }
  }
  return observation;
}

function readSecondaryHand(value: unknown): SecondaryHandObservation | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('handPresent' in value) ||
    !('confidence' in value) ||
    typeof value.handPresent !== 'boolean' ||
    typeof value.confidence !== 'number'
  ) {
    return null;
  }
  const secondary: SecondaryHandObservation = {
    handPresent: value.handPresent,
    confidence: value.confidence,
  };
  if ('indexTip' in value && typeof value.indexTip === 'object' && value.indexTip !== null) {
    const tip = value.indexTip;
    if (
      'x' in tip &&
      'y' in tip &&
      typeof tip.x === 'number' &&
      typeof tip.y === 'number' &&
      Number.isFinite(tip.x) &&
      Number.isFinite(tip.y)
    ) {
      secondary.indexTip = { x: tip.x, y: tip.y };
    }
  }
  if (
    'tipVisibility' in value &&
    typeof value.tipVisibility === 'number' &&
    Number.isFinite(value.tipVisibility)
  ) {
    secondary.tipVisibility = value.tipVisibility;
  }
  if ('handScaleM' in value && typeof value.handScaleM === 'number' && Number.isFinite(value.handScaleM)) {
    secondary.handScaleM = value.handScaleM;
  }
  if ('apparentSpan' in value && typeof value.apparentSpan === 'number' && Number.isFinite(value.apparentSpan)) {
    secondary.apparentSpan = value.apparentSpan;
  }
  if ('landmarks' in value && Array.isArray(value.landmarks)) {
    const landmarks = readLandmarks(value.landmarks);
    if (landmarks) {
      secondary.landmarks = landmarks;
    }
  }
  return secondary;
}

/**
 * Validate and copy a 21-point image-space landmark array from a worker payload.
 *
 * All-or-nothing, matching `observationFromHandResult`: if the array is not
 * exactly `HAND_LANDMARK_COUNT` points or any coordinate is non-finite, omit
 * `landmarks` rather than returning a truncated or padded hand.
 */
function readLandmarks(entries: unknown[]): NormalizedImageVec2[] | null {
  if (entries.length !== HAND_LANDMARK_COUNT) {
    return null;
  }
  const points: NormalizedImageVec2[] = [];
  for (const entry of entries) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      !('x' in entry) ||
      !('y' in entry) ||
      typeof entry.x !== 'number' ||
      typeof entry.y !== 'number' ||
      !Number.isFinite(entry.x) ||
      !Number.isFinite(entry.y)
    ) {
      return null;
    }
    points.push({ x: entry.x, y: entry.y });
  }
  return points;
}

function isBitmap(value: unknown): value is ImageBitmap {
  return typeof value === 'object' && value !== null && 'close' in value && typeof value.close === 'function';
}
