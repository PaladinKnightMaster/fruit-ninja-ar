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
  /** Detection confidence in [0, 1]. Zero when no hand is present. */
  confidence: number;
  /** Index fingertip in normalized image coordinates. Absent when no tip is usable. */
  indexTip?: NormalizedImageVec2;
}
