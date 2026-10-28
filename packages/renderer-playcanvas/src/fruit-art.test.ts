import { describe, expect, it } from 'vitest';
import { authoredFruit, fruitKindCount, fruitKindIndex, fruitKindNames } from './fruit-art';
import type { AuthoredMeshData } from './fruit-art';

describe('authored fruit', () => {
  it('builds a whole fruit and a separate sliced half for each kind', () => {
    expect(fruitKindNames).toHaveLength(fruitKindCount);
    for (let kind = 0; kind < fruitKindCount; kind += 1) {
      const art = authoredFruit(kind);
      expect(art.kind).toBe(fruitKindNames[kind]);
      expect(meshIsValid(art.whole)).toBe(true);
      expect(meshIsValid(art.halfSkin)).toBe(true);
      expect(meshIsValid(art.halfFlesh)).toBe(true);
      expect(art.whole.positions).not.toBe(art.halfSkin.positions);
      expect(art.halfSkin.positions).not.toBe(art.halfFlesh.positions);
      expect(maxAbs(art.halfSkin.positions, 0)).toBeGreaterThan(0.2);
      expect(minComponent(art.halfSkin.positions, 0)).toBeGreaterThanOrEqual(-0.001);
      const fleshZ = component(art.halfFlesh.positions, 2);
      expect(new Set(fleshZ).size).toBe(1);
      expect(fleshZ[0] ?? 0).toBeGreaterThan(0);
    }
  });

  it('does not reuse one kind mesh as another', () => {
    const apple = authoredFruit(0);
    const citrus = authoredFruit(1);
    expect(apple.whole.positions).not.toEqual(citrus.whole.positions);
  });

  it('picks a stable kind from the fruit id', () => {
    expect(fruitKindIndex('fruit-1')).toBe(fruitKindIndex('fruit-1'));
    expect(fruitKindIndex('fruit-1')).toBeGreaterThanOrEqual(0);
    expect(fruitKindIndex('fruit-1')).toBeLessThan(fruitKindCount);
  });

  it('produces smooth high-density 3D lathe meshes with unit-length normals for lighting', () => {
    for (let kind = 0; kind < fruitKindCount; kind += 1) {
      const art = authoredFruit(kind);
      expect(art.whole.positions.length / 3).toBeGreaterThanOrEqual(200);
      expect(art.halfSkin.positions.length / 3).toBeGreaterThanOrEqual(130);
      expect(art.halfFlesh.indices.length / 3).toBeGreaterThanOrEqual(16);

      for (const mesh of [art.whole, art.halfSkin, art.halfFlesh]) {
        for (let i = 0; i < mesh.normals.length; i += 3) {
          const nx = mesh.normals[i] ?? 0;
          const ny = mesh.normals[i + 1] ?? 0;
          const nz = mesh.normals[i + 2] ?? 0;
          expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
        }
      }
    }
  });
});

function meshIsValid(data: AuthoredMeshData): boolean {
  if (data.positions.length < 9 || data.positions.length % 3 !== 0) {
    return false;
  }
  if (data.normals.length !== data.positions.length || data.indices.length % 3 !== 0) {
    return false;
  }
  const vertexCount = data.positions.length / 3;
  for (const value of data.positions) {
    if (!Number.isFinite(value)) {
      return false;
    }
  }
  for (const value of data.normals) {
    if (!Number.isFinite(value)) {
      return false;
    }
  }
  for (const index of data.indices) {
    if (!Number.isInteger(index) || index < 0 || index >= vertexCount) {
      return false;
    }
  }
  return true;
}

function component(values: readonly number[], offset: number): number[] {
  const picked: number[] = [];
  for (let index = offset; index < values.length; index += 3) {
    const value = values[index];
    if (value !== undefined) {
      picked.push(value);
    }
  }
  return picked;
}

function maxAbs(values: readonly number[], offset: number): number {
  let max = 0;
  for (const value of component(values, offset)) {
    max = Math.max(max, Math.abs(value));
  }
  return max;
}

function minComponent(values: readonly number[], offset: number): number {
  let min = Number.POSITIVE_INFINITY;
  for (const value of component(values, offset)) {
    min = Math.min(min, value);
  }
  return min;
}
