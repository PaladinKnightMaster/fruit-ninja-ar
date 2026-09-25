import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { hiddenTargetVisual, presentPointer, presentTarget } from './present';
import type { TargetVisual } from './present';

function fruit(overrides: Partial<FruitState> = {}): FruitState {
  return {
    id: 'fruit-1',
    type: 'target',
    lifecycle: 'active',
    position: { x: 0.4, y: 0.5 },
    velocity: { x: 0.0001, y: -0.001 },
    rotation: 0,
    angularVelocity: 0,
    colliderRadius: 0.08,
    ...overrides,
  };
}

function pointer(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 10,
    processedTimestampMs: 12,
    position: { x: 0.2, y: 0.3 },
    previousPosition: { x: 0.1, y: 0.3 },
    velocity: { x: 0.01, y: 0 },
    speed: 0.01,
    confidence: 1,
    trackingState: 'tracked',
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

function slicedEvent(fruitId = 'fruit-1'): GameEvent {
  return {
    type: 'fruit-sliced',
    payload: {
      fruitId,
      timestampMs: 20,
      hitPoint: { x: 0.4, y: 0.5 },
      slashDirection: { x: 0, y: 1 },
      slashSpeed: 0.01,
    },
  };
}

describe('presentTarget', () => {
  it('keeps an active fruit whole when no slice event arrived', () => {
    const visual = presentTarget(hiddenTargetVisual, [fruit()], []);
    expect(visual.appearance).toBe('whole');
    expect(visual.slashDirection).toBeNull();
  });

  it('shows a slice from the fruit-sliced event and keeps that direction', () => {
    const sliced = presentTarget(hiddenTargetVisual, [fruit({ lifecycle: 'sliced' })], [slicedEvent()]);
    expect(sliced.appearance).toBe('sliced');
    expect(sliced.slashDirection).toEqual({ x: 0, y: 1 });

    const held = presentTarget(sliced, [fruit({ lifecycle: 'sliced' })], []);
    expect(held.appearance).toBe('sliced');
    expect(held.slashDirection).toEqual({ x: 0, y: 1 });
  });

  it('does not slice a fruit because another id was sliced', () => {
    const visual = presentTarget(hiddenTargetVisual, [fruit()], [slicedEvent('fruit-2')]);
    expect(visual.appearance).toBe('whole');
    expect(visual.slashDirection).toBeNull();
  });

  it('shows a missed fruit whole and hides it once it is gone', () => {
    const missed = presentTarget(hiddenTargetVisual, [fruit({ lifecycle: 'missed' })], []);
    expect(missed.appearance).toBe('whole');
    expect(presentTarget(missed, [], [])).toEqual(hiddenTargetVisual);
  });

  it('drops a stored slash when the next fruit has a new id', () => {
    const sliced: TargetVisual = {
      fruitId: 'fruit-1',
      appearance: 'sliced',
      position: { x: 0.4, y: 0.5 },
      colliderRadius: 0.08,
      slashDirection: { x: 1, y: 0 },
    };
    const next = presentTarget(sliced, [fruit({ id: 'fruit-2' })], []);
    expect(next.appearance).toBe('whole');
    expect(next.slashDirection).toBeNull();
  });

  it('hides a fruit with a non-finite position', () => {
    expect(presentTarget(hiddenTargetVisual, [fruit({ position: { x: Number.NaN, y: 0.2 } })], [])).toBe(
      hiddenTargetVisual,
    );
  });

  it('presents only the first fruit in the pooled slot', () => {
    const visual = presentTarget(hiddenTargetVisual, [fruit({ id: 'first' }), fruit({ id: 'second' })], []);
    expect(visual.fruitId).toBe('first');
  });
});

describe('presentPointer', () => {
  it('shows the tracked point', () => {
    expect(presentPointer(pointer())).toEqual({
      visible: true,
      position: { x: 0.2, y: 0.3 },
    });
  });

  it('hides the marker when tracking is lost', () => {
    expect(presentPointer(pointer({ trackingState: 'lost', continuous: false, slashActive: false })).visible).toBe(
      false,
    );
    expect(presentPointer(null).visible).toBe(false);
  });

  it('shows the current point of a discontinuous sample without a stroke', () => {
    const visual = presentPointer(pointer({ continuous: false, slashActive: false, speed: 0 }));
    expect(visual).toEqual({ visible: true, position: { x: 0.2, y: 0.3 } });
  });

  it('draws a camera sample with the same marker as a mouse sample', () => {
    const mouse = presentPointer(pointer());
    const camera = presentPointer(
      pointer({ confidence: 0.42, continuous: false, slashActive: false, speed: 0 }),
    );
    expect(camera).toEqual({ visible: true, position: mouse.position });
  });

  it('hides a non-finite tracked point', () => {
    expect(presentPointer(pointer({ position: { x: Number.POSITIVE_INFINITY, y: 0.2 } })).visible).toBe(false);
  });
});
