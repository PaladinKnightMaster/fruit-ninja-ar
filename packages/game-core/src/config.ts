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
  pointsPerSlice: number;
  /** Extra distance allowed beyond the swept radius so a near tangent still hits. */
  tangentTolerance: number;
  /** Segments longer than this are anomalous gaps and cannot slice. */
  maxSegmentLength: number;
  fruit: FruitMotionConfig;
}

/** Baseline slash and tracking tunables. Game-core reads `slash` only. */
export const defaultGameConfig: GameConfig = {
  tracking: {
    minConfidence: 0.5,
    temporaryLossMs: 150,
    maxContinuousGapMs: 100,
    mirrorX: true,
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
