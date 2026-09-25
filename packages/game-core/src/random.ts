import type { RandomSource } from '@camera-slice/contracts';

/**
 * Mulberry32 generator. `next` returns a value in [0, 1).
 * The same uint32 seed produces the same sequence.
 */
export class SeededRandomSource implements RandomSource {
  #state: number;

  constructor(seed: number) {
    if (!Number.isFinite(seed)) {
      throw new Error('SeededRandomSource requires a finite seed');
    }
    this.#state = seed >>> 0;
  }

  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
