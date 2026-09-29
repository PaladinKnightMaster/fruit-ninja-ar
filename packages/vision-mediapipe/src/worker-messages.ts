import type { VisionObservation } from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';

export type VisionWorkerRequest =
  | {
      type: 'init';
      modelAssetPath: string;
      wasmBaseUrl: string;
      minConfidence: number;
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
  return observation;
}

function isBitmap(value: unknown): value is ImageBitmap {
  return typeof value === 'object' && value !== null && 'close' in value && typeof value.close === 'function';
}
