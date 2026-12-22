import type { NormalizedImageVec2 } from './coordinates';

/**
 * Optional second-hand observation when Dual-Blade Beta mode (`numHands: 2`,
 * ADR-020) is active and a second hand is detected in the same frame.
 */
export interface SecondaryHandObservation {
  handPresent: boolean;
  confidence: number;
  indexTip?: NormalizedImageVec2;
  tipVisibility?: number;
  handScaleM?: number;
  apparentSpan?: number;
  landmarks?: readonly NormalizedImageVec2[];
}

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
  /**
   * 2D normalized image-space span from wrist (`0`) to middle-finger MCP (`9`).
   * Inversely proportional to camera distance (ADR-019): larger when close to
   * the webcam (`~0.22`) and smaller when seated/standing further back (`~0.07`).
   */
  apparentSpan?: number;
  /**
   * The hand's landmarks in normalized IMAGE coordinates: already mirrored by
   * the camera, and NOT subject to the active-range inset. Applying either
   * would misplace every landmark.
   *
   * Authorised by ADR-018 for the debug preview wireframe and nothing else.
   * This is not part of the pointer contract, `input-core` must not read it,
   * and it must never reach game-core or the renderer.
   *
   * Absent means not measured. A caller must draw nothing rather than
   * interpolate, pad, or draw a partial hand: a fabricated pose is a
   * measurement the system does not have.
   */
  landmarks?: readonly NormalizedImageVec2[];
  /**
   * Second hand detected in the same frame when Dual-Blade Beta mode (`numHands: 2`,
   * ADR-020) is enabled. Absent in default single-hand mode or when only 0/1 hand is present.
   */
  secondaryHand?: SecondaryHandObservation;
}
