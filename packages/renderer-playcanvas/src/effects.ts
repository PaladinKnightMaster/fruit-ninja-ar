import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';
import { gameplayPerpendicular, isFiniteVec } from './gameplay-space';
import {
  forwardBias,
  sparkFallbackSlashDirection,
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
 * What a spark burst needs from its hit. `slashDirection` is the cut from the
 * `fruit-sliced` event, carried through `HitFeedbackVisual`. It may be
 * zero-length or non-finite; that falls back to a fixed axis rather than
 * producing a `NaN` offset, because offsets become entity positions.
 *
 * `HitFeedbackVisual` satisfies this structurally, so `placeSparks` passes the
 * visual it already holds. Deliberately no slash speed: intensity scaling
 * needs a recorded slash-speed distribution, and no debug session has captured
 * one, so adding it now would mean inventing the constant that sets it.
 */
export interface SparkBurstSource {
  slashDirection: NormalizedGameplayVec2;
}

/**
 * Presentation drift of one spark, in normalized gameplay units, relative to the
 * hit point. Slot selects the spread angle, so every spark of a hit travels in
 * a direction derived from that hit's cut instead of a fixed table. A
 * horizontal swipe and a vertical swipe therefore produce different spread.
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
  const emitted = rotateForwardBias(cut, spreadAngle);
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
  const distance = sparkSpeedPerMs * ageMs;
  const alongDistance = alongBlade * distance * sparkSquashAlong;
  const acrossDistance = acrossBlade * distance;

  const offset = {
    x: alongDistance * cut.x + acrossDistance * normal.x,
    y: alongDistance * cut.y + acrossDistance * normal.y,
  };
  return isFiniteVec(offset) ? offset : null;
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
 * `normalize(d + forwardBias * perpendicular(d))`, rotated by `spreadAngle`.
 *
 * The cut carries unit weight and the perpendicular is damped, so the fan is
 * centred close to the cut and leans off it rather than straddling it. That
 * skew along the motion the player made is what makes the burst read as thrown
 * from the cut rather than as a symmetric puff. `forwardBias` above 1 would
 * invert it, so it stays a fraction.
 */
function rotateForwardBias(
  cut: NormalizedGameplayVec2,
  spreadAngle: number,
): NormalizedGameplayVec2 | null {
  const normal = gameplayPerpendicular(cut);
  if (!normal) {
    return null;
  }
  const biasedX = cut.x + forwardBias * normal.x;
  const biasedY = cut.y + forwardBias * normal.y;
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