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
  if (kind === 3) {
    return {
      kind: name,
      skin: buildMangoSkin(safeSize),
      flesh: buildMangoFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 255, g: 184, b: 28 }, 3),
    };
  }
  if (kind === 4) {
    return {
      kind: name,
      skin: buildPlumSkin(safeSize),
      flesh: buildPlumFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 196, g: 44, b: 142 }, 4),
    };
  }
  if (kind === 5) {
    return {
      kind: name,
      skin: buildBombSkin(safeSize),
      flesh: buildBombCore(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 58, g: 52, b: 48 }, 5),
    };
  }
  if (kind === 6) {
    return {
      kind: name,
      skin: buildFreezeSkin(safeSize),
      flesh: buildFreezeFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 96, g: 228, b: 255 }, 6),
    };
  }
  if (kind === 7) {
    return {
      kind: name,
      skin: buildFrenzySkin(safeSize),
      flesh: buildFrenzyFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 255, g: 196, b: 42 }, 7),
    };
  }
  if (kind === 8) {
    return {
      kind: name,
      skin: buildBossSkin(safeSize),
      flesh: buildBossFlesh(safeSize),
      splatter: buildJuiceSplatter(safeSize, { r: 235, g: 24, b: 82 }, 8),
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
    const poleFade = Math.sin(v * Math.PI);
    const poleCrown = Math.max(0, 1 - Math.min(v, 1 - v) / 0.12);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      // Broad, soft blush variation that fades smoothly to zero at both poles.
      const blushWave =
        (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 2 + 0.6)) * 0.65 +
        (0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 3 - v * 1.4)) * 0.35;
      const goldenBlush = Math.max(0, (blushWave - 0.5) * poleFade * poleFade);

      const r = 212 + goldenBlush * 42 - poleCrown * 34;
      const g = 28 + goldenBlush * 110 + poleCrown * 38;
      const b = 34 + goldenBlush * 16 + poleCrown * 10;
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
    const poleFade = Math.sin(v * Math.PI);
    const warmEquator = poleFade * 14;
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      // Smooth warm tangerine shading without visible grid cells.
      const softGlow = Math.sin(u * Math.PI * 2 * 2 + v * 2.1) * poleFade * 5;
      const r = 244 + warmEquator * 0.5 + softGlow;
      const g = 122 + warmEquator + softGlow * 1.1;
      const b = 16 + warmEquator * 0.25;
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
  const stripeCount = 6;
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleFade = Math.pow(Math.sin(v * Math.PI), 0.55);
    const wave = 0.024 * Math.sin(v * Math.PI * 4);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const stripeWave = Math.sin((u + wave) * Math.PI * 2 * stripeCount);
      // Smooth step between dark forest-green stripe and bright lime-green rind, softened at poles.
      const rawT = Math.min(1, Math.max(0, 0.5 + stripeWave * 1.15));
      const t = 0.35 * (1 - poleFade) + rawT * poleFade;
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
  // Asymmetric slash droplets of varied sizes and distances.
  const droplets: readonly [number, number, number][] = [
    [0.48 * Math.cos(0.18 + phase), 0.36 * Math.sin(0.18 + phase), 0.09],
    [-0.54 * Math.cos(0.42 - phase), -0.32 * Math.sin(0.42 - phase), 0.075],
    [0.68 * Math.cos(0.85 + phase), 0.52 * Math.sin(0.85 + phase), 0.055],
    [-0.62 * Math.cos(1.9 + phase), 0.48 * Math.sin(1.9 + phase), 0.065],
    [0.42 * Math.cos(2.75 + phase), -0.58 * Math.sin(2.75 + phase), 0.05],
    [-0.72 * Math.cos(3.4 + phase), -0.44 * Math.sin(3.4 + phase), 0.045],
    [0.76 * Math.cos(4.85 + phase), -0.38 * Math.sin(4.85 + phase), 0.04],
  ];

  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      // Elongate splash core along the X (slash) axis so it reads as a directional burst.
      const radius = Math.hypot(nx * 0.78, ny * 1.18);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;

      const lobeRadius =
        0.34 +
        0.08 * Math.cos(angle * 2 + phase * 0.5) +
        0.05 * Math.sin(angle * 3 - phase) +
        0.035 * Math.cos(angle * 7 + phase * 1.9);

      let alpha = 0;
      if (radius < lobeRadius) {
        const edge = Math.min(1, (lobeRadius - radius) / 0.14);
        alpha = edge * 0.76;
      }

      for (const [dx, dy, dr] of droplets) {
        const d = Math.hypot(nx - dx, ny - dy);
        if (d < dr) {
          const dropAlpha = Math.min(1, (dr - d) / (dr * 0.5)) * 0.72;
          alpha = Math.max(alpha, dropAlpha);
        }
      }

      const rawRadius = Math.hypot(nx, ny);
      if (rawRadius > 0.86) {
        alpha *= Math.max(0, (0.95 - rawRadius) / 0.09);
      }

      const highlight = Math.max(0, 1 - radius * 1.2) * 22;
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

/**
 * Procedural dark-walnut wooden dojo board with horizontal timber planks,
 * wood-grain rings, and a soft vignette. Stays under RGB (75, 50, 34) so bright
 * fruit and juice splatters retain high contrast.
 */
export function authoredDojoWoodTexture(size = 256): RgbaTextureData {
  const safeSize = Number.isInteger(size) && size >= 16 ? size : 256;
  const data = new Uint8Array(safeSize * safeSize * 4);
  const plankCount = 4;
  for (let y = 0; y < safeSize; y += 1) {
    const v = y / (safeSize - 1);
    const plankPos = v * plankCount;
    const plankIndex = Math.min(plankCount - 1, Math.floor(plankPos));
    const plankLocalV = plankPos - plankIndex;
    const seamDist = Math.min(plankLocalV, 1 - plankLocalV);
    const seamShade = seamDist < 0.028 ? 0.42 + (seamDist / 0.028) * 0.58 : 1;
    const plankPhase = plankIndex * 1.7 + 0.5;
    const plankTone = 1 + (plankIndex % 2 === 0 ? 0.06 : -0.05);

    for (let x = 0; x < safeSize; x += 1) {
      const u = x / (safeSize - 1);
      const grainWave =
        Math.sin(
          (plankLocalV * 18 + Math.sin(u * Math.PI * 2.5 + plankPhase) * 1.4) * Math.PI * 2,
        ) *
          0.5 +
        0.5;
      const fineFiber = 0.5 + 0.5 * Math.sin((plankLocalV * 54 + u * 6 + plankPhase) * Math.PI * 2);
      const vignette = Math.max(0.58, 1 - Math.hypot(u - 0.5, v - 0.5) * 0.46);
      const shade = seamShade * vignette * plankTone;

      const r = (54 + grainWave * 16 + fineFiber * 6) * shade;
      const g = (33 + grainWave * 10 + fineFiber * 4) * shade;
      const b = (20 + grainWave * 6 + fineFiber * 2) * shade;
      writePixel(data, (y * safeSize + x) * 4, r, g, b, 255);
    }
  }
  return { width: safeSize, height: safeSize, data };
}

function buildMangoSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleFade = Math.sin(v * Math.PI);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      // Tropical sunset gradient: crimson-coral crown blending into golden-amber and lime-gold tip.
      const swirl = 0.08 * Math.sin(u * Math.PI * 2 * 2 + v * 2.2) * poleFade;
      const band = Math.max(0, Math.min(1, v + swirl));
      const r = 246 - band * 26;
      const g = 74 + band * 134;
      const b = 34 + Math.max(0, band - 0.55) * 60;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildMangoFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const offset = (y * size + x) * 4;
      if (radius >= 0.91) {
        writePixel(data, offset, 232, 96, 32, 255);
        continue;
      }
      // Oval fibrous pit in the center of the mango cut.
      const pitDist = Math.hypot(nx * 1.65, ny * 0.95);
      if (pitDist < 0.28) {
        const fiber = 0.5 + 0.5 * Math.sin((nx * 18 + ny * 10) * Math.PI);
        writePixel(data, offset, 244 - fiber * 16, 206 - fiber * 18, 122 - fiber * 14, 255);
        continue;
      }
      const glow = Math.max(0, 1 - radius * 0.45);
      writePixel(data, offset, 255, 178 + glow * 32, 24 + glow * 22, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildPlumSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleFade = Math.sin(v * Math.PI);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      // Deep royal violet skin with dusty lavender-silver bloom patches.
      const bloom =
        Math.max(0, Math.sin(u * Math.PI * 2 * 2 + 0.9) * Math.sin(v * Math.PI * 2)) *
        poleFade;
      const r = 104 + bloom * 56;
      const g = 24 + bloom * 42;
      const b = 126 + bloom * 64;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildPlumFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const offset = (y * size + x) * 4;
      if (radius >= 0.9) {
        writePixel(data, offset, 96, 20, 118, 255);
        continue;
      }
      // Central mahogany stone pit.
      const stoneDist = Math.hypot(nx * 1.25, ny * 0.95);
      if (stoneDist < 0.22) {
        const ridge = 0.5 + 0.5 * Math.cos(nx * 24);
        writePixel(data, offset, 112 + ridge * 22, 54 + ridge * 14, 32 + ridge * 10, 255);
        continue;
      }
      // Juicy amber-rose stone-fruit flesh.
      const radialFlush = Math.max(0, (radius - 0.22) / 0.68);
      const r = 248 - radialFlush * 28;
      const g = 186 - radialFlush * 74;
      const b = 98 + radialFlush * 32;
      writePixel(data, offset, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildBombSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const offset = (y * size + x) * 4;
      // Glowing incandescent fuse spark at north pole (`v > 0.88`).
      if (v > 0.89) {
        const spark = (v - 0.89) / 0.11;
        writePixel(data, offset, 255, 165 + spark * 85, 38 + spark * 120, 255);
        continue;
      }
      // Diagonal crimson-and-gold hazard warning band around the equator so players spot bombs instantly.
      const eqBand = Math.abs(v - 0.5);
      if (eqBand < 0.09) {
        const hazardChevron = Math.sin((u * 10 + v * 6) * Math.PI * 2) > 0;
        if (hazardChevron) {
          writePixel(data, offset, 238, 52, 42, 255);
        } else {
          writePixel(data, offset, 36, 34, 40, 255);
        }
        continue;
      }
      // Brushed dark cast-iron shell with subtle metallic speckling.
      const grain = 0.5 + 0.5 * Math.sin(u * Math.PI * 16 + v * 12);
      const base = 36 + grain * 14;
      writePixel(data, offset, base, base + 2, base + 8, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildBombCore(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const offset = (y * size + x) * 4;
      if (radius >= 0.84) {
        writePixel(data, offset, 42, 40, 46, 255);
        continue;
      }
      const heat = Math.max(0, 1 - radius / 0.84);
      writePixel(data, offset, 255, 88 + heat * 155, 24 + heat * 96, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildFreezeSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleGlow = Math.pow(Math.abs(v - 0.5) * 2, 1.5);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const facet =
        0.5 +
        0.5 * Math.cos(u * Math.PI * 2 * 6) * Math.sin(v * Math.PI * 5);
      const r = 74 + facet * 96 + poleGlow * 65;
      const g = 212 + facet * 38 + poleGlow * 20;
      const b = 255;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildFreezeFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;
      const star = Math.abs(Math.cos(angle * 3)) > 0.86 && radius < 0.72;
      if (star || radius < 0.16) {
        writePixel(data, offset, 242, 254, 255, 255);
        continue;
      }
      writePixel(data, offset, 112 - radius * 28, 226 - radius * 24, 255, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildFrenzySkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleFade = Math.sin(v * Math.PI);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const shimmer = 0.5 + 0.5 * Math.sin((u * 5 + v * 3) * Math.PI * 2) * poleFade;
      const r = 255;
      const g = 142 + shimmer * 96;
      const b = 36 + shimmer * 68;
      writePixel(data, (y * size + x) * 4, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildFrenzyFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;
      if (radius >= 0.88) {
        writePixel(data, offset, 248, 174, 34, 255);
        continue;
      }
      const ray = 0.5 + 0.5 * Math.cos(angle * 8);
      writePixel(data, offset, 255, 96 + ray * 124, 52 + ray * 58, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildBossSkin(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const v = y / (size - 1);
    const poleFade = Math.sin(v * Math.PI);
    for (let x = 0; x < size; x += 1) {
      const u = x / (size - 1);
      const offset = (y * size + x) * 4;
      // Golden royal calyx crown near the north pole (`v > 0.85`).
      if (v > 0.85) {
        const crownT = (v - 0.85) / 0.15;
        writePixel(data, offset, 255, 195 + crownT * 45, 58 + crownT * 40, 255);
        continue;
      }
      // Deep ruby-crimson pomegranate rind with 6 subtle golden meridian ribs.
      const rib = Math.pow(0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 6), 4) * poleFade;
      const blush = 0.5 + 0.5 * Math.sin((u * 3 + v * 2) * Math.PI * 2);
      const r = 186 + blush * 44 + rib * 65;
      const g = 18 + blush * 16 + rib * 145;
      const b = 52 + blush * 28 + rib * 35;
      writePixel(data, offset, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

function buildBossFlesh(size: number): RgbaTextureData {
  const data = new Uint8Array(size * size * 4);
  const chamberCount = 6;
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1) - 0.5) * 2;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);
      const offset = (y * size + x) * 4;
      if (radius >= 0.88) {
        writePixel(data, offset, 192, 22, 58, 255);
        continue;
      }
      // Creamy-golden pomegranate pith rind and 6 radial septa membranes.
      const septum = Math.abs(Math.sin(angle * (chamberCount / 2)));
      if (radius >= 0.78 || radius <= 0.13 || septum < 0.075) {
        writePixel(data, offset, 252, 226, 158, 255);
        continue;
      }
      // Jewel-like ruby pomegranate arils inside each chamber.
      const aril =
        0.5 + 0.5 * Math.sin(radius * 38) * Math.cos(angle * chamberCount * 3);
      const r = 228 + aril * 27;
      const g = 16 + aril * 54;
      const b = 64 + aril * 48;
      writePixel(data, offset, r, g, b, 255);
    }
  }
  return { width: size, height: size, data };
}

/**
 * Radial glowing blade texture: bright white-hot core with a feathered outer
 * aura and zero alpha at the circular rim so stretched segments fuse smoothly.
 */
export function authoredBladeGlowTexture(size = 128): RgbaTextureData {
  const safeSize = Number.isInteger(size) && size >= 16 ? size : 128;
  const data = new Uint8Array(safeSize * safeSize * 4);
  for (let y = 0; y < safeSize; y += 1) {
    const ny = (y / (safeSize - 1) - 0.5) * 2;
    for (let x = 0; x < safeSize; x += 1) {
      const nx = (x / (safeSize - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const offset = (y * safeSize + x) * 4;
      if (radius >= 1) {
        writePixel(data, offset, 0, 0, 0, 0);
        continue;
      }
      const core = Math.pow(Math.max(0, 1 - radius / 0.55), 1.4);
      const aura = Math.pow(Math.max(0, 1 - radius), 1.85);
      const r = 175 + core * 80;
      const g = 232 + core * 23;
      const b = 255;
      writePixel(data, offset, r, g, b, aura * 255);
    }
  }
  return { width: safeSize, height: safeSize, data };
}

/**
 * Radial shockwave ring + central slash flare texture for `flashEntities`:
 * combines a bright central core with a crisp outer shockwave ring near `r = 0.76`.
 */
export function authoredShockwaveRingTexture(size = 128): RgbaTextureData {
  const safeSize = Number.isInteger(size) && size >= 16 ? size : 128;
  const data = new Uint8Array(safeSize * safeSize * 4);
  for (let y = 0; y < safeSize; y += 1) {
    const ny = (y / (safeSize - 1) - 0.5) * 2;
    for (let x = 0; x < safeSize; x += 1) {
      const nx = (x / (safeSize - 1) - 0.5) * 2;
      const radius = Math.hypot(nx, ny);
      const offset = (y * safeSize + x) * 4;
      if (radius >= 1) {
        writePixel(data, offset, 0, 0, 0, 0);
        continue;
      }
      const core = Math.pow(Math.max(0, 1 - radius / 0.48), 1.6);
      const ringBand = Math.exp(-Math.pow((radius - 0.76) / 0.095, 2)) * 0.88;
      const slashLine = Math.exp(-Math.pow(ny / 0.14, 2)) * Math.max(0, 1 - radius);
      const alpha = Math.min(1, Math.max(core * 0.85, ringBand, slashLine));
      const r = 255;
      const g = Math.min(255, 215 + core * 40);
      const b = Math.min(255, 140 + (core + ringBand * 0.5) * 115);
      writePixel(data, offset, r, g, b, alpha * 255);
    }
  }
  return { width: safeSize, height: safeSize, data };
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
