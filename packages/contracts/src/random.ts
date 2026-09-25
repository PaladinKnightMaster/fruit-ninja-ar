/**
 * Unit-interval random source. `next()` returns a value in [0, 1).
 * Replay and tests inject a seeded implementation. This package does not.
 */
export interface RandomSource {
  next(): number;
}
