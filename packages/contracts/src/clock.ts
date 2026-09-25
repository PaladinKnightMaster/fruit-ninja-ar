/**
 * Millisecond clock injected into simulation.
 * A deterministic implementation belongs in tests, not in this package.
 */
export interface GameClock {
  nowMs(): number;
}
