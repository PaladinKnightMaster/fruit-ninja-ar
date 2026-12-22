import type {
  FruitState,
  GameClock,
  GameConfig,
  GameEvent,
  PointerState,
  RandomSource,
} from '@camera-slice/contracts';
import { defaultGameConfig, defaultSimulationConfig } from './config';
import type { SimulationConfig } from './config';
import type { GameDebugCounters } from './debug-counters';
import { createGameSimulation } from './simulation';
import type { SpawnApexAggregates, SpawnApexRecord, SpawnFruitSpec } from './simulation';
import type { SpecialEffectState } from './special-targets';

/**
 * Round the renderer and replay fixtures drive.
 * Call `update` with the latest pointer sample, or null when no new sample arrived.
 * Draw `activeFruits`. Missed and sliced fruit are not in that set.
 * Show `score`. It changes only for `fruit-sliced` events from `update`.
 */
export interface PlayableSession {
  update(pointer: PointerState | null): readonly GameEvent[];
  /** Fruit still in the world, including sliced and missed fruit until despawn. */
  fruits(): readonly FruitState[];
  /** Spawned or active fruit. Missed and sliced fruit are omitted. */
  activeFruits(): readonly FruitState[];
  /** Sum of `pointsPerSlice` for each `fruit-sliced` event `update` has returned. */
  score(): number;
  /** Place a known target. Turn `simulation.autoSpawn` off when positions must be exact. */
  spawnFruit(spec: SpawnFruitSpec): FruitState;
  /** Launches the Final-Second Boss Pomegranate once per round. Returns null if already triggered. */
  triggerBossFinale(): FruitState | null;
  debugCounters(): GameDebugCounters;
  /**
   * The last `spawnApexSampleCap` apex rows, oldest retained first. +y is down.
   * Older rows drop. `spawnApexAggregates` keeps the round totals.
   */
  spawnApexes(): readonly SpawnApexRecord[];
  spawnApexAggregates(): SpawnApexAggregates;
  specialEffectState(): SpecialEffectState;
}

export interface PlayableSessionDeps {
  clock: GameClock;
  random: RandomSource;
  /** Defaults to `defaultGameConfig`. */
  config?: GameConfig;
  /**
   * Defaults to `defaultSimulationConfig` with `autoSpawn: true`.
   * A passed config is used as given, including `autoSpawn: false`.
   */
  simulation?: SimulationConfig;
}

/**
 * Playable round. The default config spawns fruit on `spawnIntervalMs`.
 * Passing `simulation` keeps that config, so a fixture can place known targets.
 * Score is the fold of `fruit-sliced` events. A miss does not add points.
 */
export function createPlayableSession(deps: PlayableSessionDeps): PlayableSession {
  const simulationConfig = deps.simulation ?? playableSimulationConfig();
  const simulation = createGameSimulation({
    clock: deps.clock,
    random: deps.random,
    config: deps.config ?? defaultGameConfig,
    simulation: simulationConfig,
  });
  return {
    update(pointer: PointerState | null): readonly GameEvent[] {
      return simulation.update(pointer);
    },
    fruits(): readonly FruitState[] {
      return simulation.fruits();
    },
    activeFruits(): readonly FruitState[] {
      return simulation.fruits().filter(isInActiveSet);
    },
    score(): number {
      return simulation.score();
    },
    spawnFruit(spec: SpawnFruitSpec): FruitState {
      return simulation.spawnFruit(spec);
    },
    triggerBossFinale(): FruitState | null {
      return simulation.triggerBossFinale();
    },
    debugCounters(): GameDebugCounters {
      return simulation.debugCounters();
    },
    spawnApexes(): readonly SpawnApexRecord[] {
      return simulation.spawnApexes();
    },
    spawnApexAggregates(): SpawnApexAggregates {
      return simulation.spawnApexAggregates();
    },
    specialEffectState(): SpecialEffectState {
      return simulation.specialEffectState();
    },
  };
}

/** Sliceable fruit. A missed or sliced fruit has left this set. */
function isInActiveSet(fruit: FruitState): boolean {
  return fruit.lifecycle === 'spawned' || fruit.lifecycle === 'active';
}

/** Copy so enabling auto-spawn does not change `defaultSimulationConfig`. */
function playableSimulationConfig(): SimulationConfig {
  return {
    ...defaultSimulationConfig,
    autoSpawn: true,
    maxSpawnWaveSize: 3,
    specialTargets: true,
    fruit: { ...defaultSimulationConfig.fruit },
  };
}
