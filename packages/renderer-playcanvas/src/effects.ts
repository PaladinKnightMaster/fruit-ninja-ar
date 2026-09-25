/**
 * Age of a pooled split, in milliseconds, from the presentation clock.
 * `hideAtMs` was stamped as `born + durationMs`. This does not extend the slice.
 */
export function feedbackAgeMs(hideAtMs: number, nowMs: number, durationMs: number): number | null {
  if (!Number.isFinite(hideAtMs) || !Number.isFinite(nowMs) || !Number.isFinite(durationMs)) {
    return null;
  }
  const ageMs = durationMs - (hideAtMs - nowMs);
  if (!Number.isFinite(ageMs)) {
    return null;
  }
  return ageMs;
}

/**
 * Fixed spark directions in gameplay space. Slot picks one.
 * The offset is presentation drift, not a physics velocity.
 */
const sparkDirections: readonly (readonly [number, number])[] = [
  [1, 0.2],
  [-0.25, 1],
  [-1, -0.15],
  [0.2, -1],
];

export function sparkOffset(
  slot: number,
  ageMs: number,
  speedPerMs: number,
): { x: number; y: number } | null {
  if (!Number.isFinite(ageMs) || ageMs < 0 || !Number.isFinite(speedPerMs) || speedPerMs < 0) {
    return null;
  }
  const directionCount = sparkDirections.length;
  if (directionCount === 0) {
    return null;
  }
  const direction = sparkDirections[slot % directionCount];
  if (!direction) {
    return null;
  }
  const [dx, dy] = direction;
  const length = Math.hypot(dx, dy);
  if (!(length > 0)) {
    return null;
  }
  const distance = speedPerMs * ageMs;
  return { x: (dx / length) * distance, y: (dy / length) * distance };
}
