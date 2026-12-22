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

/**
 * Additional perpendicular separation speed for sliced halves, in gameplay units
 * per millisecond before `sparkSpeedScale` scaling. Presentation only.
 */
export const sliceHalfSeparationSpeedPerMs = 0.00028;

/**
 * Downward presentation gravity applied to sliced halves in gameplay units per ms².
 * Causes the split halves to arc and fall apart after a cut.
 */
export const sliceHalfGravityPerMs2 = 0.0000018;

/**
 * Counter-rotation speed of sliced halves in radians per millisecond at scale 1.0.
 */
export const sliceHalfSpinPerMs = 0.0045;

/** Camera distance along +Z. The camera looks down -Z at the gameplay plane. */
export const cameraDistance = 5;

/**
 * Maximum world-space camera parallax sway so the 3D dojo board subtly responds
 * to hand movement without disorienting ballistic aim.
 */
export const cameraParallaxMaxOffset = 0.018;

/**
 * Pure presentation helper computing bounded camera parallax `(x, y)` offset
 * from the current pointer position.
 */
export function cameraParallaxOffset(
  pointer: { position: { x: number; y: number }; trackingState: string } | null,
  aspect = 1,
): { x: number; y: number } {
  if (
    !pointer ||
    pointer.trackingState !== 'tracked' ||
    !Number.isFinite(pointer.position.x) ||
    !Number.isFinite(pointer.position.y) ||
    !Number.isFinite(aspect) ||
    !(aspect > 0)
  ) {
    return { x: 0, y: 0 };
  }
  const dx = Math.max(-0.5, Math.min(0.5, pointer.position.x - 0.5));
  const dy = Math.max(-0.5, Math.min(0.5, 0.5 - pointer.position.y));
  return {
    x: dx * aspect * cameraParallaxMaxOffset,
    y: dy * cameraParallaxMaxOffset,
  };
}

/** World Z of the target plane. */
export const targetPlaneZ = 0;

/** World Z of the wooden dojo backdrop, behind splatters and active fruit. */
export const backdropPlaneZ = -0.12;

/** World Z of a background juice splatter, behind the target and sliced halves. */
export const splatterPlaneZ = -0.05;

/** World Z of a sliced half, just in front of the whole fruit. */
export const slicePlaneZ = 0.04;

/** World Z of a spark, in front of the halves. */
export const sparkPlaneZ = 0.16;

/** World Z of the hit flash streak, behind the separating halves. */
export const flashPlaneZ = 0.02;

/** World Z of the slash trail, just behind the pointer. */
export const trailPlaneZ = 0.22;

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

export const backdropSlotName = 'dojo-backdrop';

/**
 * Slash ribbon samples. About 200ms of a fast swipe at 60fps.
 * The list is created with the scene and is not grown.
 */
export const trailPoolSize = 12;

/** One flash per split slot. A miss does not take a flash. */
export const flashPoolSize = hitFeedbackPoolSize;

/** One background juice splatter per split slot. */
export const splatterPoolSize = hitFeedbackPoolSize;

/** Sparks sharing the split slots. Six droplets per slot, still a fixed list. */
export const sparksPerHit = 6;

export const sparkPoolSize = hitFeedbackPoolSize * sparksPerHit;

/**
 * How long the hit flash stays after the split appears, in milliseconds.
 * Shorter than `hitFeedbackDurationMs`. Presentation only.
 */
export const flashDurationMs = 140;

/** How long sparks drift after the split appears, in milliseconds. */
export const sparkDurationMs = 260;

/**
 * Spark drift in gameplay units per millisecond, before intensity scaling.
 * Not a simulation velocity and not read by collision.
 */
export const sparkSpeedPerMs = 0.0004;

/**
 * A median slice. Below this a slice is weaker than typical, above stronger.
 *
 * MEASURED, on one player, one machine, one browser across two independent
 * camera captures totalling 101 real slices (40 in the first round, 61 in the
 * second): median 0.00164 across 40 slices and 0.00173 across 61 slices
 * (~5.5% spread), p95 0.00342 and 0.00343 (~0.3% spread), max 0.00576 and
 * 0.00918. `0.00173` is the second capture's median, used as a 101-sample
 * starting estimate from one player in one browser. It is NOT validated across
 * other players, devices, or lighting, and no capture can say whether the
 * result feels better. Units are normalized gameplay units per millisecond,
 * the same unit as `PointerState.speed` and `SlashConfig.minSpeed`. Source:
 * `docs/05-delivery/07-tracking-measurements.md`.
 */
export const sparkReferenceSpeed = 0.00173;

/**
 * Floor on the intensity scale, so a barely-threshold slice still reads. A
 * scale of 0 would be invisible sparks, which reads as a slice that did not
 * register when it did. `SlashConfig.minSpeed` is 0.001, which scales to 0.58
 * here, so a real threshold slice sits above this floor anyway.
 */
export const sparkMinSpeedScale = 0.5;

/**
 * Ceiling on the intensity scale. Required, not stylistic: the observed maximum
 * was 0.00918, which is 5.3x the reference. Without this clamp one unusually
 * hard swipe flings sparks across the whole play area.
 */
export const sparkMaxSpeedScale = 2.0;

/**
 * Weight of the perpendicular term in the burst centre,
 * `normalize(d + crossSpread * perpendicular(d))`. Zero would put every spark
 * exactly on the cut; higher values lean the fan further off it. Above 1 the
 * perpendicular would dominate and the burst would read as spreading across the
 * blade instead of along it, so this stays a fraction.
 *
 * The name damps the perpendicular; it does not weight the forward term, which
 * is always 1. An earlier draft called this `forwardBias`, which described the
 * opposite of what it does.
 * UNMEASURED STARTING VALUE.
 */
export const crossSpread = 0.45;

/**
 * Rotation applied to the biased direction, in radians, per spark slot. The
 * burst fans around the cut rather than lining up with it, so it reads as a
 * scatter instead of a line. UNMEASURED STARTING VALUE.
 */
export const sparkSpreadAngles: readonly number[] = [-0.95, -0.65, -0.45, -0.25, 0.05, 0.35];

/**
 * Fraction of `sparkSpeedPerMs` used along the blade. Across the blade the
 * burst keeps full length, so it stays short where the fruit was cut and long
 * across it. At 1 the cut has no visible effect on the burst.
 * UNMEASURED STARTING VALUE.
 */
export const sparkSquashAlong = 0.62;

/**
 * Cut used when a hit carries a zero-length or non-finite `slashDirection`.
 * Offsets must stay finite because they become entity positions, so the burst
 * falls back to a fixed axis rather than propagating `NaN`.
 */
export const sparkFallbackSlashDirection = { x: 1, y: 0 } as const;

/** Gameplay-space radius of one trail bead. Not a collider. */
export const trailMarkerRadius = 0.01;

/** Flash radius as a multiple of the split's drawn radius. */
export const flashRadiusScale = 1.35;

/** Background splatter radius as a multiple of the split's drawn radius. */
export const splatterRadiusScale = 2.05;

/** Gameplay-space radius of one spark. Not a collider. */
export const sparkMarkerRadius = 0.012;

export const trailSlotNames: readonly string[] = Array.from(
  { length: trailPoolSize },
  (_, index) => `trail-${index}`,
);

export const flashSlotNames: readonly string[] = Array.from(
  { length: flashPoolSize },
  (_, index) => `flash-${index}`,
);

export const splatterSlotNames: readonly string[] = Array.from(
  { length: splatterPoolSize },
  (_, index) => `splatter-${index}`,
);

export const sparkSlotNames: readonly string[] = Array.from(
  { length: sparkPoolSize },
  (_, index) => `spark-${index}`,
);

/**
 * Every entity the scene creates. Spawning, missing, or slicing does not
 * append to this list.
 */
export const pooledVisualSlots: readonly string[] = Object.freeze([
  backdropSlotName,
  ...fruitSlotNames,
  ...hitSlotNames.flat(),
  pointerSlotName,
  ...trailSlotNames,
  ...flashSlotNames,
  ...splatterSlotNames,
  ...sparkSlotNames,
]);

export const backgroundColor = { r: 0.08, g: 0.09, b: 0.11 } as const;
export const pointerColor = { r: 0.93, g: 0.95, b: 0.98 } as const;
export const comboPointerColor = { r: 1, g: 0.9, b: 0.36 } as const;
export const trailColor = { r: 0.86, g: 0.93, b: 1 } as const;
export const comboTrailColor = { r: 1, g: 0.78, b: 0.18 } as const;
export const flashColor = { r: 1, g: 0.94, b: 0.62 } as const;
export const sparkColor = { r: 1, g: 0.78, b: 0.28 } as const;

export type BladeStyleId = 'steel' | 'bamboo' | 'sakura' | 'frost' | 'dragon';

export interface BladeStyleDescriptor {
  readonly id: BladeStyleId;
  readonly label: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly unlockScore: number;
  readonly swatchHex: string;
  readonly trailColor: { readonly r: number; readonly g: number; readonly b: number };
  readonly pointerColor: { readonly r: number; readonly g: number; readonly b: number };
  readonly whooshPitchScale: number;
  readonly whooshFilterScale: number;
}

export const bladeStyleIds: readonly BladeStyleId[] = [
  'steel',
  'bamboo',
  'sakura',
  'frost',
  'dragon',
] as const;

export const bladeStyles: Readonly<Record<BladeStyleId, BladeStyleDescriptor>> = {
  steel: {
    id: 'steel',
    label: 'Wind Steel',
    shortLabel: 'Steel',
    subtitle: 'Crisp dojo katana',
    unlockScore: 0,
    swatchHex: '#dbedff',
    trailColor: { r: 0.86, g: 0.93, b: 1 },
    pointerColor: { r: 0.93, g: 0.95, b: 0.98 },
    whooshPitchScale: 1.0,
    whooshFilterScale: 1.0,
  },
  bamboo: {
    id: 'bamboo',
    label: 'Jade Bamboo',
    shortLabel: 'Bamboo',
    subtitle: 'Warm forest shinai',
    unlockScore: 0,
    swatchHex: '#52f594',
    trailColor: { r: 0.32, g: 0.96, b: 0.58 },
    pointerColor: { r: 0.68, g: 1.0, b: 0.8 },
    whooshPitchScale: 0.82,
    whooshFilterScale: 0.78,
  },
  sakura: {
    id: 'sakura',
    label: 'Sakura Blossom',
    shortLabel: 'Sakura',
    subtitle: 'Silky petal breeze · 15+ pts',
    unlockScore: 15,
    swatchHex: '#ff61ad',
    trailColor: { r: 1.0, g: 0.38, b: 0.68 },
    pointerColor: { r: 1.0, g: 0.74, b: 0.88 },
    whooshPitchScale: 1.24,
    whooshFilterScale: 1.32,
  },
  frost: {
    id: 'frost',
    label: 'Glacier Katana',
    shortLabel: 'Glacier',
    subtitle: 'Crystalline ice edge · 30+ pts',
    unlockScore: 30,
    swatchHex: '#3de0ff',
    trailColor: { r: 0.24, g: 0.88, b: 1.0 },
    pointerColor: { r: 0.76, g: 0.96, b: 1.0 },
    whooshPitchScale: 1.42,
    whooshFilterScale: 1.55,
  },
  dragon: {
    id: 'dragon',
    label: 'Solar Dragon',
    shortLabel: 'Dragon',
    subtitle: 'Roaring ember blade · 50+ pts',
    unlockScore: 50,
    swatchHex: '#ff8f1f',
    trailColor: { r: 1.0, g: 0.56, b: 0.12 },
    pointerColor: { r: 1.0, g: 0.88, b: 0.32 },
    whooshPitchScale: 0.68,
    whooshFilterScale: 1.18,
  },
};

export function isBladeStyleUnlocked(styleId: BladeStyleId, maxBestScore: number): boolean {
  const cleanBest = Number.isFinite(maxBestScore) && maxBestScore > 0 ? Math.trunc(maxBestScore) : 0;
  return cleanBest >= bladeStyles[styleId].unlockScore;
}

export interface BladePaletteState {
  bladeStyle: BladeStyleId;
  comboActive: boolean;
  trailColor: { readonly r: number; readonly g: number; readonly b: number };
  pointerColor: { readonly r: number; readonly g: number; readonly b: number };
  widthBoost: number;
}

/**
 * Pure presentation helper mapping the active combo streak (`0..N`) and chosen
 * `bladeStyle` to the blade ribbon and pointer palette. At `comboStreak >= 2`,
 * the blade shifts to fiery golden-amber and gains a subtle width boost.
 */
export function bladePaletteForStreak(
  comboStreak = 0,
  bladeStyle: BladeStyleId = 'steel',
): BladePaletteState {
  const descriptor = bladeStyles[bladeStyle];
  const safeStreak =
    Number.isFinite(comboStreak) && comboStreak >= 2 ? Math.min(6, Math.trunc(comboStreak)) : 0;
  if (safeStreak >= 2) {
    return {
      bladeStyle: descriptor.id,
      comboActive: true,
      trailColor: comboTrailColor,
      pointerColor: comboPointerColor,
      widthBoost: 1 + (safeStreak - 1) * 0.06,
    };
  }
  return {
    bladeStyle: descriptor.id,
    comboActive: false,
    trailColor: descriptor.trailColor,
    pointerColor: descriptor.pointerColor,
    widthBoost: 1,
  };
}

/** Per-fruit juice droplet colors matching apple, citrus, watermelon, mango, plum, bomb, freeze, frenzy, and boss pomegranate. */
export const fruitJuiceColors = [
  { r: 0.96, g: 0.36, b: 0.3 },
  { r: 1, g: 0.62, b: 0.14 },
  { r: 0.96, g: 0.24, b: 0.32 },
  { r: 1, g: 0.74, b: 0.12 },
  { r: 0.82, g: 0.22, b: 0.62 },
  { r: 1, g: 0.42, b: 0.12 },
  { r: 0.45, g: 0.92, b: 1 },
  { r: 1, g: 0.84, b: 0.24 },
  { r: 0.96, g: 0.14, b: 0.42 },
] as const;

/** Skin colors for the authored whole fruit and the outside of each half. */
export const fruitSkinColors = [
  { r: 0.8, g: 0.14, b: 0.16 },
  { r: 0.95, g: 0.5, b: 0.08 },
  { r: 0.18, g: 0.66, b: 0.26 },
  { r: 0.96, g: 0.58, b: 0.14 },
  { r: 0.46, g: 0.14, b: 0.54 },
  { r: 0.22, g: 0.22, b: 0.26 },
  { r: 0.42, g: 0.88, b: 1 },
  { r: 1, g: 0.76, b: 0.2 },
  { r: 0.76, g: 0.08, b: 0.26 },
] as const;

/** Interior colors for the authored cut. Not produced by mesh cutting. */
export const fruitFleshColors = [
  { r: 0.98, g: 0.9, b: 0.74 },
  { r: 0.99, g: 0.82, b: 0.42 },
  { r: 0.96, g: 0.38, b: 0.42 },
  { r: 1, g: 0.78, b: 0.22 },
  { r: 0.94, g: 0.66, b: 0.48 },
  { r: 1, g: 0.48, b: 0.16 },
  { r: 0.76, g: 0.96, b: 1 },
  { r: 1, g: 0.88, b: 0.42 },
  { r: 0.98, g: 0.22, b: 0.44 },
] as const;
