/** Package identity for the game-core boundary. */
export const packageId = '@camera-slice/game-core' as const;

export { DeterministicClock } from './clock';
export { sweptSegmentCircle } from './collision';
export type { SegmentCircleResult } from './collision';
export { defaultGameConfig, defaultSimulationConfig } from './config';
export type { FruitMotionConfig, SimulationConfig } from './config';
export { integrateFruitMotion } from './kinematics';
export { SeededRandomSource } from './random';
export { slashRejectReasons } from './debug-counters';
export type { GameDebugCounters, SlashRejectCounts, SlashRejectReason } from './debug-counters';
export { createGameSimulation, spawnApexSampleCap } from './simulation';
export type { GameSimulation, SpawnApexAggregates, SpawnApexRecord, SpawnFruitSpec } from './simulation';
export { createPlayableSession } from './session';
export type { PlayableSession, PlayableSessionDeps } from './session';
