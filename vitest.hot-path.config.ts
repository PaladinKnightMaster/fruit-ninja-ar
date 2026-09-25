import { defineConfig } from 'vitest/config';

/**
 * Runs the hot-path measurement script. It is not part of `pnpm test`.
 * The script prints times and does not assert a wall-clock budget.
 */
export default defineConfig({
  test: {
    include: ['packages/game-core/scripts/measure-hot-path.ts'],
    passWithNoTests: true,
    reporters: ['dot'],
  },
});
