import type { FruitState } from '@camera-slice/contracts';
import { isFiniteVec } from './vec';

/**
 * Semi-implicit Euler in normalized gameplay space.
 * Velocity is accelerated for this elapsed interval, then position moves with
 * that updated velocity. `gravity` is units per millisecond squared and
 * positive toward +y. A non-positive or non-finite interval does nothing,
 * so a backward clock cannot invent motion.
 */
export function integrateFruitMotion(
  fruit: FruitState,
  elapsedMs: number,
  gravity: number,
): void {
  if (!(elapsedMs > 0) || !Number.isFinite(elapsedMs) || !Number.isFinite(gravity)) {
    return;
  }
  if (!isFiniteVec(fruit.velocity) || !isFiniteVec(fruit.position)) {
    return;
  }
  if (!Number.isFinite(fruit.rotation) || !Number.isFinite(fruit.angularVelocity)) {
    return;
  }

  fruit.velocity.y += gravity * elapsedMs;
  fruit.position.x += fruit.velocity.x * elapsedMs;
  fruit.position.y += fruit.velocity.y * elapsedMs;
  fruit.rotation += fruit.angularVelocity * elapsedMs;
}
