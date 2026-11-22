import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';
import { gameplayPerpendicular, isFiniteVec } from './gameplay-space';
import {
  crossSpread,
  sliceHalfGravityPerMs2,
  sliceHalfOffset,
  sliceHalfSeparationSpeedPerMs,
  sliceHalfSpinPerMs,
  sparkFallbackSlashDirection,
  sparkMaxSpeedScale,
  sparkMinSpeedScale,
  sparkReferenceSpeed,
  sparkSpeedPerMs,
  sparkSpreadAngles,
  sparkSquashAlong,
} from './scene-config';

/**
 * Age of a pooled split, in milliseconds, from the presentation clock.
 * `hideAtMs` was stamped as `born + durationMs`. This does not extend the slice.
 */
export function feedbackAgeMs(hideAtMs: number, nowMs: number, durationMs: number): number | null {
  if (!Number.isFinite(hideAtMs) || !Number.isFinite(nowMs) || !Number.isFinite(durationMs)) {
    return null;
  }
  const ageMs = durationMs - (hideAtMs - nowMs);
  if (!Number.isFinite(ageMs)) {
    return null;
  }
  return ageMs;
}

/**
 * What a spark burst needs from its hit. Both fields are copied from the
 * `fruit-sliced` event through `HitFeedbackVisual`.
 *
 * `slashDirection` is the cut. It may be zero-length or non-finite; that falls
 * back to a fixed axis rather than producing a `NaN` offset, because offsets
 * become entity positions.
 *
 * `slashSpeed` is normalized gameplay units per millisecond, the same unit as
 * `PointerState.speed`. It sets burst intensity and may be any finite value,
 * including a negative one, because the event is untrusted at this boundary.
 *
 * `HitFeedbackVisual` satisfies this structurally, so `placeSparks` passes the
 * visual it already holds.
 */
export interface SparkBurstSource {
  slashDirection: NormalizedGameplayVec2;
  slashSpeed: number;
}

/**
 * Intensity multiplier for one burst, from how hard the player actually sliced:
 * `clamp(slashSpeed / sparkReferenceSpeed, sparkMinSpeedScale, sparkMaxSpeedScale)`.
 *
 * A non-finite or negative speed returns a neutral `1` rather than the floor.
 * This is a deliberate exception to the repo's usual absent-is-null rule, and
 * the reason is that `0` would be the wrong answer twice over. A zero scale is
 * invisible sparks, which reads on screen as "the slice did not register" when
 * it did — the feedback would actively lie about a real hit. Returning `null`
 * would not help either: the caller still needs a magnitude to place a pooled
 * entity, and a null here would only defer the decision to a place that has
 * less context than this one. Neutral-and-unremarkable is the honest default
 * for a value that is missing: the burst looks exactly like an average slice,
 * which is unremarkable and claims nothing. The value never leaves the
 * renderer, is never displayed, and is never recorded, so there is no
 * null-versus-zero ambiguity downstream for anyone to be misled about.
 *
 * The clamp is a measured bound, not a safety net bolted on later. The observed
 * maximum was 0.00918, which is 5.3x the reference, so without the ceiling a
 * single unusually hard swipe would drift sparks at 5.31x and fling them out of
 * the play area.
 */
export function sparkSpeedScale(slashSpeed: number): number {
  if (!Number.isFinite(slashSpeed) || slashSpeed < 0) {
    return 1;
  }
  if (!(sparkReferenceSpeed > 0)) {
    return 1;
  }
  const raw = slashSpeed / sparkReferenceSpeed;
  if (!Number.isFinite(raw)) {
    return sparkMaxSpeedScale;
  }
  return Math.min(sparkMaxSpeedScale, Math.max(sparkMinSpeedScale, raw));
}

/**
 * Presentation drift of one spark, in normalized gameplay units, relative to the
 * hit point. Slot selects the spread angle, so every spark of a hit travels in
 * a direction derived from that hit's cut instead of a fixed table. A
 * horizontal swipe and a vertical swipe therefore produce different spread.
 *
 * Drift distance is scaled by `sparkSpeedScale`, so a hard swipe reads stronger
 * than a barely-threshold one. Only the magnitude changes; the direction,
 * squash, and spark count are untouched.
 *
 * Returns null only when the inputs cannot yield a usable offset, which happens
 * before any spark is placed.
 */
export function sparkOffset(
  source: SparkBurstSource,
  slot: number,
  ageMs: number,
): { x: number; y: number } | null {
  if (!Number.isFinite(ageMs) || ageMs < 0) {
    return null;
  }
  const spreadAngle = spreadAngleForSlot(slot);
  if (spreadAngle === null) {
    return null;
  }
  const cut = unitCut(source.slashDirection);
  const emitted = rotateCrossSpread(cut, spreadAngle);
  if (!emitted) {
    return null;
  }

  // Squash along the blade: the emitted direction is measured in the cut's own
  // basis and the along-blade component is shortened, so the burst stays near
  // the cut plane and reaches further across it. `normal` is the unit
  // perpendicular to the cut.
  const normal = gameplayPerpendicular(cut);
  if (!normal) {
    return null;
  }
  const alongBlade = emitted.x * cut.x + emitted.y * cut.y;
  const acrossBlade = emitted.x * normal.x + emitted.y * normal.y;
  // Intensity scales magnitude only. A median slice is exactly `sparkSpeedPerMs`
  // and the ceiling is `sparkMaxSpeedScale` times that, so a clamped burst
  // stays on screen for the whole spark lifetime.
  const distance = sparkSpeedPerMs * sparkSpeedScale(source.slashSpeed) * ageMs;
  const alongDistance = alongBlade * distance * sparkSquashAlong;
  const acrossDistance = acrossBlade * distance;

  const offset = {
    x: alongDistance * cut.x + acrossDistance * normal.x,
    y: alongDistance * cut.y + acrossDistance * normal.y,
  };
  return isFiniteVec(offset) ? offset : null;
}

export interface SliceHalfPoseInput {
  position: NormalizedGameplayVec2;
  slashDirection: NormalizedGameplayVec2;
  slashSpeed: number;
  initialVelocity?: NormalizedGameplayVec2;
  initialRotation?: number;
}

export interface SliceHalfPose {
  centerA: NormalizedGameplayVec2;
  centerB: NormalizedGameplayVec2;
  /** Z-axis rotation in degrees for Half A. */
  angleDegA: number;
  /** Z-axis rotation in degrees for Half B. */
  angleDegB: number;
  /** 3D tumble pitch/roll in degrees so halves tilt in 3D as they separate. */
  tiltDeg: number;
}

/**
 * Ballistic separation, falling gravity, and opposite spin for the two halves
 * of a sliced fruit over its presentation lifetime.
 */
export function sliceHalfPose(source: SliceHalfPoseInput, ageMs: number): SliceHalfPose | null {
  if (!Number.isFinite(ageMs) || ageMs < 0 || !isFiniteVec(source.position)) {
    return null;
  }
  const cut = unitCut(source.slashDirection);
  const axis = gameplayPerpendicular(cut) ?? { x: 1, y: 0 };
  const speedScale = sparkSpeedScale(source.slashSpeed);
  const separation = sliceHalfOffset + sliceHalfSeparationSpeedPerMs * speedScale * ageMs;

  const vx = source.initialVelocity && isFiniteVec(source.initialVelocity) ? source.initialVelocity.x : 0;
  const vy = source.initialVelocity && isFiniteVec(source.initialVelocity) ? source.initialVelocity.y : 0;
  const cx = source.position.x + vx * ageMs;
  const cy = source.position.y + vy * ageMs + 0.5 * sliceHalfGravityPerMs2 * ageMs * ageMs;

  const centerA = {
    x: cx + axis.x * separation,
    y: cy + axis.y * separation,
  };
  const centerB = {
    x: cx - axis.x * separation,
    y: cy - axis.y * separation,
  };
  if (!isFiniteVec(centerA) || !isFiniteVec(centerB)) {
    return null;
  }

  // `axis` is the gameplay direction Half A separates toward (+y down). In
  // world space (+y up), that vector is `(axis.x, -axis.y)`. Since the half
  // mesh has its flat cut edge on local Y (`x = 0`) and its curved dome on
  // local +X, rotating by `atan2(-axis.y, axis.x)` aligns the flat cut edge
  // directly along the slash line with Half A's dome facing +axis and Half B's
  // mirrored dome (`-scale.x`) facing -axis.
  const axisAngleRad = Math.atan2(-axis.y, axis.x);
  const initRotRad =
    source.initialRotation !== undefined && Number.isFinite(source.initialRotation)
      ? source.initialRotation
      : 0;
  const baseDeg = ((axisAngleRad + initRotRad) * 180) / Math.PI;
  const spinDeg = (sliceHalfSpinPerMs * speedScale * ageMs * 180) / Math.PI;

  return {
    centerA,
    centerB,
    angleDegA: baseDeg + spinDeg,
    angleDegB: baseDeg + 180 - spinDeg,
    tiltDeg: Math.min(14, spinDeg * 0.16),
  };
}

/**
 * Smooth size taper for a spark over `sparkDurationMs` so sparks shrink as they fly out.
 */
export function sparkScaleFactor(ageMs: number, durationMs: number): number | null {
  if (
    !Number.isFinite(ageMs) ||
    !Number.isFinite(durationMs) ||
    ageMs < 0 ||
    durationMs <= 0 ||
    ageMs > durationMs
  ) {
    return null;
  }
  const progress = ageMs / durationMs;
  return 1 - 0.65 * progress;
}

/**
 * Rapid splash expansion followed by gradual shrink for a background juice splatter
 * across `hitFeedbackDurationMs`.
 */
export function splatterScaleFactor(ageMs: number, durationMs: number): number | null {
  if (
    !Number.isFinite(ageMs) ||
    !Number.isFinite(durationMs) ||
    ageMs < 0 ||
    durationMs <= 0 ||
    ageMs > durationMs
  ) {
    return null;
  }
  const progress = ageMs / durationMs;
  if (progress <= 0.1) {
    return 0.72 + (progress / 0.1) * 0.28;
  }
  return 1 - ((progress - 0.1) / 0.9) * 0.42;
}

/**
 * Rapid outward expansion factor (`0.65 -> 1.45`) for the slice shockwave flash
 * across `flashDurationMs`.
 */
export function shockwaveScaleFactor(ageMs: number, durationMs: number): number | null {
  if (
    !Number.isFinite(ageMs) ||
    !Number.isFinite(durationMs) ||
    ageMs < 0 ||
    durationMs <= 0 ||
    ageMs > durationMs
  ) {
    return null;
  }
  const progress = ageMs / durationMs;
  const eased = 1 - Math.pow(1 - progress, 2);
  return 0.65 + eased * 0.8;
}

/** The slot's fan angle. A negative slot wraps instead of indexing out. */
function spreadAngleForSlot(slot: number): number | null {
  const count = sparkSpreadAngles.length;
  if (count === 0) {
    return null;
  }
  const index = ((Math.trunc(slot) % count) + count) % count;
  const angle = sparkSpreadAngles[index];
  if (angle === undefined || !Number.isFinite(angle)) {
    return null;
  }
  return angle;
}

/**
 * Unit cut for the burst. A zero-length or non-finite cut takes the fallback
 * axis. Always returns a usable vector: these offsets become entity positions,
 * so there is no case where the burst has no direction to travel in.
 */
function unitCut(direction: NormalizedGameplayVec2): NormalizedGameplayVec2 {
  const safe = isFiniteVec(direction) ? direction : sparkFallbackSlashDirection;
  const length = Math.hypot(safe.x, safe.y);
  if (!(length > 0)) {
    return sparkFallbackSlashDirection;
  }
  return { x: safe.x / length, y: safe.y / length };
}

/**
 * `normalize(d + crossSpread * perpendicular(d))`, rotated by `spreadAngle`.
 *
 * The cut carries unit weight and the perpendicular is damped, so the fan is
 * centred close to the cut and leans off it rather than straddling it. That
 * skew along the motion the player made is what makes the burst read as thrown
 * from the cut rather than as a symmetric puff. `crossSpread` above 1 would
 * invert it, so it stays a fraction.
 */
function rotateCrossSpread(
  cut: NormalizedGameplayVec2,
  spreadAngle: number,
): NormalizedGameplayVec2 | null {
  const normal = gameplayPerpendicular(cut);
  if (!normal) {
    return null;
  }
  const biasedX = cut.x + crossSpread * normal.x;
  const biasedY = cut.y + crossSpread * normal.y;
  const length = Math.hypot(biasedX, biasedY);
  if (!(length > 0)) {
    return null;
  }
  const cos = Math.cos(spreadAngle);
  const sin = Math.sin(spreadAngle);
  const biasX = biasedX / length;
  const biasY = biasedY / length;
  const emitted = { x: biasX * cos - biasY * sin, y: biasX * sin + biasY * cos };
  return isFiniteVec(emitted) ? emitted : null;
}