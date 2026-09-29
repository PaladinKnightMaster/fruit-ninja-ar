import type { FruitState, PointerState } from '@camera-slice/contracts';
import { slashRejectReasons } from '@camera-slice/game-core';
import type { GameDebugCounters } from '@camera-slice/game-core';
import { describe, expect, it } from 'vitest';
import {
  countActiveFruit,
  debugVisualDefaultEnabled,
  debugVisualModel,
  formatDebugOverlay,
} from './debug-overlay';

function counters(overrides: Partial<GameDebugCounters> = {}): GameDebugCounters {
  return {
    slashSegmentsConsidered: 4,
    slashSegmentsRejected: {
      'non-finite': 0,
      discontinuous: 1,
      'tracking-not-tracked': 0,
      'slash-inactive': 0,
      'below-min-speed': 2,
      'segment-too-long': 0,
    },
    discontinuities: 1,
    fruitsSpawned: 8,
    fruitsSliced: 3,
    fruitsMissed: 5,
    duplicateHitAttemptsPrevented: 6,
    ...overrides,
  };
}

function pointer(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 10,
    processedTimestampMs: 12,
    position: { x: 0.25, y: 0.5 },
    previousPosition: { x: 0.1, y: 0.5 },
    velocity: { x: 0.015, y: 0 },
    speed: 0.015,
    confidence: 0.9,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

function fruit(overrides: Partial<FruitState> = {}): FruitState {
  return {
    id: 'apple',
    type: 'target',
    lifecycle: 'active',
    position: { x: 0.5, y: 0.5 },
    velocity: { x: 0, y: 0 },
    rotation: 0,
    angularVelocity: 0,
    colliderRadius: 0.08,
    ...overrides,
  };
}

describe('debug overlay', () => {
  it('stays blank unless the control is on', () => {
    expect(debugVisualDefaultEnabled).toBe(false);
    expect(
      formatDebugOverlay({
        visible: false,
        counters: counters(),
        pointer: pointer(),
        activeFruitCount: 1,
        vision: null,
        quality: null,
      }),
    ).toBe('');
  });

  it('lists slash counters, tracking state, and empty camera rows while the mouse is the pointer', () => {
    const text = formatDebugOverlay({
      visible: true,
      counters: counters(),
      pointer: pointer({ slashActive: false, trackingState: 'temporarily-lost' }),
      activeFruitCount: 2,
      vision: null,
      quality: null,
    });

    expect(text).toContain('slash segments considered: 4');
    expect(text).toContain('slash segments rejected by reason:');
    for (const reason of slashRejectReasons) {
      expect(text).toContain(reason);
    }
    expect(text).toContain('  discontinuous: 1');
    expect(text).toContain('  below-min-speed: 2');
    expect(text).toContain('discontinuities: 1');
    expect(text).toContain('fruits sliced: 3');
    expect(text).toContain('fruits missed: 5');
    expect(text).toContain('duplicate-hit attempts prevented: 6');
    expect(text).toContain('pointer x: 0.250');
    expect(text).toContain('pointer y: 0.500');
    expect(text).toContain('speed: 0.015000');
    expect(text).toContain('slash active: no');
    expect(text).toContain('tracking state: temporarily-lost');
    expect(text).toContain('tracking transitions: —');
    expect(text).toContain('confidence: 0.900');
    expect(text).toContain('input age median: —');
    expect(text).toContain('input age p95: —');
    expect(text).toContain('frames submitted: —');
    expect(text).toContain('frames skipped: —');
    expect(text).toContain('inference time: —');
    expect(text).toContain('active fruit count: 2');
    expect(text.toLowerCase()).not.toContain('mediapipe');
  });

  it('shows confidence, submitted and skipped frames, and inference time', () => {
    const text = formatDebugOverlay({
      visible: true,
      counters: counters(),
      pointer: pointer({ confidence: 0.42, trackingState: 'tracked' }),
      activeFruitCount: 1,
      vision: { framesSubmitted: 7, framesSkipped: 2, inferenceMs: 12.3454 },
      quality: null,
    });

    expect(text).toContain('tracking state: tracked');
    expect(text).toContain('confidence: 0.420');
    expect(text).toContain('frames submitted: 7');
    expect(text).toContain('frames skipped: 2');
    expect(text).toContain('inference time: 12.345 ms');

    const waiting = formatDebugOverlay({
      visible: true,
      counters: counters(),
      pointer: pointer(),
      activeFruitCount: 1,
      vision: { framesSubmitted: 0, framesSkipped: 0, inferenceMs: null },
      quality: null,
    });
    expect(waiting).toContain('frames submitted: 0');
    expect(waiting).toContain('frames skipped: 0');
    expect(waiting).toContain('inference time: —');
    expect(waiting.toLowerCase()).not.toContain('mediapipe');
  });

  it('leaves pointer fields empty when tracking has no sample', () => {
    const text = formatDebugOverlay({
      visible: true,
      counters: counters(),
      pointer: null,
      activeFruitCount: 0,
      vision: null,
      quality: null,
    });
    expect(text).toContain('pointer x: —');
    expect(text).toContain('pointer y: —');
    expect(text).toContain('speed: —');
    expect(text).toContain('slash active: —');
    expect(text).toContain('tracking state: —');
    expect(text).toContain('tracking transitions: —');
    expect(text).toContain('confidence: —');
    expect(text).toContain('input age median: —');
    expect(text).toContain('input age p95: —');
    expect(text).toContain('inference time: —');
  });

  it('shows input-age median, p95, and the tracking transition count', () => {
    const text = formatDebugOverlay({
      visible: true,
      counters: counters(),
      pointer: pointer(),
      activeFruitCount: 1,
      vision: null,
      quality: {
        inputAgeMedianMs: 19,
        inputAgeP95Ms: 60,
        sampleCount: 20,
        trackingTransitions: 4,
      },
    });

    expect(text).toContain('input age median: 19.000 ms');
    expect(text).toContain('input age p95: 60.000 ms');
    expect(text).toContain('tracking transitions: 4');
  });

  it('counts only fruit that are active', () => {
    expect(
      countActiveFruit([
        fruit({ lifecycle: 'spawned' }),
        fruit({ lifecycle: 'active' }),
        fruit({ lifecycle: 'sliced' }),
        fruit({ lifecycle: 'missed' }),
      ]),
    ).toBe(1);
  });
});

describe('debug visual', () => {
  it('draws nothing until the control is on, including a slash through a fruit', () => {
    const hidden = debugVisualModel(debugVisualDefaultEnabled, pointer(), [fruit()]);
    expect(hidden.stroke).toBeNull();
    expect(hidden.colliders).toEqual([]);
  });

  it('shows the continuous segment and collider without deciding a hit', () => {
    const shown = debugVisualModel(true, pointer(), [fruit(), fruit({ id: 'pear', lifecycle: 'sliced' })]);
    expect(shown.stroke).toEqual({ x1: 0.1, y1: 0.5, x2: 0.25, y2: 0.5 });
    expect(shown.colliders).toEqual([
      { x: 0.5, y: 0.5, radius: 0.08 },
      { x: 0.5, y: 0.5, radius: 0.08 },
    ]);
    expect(Object.keys(shown).sort()).toEqual(['colliders', 'stroke']);
  });

  it('does not connect a discontinuous sample', () => {
    const shown = debugVisualModel(true, pointer({ continuous: false, slashActive: false }), [fruit()]);
    expect(shown.stroke).toBeNull();
    expect(shown.colliders).toHaveLength(1);
  });
});
