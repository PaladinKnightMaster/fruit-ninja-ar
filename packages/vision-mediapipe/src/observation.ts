import type {
  NormalizedImageVec2,
  SecondaryHandObservation,
  VisionObservation,
} from '@camera-slice/contracts';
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

/**
 * A full MediaPipe hand result carries 21 landmarks.
 *
 * This count and the ordering are a fixed MediaPipe convention, not a choice
 * this project made. The debug wireframe's topology depends on both, so the
 * count is pinned by a test rather than trusted.
 */
export const HAND_LANDMARK_COUNT = 21;

/**
 * Convert one Hand Landmarker result into a vision observation.
 * `sourceTimestampMs` is copied through. This function does not read a clock.
 * When `maxHands` is `1` (the MVP default), only the first hand is read.
 * When `maxHands` is `2` (ADR-020 Dual-Blade Beta mode), a valid second hand
 * in `landmarks[1]` is populated on `observation.secondaryHand`.
 */
export function observationFromHandResult(
  result: unknown,
  sourceTimestampMs: number,
  maxHands: 1 | 2 = 1,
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
  const score = handednessScore(result, 0);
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
  const scale = handScaleM(result, 0);
  if (scale !== undefined) {
    observation.handScaleM = scale;
  }
  const span2d = apparentHandSpan(hand);
  if (span2d !== undefined) {
    observation.apparentSpan = span2d;
  }
  // Debug-only passthrough for the ADR-018 wireframe. Carried in image space,
  // so nothing here mirrors or insets it. Absent rather than partial, because a
  // short or non-finite array would draw a pose the tracker never reported.
  const all = imageLandmarks(hand);
  if (all) {
    observation.landmarks = all;
  }
  if (maxHands === 2) {
    const secondHandRaw: unknown = landmarks[1];
    if (Array.isArray(secondHandRaw) && secondHandRaw.length > 0) {
      const secondTip = finiteTip(secondHandRaw[INDEX_FINGER_TIP_LANDMARK]);
      if (secondTip) {
        const secondScore = handednessScore(result, 1);
        const secondary: SecondaryHandObservation = {
          handPresent: true,
          confidence: secondScore ?? 1,
          indexTip: secondTip,
        };
        const secondVisibility = tipVisibility(secondHandRaw);
        if (secondVisibility !== undefined) {
          secondary.tipVisibility = secondVisibility;
        }
        const secondScale = handScaleM(result, 1);
        if (secondScale !== undefined) {
          secondary.handScaleM = secondScale;
        }
        const secondSpan2d = apparentHandSpan(secondHandRaw);
        if (secondSpan2d !== undefined) {
          secondary.apparentSpan = secondSpan2d;
        }
        const secondAll = imageLandmarks(secondHandRaw);
        if (secondAll) {
          secondary.landmarks = secondAll;
        }
        observation.secondaryHand = secondary;
      }
    }
  }
  return observation;
}

/**
 * The hand's full landmark list in image coordinates, or null when it is not
 * completely measurable.
 *
 * All-or-nothing on purpose. A short array or one non-finite coordinate would
 * otherwise reach the preview as a hand with a hole in it, which is a pose the
 * model never reported. Absent means the caller draws nothing and says so.
 */
function imageLandmarks(hand: unknown[]): NormalizedImageVec2[] | null {
  if (hand.length < HAND_LANDMARK_COUNT) {
    return null;
  }
  const points: NormalizedImageVec2[] = [];
  for (const entry of hand.slice(0, HAND_LANDMARK_COUNT)) {
    const point = finiteTip(entry);
    if (!point) {
      return null;
    }
    points.push(point);
  }
  return points;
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

function handednessScore(result: unknown, handIndex = 0): number | null {
  if (typeof result !== 'object' || result === null || !('handedness' in result) || !Array.isArray(result.handedness)) {
    return null;
  }
  const categories = result.handedness[handIndex];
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
 * 2D normalized image-space span from wrist (`0`) to middle-finger MCP (`9`).
 * Reflects apparent hand size on the webcam sensor for distance auto-zoom (ADR-019).
 */
function apparentHandSpan(hand: unknown[]): number | undefined {
  if (hand.length <= MIDDLE_FINGER_MCP_LANDMARK) {
    return undefined;
  }
  const wrist = finiteTip(hand[WRIST_LANDMARK]);
  const mcp = finiteTip(hand[MIDDLE_FINGER_MCP_LANDMARK]);
  if (!wrist || !mcp) {
    return undefined;
  }
  const span = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y);
  return Number.isFinite(span) && span > 0 ? span : undefined;
}

/**
 * Wrist to middle-finger MCP span in metres, from `worldLandmarks`.
 * The span is a scale, not a position, so it is a stable proxy for how close
 * the hand is to the camera. Absent when it cannot be measured.
 */
function handScaleM(result: unknown, handIndex = 0): number | undefined {
  const world = readWorldLandmarks(result);
  if (!world) {
    return undefined;
  }
  const hand = world[handIndex];
  if (!Array.isArray(hand) || hand.length < HAND_LANDMARK_COUNT) {
    return undefined;
  }
  const wrist = hand[WRIST_LANDMARK];
  const mcp = hand[MIDDLE_FINGER_MCP_LANDMARK];
  if (!isFinitePoint(wrist) || !isFinitePoint(mcp)) {
    return undefined;
  }
  const span = Math.hypot(
    mcp.x - wrist.x,
    mcp.y - wrist.y,
    mcp.z - wrist.z,
  );
  return Number.isFinite(span) ? span : undefined;
}

/**
 * A world landmark with finite `x`, `y`, and `z`.
 * Deliberately not `Number(...)`: `Number(null)` is 0 and `Number("0.09")` is
 * 0.09, so a coercive reader would report a measured scale for a malformed
 * payload instead of reporting it unmeasured.
 */
function isFinitePoint(
  point: unknown,
): point is { x: number; y: number; z: number } {
  if (
    typeof point !== 'object' || point === null ||
    !('x' in point) || !('y' in point) || !('z' in point)
  ) {
    return false;
  }
  const { x, y, z } = point as { x: unknown; y: unknown; z: unknown };
  return (
    typeof x === 'number' && typeof y === 'number' && typeof z === 'number' &&
    Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
  );
}

function readWorldLandmarks(result: unknown): unknown[] | null {
  if (typeof result !== 'object' || result === null || !('worldLandmarks' in result)) {
    return null;
  }
  const world = result.worldLandmarks;
  return Array.isArray(world) ? world : null;
}
