import type { NormalizedImageVec2, VisionObservation } from '@camera-slice/contracts';
import { VisionAdapterError } from './errors';

/**
 * MediaPipe hand landmark 8, the index fingertip.
 * The chart is the one cited by ADR-003.
 */
export const INDEX_FINGER_TIP_LANDMARK = 8;

/** MediaPipe hand landmark 0, the wrist. */
const WRIST_LANDMARK = 0;

/** MediaPipe hand landmark 9, the middle finger MCP joint. */
const MIDDLE_FINGER_MCP_LANDMARK = 9;

/** A full MediaPipe hand result carries 21 landmarks. */
const HAND_LANDMARK_COUNT = 21;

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
  const observation: VisionObservation = {
    sourceTimestampMs,
    handPresent: true,
    confidence: score ?? 1,
    indexTip,
  };
  const visibility = tipVisibility(hand);
  if (visibility !== undefined) {
    observation.tipVisibility = visibility;
  }
  const scale = handScaleM(result, hand.length);
  if (scale !== undefined) {
    observation.handScaleM = scale;
  }
  return observation;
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

/**
 * MediaPipe per-landmark visibility for the index tip, in [0, 1].
 * Absent when the payload does not carry it. Absent means unmeasured, not zero.
 */
function tipVisibility(hand: unknown[]): number | undefined {
  const tip = hand[INDEX_FINGER_TIP_LANDMARK];
  if (typeof tip !== 'object' || tip === null || !('visibility' in tip)) {
    return undefined;
  }
  const value = tip.visibility;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  return value;
}

/**
 * Wrist to middle-finger MCP span in metres, from `worldLandmarks`.
 * The span is a scale, not a position, so it is a stable proxy for how close
 * the hand is to the camera. Absent when it cannot be measured.
 */
function handScaleM(result: unknown, handLength: number): number | undefined {
  if (handLength < HAND_LANDMARK_COUNT) {
    return undefined;
  }
  const world = readWorldLandmarks(result);
  if (!world) {
    return undefined;
  }
  const hand = world[0];
  if (!Array.isArray(hand)) {
    return undefined;
  }
  const wrist = hand[WRIST_LANDMARK];
  const mcp = hand[MIDDLE_FINGER_MCP_LANDMARK];
  if (
    typeof wrist !== 'object' || wrist === null || !('x' in wrist) || !('y' in wrist) || !('z' in wrist) ||
    typeof mcp !== 'object' || mcp === null || !('x' in mcp) || !('y' in mcp) || !('z' in mcp)
  ) {
    return undefined;
  }
  const span = Math.hypot(
    Number(mcp.x) - Number(wrist.x),
    Number(mcp.y) - Number(wrist.y),
    Number(mcp.z) - Number(wrist.z),
  );
  return Number.isFinite(span) ? span : undefined;
}

function readWorldLandmarks(result: unknown): unknown[] | null {
  if (typeof result !== 'object' || result === null || !('worldLandmarks' in result)) {
    return null;
  }
  const world = result.worldLandmarks;
  return Array.isArray(world) ? world : null;
}
