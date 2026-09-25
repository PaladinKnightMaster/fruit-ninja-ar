import type { FruitState } from '@camera-slice/contracts';
import { defaultSimulationConfig } from '@camera-slice/game-core';
import type { GameSimulation, SimulationConfig } from '@camera-slice/game-core';

/**
 * Normalized gameplay y the arc should reach.
 * The baseline launch stays near the bottom edge; this apex crosses the view.
 */
export const visibleApexY = 0.28;

/** Sideways speed in normalized gameplay units per millisecond. */
export const sidewaysSpeed = 0.00018;

const entryFromLeftX = 0.34;
const entryFromRightX = 0.66;

/**
 * Spawn one target that arcs through the view.
 * Call again only after game-core has removed the previous fruit.
 */
export function createMovingTargetSpawner(
  simulation: GameSimulation,
  config: SimulationConfig = defaultSimulationConfig,
): () => FruitState {
  const launchSpeed = launchSpeedToward(visibleApexY, config.fruit.spawnY, config.gravity);
  let travelRight = true;

  return () => {
    const travel = travelRight ? 1 : -1;
    travelRight = !travelRight;
    return simulation.spawnFruit({
      type: config.fruit.type,
      position: {
        x: travel > 0 ? entryFromLeftX : entryFromRightX,
        y: config.fruit.spawnY,
      },
      velocity: {
        x: travel * sidewaysSpeed,
        y: -launchSpeed,
      },
      colliderRadius: config.fruit.colliderRadius,
    });
  };
}

/** Upward speed, in gameplay units per millisecond, that rises from `spawnY` to `apexY`. */
export function launchSpeedToward(apexY: number, spawnY: number, gravity: number): number {
  const rise = spawnY - apexY;
  if (!Number.isFinite(rise) || !Number.isFinite(gravity) || !(rise > 0) || !(gravity > 0)) {
    throw new Error('The moving target needs a finite spawn below its apex and positive gravity');
  }
  return Math.sqrt(2 * gravity * rise);
}
