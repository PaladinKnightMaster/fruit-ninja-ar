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
  // Classic apple silhouette: broader upper shoulder, tapered base, and top/bottom dimple.
  const dimple = 1 - 0.12 * Math.pow(Math.abs(cos), 3);
  const y = -0.46 * cos * dimple;
  const shoulder = 0.94 + 0.11 * sin - 0.08 * cos;
  const radius = 0.49 * sin * shoulder;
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
const fleshRadius = 0.48;
const splatterRadius = 0.5;
const splatterSegments = 24;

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

/** Front-facing semicircle. The flat edge is the authored cut. */
function fleshSemicircle(radius: number, segments: number, z: number): AuthoredMeshData {
  const positions = [0, 0, z];
  const normals = [0, 0, 1];
  const uvs = [0.5, 0.5];
  const indices: number[] = [];
  for (let step = 0; step <= segments; step += 1) {
    const angle = -Math.PI / 2 + (Math.PI * step) / segments;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    positions.push(cos * radius, sin * radius, z);
    normals.push(0, 0, 1);
    uvs.push(0.5 + 0.5 * cos, 0.5 + 0.5 * sin);
  }
  for (let step = 1; step <= segments; step += 1) {
    indices.push(0, step, step + 1);
  }
  return { positions, normals, uvs, indices };
}
