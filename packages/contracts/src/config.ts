/**
 * Tracking tunables. The pointer processor applies these; game-core does not
 * read camera frames. Durations are milliseconds.
 */
export interface TrackingConfig {
  /** Minimum confidence required to treat an observation as tracked. Range [0, 1]. */
  minConfidence: number;
  /**
   * Confidence required to acquire `tracked`. At or above `remainConfidence`,
   * so a score too weak to keep an established hand cannot start one.
   *
   * Fallback: `minConfidence` while this value is non-finite, so a partially
   * filled config keeps the previous single-threshold behaviour instead of
   * gating out all tracking.
   */
  enterConfidence: number;
  /**
   * Confidence required to stay `tracked` once acquired. At or below
   * `enterConfidence`, so one noisy frame in the band between the two floors
   * cannot drop an established hand.
   *
   * Fallback: `minConfidence` while this value is non-finite.
   *
   * Measurement bounds what this can achieve. The observed confidence
   * distribution is bimodal: absent hands report exactly `0` and present hands
   * report `0.8101` or above, with no row in between. The band between these
   * floors is therefore narrow, and no value in it separates a low-confidence
   * hand from an absent one, because an absent hand already reports `0`.
   */
  remainConfidence: number;
  /** Grace period in `temporarily-lost` before transitioning to `lost`. */
  temporaryLossMs: number;
  /** Sample gap beyond which the next segment is discontinuous. */
  maxContinuousGapMs: number;
  /**
   * When true, the input transform mirrors x so the player's right matches
   * screen right. Gameplay code consumes already-mirrored coordinates.
   */
  mirrorX: boolean;
  /**
   * Inset rectangle of the normalized camera frame that maps onto the play
   * area, in `[0, 1)` per edge. A larger bottom inset keeps the pointer off the
   * frame region where tracking loss was measured highest. Points outside are
   * clamped, never rejected.
   */
  activeRange: { top: number; right: number; bottom: number; left: number };
}

/**
 * Placeholder for measured pointer-filter settings.
 * Algorithm-specific fields are added when a filter is chosen. Phase 0 does
 * not commit filter constants here.
 */
export interface PointerFilterConfig {}

/**
 * Slash eligibility and swept-capsule thickness.
 *
 * `minSpeed` uses the same unit as `PointerState.speed`: normalized gameplay
 * units per millisecond. `pointerRadius` is in normalized gameplay units and
 * is added to the fruit collider radius for the swept test.
 */
export interface SlashConfig {
  minSpeed: number;
  pointerRadius: number;
}

/** Tunables shared by simulation and the pointer processor. */
export interface GameConfig {
  tracking: TrackingConfig;
  pointerFilter: PointerFilterConfig;
  slash: SlashConfig;
}
