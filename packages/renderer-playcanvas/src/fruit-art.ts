/**
 * Authored fruit states. ADR-016: the whole fruit and the sliced half are
 * separate meshes. Nothing here cuts a mesh at runtime.
 *
 * Local space matches a PlayCanvas sphere of radius 0.5 so the existing
 * gameplay-radius scale still fits the collider. +Z points toward the camera.
 */

export const fruitKindCount = 9;

export const normalFruitKindCount = 5;

export const BOMB_KIND_INDEX = 5;
export const FREEZE_KIND_INDEX = 6;
export const FRENZY_KIND_INDEX = 7;
export const BOSS_KIND_INDEX = 8;

export const fruitKindNames = [
  'apple',
  'citrus',
  'melon',
  'mango',
  'plum',
  'bomb',
  'freeze',
  'frenzy',
  'boss',
] as const;

export type FruitKindName = (typeof fruitKindNames)[number];

/**
 * Stable visual kind index. Special target ids (`bomb-*`, `freeze-*`, `frenzy-*`, `boss-*`)
 * or explicit `fruitType` values map to their dedicated authored meshes/textures;
 * normal fruits hash stably across the 5 fruit species (`0..4`).
 */
export function fruitKindIndex(fruitId: string, fruitType?: string): number {
  if (fruitType === 'bomb' || fruitId.startsWith('bomb-') || fruitId === 'bomb') {
    return BOMB_KIND_INDEX;
  }
  if (fruitType === 'freeze' || fruitId.startsWith('freeze-') || fruitId === 'freeze') {
    return FREEZE_KIND_INDEX;
  }
  if (fruitType === 'frenzy' || fruitId.startsWith('frenzy-') || fruitId === 'frenzy') {
    return FRENZY_KIND_INDEX;
  }
  if (fruitType === 'boss' || fruitId.startsWith('boss-') || fruitId === 'boss') {
    return BOSS_KIND_INDEX;
  }
  let sum = 0;
  for (let index = 0; index < fruitId.length; index += 1) {
    sum += fruitId.charCodeAt(index);
  }
  return sum % normalFruitKindCount;
}

export interface AuthoredMeshData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export interface AuthoredFruit {
  kind: FruitKindName;
  whole: AuthoredMeshData;
  halfSkin: AuthoredMeshData;
  halfFlesh: AuthoredMeshData;
}

interface ProfilePoint {
  y: number;
  radius: number;
}

const profileRings = 17;

const appleProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.08 + t * (Math.PI - 0.16);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Classic round apple silhouette with broader upper shoulder and subtle top/bottom dimple.
  const dimple = 1 - 0.05 * Math.pow(Math.abs(cos), 4);
  const y = -0.495 * cos * dimple;
  const shoulder = 0.96 + 0.07 * sin - 0.05 * cos;
  const radius = 0.48 * sin * shoulder;
  return { y, radius };
});

const citrusProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.07 + t * (Math.PI - 0.14);
  // Smooth oblate citrus / orange sphere.
  const y = -0.46 * Math.cos(theta);
  const radius = 0.5 * Math.sin(theta);
  return { y, radius };
});

const melonProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.07 + t * (Math.PI - 0.14);
  // Full, rounded watermelon ellipsoid.
  const y = -0.49 * Math.cos(theta);
  const radius = 0.5 * Math.pow(Math.sin(theta), 0.9);
  return { y, radius };
});

const mangoProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.07 + t * (Math.PI - 0.14);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Elongated tropical mango ovoid with fuller upper crown and tapered lower tip.
  const y = -0.5 * cos;
  const taper = 0.95 - 0.08 * cos;
  const radius = 0.45 * sin * taper;
  return { y, radius };
});

const plumProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.075 + t * (Math.PI - 0.15);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Plump stone-fruit silhouette with subtle cleft dimple at the poles.
  const cleft = 1 - 0.04 * Math.pow(Math.abs(cos), 3);
  const y = -0.475 * cos * cleft;
  const radius = 0.485 * sin * (0.98 + 0.04 * Math.sin(theta));
  return { y, radius };
});

const bombProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.06 + t * (Math.PI - 0.12);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Cast-iron bomb sphere with raised top fuse collar near the north pole (index >= 13).
  const fuseCollar = index >= 13 ? 0.095 * (1 - Math.abs(t - 0.88) / 0.14) : 0;
  const y = -0.49 * cos;
  const radius = Math.max(0.06, 0.465 * sin + Math.max(0, fuseCollar));
  return { y, radius };
});

const freezeProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.065 + t * (Math.PI - 0.13);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Faceted glacial frost crystal fruit with subtle equatorial ridge.
  const ridge = 1 + 0.065 * Math.pow(sin, 4);
  const y = -0.505 * cos;
  const radius = 0.46 * sin * ridge;
  return { y, radius };
});

const frenzyProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.065 + t * (Math.PI - 0.13);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Crowned golden pomegranate / star-berry silhouette with regal upper calyx flare.
  const crownFlare = index >= 12 ? 0.075 * Math.max(0, 1 - Math.abs(t - 0.86) / 0.16) : 0;
  const y = -0.495 * cos;
  const radius = Math.max(0.06, 0.48 * sin * (0.98 + 0.04 * sin) + crownFlare);
  return { y, radius };
});

const bossProfile: readonly ProfilePoint[] = Array.from({ length: profileRings }, (_, index) => {
  const t = index / (profileRings - 1);
  const theta = 0.06 + t * (Math.PI - 0.12);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  // Heavy-shouldered Royal Boss Pomegranate with pronounced upper calyx crown.
  const crownFlare = index >= 12 ? 0.105 * Math.max(0, 1 - Math.abs(t - 0.87) / 0.15) : 0;
  const shoulder = 1.02 + 0.05 * Math.sin(theta * 2);
  const y = -0.5 * cos;
  const radius = Math.max(0.07, 0.49 * sin * shoulder + crownFlare);
  return { y, radius };
});

const profiles: readonly (readonly ProfilePoint[])[] = [
  appleProfile,
  citrusProfile,
  melonProfile,
  mangoProfile,
  plumProfile,
  bombProfile,
  freezeProfile,
  frenzyProfile,
  bossProfile,
];

const wholeSegments = 28;
const halfSegments = 18;

/** Flesh sits on the front cut plane of the sealed half-fruit dome. */
const fleshZ = 0.04;
const fleshCutRatio = 0.76;
const splatterRadius = 0.5;
const splatterSegments = 24;

export function authoredFruit(kindIndex: number): AuthoredFruit {
  const kind = kindIndex >= 0 && kindIndex < fruitKindCount ? kindIndex : 0;
  const profile = profiles[kind] ?? appleProfile;
  const name = fruitKindNames[kind] ?? 'apple';
  return {
    kind: name,
    whole: lathe(profile, wholeSegments, 0, Math.PI * 2),
    halfSkin: halfDome(profile, halfSegments, fleshZ, fleshCutRatio),
    halfFlesh: fleshFromProfile(profile, fleshZ, fleshCutRatio),
  };
}

/** Front-facing circular disc mesh used for background juice splatters. */
export function authoredSplatterDisc(): AuthoredMeshData {
  const positions = [0, 0, 0];
  const normals = [0, 0, 1];
  const uvs = [0.5, 0.5];
  const indices: number[] = [];
  for (let step = 0; step <= splatterSegments; step += 1) {
    const angle = (Math.PI * 2 * step) / splatterSegments;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    positions.push(cos * splatterRadius, sin * splatterRadius, 0);
    normals.push(0, 0, 1);
    uvs.push(0.5 + 0.5 * cos, 0.5 + 0.5 * sin);
  }
  for (let step = 1; step <= splatterSegments; step += 1) {
    indices.push(0, step, step + 1);
  }
  return { positions, normals, uvs, indices };
}

/** Unit 1x1 front-facing quad mesh (`[-0.5, 0.5]`) for the dojo wood backdrop. */
export function authoredBackdropQuad(): AuthoredMeshData {
  return {
    positions: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    uvs: [0, 0, 1, 0, 1, 1, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
  };
}

function lathe(
  profile: readonly ProfilePoint[],
  segments: number,
  angleStart: number,
  angleSweep: number,
  zBias = 0,
  zScale = 1,
): AuthoredMeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const columns = segments + 1;
  const lastRing = Math.max(1, profile.length - 1);

  for (let ring = 0; ring < profile.length; ring += 1) {
    const point = profile[ring];
    const previous = profile[Math.max(0, ring - 1)];
    const next = profile[Math.min(profile.length - 1, ring + 1)];
    if (!point || !previous || !next) {
      continue;
    }
    const normal = profileNormal(previous, next);
    const v = ring / lastRing;
    for (let column = 0; column <= segments; column += 1) {
      const u = column / segments;
      const angle = angleStart + angleSweep * u;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      positions.push(cosine * point.radius, point.y, sine * point.radius * zScale + zBias);
      normals.push(cosine * normal.radius, normal.y, sine * normal.radius);
      uvs.push(u, v);
    }
  }

  const rings = profile.length;
  for (let ring = 0; ring < rings - 1; ring += 1) {
    for (let column = 0; column < segments; column += 1) {
      const a = ring * columns + column;
      const b = a + 1;
      const c = a + columns;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return { positions, normals, uvs, indices };
}

function profileNormal(previous: ProfilePoint, next: ProfilePoint): { radius: number; y: number } {
  const dy = next.y - previous.y;
  const dr = next.radius - previous.radius;
  const length = Math.hypot(dy, -dr);
  if (!(length > 0)) {
    return { radius: 1, y: 0 };
  }
  return { radius: dy / length, y: -dr / length };
}

/**
 * Closed 3D half-fruit skin dome. `column = 0` (`x = 0`) seals the inner cut
 * spine at `z = cutZ`, the middle columns wrap around the back out to the full
 * outer radius `point.radius`, and `column = segments` curves forward to seal
 * directly onto the outer rim of `fleshFromProfile` (`x = point.radius * cutRatio, z = cutZ`).
 */
function halfDome(
  profile: readonly ProfilePoint[],
  segments: number,
  cutZ: number,
  cutRatio: number,
): AuthoredMeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const columns = segments + 1;
  const lastRing = Math.max(1, profile.length - 1);
  const backSplit = 0.65;

  for (let ring = 0; ring < profile.length; ring += 1) {
    const point = profile[ring];
    const previous = profile[Math.max(0, ring - 1)];
    const next = profile[Math.min(profile.length - 1, ring + 1)];
    if (!point || !previous || !next) {
      continue;
    }
    const normal = profileNormal(previous, next);
    const v = ring / lastRing;
    for (let column = 0; column <= segments; column += 1) {
      const u = column / segments;
      let x = 0;
      let z = cutZ;
      let nxFactor = 1;
      let nzFactor = 0;
      if (u <= backSplit) {
        const t = u / backSplit;
        const theta = t * (Math.PI * 0.5);
        x = point.radius * Math.sin(theta);
        z = cutZ * (1 - t) - point.radius * 0.42 * Math.sin(t * Math.PI);
        nxFactor = Math.sin(theta);
        nzFactor = -Math.cos(theta);
      } else {
        const s = (u - backSplit) / (1 - backSplit);
        const phi = s * (Math.PI * 0.5);
        const xRatio = 1 - (1 - cutRatio) * (1 - Math.cos(phi));
        x = point.radius * xRatio;
        z = cutZ * Math.sin(phi);
        nxFactor = Math.cos(phi * 0.7);
        nzFactor = Math.sin(phi * 0.7);
      }
      positions.push(x, point.y, z);
      const rawNx = normal.radius * nxFactor;
      const rawNy = normal.y;
      const rawNz = normal.radius * nzFactor;
      const nLen = Math.hypot(rawNx, rawNy, rawNz);
      if (nLen > 0) {
        normals.push(rawNx / nLen, rawNy / nLen, rawNz / nLen);
      } else {
        normals.push(1, 0, 0);
      }
      uvs.push(u * 0.5, v);
    }
  }

  const rings = profile.length;
  for (let ring = 0; ring < rings - 1; ring += 1) {
    for (let column = 0; column < segments; column += 1) {
      const a = ring * columns + column;
      const b = a + 1;
      const c = a + columns;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return { positions, normals, uvs, indices };
}

/**
 * Front-facing cut interior built from the fruit profile so its outer rim
 * `(point.radius * cutRatio, point.y, z)` seals watertight against `halfDome`,
 * leaving the outer 3D rind crescent (`cutRatio .. 1.0`) visible around the cut.
 */
function fleshFromProfile(
  profile: readonly ProfilePoint[],
  z: number,
  cutRatio: number,
): AuthoredMeshData {
  const positions = [0, 0, z];
  const normals = [0, 0, 1];
  const uvs = [0.5, 0.5];
  const indices: number[] = [];
  for (let ring = 0; ring < profile.length; ring += 1) {
    const point = profile[ring];
    if (!point) {
      continue;
    }
    const rx = point.radius * cutRatio;
    positions.push(rx, point.y, z);
    normals.push(0, 0, 1);
    const angle = Math.atan2(point.y, point.radius);
    uvs.push(0.5 + 0.5 * Math.cos(angle), 0.5 + 0.5 * Math.sin(angle));
  }
  const rimCount = profile.length;
  for (let step = 1; step < rimCount; step += 1) {
    indices.push(0, step, step + 1);
  }
  return { positions, normals, uvs, indices };
}
