/** The one onboarding sentence. Player-facing, not a developer control. */
export const menuInstruction = 'Use your index finger to slice.';

export type ShellPhase = 'menu' | 'playing' | 'results';

/** Results copy. `score` is the session total. A miss does not increase it. */
export function resultsSummary(score: number): string {
  const sliced = Number.isFinite(score) && score > 0 ? Math.trunc(score) : 0;
  if (sliced === 1) {
    return 'You sliced 1 fruit.';
  }
  return `You sliced ${sliced} fruits.`;
}
