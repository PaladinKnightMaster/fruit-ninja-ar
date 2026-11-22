/** Menu choice that asks for the camera, then slices with the index finger. */
export const cameraChoiceLabel = 'Start camera and move your index finger to slice.';

/** Menu choice that slices with the cursor and does not open the camera. */
export const mouseChoiceLabel = 'Drag the cursor to slice.';

export type ShellPhase = 'menu' | 'playing' | 'results';

export type RoundEndReason = 'manual' | 'strikes' | 'time-up';

export interface RoundResultsOptions {
  bestCombo?: number;
  comboBonusScore?: number;
  endReason?: RoundEndReason;
  bestScore?: number;
  isNewBest?: boolean;
}

/** Results copy. `score` is the sliced-fruit count; `comboBonusScore` adds multi-slice bonus points. */
export function resultsSummary(
  score: number,
  comboOrOptions: number | RoundResultsOptions = 0,
): string {
  const sliced = Number.isFinite(score) && score > 0 ? Math.trunc(score) : 0;
  const options: RoundResultsOptions =
    typeof comboOrOptions === 'number' ? { bestCombo: comboOrOptions } : comboOrOptions;

  let prefix = '';
  if (options.endReason === 'strikes') {
    prefix = 'Three misses! ';
  } else if (options.endReason === 'time-up') {
    prefix = 'Time up! ';
  }

  const base = `${prefix}${sliced === 1 ? 'You sliced 1 fruit.' : `You sliced ${sliced} fruits.`}`;
  const parts = [base];

  const streak =
    options.bestCombo !== undefined && Number.isFinite(options.bestCombo)
      ? Math.trunc(options.bestCombo)
      : 0;
  if (streak >= 2) {
    parts.push(`Best combo: ×${streak}!`);
  }

  const comboBonus =
    options.comboBonusScore !== undefined && Number.isFinite(options.comboBonusScore) && options.comboBonusScore > 0
      ? Math.trunc(options.comboBonusScore)
      : 0;
  const totalScore = sliced + comboBonus;
  if (comboBonus > 0) {
    parts.push(`Combo bonus: +${comboBonus} (${totalScore} pts).`);
  }

  const bestScore =
    options.bestScore !== undefined && Number.isFinite(options.bestScore)
      ? Math.trunc(options.bestScore)
      : 0;
  if (options.isNewBest && totalScore > 0) {
    parts.push('New best!');
  } else if (bestScore > totalScore) {
    parts.push(`Best: ${bestScore}.`);
  }

  return parts.join(' ');
}
