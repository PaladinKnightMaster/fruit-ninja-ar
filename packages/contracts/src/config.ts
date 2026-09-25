/**
 * Tracking tunables. The pointer processor applies these; game-core does not
 * read camera frames. Durations are milliseconds.
 */
export interface TrackingConfig {
  /** Minimum confidence required to treat an observation as tracked. Range [0, 1]. */
  minConfidence: number;
  /** Grace period in `temporarily-lost` before transitioning to `lost`. */
  temporaryLossMs: number;
  /** Sample gap beyond which the next segment is discontinuous. */
  maxContinuousGapMs: number;
  /**
   * When true, the input transform mirrors x so the player's right matches
   * screen right. Gameplay code consumes already-mirrored coordinates.
   */
  mirrorX: boolean;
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
