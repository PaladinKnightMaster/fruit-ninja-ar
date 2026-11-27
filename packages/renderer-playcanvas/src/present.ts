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
  fruitType: string;
  position: NormalizedGameplayVec2;
  colliderRadius: number;
  rotation: number;
  velocity: NormalizedGameplayVec2;
}

export interface FruitMotionSnapshot {
  velocity: NormalizedGameplayVec2;
  rotation: number;
  fruitType?: string;
}

/**
 * One pooled split. It exists only because a `fruit-sliced` event arrived.
 * The position is the event hit point. This visual is not a collision test.
 */
export interface HitFeedbackVisual {
  fruitId: string;
  fruitType?: string;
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
  /** Pre-slice velocity for ballistic half continuation. Presentation only. */
  initialVelocity: NormalizedGameplayVec2;
  /** Pre-slice angle in radians for half orientation. Presentation only. */
  initialRotation: number;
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
 * Last drawn motion for a sliced fruit so the halves carry its momentum.
 * Falls back to stationary upright motion when the fruit was not previously drawn.
 */
export function motionForFruit(
  fruitId: string,
  current: readonly ActiveFruitVisual[],
  previous: readonly ActiveFruitVisual[],
): FruitMotionSnapshot {
  const currentMotion = motionOf(current, fruitId);
  if (currentMotion !== null) {
    return currentMotion;
  }
  const previousMotion = motionOf(previous, fruitId);
  if (previousMotion !== null) {
    return previousMotion;
  }
  return { velocity: { x: 0, y: 0 }, rotation: 0 };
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
  motionFor?: (fruitId: string) => FruitMotionSnapshot,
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
    const motion = motionFor ? motionFor(payload.fruitId) : null;
    const initialVelocity =
      motion && isFiniteVec(motion.velocity)
        ? { x: motion.velocity.x, y: motion.velocity.y }
        : { x: 0, y: 0 };
    const initialRotation =
      motion && Number.isFinite(motion.rotation) ? motion.rotation : 0;
    seen.add(payload.fruitId);
    next.push({
      fruitId: payload.fruitId,
      ...(motion?.fruitType ? { fruitType: motion.fruitType } : {}),
      position: { x: payload.hitPoint.x, y: payload.hitPoint.y },
      slashDirection: finiteDirection(payload.slashDirection),
      // A non-finite speed becomes 0, which `sparkSpeedScale` then floors to the
      // minimum scale: a weak but visible burst rather than `NaN` coordinates.
      // A finite value is copied verbatim, including a negative one, so the
      // clamp is the single place that decides what an odd speed means.
      slashSpeed: Number.isFinite(payload.slashSpeed) ? payload.slashSpeed : 0,
      colliderRadius: radius,
      hideAtMs: nowMs + durationMs,
      initialVelocity,
      initialRotation,
    });
  }

  return next;
}

const maxVisualLeadMs = 18;
const maxVisualLeadDistance = 0.04;

/**
 * Pointer marker shared by mouse and camera samples.
 * Lost tracking hides it.
 * A discontinuous sample still shows the current point and never a connecting stroke.
 * When `nowMs` is provided on intermediate high-refresh render frames between
 * camera samples, a continuous tracked pointer smoothly leads along its
 * measured velocity (`<= 18 ms`, clamped to `0.04` gameplay units) for display
 * only without mutating `PointerState` or authoritative collision.
 */
export function presentPointer(pointer: PointerState | null, nowMs?: number): PointerVisual {
  if (!pointer || pointer.trackingState !== 'tracked' || !isFiniteVec(pointer.position)) {
    return hiddenPointerVisual;
  }
  let x = pointer.position.x;
  let y = pointer.position.y;
  if (
    nowMs !== undefined &&
    Number.isFinite(nowMs) &&
    Number.isFinite(pointer.processedTimestampMs) &&
    pointer.continuous &&
    isFiniteVec(pointer.velocity)
  ) {
    const leadMs = Math.max(0, Math.min(maxVisualLeadMs, nowMs - pointer.processedTimestampMs));
    if (leadMs > 0) {
      let dx = pointer.velocity.x * leadMs;
      let dy = pointer.velocity.y * leadMs;
      const dist = Math.hypot(dx, dy);
      if (dist > maxVisualLeadDistance) {
        const scale = maxVisualLeadDistance / dist;
        dx *= scale;
        dy *= scale;
      }
      x = Math.max(0, Math.min(1, x + dx));
      y = Math.max(0, Math.min(1, y + dy));
    }
  }
  return {
    visible: true,
    position: { x, y },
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
    fruitType: fruit.type,
    position: { x: fruit.position.x, y: fruit.position.y },
    colliderRadius: fruit.colliderRadius,
    rotation: Number.isFinite(fruit.rotation) ? fruit.rotation : 0,
    velocity: isFiniteVec(fruit.velocity)
      ? { x: fruit.velocity.x, y: fruit.velocity.y }
      : { x: 0, y: 0 },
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

function motionOf(
  visuals: readonly ActiveFruitVisual[],
  fruitId: string,
): FruitMotionSnapshot | null {
  for (const visual of visuals) {
    if (visual.fruitId === fruitId) {
      return {
        velocity: { x: visual.velocity.x, y: visual.velocity.y },
        rotation: visual.rotation,
        fruitType: visual.fruitType,
      };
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
