import type { FruitSlicedEvent } from './fruit';
import type { TrackingState } from './tracking';

/**
 * Typed gameplay events. There is no untyped global bus.
 * `fruit-sliced` is the only slice signal; a renderer cannot invent hits.
 */
export type GameEvent =
  | { type: 'fruit-spawned'; fruitId: string }
  | { type: 'fruit-sliced'; payload: FruitSlicedEvent }
  | { type: 'fruit-missed'; fruitId: string }
  | { type: 'tracking-state-changed'; state: TrackingState };
