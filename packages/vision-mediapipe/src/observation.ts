import type { NormalizedImageVec2, VisionObservation } from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';

/**
 * MediaPipe hand landmark 8, the index fingertip.
 * The chart is the one cited by ADR-003.
 */
export const INDEX_FINGER_TIP_LANDMARK = 8;

/**
 * Convert one Hand Landmarker result into a vision observation.
 * `sourceTimestampMs` is copied through. This function does not read a clock.
 * Only the first hand is read. Further hands are ignored.
 */
export function observationFromHandResult(
  result: unknown,
  sourceTimestampMs: number,
): VisionObservation {
  if (!Number.isFinite(sourceTimestampMs)) {
    throw new VisionAdapterError('malformed-result', 'The camera frame timestamp is not finite.');
  }
  const landmarks = readLandmarks(result);
  const hand: unknown = landmarks[0];
  if (!Array.isArray(hand) || hand.length === 0) {
    return absent(sourceTimestampMs);
  }
  const indexTip = finiteTip(hand[INDEX_FINGER_TIP_LANDMARK]);
  if (!indexTip) {
    return absent(sourceTimestampMs);
  }
  const score = handednessScore(result);
  return {
    sourceTimestampMs,
    handPresent: true,
    confidence: score ?? 1,
    indexTip,
  };
}

function absent(sourceTimestampMs: number): VisionObservation {
  return {
    sourceTimestampMs,
    handPresent: false,
    confidence: 0,
  };
}

function readLandmarks(result: unknown): unknown[] {
  if (typeof result !== 'object' || result === null || !('landmarks' in result)) {
    throw new VisionAdapterError('malformed-result', 'Hand Landmarker result is missing landmarks.');
  }
  const landmarks = result.landmarks;
  if (!Array.isArray(landmarks)) {
    throw new VisionAdapterError('malformed-result', 'Hand Landmarker landmarks are not a list.');
  }
  return landmarks;
}

function finiteTip(tip: unknown): NormalizedImageVec2 | null {
  if (typeof tip !== 'object' || tip === null || !('x' in tip) || !('y' in tip)) {
    return null;
  }
  const x = tip.x;
  const y = tip.y;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

function handednessScore(result: unknown): number | null {
  if (typeof result !== 'object' || result === null || !('handedness' in result) || !Array.isArray(result.handedness)) {
    return null;
  }
  const categories = result.handedness[0];
  if (!Array.isArray(categories)) {
    return null;
  }
  const category = categories[0];
  if (typeof category !== 'object' || category === null || !('score' in category)) {
    return null;
  }
  const score = category.score;
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return null;
  }
  return score;
}
