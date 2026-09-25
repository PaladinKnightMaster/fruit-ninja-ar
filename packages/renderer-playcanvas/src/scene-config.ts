/**
 * Presentation tunables for the playable scene.
 * Distances are normalized gameplay units unless a field says it is in world units.
 * None of these values are read by collision.
 */

/** Orthographic half-height in world units. Gameplay y spans twice this. */
export const orthoHalfHeight = 0.5;

/**
 * PlayCanvas sphere primitives are authored with this local radius.
 * Entity scale converts a gameplay radius into that size.
 */
export const primitiveSphereRadius = 0.5;

/** Gameplay-space radius of the pointer marker. This is not a collider. */
export const pointerMarkerRadius = 0.015;

/**
 * Distance from the hit point to each sliced primitive, in gameplay units.
 * It is wider than the baseline collider so the two primitives read as separated.
 */
export const sliceHalfOffset = 0.1;

/** Camera distance along +Z. The camera looks down -Z at the gameplay plane. */
export const cameraDistance = 5;

/** World Z of the target plane. */
export const targetPlaneZ = 0;

/** World Z of the pointer, in front of the target plane. */
export const pointerPlaneZ = 0.25;

/**
 * Fixed fruit entities. A default launch stays aloft for under 1.4s and the
 * playable session spawns about every 900ms, so two fruit overlap. Eight
 * slots cover that overlap. Extra active fruit are not given new entities.
 */
export const fruitPoolSize = 8;

/**
 * One feedback slot per fruit slot, so one slash across every drawn fruit
 * has a split to show. Slots are created with the scene and are not grown.
 */
export const hitFeedbackPoolSize = 8;

/**
 * How long a split stays after a `fruit-sliced` event, in milliseconds.
 * Presentation only. It is not the simulation despawn delay and it does not
 * extend or create a slice.
 */
export const hitFeedbackDurationMs = 450;

/**
 * Split size when the sliced fruit was never drawn in the active pool.
 * Gameplay units. Not a collider and not read by collision.
 */
export const hitFeedbackRadius = 0.08;

export const fruitSlotNames: readonly string[] = Array.from(
  { length: fruitPoolSize },
  (_, index) => `fruit-${index}`,
);

export const hitSlotNames: readonly (readonly [string, string])[] = Array.from(
  { length: hitFeedbackPoolSize },
  (_, index) => [`hit-${index}-a`, `hit-${index}-b`] as const,
);

export const pointerSlotName = 'pointer';

/**
 * Every entity the scene creates. Spawning, missing, or slicing does not
 * append to this list.
 */
export const pooledVisualSlots: readonly string[] = Object.freeze([
  ...fruitSlotNames,
  ...hitSlotNames.flat(),
  pointerSlotName,
]);

export const backgroundColor = { r: 0.08, g: 0.09, b: 0.11 } as const;
export const targetColor = { r: 0.86, g: 0.29, b: 0.18 } as const;
export const sliceColor = { r: 0.96, g: 0.78, b: 0.42 } as const;
export const pointerColor = { r: 0.93, g: 0.95, b: 0.98 } as const;
