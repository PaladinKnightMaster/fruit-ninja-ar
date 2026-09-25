import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';

/** True when both components are finite normalized-gameplay numbers. */
export function isFiniteVec(value: NormalizedGameplayVec2): boolean {
  return Number.isFinite(value.x) && Number.isFinite(value.y);
}

export function copyVec(value: NormalizedGameplayVec2): NormalizedGameplayVec2 {
  return { x: value.x, y: value.y };
}
