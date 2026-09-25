import type { FruitState, PointerState } from '@camera-slice/contracts';
import { slashRejectReasons } from '@camera-slice/game-core';
import type { GameDebugCounters } from '@camera-slice/game-core';
import type { InputQualitySnapshot } from '@camera-slice/input-core';

/** Collider rings and the swept segment stay hidden until the debug control is on. */
export const debugVisualDefaultEnabled = false;

export interface DebugStroke {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DebugCollider {
  x: number;
  y: number;
  radius: number;
}

/** Presentation only. This model has no hit or slice decision. */
export interface DebugVisualModel {
  stroke: DebugStroke | null;
  colliders: readonly DebugCollider[];
}

const hiddenDebugVisual: DebugVisualModel = Object.freeze({
  stroke: null,
  colliders: Object.freeze([]),
});

export function countActiveFruit(fruits: readonly FruitState[]): number {
  let count = 0;
  for (const fruit of fruits) {
    if (fruit.lifecycle === 'active') {
      count += 1;
    }
  }
  return count;
}

/** Camera frame counters and the last Hand Landmarker duration. Null while the mouse is the pointer. */
export interface DebugVisionStats {
  framesSubmitted: number;
  framesSkipped: number;
  /** Null until `detectForVideo` has completed once. */
  inferenceMs: number | null;
}

/**
 * Text for the development overlay. An empty string means the control is off,
 * so the shell draws nothing.
 */
export function formatDebugOverlay(input: {
  visible: boolean;
  counters: GameDebugCounters;
  pointer: PointerState | null;
  activeFruitCount: number;
  vision: DebugVisionStats | null;
  /** Null when the active provider has not reported a quality snapshot. */
  quality: InputQualitySnapshot | null;
}): string {
  if (!input.visible) {
    return '';
  }
  const pointer = input.pointer;
  const rejected = slashRejectReasons.map(
    (reason) => `  ${reason}: ${input.counters.slashSegmentsRejected[reason]}`,
  );
  return [
    `slash segments considered: ${input.counters.slashSegmentsConsidered}`,
    'slash segments rejected by reason:',
    ...rejected,
    `discontinuities: ${input.counters.discontinuities}`,
    `fruits sliced: ${input.counters.fruitsSliced}`,
    `fruits missed: ${input.counters.fruitsMissed}`,
    `duplicate-hit attempts prevented: ${input.counters.duplicateHitAttemptsPrevented}`,
    `pointer x: ${formatNumber(pointer?.position.x, 3)}`,
    `pointer y: ${formatNumber(pointer?.position.y, 3)}`,
    `speed: ${formatNumber(pointer?.speed, 6)}`,
    `slash active: ${pointer ? (pointer.slashActive ? 'yes' : 'no') : '—'}`,
    `tracking state: ${pointer?.trackingState ?? '—'}`,
    `tracking transitions: ${formatCount(input.quality?.trackingTransitions)}`,
    `confidence: ${formatNumber(pointer?.confidence, 3)}`,
    `input age median: ${formatMs(input.quality?.inputAgeMedianMs)}`,
    `input age p95: ${formatMs(input.quality?.inputAgeP95Ms)}`,
    `frames submitted: ${input.vision ? String(input.vision.framesSubmitted) : '—'}`,
    `frames skipped: ${input.vision ? String(input.vision.framesSkipped) : '—'}`,
    `inference time: ${input.vision ? formatInference(input.vision.inferenceMs) : '—'}`,
    `active fruit count: ${input.activeFruitCount}`,
  ].join('\n');
}

/**
 * Swept segment and gameplay colliders in normalized gameplay space.
 * Disabled returns no geometry, including when a slash would cross a fruit.
 */
export function debugVisualModel(
  enabled: boolean,
  pointer: PointerState | null,
  fruits: readonly FruitState[],
): DebugVisualModel {
  if (!enabled) {
    return hiddenDebugVisual;
  }
  const colliders: DebugCollider[] = [];
  for (const fruit of fruits) {
    if (fruit.lifecycle === 'despawned') {
      continue;
    }
    if (!Number.isFinite(fruit.position.x) || !Number.isFinite(fruit.position.y)) {
      continue;
    }
    if (!Number.isFinite(fruit.colliderRadius) || !(fruit.colliderRadius > 0)) {
      continue;
    }
    colliders.push({
      x: fruit.position.x,
      y: fruit.position.y,
      radius: fruit.colliderRadius,
    });
  }
  return {
    stroke: strokeFor(pointer),
    colliders,
  };
}

function strokeFor(pointer: PointerState | null): DebugStroke | null {
  if (!pointer || !pointer.continuous) {
    return null;
  }
  if (
    !Number.isFinite(pointer.previousPosition.x) ||
    !Number.isFinite(pointer.previousPosition.y) ||
    !Number.isFinite(pointer.position.x) ||
    !Number.isFinite(pointer.position.y)
  ) {
    return null;
  }
  return {
    x1: pointer.previousPosition.x,
    y1: pointer.previousPosition.y,
    x2: pointer.position.x,
    y2: pointer.position.y,
  };
}

function formatNumber(value: number | undefined, digits: number): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(digits);
}

function formatInference(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(3)} ms`;
}

function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(3)} ms`;
}

function formatCount(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return String(value);
}
