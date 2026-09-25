/**
 * Presentation tunables for the Phase 0 mouse scene.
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
 * Distance from the fruit center to each sliced primitive, in gameplay units.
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
 * Fixed presentation slots. The scene creates one entity for each name and
 * does not grow the set when fruit spawn or slice.
 */
export const pooledVisualSlots = ['target', 'slice-half-a', 'slice-half-b', 'pointer'] as const;

export const backgroundColor = { r: 0.08, g: 0.09, b: 0.11 } as const;
export const targetColor = { r: 0.86, g: 0.29, b: 0.18 } as const;
export const sliceColor = { r: 0.96, g: 0.78, b: 0.42 } as const;
export const pointerColor = { r: 0.93, g: 0.95, b: 0.98 } as const;
