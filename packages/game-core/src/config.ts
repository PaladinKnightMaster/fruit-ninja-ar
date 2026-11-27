import type { GameConfig } from '@camera-slice/contracts';

/**
 * Launch and collider tunables in normalized gameplay units.
 * Speeds are units per millisecond. Angular speed is radians per millisecond.
 */
export interface FruitMotionConfig {
  colliderRadius: number;
  /** Upward launch speed. Positive values move toward -y. */
  launchSpeedMin: number;
  launchSpeedMax: number;
  launchVelocityXMin: number;
  launchVelocityXMax: number;
  angularVelocityMin: number;
  angularVelocityMax: number;
  spawnXMin: number;
  spawnXMax: number;
  spawnY: number;
  type: string;
}

/**
 * Simulation tunables. Slash speed and pointer thickness stay on `SlashConfig`.
 * Durations are milliseconds. Distances are normalized gameplay units.
 */
export interface SimulationConfig {
  /** Units per millisecond squared. Positive gravity accelerates toward +y (down). */
  gravity: number;
  fixedStepMs: number;
  maxStepsPerAdvance: number;
  /** Active fruit with `position.y` greater than this become missed. */
  missBelowY: number;
  /** How long a sliced or missed fruit stays before it is removed. */
  despawnAfterMs: number;
  spawnIntervalMs: number;
  autoSpawn: boolean;
  /** Maximum fruits tossed in one auto-spawn wave. Defaults to 1 when omitted. */
  maxSpawnWaveSize?: number;
  /**
   * Enables special arcade targets (`bomb` hazard, `freeze` slow-mo fruit,
   * and `frenzy` burst fruit) in auto-spawned waves. Defaults to false.
   */
  specialTargets?: boolean;
  pointsPerSlice: number;
  /** Extra distance allowed beyond the swept radius so a near tangent still hits. */
  tangentTolerance: number;
  /** Segments longer than this are anomalous gaps and cannot slice. */
  maxSegmentLength: number;
  fruit: FruitMotionConfig;
}

/**
 * Confidence floor for acquiring `tracked`, from the measured distribution in
 * `docs/05-delivery/07-tracking-measurements.md`. While tracked, confidence is
 * `0.8101` at p1, so `0.85` sits just above the floor of the present-hand
 * distribution.
 */
const DEFAULT_ENTER_CONFIDENCE = 0.85;

/**
 * Confidence floor for staying `tracked`. Below the present-hand p1 of `0.8101`
 * and above the `0` that an absent hand reports.
 *
 * These two floors are the widest defensible band the measurement supports, and
 * the band is thin: no observed row has a confidence between `0` and `0.8101`.
 * Hysteresis removes the possibility that one noisy frame drops an established
 * hand. The measurement does not support a claim that it removes many tracking
 * transitions — the failures are absent observations that already report `0`.
 */
const DEFAULT_REMAIN_CONFIDENCE = 0.7;

/**
 * Inset of the camera frame that maps onto the play area, from
 * `docs/05-delivery/07-tracking-measurements.md`.
 *
 * The bottom inset is the load-bearing one. Tracking loss below `y = 1.0` is
 * 72.5% of rows, against 8.0-14.5% in the bands above it, and doubling the
 * capture resolution moved that number the wrong way, so the region reads as
 * outside the model's usable field rather than under-sampled.
 *
 * `0.26` is measured, not estimated. A post-inset capture mapped gameplay y
 * back to the frame and found loss is 0.0% across frame y 0.06-0.60, 7.0% out
 * to y 0.744, then 79.0% immediately above that. The usable frame region is
 * therefore y 0.06-0.744, and with `top: 0.06` the playable span is about
 * `0.68`. An earlier `0.22` put the play-area bottom at frame y 0.78, just past
 * the edge, which moved the dead zone inside the play area rather than away
 * from it: the y 0.95-1.00 band lost 79% of its rows.
 *
 * Sizing from an average over a wide band is what produced that error. Loss is
 * not uniform inside a band, so a band average hid the region that mattered.
 * Re-measure after any change here, and sample in narrower bins.
 *
 * The top inset stays small because that band regressed to 8.0% when the
 * resolution doubled. The lateral insets are a symmetry default, not a
 * measured one: no lateral measurement implicates those edges, and inventing a
 * justification for them would be a claim no capture supports.
 */
const DEFAULT_ACTIVE_RANGE = {
  top: 0.06,
  right: 0.08,
  bottom: 0.26,
  left: 0.08,
} as const;

/** Baseline slash and tracking tunables. Game-core reads `slash` only. */
export const defaultGameConfig: GameConfig = {
  tracking: {
    minConfidence: 0.5,
    enterConfidence: DEFAULT_ENTER_CONFIDENCE,
    remainConfidence: DEFAULT_REMAIN_CONFIDENCE,
    temporaryLossMs: 150,
    maxContinuousGapMs: 100,
    mirrorX: true,
    activeRange: DEFAULT_ACTIVE_RANGE,
  },
  pointerFilter: {},
  slash: {
    minSpeed: 0.001,
    pointerRadius: 0.01,
  },
};

/** Baseline kinematics. Auto-spawn stays off until a caller enables it. */
export const defaultSimulationConfig: SimulationConfig = {
  gravity: 0.0000025,
  fixedStepMs: 16,
  maxStepsPerAdvance: 5,
  missBelowY: 1.25,
  despawnAfterMs: 800,
  spawnIntervalMs: 900,
  autoSpawn: false,
  pointsPerSlice: 1,
  tangentTolerance: 0.0001,
  maxSegmentLength: 2,
  fruit: {
    colliderRadius: 0.08,
    // 16 ms semi-implicit Euler from y = 1.05. The slow toss peaks near y = 0.40
    // and the fast toss near y = 0.25. Upward velocity is the negation of these speeds.
    launchSpeedMin: 0.001823,
    launchSpeedMax: 0.00202,
    launchVelocityXMin: -0.0003,
    launchVelocityXMax: 0.0003,
    angularVelocityMin: -0.004,
    angularVelocityMax: 0.004,
    spawnXMin: 0.2,
    spawnXMax: 0.8,
    spawnY: 1.05,
    type: 'target',
  },
};
