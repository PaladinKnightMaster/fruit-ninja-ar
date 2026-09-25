import type { GameClock } from '@camera-slice/contracts';

/**
 * Millisecond clock for tests and replay.
 * Time changes only through `advance`, so a run can be repeated exactly.
 */
export class DeterministicClock implements GameClock {
  #timeMs: number;

  constructor(startMs = 0) {
    if (!Number.isFinite(startMs)) {
      throw new Error('DeterministicClock requires a finite start time');
    }
    this.#timeMs = startMs;
  }

  nowMs(): number {
    return this.#timeMs;
  }

  advance(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) {
      throw new Error('DeterministicClock.advance requires a finite non-negative delta');
    }
    this.#timeMs += deltaMs;
  }
}
