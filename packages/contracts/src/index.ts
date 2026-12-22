/** Package identity for the contracts boundary. */
export const packageId = '@camera-slice/contracts' as const;

export type { NormalizedGameplayVec2, NormalizedImageVec2 } from './coordinates';
export type { TrackingState } from './tracking';
export type { SecondaryHandObservation, VisionObservation } from './vision';
export type { PointerState, PointerProvider } from './pointer';
export type { FruitLifecycle, FruitState, FruitSlicedEvent } from './fruit';
export type { GameClock } from './clock';
export type { RandomSource } from './random';
export type {
  TrackingConfig,
  PointerFilterConfig,
  SlashConfig,
  GameConfig,
} from './config';
export type { GameEvent } from './events';
