import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { hitFeedbackDurationMs } from './scene-config';
import { sparkSpeedScale } from './effects';
import {
  colliderRadiusFor,
  motionForFruit,
  presentActiveFruits,
  presentHitFeedback,
  presentPointer,
} from './present';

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
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

function slicedEvent(fruitId = 'fruit-1', slashSpeed = 0.00173): GameEvent {
  return {
    type: 'fruit-sliced',
    payload: {
      fruitId,
      timestampMs: 20,
      hitPoint: { x: 0.4, y: 0.5 },
      slashDirection: { x: 0, y: 1 },
      slashSpeed,
    },
  };
}

describe('presentActiveFruits', () => {
  it('draws every active fruit', () => {
    const visuals = presentActiveFruits(
      [],
      [fruit({ id: 'a' }), fruit({ id: 'b', position: { x: 0.7, y: 0.4 } })],
      8,
    );
    expect(visuals.map((visual) => visual.fruitId)).toEqual(['a', 'b']);
    expect(visuals[0]?.position).toEqual({ x: 0.4, y: 0.5 });
    expect(visuals[1]?.position).toEqual({ x: 0.7, y: 0.4 });
  });

  it('removes a fruit that leaves the active set', () => {
    const previous = presentActiveFruits(
      [],
      [fruit({ id: 'fallen' }), fruit({ id: 'aloft', position: { x: 0.6, y: 0.4 } })],
      8,
    );
    const next = presentActiveFruits(previous, [fruit({ id: 'aloft', position: { x: 0.6, y: 0.4 } })], 8);
    expect(next.map((visual) => visual.fruitId)).toEqual(['aloft']);
  });

  it('does not draw a missed or sliced fruit that is still passed in', () => {
    const visuals = presentActiveFruits(
      [],
      [fruit({ id: 'missed', lifecycle: 'missed' }), fruit({ id: 'cut', lifecycle: 'sliced' }), fruit({ id: 'live' })],
      8,
    );
    expect(visuals.map((visual) => visual.fruitId)).toEqual(['live']);
  });

  it('hides a fruit with a non-finite position', () => {
    expect(
      presentActiveFruits([], [fruit({ position: { x: Number.NaN, y: 0.2 } })], 8),
    ).toEqual([]);
  });

  it('keeps a fixed pool and prefers fruit already on screen', () => {
    const previous = presentActiveFruits([], [fruit({ id: 'f-0' }), fruit({ id: 'f-1' })], 2);
    const next = presentActiveFruits(
      previous,
      [fruit({ id: 'f-1' }), fruit({ id: 'f-2' }), fruit({ id: 'f-0' })],
      2,
    );
    expect(next.map((visual) => visual.fruitId)).toEqual(['f-0', 'f-1']);
  });

  it('carries rotation and velocity from active fruit state and sanitizes non-finite motion', () => {
    const visuals = presentActiveFruits(
      [],
      [
        fruit({ id: 'spinning', rotation: 1.25, velocity: { x: 0.0004, y: -0.0012 } }),
        fruit({ id: 'broken-motion', rotation: Number.NaN, velocity: { x: Number.NaN, y: 0.1 } }),
      ],
      8,
    );
    expect(visuals[0]?.rotation).toBeCloseTo(1.25, 8);
    expect(visuals[0]?.velocity).toEqual({ x: 0.0004, y: -0.0012 });
    expect(visuals[1]?.rotation).toBe(0);
    expect(visuals[1]?.velocity).toEqual({ x: 0, y: 0 });
  });
});

describe('presentHitFeedback', () => {
  it('shows a split from a fruit-sliced event and keeps it until the duration elapses', () => {
    const shown = presentHitFeedback([], [slicedEvent()], () => 0.08, 1_000, hitFeedbackDurationMs, 4);
    expect(shown).toEqual([
      {
        fruitId: 'fruit-1',
        position: { x: 0.4, y: 0.5 },
        slashDirection: { x: 0, y: 1 },
        slashSpeed: 0.00173,
        colliderRadius: 0.08,
        hideAtMs: 1_000 + hitFeedbackDurationMs,
        initialVelocity: { x: 0, y: 0 },
        initialRotation: 0,
      },
    ]);

    const held = presentHitFeedback(
      shown,
      [],
      () => 0.08,
      1_000 + hitFeedbackDurationMs - 1,
      hitFeedbackDurationMs,
      4,
    );
    expect(held).toEqual(shown);

    const hidden = presentHitFeedback(
      held,
      [],
      () => 0.08,
      1_000 + hitFeedbackDurationMs,
      hitFeedbackDurationMs,
      4,
    );
    expect(hidden).toEqual([]);
  });

  it('uses the last drawn radius and does not treat a miss as a hit', () => {
    const previous = presentActiveFruits([], [fruit({ id: 'a', colliderRadius: 0.11 })], 8);
    const active = presentActiveFruits(previous, [], 8);
    const hits = presentHitFeedback(
      [],
      [slicedEvent('a'), { type: 'fruit-missed', fruitId: 'b' }],
      (fruitId) => colliderRadiusFor(fruitId, active, previous, 0.08),
      10,
      hitFeedbackDurationMs,
      8,
    );
    expect(hits.map((hit) => [hit.fruitId, hit.colliderRadius])).toEqual([['a', 0.11]]);
  });

  it('shows one split per sliced fruit and does not invent a second slot for the same id', () => {
    const hits = presentHitFeedback(
      [],
      [slicedEvent('a'), slicedEvent('b'), slicedEvent('a')],
      () => 0.08,
      0,
      hitFeedbackDurationMs,
      8,
    );
    expect(hits.map((hit) => hit.fruitId)).toEqual(['a', 'b']);
  });

  it('does not place a split when the hit point is non-finite', () => {
    const event = slicedEvent();
    if (event.type !== 'fruit-sliced') {
      throw new Error('expected a slice event');
    }
    event.payload.hitPoint = { x: Number.NaN, y: 0.5 };
    expect(presentHitFeedback([], [event], () => 0.08, 0, hitFeedbackDurationMs, 8)).toEqual([]);
  });

  it('stops adding splits when the feedback pool is full', () => {
    const hits = presentHitFeedback(
      [],
      [slicedEvent('a'), slicedEvent('b'), slicedEvent('c')],
      () => 0.08,
      0,
      hitFeedbackDurationMs,
      2,
    );
    expect(hits.map((hit) => hit.fruitId)).toEqual(['a', 'b']);
  });

  it('copies slashSpeed from the event so the burst can scale its intensity', () => {
    const hits = presentHitFeedback(
      [],
      [slicedEvent('a', 0.00918), slicedEvent('b', 0.001)],
      () => 0.08,
      0,
      hitFeedbackDurationMs,
      8,
    );
    expect(hits.map((hit) => [hit.fruitId, hit.slashSpeed])).toEqual([
      ['a', 0.00918],
      ['b', 0.001],
    ]);
  });

  it('replaces a non-finite slashSpeed with 0 and lets the clamp decide', () => {
    // The event value is untrusted at this boundary. Storing 0 rather than NaN
    // keeps the visual arithmetic clean; `sparkSpeedScale` then floors it, so
    // the burst is weak but never non-finite.
    for (const slashSpeed of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const hits = presentHitFeedback(
        [],
        [slicedEvent('a', slashSpeed)],
        () => 0.08,
        0,
        hitFeedbackDurationMs,
        8,
      );
      expect(hits).toHaveLength(1);
      expect(hits[0]?.slashSpeed).toBe(0);
    }
  });

  it('keeps a negative slashSpeed so the clamp sees it rather than a cleaned value', () => {
    const hits = presentHitFeedback([], [slicedEvent('a', -0.01)], () => 0.08, 0, hitFeedbackDurationMs, 8);
    // Negative is finite, so it is copied verbatim. `sparkSpeedScale` owns the
    // decision, and returns the neutral 1 rather than a floor or a NaN.
    expect(hits[0]?.slashSpeed).toBe(-0.01);
    expect(sparkSpeedScale(hits[0]?.slashSpeed ?? Number.NaN)).toBe(1);
  });

  it('carries pre-slice velocity and rotation via motionForFruit into hit feedback', () => {
    const previous = presentActiveFruits(
      [],
      [fruit({ id: 'a', rotation: 0.75, velocity: { x: 0.0003, y: -0.0008 } })],
      8,
    );
    const active = presentActiveFruits(previous, [], 8);
    const hits = presentHitFeedback(
      [],
      [slicedEvent('a')],
      (fruitId) => colliderRadiusFor(fruitId, active, previous, 0.08),
      10,
      hitFeedbackDurationMs,
      8,
      (fruitId) => motionForFruit(fruitId, active, previous),
    );
    expect(hits[0]?.initialRotation).toBeCloseTo(0.75, 8);
    expect(hits[0]?.initialVelocity).toEqual({ x: 0.0003, y: -0.0008 });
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

  it('smoothly leads a continuous tracked pointer across intermediate render frames and clamps lead distance', () => {
    const sample = pointer({
      processedTimestampMs: 100,
      position: { x: 0.3, y: 0.5 },
      velocity: { x: 0.002, y: 0 },
      continuous: true,
    });
    const atRenderFrame = presentPointer(sample, 108);
    expect(atRenderFrame.visible).toBe(true);
    expect(atRenderFrame.position?.x).toBeCloseTo(0.316, 6);
    expect(atRenderFrame.position?.y).toBeCloseTo(0.5, 6);

    // Discontinuous sample does not extrapolate even when nowMs is ahead.
    const discontinuous = presentPointer(
      pointer({ processedTimestampMs: 100, position: { x: 0.3, y: 0.5 }, velocity: { x: 0.005, y: 0 }, continuous: false }),
      112,
    );
    expect(discontinuous.position).toEqual({ x: 0.3, y: 0.5 });

    // Extreme velocity clamps lead distance to 0.04 gameplay units.
    const clamped = presentPointer(
      pointer({ processedTimestampMs: 100, position: { x: 0.3, y: 0.5 }, velocity: { x: 0.1, y: 0 }, continuous: true }),
      116,
    );
    expect(clamped.position?.x).toBeCloseTo(0.34, 6);
  });
});
