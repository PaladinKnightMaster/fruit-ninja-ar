import type {
  GameConfig,
  NormalizedGameplayVec2,
  PointerState,
  TrackingState,
} from '@camera-slice/contracts';

/** Slash and tracking tunables for tests. Pointer radius defaults to a thin segment. */
export function gameplayConfig(
  slash: { minSpeed?: number; pointerRadius?: number } = {},
): GameConfig {
  return {
    tracking: {
      minConfidence: 0.5,
      enterConfidence: 0.85,
      remainConfidence: 0.7,
      temporaryLossMs: 150,
      maxContinuousGapMs: 100,
      mirrorX: false,
      // Identity inset. game-core never reads this, and a zero keeps these
      // fixtures' raw coordinates reaching collision unrescaled.
      activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    pointerFilter: {},
    slash: {
      minSpeed: slash.minSpeed ?? 0.001,
      pointerRadius: slash.pointerRadius ?? 0,
    },
  };
}

/**
 * Motion and collision tunables with auto-spawn off and gravity off.
 * Tests opt into gravity, spawning, and tolerance explicitly.
 */
export function quietWorld(
  overrides: {
    gravity?: number;
    fixedStepMs?: number;
    maxStepsPerAdvance?: number;
    missBelowY?: number;
    despawnAfterMs?: number;
    spawnIntervalMs?: number;
    autoSpawn?: boolean;
    pointsPerSlice?: number;
    tangentTolerance?: number;
    maxSegmentLength?: number;
    colliderRadius?: number;
  } = {},
) {
  return {
    gravity: overrides.gravity ?? 0,
    fixedStepMs: overrides.fixedStepMs ?? 16,
    maxStepsPerAdvance: overrides.maxStepsPerAdvance ?? 8,
    missBelowY: overrides.missBelowY ?? 1.5,
    despawnAfterMs: overrides.despawnAfterMs ?? 10_000,
    spawnIntervalMs: overrides.spawnIntervalMs ?? 1_000,
    autoSpawn: overrides.autoSpawn ?? false,
    pointsPerSlice: overrides.pointsPerSlice ?? 1,
    tangentTolerance: overrides.tangentTolerance ?? 0,
    maxSegmentLength: overrides.maxSegmentLength ?? 2,
    fruit: {
      colliderRadius: overrides.colliderRadius ?? 0.125,
      launchSpeedMin: 0.001,
      launchSpeedMax: 0.002,
      launchVelocityXMin: -0.00025,
      launchVelocityXMax: 0.00025,
      angularVelocityMin: -0.001,
      angularVelocityMax: 0.001,
      spawnXMin: 0.25,
      spawnXMax: 0.75,
      spawnY: 1,
      type: 'target',
    },
  };
}

export function sample(
  partial: Partial<PointerState> & {
    position: NormalizedGameplayVec2;
    previousPosition: NormalizedGameplayVec2;
  },
): PointerState {
  const speed = partial.speed ?? 0.02;
  const sourceTimestampMs = partial.sourceTimestampMs ?? 0;
  return {
    sourceTimestampMs,
    processedTimestampMs: partial.processedTimestampMs ?? sourceTimestampMs,
    position: partial.position,
    previousPosition: partial.previousPosition,
    velocity: partial.velocity ?? { x: speed, y: 0 },
    speed,
    confidence: partial.confidence ?? 1,
    trackingState: partial.trackingState ?? 'tracked',
    // These fixtures have no vision source, so the hand diagnostics are
    // unmeasured. Null, never a zero, which would read as a real measurement.
    tipVisibility: partial.tipVisibility ?? null,
    handScaleM: partial.handScaleM ?? null,
    continuous: partial.continuous ?? true,
    slashActive: partial.slashActive ?? true,
  };
}

/** Horizontal slash along y = 0.5 from the left edge to the right edge. */
export function slashThrough(timestampMs = 0, trackingState: TrackingState = 'tracked'): PointerState {
  return sample({
    previousPosition: { x: 0, y: 0.5 },
    position: { x: 1, y: 0.5 },
    sourceTimestampMs: timestampMs,
    processedTimestampMs: timestampMs,
    speed: 0.02,
    velocity: { x: 0.02, y: 0 },
    trackingState,
  });
}

export function restingFruit(
  id: string,
  position: NormalizedGameplayVec2,
  colliderRadius = 0.125,
) {
  return {
    id,
    position,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    angularVelocity: 0,
    colliderRadius,
  };
}
