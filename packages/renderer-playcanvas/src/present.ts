import type {
  FruitState,
  GameEvent,
  NormalizedGameplayVec2,
  PointerState,
} from '@camera-slice/contracts';
import { isFiniteVec } from './gameplay-space';

/**
 * One pooled fruit slot. Only fruit still in the active set are drawn.
 * A missed or sliced fruit is absent from that set, so its slot clears.
 * Pointer geometry never selects this appearance.
 */
export interface ActiveFruitVisual {
  fruitId: string;
  position: NormalizedGameplayVec2;
  colliderRadius: number;
}

/**
 * One pooled split. It exists only because a `fruit-sliced` event arrived.
 * The position is the event hit point. This visual is not a collision test.
 */
export interface HitFeedbackVisual {
  fruitId: string;
  position: NormalizedGameplayVec2;
  slashDirection: NormalizedGameplayVec2;
  /**
   * The event's slash speed in normalized gameplay units per millisecond, the
   * same unit as `PointerState.speed` and `SlashConfig.minSpeed`. It is a
   * read-only copy: `sparkSpeedScale` in `./effects` owns the mapping to burst
   * intensity and the clamp, so this is presentation data rather than a
   * re-derivation of anything gameplay already decided.
   */
  slashSpeed: number;
  colliderRadius: number;
  /** Presentation clock time when this split hides, in milliseconds. */
  hideAtMs: number;
}

export interface PointerVisual {
  visible: boolean;
  position: NormalizedGameplayVec2 | null;
}

const hiddenPointerVisual: PointerVisual = Object.freeze({
  visible: false,
  position: null,
});

/**
 * Assign active fruit to a fixed pool.
 * Fruit that leave the set, including missed fruit, lose their slot.
 * Slots already showing a fruit stay with that id so a full pool does not
 * swap them out. Fruit beyond `poolSize` are not returned.
 */
export function presentActiveFruits(
  previous: readonly ActiveFruitVisual[],
  activeFruits: readonly FruitState[],
  poolSize: number,
): ActiveFruitVisual[] {
  if (!(poolSize > 0)) {
    return [];
  }
  const drawable = drawableActive(activeFruits);
  const next: ActiveFruitVisual[] = [];
  const used = new Set<string>();

  for (const slot of previous) {
    if (next.length >= poolSize) {
      break;
    }
    const fruit = findFruit(drawable, slot.fruitId);
    if (!fruit || used.has(fruit.id)) {
      continue;
    }
    used.add(fruit.id);
    next.push(visualFrom(fruit));
  }

  for (const fruit of drawable) {
    if (next.length >= poolSize) {
      break;
    }
    if (used.has(fruit.id)) {
      continue;
    }
    used.add(fruit.id);
    next.push(visualFrom(fruit));
  }

  return next;
}

/**
 * Radius for a split. Prefers the fruit's last drawn size, then the fallback.
 * The fallback is a presentation size, not a collider.
 */
export function colliderRadiusFor(
  fruitId: string,
  current: readonly ActiveFruitVisual[],
  previous: readonly ActiveFruitVisual[],
  fallback: number,
): number {
  const currentRadius = radiusOf(current, fruitId);
  if (currentRadius !== null) {
    return currentRadius;
  }
  const previousRadius = radiusOf(previous, fruitId);
  if (previousRadius !== null) {
    return previousRadius;
  }
  return fallback;
}

/**
 * Show a split for each new `fruit-sliced` event and keep it until `hideAtMs`.
 * `fruit-missed` and any other event do not create feedback.
 * A repeated id does not take a second slot. The pointer is not an input.
 */
export function presentHitFeedback(
  previous: readonly HitFeedbackVisual[],
  events: readonly GameEvent[],
  radiusForFruit: (fruitId: string) => number,
  nowMs: number,
  durationMs: number,
  poolSize: number,
): HitFeedbackVisual[] {
  if (!(poolSize > 0) || !Number.isFinite(nowMs)) {
    return [];
  }

  const next: HitFeedbackVisual[] = [];
  const seen = new Set<string>();
  for (const slot of previous) {
    if (next.length >= poolSize) {
      break;
    }
    if (!Number.isFinite(slot.hideAtMs) || nowMs >= slot.hideAtMs || seen.has(slot.fruitId)) {
      continue;
    }
    seen.add(slot.fruitId);
    next.push(slot);
  }

  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return next;
  }

  for (const event of events) {
    if (next.length >= poolSize) {
      break;
    }
    if (event.type !== 'fruit-sliced') {
      continue;
    }
    const payload = event.payload;
    if (!isFiniteVec(payload.hitPoint) || seen.has(payload.fruitId)) {
      continue;
    }
    const radius = radiusForFruit(payload.fruitId);
    if (!Number.isFinite(radius) || radius < 0) {
      continue;
    }
    seen.add(payload.fruitId);
    next.push({
      fruitId: payload.fruitId,
      position: { x: payload.hitPoint.x, y: payload.hitPoint.y },
      slashDirection: finiteDirection(payload.slashDirection),
      // A non-finite speed becomes 0, which `sparkSpeedScale` then floors to the
      // minimum scale: a weak but visible burst rather than `NaN` coordinates.
      // A finite value is copied verbatim, including a negative one, so the
      // clamp is the single place that decides what an odd speed means.
      slashSpeed: Number.isFinite(payload.slashSpeed) ? payload.slashSpeed : 0,
      colliderRadius: radius,
      hideAtMs: nowMs + durationMs,
    });
  }

  return next;
}

/**
 * Pointer marker shared by mouse and camera samples.
 * Lost tracking hides it.
 * A discontinuous sample still shows the current point and never a connecting stroke.
 * This marker is not the camera image.
 */
export function presentPointer(pointer: PointerState | null): PointerVisual {
  if (!pointer || pointer.trackingState !== 'tracked' || !isFiniteVec(pointer.position)) {
    return hiddenPointerVisual;
  }
  return {
    visible: true,
    position: { x: pointer.position.x, y: pointer.position.y },
  };
}

function drawableActive(fruits: readonly FruitState[]): FruitState[] {
  const drawable: FruitState[] = [];
  const seen = new Set<string>();
  for (const fruit of fruits) {
    if (!isDrawableActive(fruit) || seen.has(fruit.id)) {
      continue;
    }
    seen.add(fruit.id);
    drawable.push(fruit);
  }
  return drawable;
}

function isDrawableActive(fruit: FruitState | undefined): fruit is FruitState {
  return (
    !!fruit &&
    (fruit.lifecycle === 'spawned' || fruit.lifecycle === 'active') &&
    isFiniteVec(fruit.position) &&
    Number.isFinite(fruit.colliderRadius) &&
    fruit.colliderRadius >= 0
  );
}

function findFruit(fruits: readonly FruitState[], fruitId: string): FruitState | undefined {
  for (const fruit of fruits) {
    if (fruit.id === fruitId) {
      return fruit;
    }
  }
  return undefined;
}

function visualFrom(fruit: FruitState): ActiveFruitVisual {
  return {
    fruitId: fruit.id,
    position: { x: fruit.position.x, y: fruit.position.y },
    colliderRadius: fruit.colliderRadius,
  };
}

function radiusOf(visuals: readonly ActiveFruitVisual[], fruitId: string): number | null {
  for (const visual of visuals) {
    if (visual.fruitId === fruitId) {
      return visual.colliderRadius;
    }
  }
  return null;
}

function finiteDirection(direction: NormalizedGameplayVec2): NormalizedGameplayVec2 {
  if (!isFiniteVec(direction) || !(Math.hypot(direction.x, direction.y) > 0)) {
    return { x: 1, y: 0 };
  }
  return { x: direction.x, y: direction.y };
}
