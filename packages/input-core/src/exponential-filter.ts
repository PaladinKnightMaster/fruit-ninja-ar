import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';

/**
 * Exponential position filter in normalized gameplay coordinates.
 * `alpha` is the weight of the new sample (`1` publishes the raw point).
 *
 * When `minAlpha` is also configured, the filter becomes speed-adaptive
 * (1€-filter style): small displacements near rest use `minAlpha` to suppress
 * high-frequency landmark tremor, while fast displacements ramp via a smoothstep
 * curve up to `maxAlpha` (or `alpha`) across `referenceStep` for near-zero
 * phase lag during slashes.
 */
export interface ExponentialFilterConfig {
  alpha: number;
  minAlpha?: number;
  maxAlpha?: number;
  referenceStep?: number;
}

/**
 * Baseline fixed blend kept for deterministic Phase 2 fixtures and tests.
 */
export const defaultExponentialFilterConfig: ExponentialFilterConfig = {
  alpha: 0.8,
};

/**
 * Speed-adaptive camera filter configuration for live play:
 * strong tremor suppression at rest (`minAlpha: 0.34`) and minimal lag on
 * fast swipes (`maxAlpha: 0.94`, full ramp by `referenceStep: 0.032`).
 */
export const liveAdaptiveFilterConfig: ExponentialFilterConfig = {
  alpha: 0.8,
  minAlpha: 0.34,
  maxAlpha: 0.94,
  referenceStep: 0.032,
};

export interface NormalizedGameplayFilter {
  /** Drop history so the next sample cannot blend with a pre-gap point. */
  clear(): void;
  /** Start a fresh segment at this point. The point is not blended. */
  reset(position: NormalizedGameplayVec2): NormalizedGameplayVec2;
  push(position: NormalizedGameplayVec2): NormalizedGameplayVec2;
}

/**
 * Computes the effective blend weight `alpha` for a sample step displacement.
 */
export function adaptiveAlpha(stepDistance: number, config: ExponentialFilterConfig): number {
  const baseAlpha = assertAlpha(config.alpha);
  if (config.minAlpha === undefined) {
    return baseAlpha;
  }
  const minAlpha = assertAlpha(config.minAlpha);
  const maxAlpha = config.maxAlpha !== undefined ? assertAlpha(config.maxAlpha) : baseAlpha;
  const low = Math.min(minAlpha, maxAlpha);
  const high = Math.max(minAlpha, maxAlpha);
  const referenceStep =
    config.referenceStep !== undefined &&
    Number.isFinite(config.referenceStep) &&
    config.referenceStep > 0
      ? config.referenceStep
      : 0.032;
  if (!Number.isFinite(stepDistance) || stepDistance <= 0) {
    return low;
  }
  const t = Math.min(1, stepDistance / referenceStep);
  const smooth = t * t * (3 - 2 * t);
  return low + (high - low) * smooth;
}

/**
 * Exponential / speed-adaptive smoother.
 * `reset` and `clear` exist so a tracking gap cannot drag the pointer
 * from the last point before the hand left.
 */
export function createExponentialPositionFilter(
  config: ExponentialFilterConfig = defaultExponentialFilterConfig,
): NormalizedGameplayFilter {
  assertAlpha(config.alpha);
  if (config.minAlpha !== undefined) {
    assertAlpha(config.minAlpha);
  }
  if (config.maxAlpha !== undefined) {
    assertAlpha(config.maxAlpha);
  }
  let hasPoint = false;
  let x = 0;
  let y = 0;

  return {
    clear(): void {
      hasPoint = false;
    },
    reset(position: NormalizedGameplayVec2): NormalizedGameplayVec2 {
      x = position.x;
      y = position.y;
      hasPoint = true;
      return { x, y };
    },
    push(position: NormalizedGameplayVec2): NormalizedGameplayVec2 {
      if (!hasPoint) {
        x = position.x;
        y = position.y;
        hasPoint = true;
        return { x, y };
      }
      const stepDistance = Math.hypot(position.x - x, position.y - y);
      const weight = adaptiveAlpha(stepDistance, config);
      const retain = 1 - weight;
      x = weight * position.x + retain * x;
      y = weight * position.y + retain * y;
      return { x, y };
    },
  };
}

function assertAlpha(alpha: number): number {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) {
    throw new Error('Exponential filter alpha must be in the range (0, 1].');
  }
  return alpha;
}
