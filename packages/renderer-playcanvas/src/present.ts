import type {
  FruitState,
  GameEvent,
  NormalizedGameplayVec2,
  PointerState,
} from '@camera-slice/contracts';
import { isFiniteVec } from './gameplay-space';

/**
 * One pooled target slot. `sliced` is taken from game-core lifecycle or a
 * `fruit-sliced` event. Pointer geometry never selects this appearance.
 */
export interface TargetVisual {
  fruitId: string | null;
  appearance: 'hidden' | 'whole' | 'sliced';
  position: NormalizedGameplayVec2 | null;
  colliderRadius: number;
  slashDirection: NormalizedGameplayVec2 | null;
}

export interface PointerVisual {
  visible: boolean;
  position: NormalizedGameplayVec2 | null;
}

export const hiddenTargetVisual: TargetVisual = Object.freeze({
  fruitId: null,
  appearance: 'hidden',
  position: null,
  colliderRadius: 0,
  slashDirection: null,
});

const hiddenPointerVisual: PointerVisual = Object.freeze({
  visible: false,
  position: null,
});

/**
 * Present the first fruit in the simulation snapshot.
 * The minimal scene has one pooled slot, so later fruit are not given entities.
 */
export function presentTarget(
  previous: TargetVisual,
  fruits: readonly FruitState[],
  events: readonly GameEvent[],
): TargetVisual {
  const fruit = fruits[0];
  if (!isPresentable(fruit)) {
    return hiddenTargetVisual;
  }

  const fromEvent = slashDirectionFor(events, fruit.id);
  const carried = previous.fruitId === fruit.id ? previous.slashDirection : null;
  const sliced = fruit.lifecycle === 'sliced' || fromEvent !== null;

  return {
    fruitId: fruit.id,
    appearance: sliced ? 'sliced' : 'whole',
    position: { x: fruit.position.x, y: fruit.position.y },
    colliderRadius: fruit.colliderRadius,
    slashDirection: fromEvent ?? carried,
  };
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

function isPresentable(fruit: FruitState | undefined): fruit is FruitState {
  return (
    !!fruit &&
    fruit.lifecycle !== 'despawned' &&
    isFiniteVec(fruit.position) &&
    Number.isFinite(fruit.colliderRadius) &&
    fruit.colliderRadius >= 0
  );
}

function slashDirectionFor(
  events: readonly GameEvent[],
  fruitId: string,
): NormalizedGameplayVec2 | null {
  let direction: NormalizedGameplayVec2 | null = null;
  for (const event of events) {
    if (event.type !== 'fruit-sliced' || event.payload.fruitId !== fruitId) {
      continue;
    }
    if (!isFiniteVec(event.payload.slashDirection)) {
      continue;
    }
    direction = {
      x: event.payload.slashDirection.x,
      y: event.payload.slashDirection.y,
    };
  }
  return direction;
}
