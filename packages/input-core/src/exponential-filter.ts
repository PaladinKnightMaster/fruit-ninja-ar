import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';

/**
 * Single exponential blend in normalized gameplay coordinates.
 * `alpha` is the weight of the new sample. 1 publishes the raw point.
 * This is the only filter in the spike. A later phase can replace it.
 */
export interface ExponentialFilterConfig {
  alpha: number;
}

/**
 * First-spike blend. Most of a fast sample survives one frame, and a
 * stationary point still moves toward the measurement. Not a tuned optimum.
 */
export const defaultExponentialFilterConfig: ExponentialFilterConfig = {
  alpha: 0.8,
};

export interface NormalizedGameplayFilter {
  /** Drop history so the next sample cannot blend with a pre-gap point. */
  clear(): void;
  /** Start a fresh segment at this point. The point is not blended. */
  reset(position: NormalizedGameplayVec2): NormalizedGameplayVec2;
  push(position: NormalizedGameplayVec2): NormalizedGameplayVec2;
}

/**
 * One exponential smoother.
 * `reset` and `clear` exist so a tracking gap cannot drag the pointer
 * from the last point before the hand left.
 */
export function createExponentialPositionFilter(
  config: ExponentialFilterConfig = defaultExponentialFilterConfig,
): NormalizedGameplayFilter {
  const alpha = assertAlpha(config.alpha);
  const retain = 1 - alpha;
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
      x = alpha * position.x + retain * x;
      y = alpha * position.y + retain * y;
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
