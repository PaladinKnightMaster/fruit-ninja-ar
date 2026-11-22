import { fruitKindCount, fruitKindNames } from './fruit-art';
import type { FruitKindName } from './fruit-art';

export interface RgbaTextureData {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface AuthoredFruitTextures {
  kind: FruitKindName;
  skin: RgbaTextureData;
  flesh: RgbaTextureData;
  splatter: RgbaTextureData;
}

const defaultTextureSize = 128;

/**
 * Deterministic procedural RGBA textures for each fruit kind's outer skin,
 * sliced interior cross-section, and background juice splatter.
 * Pure CPU buffer generation so unit tests can inspect pixels without WebGL.
 */
export function authoredFruitTextures(
  kindIndex: number,
  size = defaultTextureSize,
): AuthoredFruitTextures {
  const safeSize = Number.isInteger(size) && size >= 16 ? size : defaultTextureSize;
  const kind = kindIndex >= 0 && kindIndex < fruitKindCount ? kindIndex : 0;
  const name = fruitKindNames[kind] ?? 'apple';
  if (kind === 1) {
    return {
      kind: name,
      skin: buildCitrusSkin(safeSize),
      flesh: buildCitrusFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 250, g: 145, b: 24 }, 1),
    };
  }
  if (kind === 2) {
    return {
      kind: name,
      skin: buildMelonSkin(safeSize),
      flesh: buildMelonFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 235, g: 48, b: 64 }, 2),
    };
  }
  return {
    kind: name,
    skin: buildAppleSkin(safeSize),
    flesh: buildAppleFlesh(safeSize),
    splatter: buildJuiceSplatter(safeSize, { r: 228, g: 56, b: 48 }, 0),
  };
}

function buildAppleSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleCrown = Math.max(0, 1 - Math.min(v, 1 - v) / 0.14);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const streakA = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 6 + Math.sin(v * Math.PI * 3) * 0.4);
      const streakB = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 13 - v * 2.2);
      const goldenBlush = Math.max(0, streakA * 0.65 + streakB * 0.35 - 0.52);

      const r = 205 + goldenBlush * 48 - poleCrown * 42;
      const g = 28 + goldenBlush * 135 + poleCrown * 55;
      const b = 34 + goldenBlush * 18 + poleCrown * 12;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildAppleFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  const seeds: readonly [number, number][] = [
    [0.14, 0.1],
    [0.14, -0.1],
  ];
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;

      if (radius >= 0.91) {
        // Outer crimson apple skin rim.
        writePixel(data, offset, 206, 28, 34, 255);
        continue;
      }
      if (radius >= 0.85) {
        // Sub-skin rosy transition.
        const t = (radius - 0.85) / 0.06;
        writePixel(
          data,
          offset,
          248 * (1 - t) + 206 * t,
          228 * (1 - t) + 64 * t,
          184 * (1 - t) + 68 * t,
          255,
        );
        continue;
      }

      // Check dark brown apple seeds inside the core.
      let inSeed = false;
      for (const [sx, sy] of seeds) {
        const dx = nx - sx;
        const dy = ny - sy;
        const seedDist = Math.hypot(dx * 1.35, dy * 1.85);
        if (seedDist < 0.075) {
          inSeed = true;
          break;
        }
      }
      if (inSeed) {
        writePixel(data, offset, 72, 38, 22, 255);
        continue;
      }

      // Subtle scalloped core line around radius ~0.28.
      const coreRadius = 0.27 + 0.025 * Math.cos(angle * 5);
      const coreBand = Math.abs(radius - coreRadius);
      if (coreBand < 0.024) {
        writePixel(data, offset, 218, 184, 126, 255);
        continue;
      }

      // Crisp creamy-golden apple flesh with subtle radial grain.
      const grain = 0.5 + 0.5 * Math.sin(angle * 18 + radius * 10);
      const r = 252 - radius * 8;
      const g = 232 - radius * 12 + grain * 5;
      const b = 182 - radius * 16 + grain * 4;
      writePixel(data, offset, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildCitrusSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      // Dimpled orange peel pattern.
      const dimple =
        Math.sin(u * Math.PI * 2 * 18) * Math.sin(v * Math.PI * 18) +
        0.5 * Math.cos((u + v) * Math.PI * 2 * 11);
      const r = 244 + dimple * 10;
      const g = 128 + dimple * 16;
      const b = 18 + Math.max(0, dimple) * 8;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildCitrusFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  const wedgeCount = 10;
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;

      if (radius >= 0.91) {
        // Outer orange zest peel.
        writePixel(data, offset, 245, 128, 18, 255);
        continue;
      }
      if (radius >= 0.8 || radius <= 0.12) {
        // White citrus pith ring and central pith column.
        writePixel(data, offset, 252, 242, 214, 255);
        continue;
      }

      // Radial segment membranes between citrus wedges.
      const spoke = Math.abs(Math.sin(angle * (wedgeCount / 2)));
      if (spoke < 0.085) {
        writePixel(data, offset, 250, 238, 206, 255);
        continue;
      }

      // Juicy golden-orange pulp vesicles inside each wedge.
      const vesicle = 0.5 + 0.5 * Math.sin(radius * 36 + Math.cos(angle * wedgeCount) * 2.5);
      const r = 250;
      const g = 152 + vesicle * 28;
      const b = 28 + vesicle * 18;
      writePixel(data, offset, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildMelonSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  const stripeCount = 7;
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const wave = 0.032 * Math.sin(v * Math.PI * 6);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const stripeWave = Math.sin((u + wave) * Math.PI * 2 * stripeCount);
      // Smooth step between dark forest-green stripe and bright lime-green rind.
      const t = Math.min(1, Math.max(0, 0.5 + stripeWave * 1.4));
      const r = 26 * (1 - t) + 76 * t;
      const g = 108 * (1 - t) + 192 * t;
      const b = 38 * (1 - t) + 74 * t;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildMelonFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  const seedAngles = [-1.18, -0.78, -0.38, 0, 0.38, 0.78, 1.18];
  const seedRadii = [0.42, 0.58];
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const offset = (y * size + x) * 4;

      if (radius >= 0.91) {
        // Outer green watermelon rind.
        writePixel(data, offset, 34, 136, 48, 255);
        continue;
      }
      if (radius >= 0.8) {
        // Crisp pale-green / white inner rind ring.
        const t = (radius - 0.8) / 0.11;
        writePixel(
          data,
          offset,
          232 * (1 - t) + 142 * t,
          246 * (1 - t) + 212 * t,
          204 * (1 - t) + 128 * t,
          255,
        );
        continue;
      }

      // Check watermelon seeds arranged in two arcs on the +X semicircle.
      let inSeed = false;
      for (let rIdx = 0; rIdx < seedRadii.length; rIdx += 1) {
        const sr = seedRadii[rIdx] ?? 0.45;
        for (let aIdx = 0; aIdx < seedAngles.length; aIdx += 1) {
          if (rIdx === 1 && aIdx % 2 === 1) {
            continue;
          }
          const sa = (seedAngles[aIdx] ?? 0) + (rIdx === 1 ? 0.18 : 0);
          const sx = Math.cos(sa) * sr;
          const sy = Math.sin(sa) * sr;
          const dist = Math.hypot((nx - sx) * 1.5, (ny - sy) * 1.9);
          if (dist < 0.055) {
            inSeed = true;
            break;
          }
        }
        if (inSeed) {
          break;
        }
      }
      if (inSeed) {
        writePixel(data, offset, 34, 22, 26, 255);
        continue;
      }

      // Rich ruby-crimson watermelon flesh.
      const richness = 1 - 0.18 * radius;
      const r = 242 * richness;
      const g = 58 * richness;
      const b = 68 * richness;
      writePixel(data, offset, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildJuiceSplatter(
  size: number,
  rgb: { r: number; g: number; b: number },
  phaseSeed: number,
): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  const phase = phaseSeed * 1.3;
  const droplets: readonly [number, number, number][] = [
    [0.58 * Math.cos(0.4 + phase), 0.58 * Math.sin(0.4 + phase), 0.12],
    [0.64 * Math.cos(1.5 + phase), 0.64 * Math.sin(1.5 + phase), 0.1],
    [0.6 * Math.cos(2.6 + phase), 0.6 * Math.sin(2.6 + phase), 0.13],
    [0.66 * Math.cos(3.8 + phase), 0.66 * Math.sin(3.8 + phase), 0.09],
    [0.56 * Math.cos(4.9 + phase), 0.56 * Math.sin(4.9 + phase), 0.11],
    [0.62 * Math.cos(5.7 + phase), 0.62 * Math.sin(5.7 + phase), 0.1],
  ];

  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;

      const lobeRadius =
        0.44 +
        0.1 * Math.sin(angle * 5 + phase) +
        0.07 * Math.cos(angle * 3 - phase * 0.7) +
        0.04 * Math.sin(angle * 9 + phase * 1.7);

      let alpha = 0;
      if (radius < lobeRadius) {
        const edge = Math.min(1, (lobeRadius - radius) / 0.12);
        alpha = edge * 0.82;
      }

      for (const [dx, dy, dr] of droplets) {
        const d = Math.hypot(nx - dx, ny - dy);
        if (d < dr) {
          const dropAlpha = Math.min(1, (dr - d) / (dr * 0.45)) * 0.78;
          alpha = Math.max(alpha, dropAlpha);
        }
      }

      if (radius > 0.88) {
        alpha *= Math.max(0, (0.96 - radius) / 0.08);
      }

      const highlight = Math.max(0, 1 - radius * 1.1) * 24;
      writePixel(
        data,
        offset,
        rgb.r + highlight,
        rgb.g + highlight * 0.6,
        rgb.b + highlight * 0.4,
        alpha * 255,
      );
    }
  }
  return { width: size, height: size, data };
}

function writePixel(
  buffer: Uint8Array,
  offset: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  buffer[offset] = clampByte(r);
  buffer[offset + 1] = clampByte(g);
  buffer[offset + 2] = clampByte(b);
  buffer[offset + 3] = clampByte(a);
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(255, Math.max(0, Math.round(value)));
}
