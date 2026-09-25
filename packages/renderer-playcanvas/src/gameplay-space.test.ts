import { describe, expect, it } from 'vitest';
import {
  gameplayDeltaToWorld,
  gameplayPerpendicular,
  gameplayToWorld,
  sphereScaleForGameplayRadius,
} from './gameplay-space';

const aspect = 2;
const orthoHalfHeight = 0.5;

describe('gameplay space', () => {
  it('maps the gameplay square onto the orthographic view', () => {
    expect(gameplayToWorld({ x: 0.5, y: 0.5 }, aspect, orthoHalfHeight)).toEqual({ x: 0, y: 0 });
    expect(gameplayToWorld({ x: 0, y: 0 }, aspect, orthoHalfHeight)).toEqual({ x: -1, y: 0.5 });
    expect(gameplayToWorld({ x: 1, y: 1 }, aspect, orthoHalfHeight)).toEqual({ x: 1, y: -0.5 });
  });

  it('flips gameplay +y into world +y', () => {
    expect(gameplayDeltaToWorld({ x: 1, y: 0 }, aspect, orthoHalfHeight)).toEqual({ x: 2, y: 0 });
    expect(gameplayDeltaToWorld({ x: 0, y: 1 }, aspect, orthoHalfHeight)).toEqual({ x: 0, y: -1 });
  });

  it('scales a sphere so its gameplay radius matches the normalized collider', () => {
    expect(sphereScaleForGameplayRadius(0.08, aspect, orthoHalfHeight, 0.5)).toEqual({
      x: 0.32,
      y: 0.16,
      z: 0.16,
    });
  });

  it('returns a unit perpendicular in gameplay space', () => {
    expect(gameplayPerpendicular({ x: 1, y: 0 })).toEqual({ x: 0, y: 1 });
    expect(gameplayPerpendicular({ x: 0, y: 2 })).toEqual({ x: -1, y: 0 });
    expect(gameplayPerpendicular({ x: 0, y: 0 })).toBeNull();
  });

  it('rejects non-finite coordinates and a non-positive view', () => {
    expect(gameplayToWorld({ x: Number.NaN, y: 0 }, aspect, orthoHalfHeight)).toBeNull();
    expect(gameplayToWorld({ x: 0, y: 0 }, 0, orthoHalfHeight)).toBeNull();
    expect(sphereScaleForGameplayRadius(-1, aspect, orthoHalfHeight, 0.5)).toBeNull();
  });
});
