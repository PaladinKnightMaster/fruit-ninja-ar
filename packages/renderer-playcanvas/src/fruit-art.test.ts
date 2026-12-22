import { describe, expect, it } from 'vitest';
import {
  authoredBackdropQuad,
  authoredFruit,
  authoredSplatterDisc,
  fruitKindCount,
  fruitKindIndex,
  fruitKindNames,
} from './fruit-art';
import type { AuthoredMeshData } from './fruit-art';
import {
  authoredBladeGlowTexture,
  authoredDojoWoodTexture,
  authoredFruitTextures,
  authoredShockwaveRingTexture,
} from './fruit-textures';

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

  it('picks a stable kind from the fruit id and maps special target prefixes directly', () => {
    expect(fruitKindIndex('fruit-1')).toBe(fruitKindIndex('fruit-1'));
    expect(fruitKindIndex('fruit-1')).toBeGreaterThanOrEqual(0);
    expect(fruitKindIndex('fruit-1')).toBeLessThan(5);
    expect(fruitKindIndex('bomb-4')).toBe(5);
    expect(fruitKindIndex('freeze-7')).toBe(6);
    expect(fruitKindIndex('frenzy-9')).toBe(7);
    expect(fruitKindIndex('boss-stage-1-12')).toBe(8);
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
    expect(meshIsValid(authoredSplatterDisc())).toBe(true);
    expect(meshIsValid(authoredBackdropQuad())).toBe(true);
  });

  it('seals halfSkin directly onto the halfFlesh cut rim with no gap between skin and flesh', () => {
    for (let kind = 0; kind < fruitKindCount; kind += 1) {
      const art = authoredFruit(kind);
      const fleshZ = art.halfFlesh.positions[2] ?? 0;
      const skinCols = 19; // halfSegments (18) + 1
      const rings = art.halfFlesh.positions.length / 3 - 1;
      for (let ring = 0; ring < rings; ring += 1) {
        const fleshIdx = (ring + 1) * 3;
        const fx = art.halfFlesh.positions[fleshIdx] ?? 0;
        const fy = art.halfFlesh.positions[fleshIdx + 1] ?? 0;
        const fz = art.halfFlesh.positions[fleshIdx + 2] ?? 0;

        // Inner cut spine (column 0) seals to x = 0, z = fleshZ.
        const innerIdx = ring * skinCols * 3;
        expect(art.halfSkin.positions[innerIdx] ?? 1).toBeCloseTo(0, 6);
        expect(art.halfSkin.positions[innerIdx + 1] ?? 0).toBeCloseTo(fy, 6);
        expect(art.halfSkin.positions[innerIdx + 2] ?? 0).toBeCloseTo(fleshZ, 6);

        // Outer rim (last column) seals to the exact (fx, fy, fz) rim vertex of halfFlesh.
        const outerIdx = (ring * skinCols + (skinCols - 1)) * 3;
        expect(art.halfSkin.positions[outerIdx] ?? 0).toBeCloseTo(fx, 6);
        expect(art.halfSkin.positions[outerIdx + 1] ?? 0).toBeCloseTo(fy, 6);
        expect(art.halfSkin.positions[outerIdx + 2] ?? 0).toBeCloseTo(fz, 6);
      }
    }
  });

  it('generates distinct procedural RGBA textures for fruit skins, cut interiors, and juice splatters', () => {
    const apple = authoredFruitTextures(0, 64);
    const citrus = authoredFruitTextures(1, 64);
    const melon = authoredFruitTextures(2, 64);
    const mango = authoredFruitTextures(3, 64);
    const plum = authoredFruitTextures(4, 64);

    for (const texSet of [apple, citrus, melon, mango, plum]) {
      for (const tex of [texSet.skin, texSet.flesh, texSet.splatter]) {
        expect(tex.width).toBe(64);
        expect(tex.height).toBe(64);
        expect(tex.data).toHaveLength(64 * 64 * 4);
      }
      // Splatter center has non-zero alpha and outer corner is transparent.
      const centerAlpha = texSet.splatter.data[(32 * 64 + 32) * 4 + 3] ?? 0;
      const cornerAlpha = texSet.splatter.data[3] ?? 255;
      expect(centerAlpha).toBeGreaterThan(150);
      expect(cornerAlpha).toBe(0);
    }

    // Watermelon skin has both dark-green and light-green stripe pixels.
    let darkGreen = 0;
    let lightGreen = 0;
    for (let i = 0; i < melon.skin.data.length; i += 4) {
      const g = melon.skin.data[i + 1] ?? 0;
      if (g < 130) {
        darkGreen += 1;
      } else if (g > 165) {
        lightGreen += 1;
      }
    }
    expect(darkGreen).toBeGreaterThan(200);
    expect(lightGreen).toBeGreaterThan(200);

    const wood = authoredDojoWoodTexture(64);
    expect(wood.data).toHaveLength(64 * 64 * 4);
    const woodCenterR = wood.data[(24 * 64 + 32) * 4] ?? 0;
    expect(woodCenterR).toBeGreaterThan(40);
    expect(woodCenterR).toBeLessThan(95);

    const glow = authoredBladeGlowTexture(64);
    expect(glow.data[(32 * 64 + 32) * 4 + 3]).toBeGreaterThan(220);
    expect(glow.data[3]).toBe(0);

    const ring = authoredShockwaveRingTexture(64);
    expect(ring.width).toBe(64);
    expect(ring.data[(32 * 64 + 32) * 4 + 3]).toBeGreaterThan(200);
    expect(ring.data[3]).toBe(0);
  });
});

function meshIsValid(data: AuthoredMeshData): boolean {
  if (data.positions.length < 9 || data.positions.length % 3 !== 0) {
    return false;
  }
  const vertexCount = data.positions.length / 3;
  if (
    data.normals.length !== data.positions.length ||
    data.uvs.length !== vertexCount * 2 ||
    data.indices.length % 3 !== 0
  ) {
    return false;
  }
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
  for (const value of data.uvs) {
    if (!Number.isFinite(value) || value < -0.001 || value > 1.001) {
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
