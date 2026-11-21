/**
 * Authored fruit states. ADR-016: the whole fruit and the sliced half are
 * separate meshes. Nothing here cuts a mesh at runtime.
 *
 * Local space matches a PlayCanvas sphere of radius 0.5 so the existing
 * gameplay-radius scale still fits the collider. +Z points toward the camera.
 */

export const fruitKindCount = 3;

export const fruitKindNames = ['apple', 'citrus', 'melon'] as const;

export type FruitKindName = (typeof fruitKindNames)[number];

/** Stable visual variety. The index is not a gameplay type and is not a collider. */
export function fruitKindIndex(fruitId: string): number {
  let sum = 0;
  for (let index = 0; index < fruitId.length; index += 1) {
    sum += fruitId.charCodeAt(index);
  }
  return sum % fruitKindCount;
}

export interface AuthoredMeshData {
  positions: number[];
  normals: number[];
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
  // Plump spherical apple with fuller upper shoulder and tapered base.
  const y = -0.47 * cos * (1 - 0.06 * sin * sin);
  const radius = 0.49 * sin * (0.96 + 0.06 * sin - 0.05 * cos);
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

const profiles: readonly (readonly ProfilePoint[])[] = [appleProfile, citrusProfile, melonProfile];

const wholeSegments = 28;
const halfSegments = 18;
const fleshSegments = 20;

/** Flesh sits just in front of the skin so the cut reads from the orthographic camera. */
const fleshZ = 0.04;
const fleshRadius = 0.44;

export function authoredFruit(kindIndex: number): AuthoredFruit {
  const kind = kindIndex >= 0 && kindIndex < fruitKindCount ? kindIndex : 0;
  const profile = profiles[kind] ?? appleProfile;
  const name = fruitKindNames[kind] ?? 'apple';
  return {
    kind: name,
    whole: lathe(profile, wholeSegments, 0, Math.PI * 2),
    halfSkin: lathe(profile, halfSegments, -Math.PI / 2, Math.PI, -0.22, 0.4),
    halfFlesh: fleshSemicircle(fleshRadius, fleshSegments, fleshZ),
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
  const indices: number[] = [];
  const columns = segments + 1;

  for (let ring = 0; ring < profile.length; ring += 1) {
    const point = profile[ring];
    const previous = profile[Math.max(0, ring - 1)];
    const next = profile[Math.min(profile.length - 1, ring + 1)];
    if (!point || !previous || !next) {
      continue;
    }
    const normal = profileNormal(previous, next);
    for (let column = 0; column <= segments; column += 1) {
      const angle = angleStart + angleSweep * (column / segments);
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      positions.push(cosine * point.radius, point.y, sine * point.radius * zScale + zBias);
      normals.push(cosine * normal.radius, normal.y, sine * normal.radius);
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

  return { positions, normals, indices };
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

/** Front-facing semicircle. The flat edge is the authored cut. */
function fleshSemicircle(radius: number, segments: number, z: number): AuthoredMeshData {
  const positions = [0, 0, z];
  const normals = [0, 0, 1];
  const indices: number[] = [];
  for (let step = 0; step <= segments; step += 1) {
    const angle = -Math.PI / 2 + (Math.PI * step) / segments;
    positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
    normals.push(0, 0, 1);
  }
  for (let step = 1; step <= segments; step += 1) {
    indices.push(0, step, step + 1);
  }
  return { positions, normals, indices };
}
