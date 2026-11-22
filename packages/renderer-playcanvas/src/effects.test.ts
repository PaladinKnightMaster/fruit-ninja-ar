import { describe, expect, it } from 'vitest';
import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';
import {
  feedbackAgeMs,
  shockwaveScaleFactor,
  sliceHalfPose,
  sparkOffset,
  sparkScaleFactor,
  sparkSpeedScale,
  splatterScaleFactor,
} from './effects';
import type { SparkBurstSource } from './effects';
import {
  crossSpread,
  hitFeedbackDurationMs,
  sliceHalfOffset,
  sparksPerHit,
  sparkDurationMs,
  sparkMaxSpeedScale,
  sparkMinSpeedScale,
  sparkReferenceSpeed,
  sparkSpeedPerMs,
  sparkSpreadAngles,
  sparkSquashAlong,
} from './scene-config';

const ageMs = 100;

/**
 * Hardest speed in the 101 recorded slices. 5.3x the reference, so it is the
 * case the ceiling exists for.
 */
const observedMaxSlashSpeed = 0.00918;

/** A cut at the measured median speed, so intensity scaling is neutral at 1.0. */
function cut(x: number, y: number, slashSpeed = sparkReferenceSpeed): SparkBurstSource {
  return { slashDirection: { x, y }, slashSpeed };
}

function driftOf(source: SparkBurstSource, slot: number, age: number): number {
  const offset = sparkOffset(source, slot, age);
  expect(offset).not.toBeNull();
  if (!offset) {
    return 0;
  }
  return Math.hypot(offset.x, offset.y);
}

function meanOffset(source: SparkBurstSource, slots: number, age: number): NormalizedGameplayVec2 {
  let x = 0;
  let y = 0;
  let counted = 0;
  for (let slot = 0; slot < slots; slot += 1) {
    const offset = sparkOffset(source, slot, age);
    expect(offset).not.toBeNull();
    if (!offset) {
      continue;
    }
    x += offset.x;
    y += offset.y;
    counted += 1;
  }
  expect(counted).toBe(slots);
  return { x: x / counted, y: y / counted };
}

describe('hit flash timing', () => {
  it('ages a split from the presentation clock', () => {
    expect(feedbackAgeMs(1_140, 1_000, 450)).toBe(310);
    expect(feedbackAgeMs(Number.NaN, 1_000, 450)).toBeNull();
  });
});

describe('sparks', () => {
  it('derives the burst from the cut, so a horizontal and a vertical swipe differ', () => {
    const horizontal = sparkOffset(cut(1, 0), 0, ageMs);
    const vertical = sparkOffset(cut(0, 1), 0, ageMs);
    expect(horizontal).not.toBeNull();
    expect(vertical).not.toBeNull();
    expect(horizontal).not.toEqual(vertical);
    expect(horizontal).not.toEqual({ x: horizontal?.y, y: horizontal?.x });
  });

  it('biases the mean offset toward the direction the player moved', () => {
    const alongX = meanOffset(cut(1, 0), sparksPerHit, ageMs);
    expect(alongX.x).toBeGreaterThan(alongX.y);

    const alongY = meanOffset(cut(0, 1), sparksPerHit, ageMs);
    expect(alongY.y).toBeGreaterThan(alongY.x);
  });

  it('rotates the burst configuration with the cut', () => {
    const radians = (37 * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);

    for (let slot = 0; slot < sparksPerHit; slot += 1) {
      const base = sparkOffset(cut(1, 0), slot, ageMs);
      const rotated = sparkOffset(cut(cos, sin), slot, ageMs);
      expect(base).not.toBeNull();
      expect(rotated).not.toBeNull();
      if (!base || !rotated) {
        continue;
      }
      // Every emitted direction is fixed relative to the cut, so rotating the
      // cut rotates the whole burst rigidly.
      expect(rotated.x).toBeCloseTo(base.x * cos - base.y * sin, 12);
      expect(rotated.y).toBeCloseTo(base.x * sin + base.y * cos, 12);
    }
  });

  it('squashes the burst along the blade and leaves it long across', () => {
    const distance = sparkSpeedPerMs * ageMs;
    let reachedAcrossSquash = false;

    for (let slot = 0; slot < sparksPerHit; slot += 1) {
      // Cut along +x, so the blade is the x axis and y is across it.
      const offset = sparkOffset(cut(1, 0), slot, ageMs);
      expect(offset).not.toBeNull();
      if (!offset) {
        continue;
      }
      // Short where the fruit was cut: the blade component is held below the
      // squash fraction of the drift distance.
      expect(Math.abs(offset.x)).toBeLessThanOrEqual(sparkSquashAlong * distance);
      expect(Math.abs(offset.x)).toBeLessThan(distance);
      // Long across it: the cross component keeps the full drift distance.
      expect(Math.abs(offset.y)).toBeLessThanOrEqual(distance);
      if (Math.abs(offset.y) > sparkSquashAlong * distance) {
        reachedAcrossSquash = true;
      }
    }
    expect(reachedAcrossSquash).toBe(true);
  });

  it('matches the documented bias, rotation, and squash pipeline', () => {
    const distance = sparkSpeedPerMs * ageMs;
    const length = Math.hypot(1, crossSpread);
    const biasX = 1 / length;
    const biasY = crossSpread / length;

    for (let slot = 0; slot < sparksPerHit; slot += 1) {
      const spread = sparkSpreadAngles[slot];
      expect(spread).toBeDefined();
      if (spread === undefined) {
        continue;
      }
      // normalize(d + crossSpread * perpendicular(d)), rotated by the fan angle.
      const emittedX = biasX * Math.cos(spread) - biasY * Math.sin(spread);
      const emittedY = biasX * Math.sin(spread) + biasY * Math.cos(spread);
      // Along the blade shortened by the squash; across it at full length.
      const expected = {
        x: emittedX * distance * sparkSquashAlong,
        y: emittedY * distance,
      };
      const offset = sparkOffset(cut(1, 0), slot, ageMs);
      expect(offset?.x).toBeCloseTo(expected.x, 12);
      expect(offset?.y).toBeCloseTo(expected.y, 12);
    }
  });

  it('falls back to a fixed direction instead of producing NaN coordinates', () => {
    const broken: NormalizedGameplayVec2[] = [
      { x: 0, y: 0 },
      { x: Number.NaN, y: 0 },
      { x: 0, y: Number.NaN },
      { x: Number.POSITIVE_INFINITY, y: 1 },
    ];
    for (const slashDirection of broken) {
      for (let slot = 0; slot < sparksPerHit; slot += 1) {
        const offset = sparkOffset({ slashDirection, slashSpeed: sparkReferenceSpeed }, slot, ageMs);
        expect(offset).not.toBeNull();
        expect(offset && Number.isFinite(offset.x) && Number.isFinite(offset.y)).toBe(true);
      }
    }
  });

  it('stays finite and bounded across the whole spark lifetime', () => {
    const maxDistance = sparkSpeedPerMs * sparkDurationMs;
    for (let slot = 0; slot < sparksPerHit; slot += 1) {
      for (const age of [0, ageMs, sparkDurationMs]) {
        const offset = sparkOffset(cut(1, 0), slot, age);
        expect(offset).not.toBeNull();
        if (!offset) {
          continue;
        }
        expect(Number.isFinite(offset.x)).toBe(true);
        expect(Number.isFinite(offset.y)).toBe(true);
        expect(Math.hypot(offset.x, offset.y)).toBeLessThanOrEqual(maxDistance);
      }
    }
    expect(sparkOffset(cut(1, 0), 0, -1)).toBeNull();
    expect(sparkOffset(cut(1, 0), 0, Number.NaN)).toBeNull();
  });
});

describe('speed-scaled intensity', () => {
  it('maps the measured median speed to a neutral scale of 1.0', () => {
    expect(sparkSpeedScale(sparkReferenceSpeed)).toBeCloseTo(1, 12);
  });

  it('clamps at the ceiling, so the hardest observed slice cannot over-drift', () => {
    // Without the clamp this returns 5.31, and the spark travels 5.31x further.
    const unclamped = observedMaxSlashSpeed / sparkReferenceSpeed;
    expect(unclamped).toBeGreaterThan(sparkMaxSpeedScale);
    expect(sparkSpeedScale(observedMaxSlashSpeed)).toBe(sparkMaxSpeedScale);

    // Compare against the same cut and slot at the reference, where the scale is
    // exactly 1, so the fan direction and squash cancel out of the ratio.
    const atReference = driftOf(cut(1, 0, sparkReferenceSpeed), 0, ageMs);
    const atCeiling = driftOf(cut(1, 0, observedMaxSlashSpeed), 0, ageMs);
    expect(atCeiling / atReference).toBeCloseTo(sparkMaxSpeedScale, 12);
    // The clamp is what turns 5.31 into 2.0. Without it this ratio is 5.31.
    expect(atCeiling / atReference).toBeLessThan(unclamped);

    // A p95 slice (0.00343) scales to 1.98, so a clamped max slice drifts
    // essentially as far as a typical hard one rather than much further.
    const atP95 = driftOf(cut(1, 0, 0.00343), 0, ageMs);
    expect(atCeiling).toBeGreaterThan(atP95);
    expect(atCeiling / atP95).toBeCloseTo(sparkMaxSpeedScale / (0.00343 / sparkReferenceSpeed), 6);
  });

  it('clamps at the floor, so a barely-threshold slice still reads', () => {
    // SlashConfig.minSpeed is 0.001. At the reference that is 0.58, above the
    // 0.5 floor, so a threshold slice is visible rather than vanishing.
    expect(sparkSpeedScale(0.001)).toBeCloseTo(0.001 / sparkReferenceSpeed, 12);
    expect(sparkSpeedScale(0.001)).toBeGreaterThan(sparkMinSpeedScale);

    // Below the threshold, if one ever reached the renderer, the floor holds.
    expect(sparkSpeedScale(0.0001)).toBe(sparkMinSpeedScale);
    expect(sparkSpeedScale(0)).toBe(sparkMinSpeedScale);
  });

  it('falls back to a neutral scale for a non-finite or negative speed', () => {
    // Not 0. A zero scale is invisible sparks, which reads as a slice that did
    // not register when it did. Neutral is the honest default here.
    for (const slashSpeed of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.01]) {
      expect(sparkSpeedScale(slashSpeed)).toBe(1);

      const offset = sparkOffset({ slashDirection: { x: 1, y: 0 }, slashSpeed }, 0, ageMs);
      expect(offset).not.toBeNull();
      expect(offset && Number.isFinite(offset.x) && Number.isFinite(offset.y)).toBe(true);
    }
  });

  it('drifts further the harder the slice, for the same age and slot', () => {
    const soft = driftOf(cut(1, 0, 0.001), 0, ageMs);
    const median = driftOf(cut(1, 0, sparkReferenceSpeed), 0, ageMs);
    const p95 = driftOf(cut(1, 0, 0.00343), 0, ageMs);

    expect(soft).toBeLessThan(median);
    expect(median).toBeLessThan(p95);
    // The ratio is the scale ratio, so this is a magnitude claim and not a
    // coincidence of the fan angles.
    expect(median / soft).toBeCloseTo(sparkReferenceSpeed / 0.001, 6);
  });

  it('keeps the strongest burst inside the play area at the maximum scale', () => {
    const maxDrift = sparkSpeedPerMs * sparkMaxSpeedScale * sparkDurationMs;
    // Half the gameplay height in the weaker axis, so a clamped burst from any
    // hit point still lands on screen.
    expect(maxDrift).toBeLessThan(0.5);

    for (let slot = 0; slot < sparksPerHit; slot += 1) {
      for (const speed of [observedMaxSlashSpeed, Number.POSITIVE_INFINITY, 1, 1e6]) {
        const drift = driftOf(cut(1, 0, speed), slot, sparkDurationMs);
        expect(drift).toBeLessThanOrEqual(maxDrift);
      }
    }
  });
});

describe('sliceHalfPose and sparkScaleFactor', () => {
  it('places halves at sliceHalfOffset at age 0 and separates them further over time', () => {
    const source = {
      position: { x: 0.5, y: 0.5 },
      slashDirection: { x: 1, y: 0 },
      slashSpeed: sparkReferenceSpeed,
      initialVelocity: { x: 0, y: 0 },
      initialRotation: 0,
    };
    const atBirth = sliceHalfPose(source, 0);
    const later = sliceHalfPose(source, 200);
    expect(atBirth).not.toBeNull();
    expect(later).not.toBeNull();
    if (!atBirth || !later) {
      return;
    }
    const birthDistance = Math.hypot(
      atBirth.centerA.x - atBirth.centerB.x,
      atBirth.centerA.y - atBirth.centerB.y,
    );
    const laterDistance = Math.hypot(
      later.centerA.x - later.centerB.x,
      later.centerA.y - later.centerB.y,
    );
    expect(birthDistance).toBeCloseTo(sliceHalfOffset * 2, 8);
    expect(laterDistance).toBeGreaterThan(birthDistance);
  });

  it('applies downward ballistic gravity, initial velocity, and opposite spin to sliced halves', () => {
    const source = {
      position: { x: 0.4, y: 0.3 },
      slashDirection: { x: 1, y: 0 },
      slashSpeed: sparkReferenceSpeed,
      initialVelocity: { x: 0.0005, y: -0.0002 },
      initialRotation: 0,
    };
    const atBirth = sliceHalfPose(source, 0);
    const atEnd = sliceHalfPose(source, hitFeedbackDurationMs);
    expect(atBirth).not.toBeNull();
    expect(atEnd).not.toBeNull();
    if (!atBirth || !atEnd) {
      return;
    }
    const midXEnd = (atEnd.centerA.x + atEnd.centerB.x) * 0.5;
    const midYEnd = (atEnd.centerA.y + atEnd.centerB.y) * 0.5;
    expect(midXEnd).toBeGreaterThan(source.position.x);
    expect(midYEnd).toBeGreaterThan(source.position.y);
    expect(atEnd.angleDegA).toBeGreaterThan(atBirth.angleDegA);
    expect(atEnd.angleDegB).toBeLessThan(atBirth.angleDegB);
    expect(atEnd.tiltDeg).toBeGreaterThan(0);
  });

  it('separates halves faster for a harder slash and rejects negative/non-finite age', () => {
    const soft = sliceHalfPose(
      { position: { x: 0.5, y: 0.5 }, slashDirection: { x: 0, y: 1 }, slashSpeed: 0.001 },
      150,
    );
    const hard = sliceHalfPose(
      { position: { x: 0.5, y: 0.5 }, slashDirection: { x: 0, y: 1 }, slashSpeed: observedMaxSlashSpeed },
      150,
    );
    expect(soft).not.toBeNull();
    expect(hard).not.toBeNull();
    if (soft && hard) {
      const softSpan = Math.hypot(soft.centerA.x - soft.centerB.x, soft.centerA.y - soft.centerB.y);
      const hardSpan = Math.hypot(hard.centerA.x - hard.centerB.x, hard.centerA.y - hard.centerB.y);
      expect(hardSpan).toBeGreaterThan(softSpan);
    }
    expect(
      sliceHalfPose({ position: { x: 0.5, y: 0.5 }, slashDirection: { x: 1, y: 0 }, slashSpeed: 0.002 }, -1),
    ).toBeNull();
  });

  it('tapers spark scale smoothly across sparkDurationMs', () => {
    const start = sparkScaleFactor(0, sparkDurationMs);
    const mid = sparkScaleFactor(sparkDurationMs * 0.5, sparkDurationMs);
    const end = sparkScaleFactor(sparkDurationMs, sparkDurationMs);
    expect(start).toBeCloseTo(1, 8);
    expect(mid).not.toBeNull();
    expect(end).not.toBeNull();
    if (start !== null && mid !== null && end !== null) {
      expect(mid).toBeLessThan(start);
      expect(end).toBeLessThan(mid);
      expect(end).toBeGreaterThan(0.2);
    }
    expect(sparkScaleFactor(-1, sparkDurationMs)).toBeNull();
    expect(sparkScaleFactor(sparkDurationMs + 1, sparkDurationMs)).toBeNull();
  });

  it('expands background juice splatters rapidly then tapers across hitFeedbackDurationMs', () => {
    const birth = splatterScaleFactor(0, hitFeedbackDurationMs);
    const peak = splatterScaleFactor(hitFeedbackDurationMs * 0.1, hitFeedbackDurationMs);
    const end = splatterScaleFactor(hitFeedbackDurationMs, hitFeedbackDurationMs);
    expect(birth).toBeCloseTo(0.72, 6);
    expect(peak).toBeCloseTo(1, 6);
    expect(end).toBeCloseTo(0.58, 6);
    expect(splatterScaleFactor(-1, hitFeedbackDurationMs)).toBeNull();
    expect(splatterScaleFactor(hitFeedbackDurationMs + 1, hitFeedbackDurationMs)).toBeNull();
  });

  it('expands the slice shockwave ring rapidly across flashDurationMs', () => {
    const start = shockwaveScaleFactor(0, 140);
    const mid = shockwaveScaleFactor(70, 140);
    const end = shockwaveScaleFactor(140, 140);
    expect(start).toBeCloseTo(0.65, 6);
    expect(mid).toBeGreaterThan(start!);
    expect(end).toBeCloseTo(1.45, 6);
    expect(shockwaveScaleFactor(-1, 140)).toBeNull();
    expect(shockwaveScaleFactor(141, 140)).toBeNull();
  });
});