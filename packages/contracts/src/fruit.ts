import type { NormalizedGameplayVec2 } from './coordinates';

/**
 * Fruit lifecycle. A fruit accepts collision only while `active`.
 * The `active` → `sliced` transition happens at most once.
 */
export type FruitLifecycle =
  | 'spawned'
  | 'active'
  | 'sliced'
  | 'missed'
  | 'despawned';

/**
 * Authoritative fruit snapshot in normalized gameplay space.
 *
 * `position` and `velocity` use `NormalizedGameplayVec2`. Linear `velocity`
 * is normalized gameplay units per millisecond, from elapsed timestamps.
 * `rotation` is radians. `angularVelocity` is radians per millisecond on
 * that same elapsed-time basis. `colliderRadius` is in normalized gameplay
 * units, not render-mesh size.
 */
export interface FruitState {
  id: string;
  type: string;
  lifecycle: FruitLifecycle;

  position: NormalizedGameplayVec2;
  velocity: NormalizedGameplayVec2;
  rotation: number;
  angularVelocity: number;

  colliderRadius: number;
}

/**
 * One accepted slice. Subscribers render and score from this payload.
 * They do not run collision again. A fruit emits this at most once.
 */
export interface FruitSlicedEvent {
  fruitId: string;
  timestampMs: number;
  hitPoint: NormalizedGameplayVec2;
  slashDirection: NormalizedGameplayVec2;
  slashSpeed: number;
}
