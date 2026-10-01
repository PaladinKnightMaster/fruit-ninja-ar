import { describe, expect, it } from 'vitest';
import type { NormalizedGameplayVec2 } from '@camera-slice/contracts';
import { feedbackAgeMs, sparkOffset } from './effects';
import type { SparkBurstSource } from './effects';
import {
  crossSpread,
  sparksPerHit,
  sparkDurationMs,
  sparkSpeedPerMs,
  sparkSpreadAngles,
  sparkSquashAlong,
} from './scene-config';

const ageMs = 100;

function cut(x: number, y: number): SparkBurstSource {
  return { slashDirection: { x, y } };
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
        const offset = sparkOffset({ slashDirection }, slot, ageMs);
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