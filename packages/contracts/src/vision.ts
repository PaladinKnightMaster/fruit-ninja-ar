import type { NormalizedImageVec2 } from './coordinates';

/**
 * One hand observation from the vision adapter.
 *
 * `indexTip` is in normalized image coordinates. It is not a gameplay pointer.
 * `sourceTimestampMs` is the camera frame time the adapter was given. The
 * adapter must not replace it with the time the result was converted.
 */
export interface VisionObservation {
  sourceTimestampMs: number;
  handPresent: boolean;
  /**
   * Derived tracking quality in [0, 1]. This is a heuristic score, not a
   * probability, and not a detection confidence. See ADR-017.
   */
  confidence: number;
  /** Index fingertip in normalized image coordinates. Absent when no tip is usable. */
  indexTip?: NormalizedImageVec2;
  /**
   * MediaPipe per-landmark visibility for the index tip, in [0, 1].
   * Absent when the payload omits it. Absent means unmeasured, not zero.
   */
  tipVisibility?: number;
  /**
   * Wrist to middle-finger MCP span in metres, from `worldLandmarks`.
   * Absent when world landmarks are missing or the span is not finite.
   */
  handScaleM?: number;
}
