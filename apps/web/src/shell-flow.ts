/** Menu choice that asks for the camera, then slices with the index finger. */
export const cameraChoiceLabel = 'Start camera and move your index finger to slice.';

/** Menu choice that slices with the cursor and does not open the camera. */
export const mouseChoiceLabel = 'Drag the cursor to slice.';

export type ShellPhase = 'menu' | 'playing' | 'results';

/** Results copy. `score` is the session total. A miss does not increase it. */
export function resultsSummary(score: number, bestCombo = 0): string {
  const sliced = Number.isFinite(score) && score > 0 ? Math.trunc(score) : 0;
  const base = sliced === 1 ? 'You sliced 1 fruit.' : `You sliced ${sliced} fruits.`;
  const streak = Number.isFinite(bestCombo) ? Math.trunc(bestCombo) : 0;
  if (streak >= 2) {
    return `${base} Best combo: ×${streak}!`;
  }
  return base;
}
