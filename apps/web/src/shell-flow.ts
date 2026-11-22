/** Menu choice that asks for the camera, then slices with the index finger. */
export const cameraChoiceLabel = 'Start camera and move your index finger to slice.';

/** Menu choice that slices with the cursor and does not open the camera. */
export const mouseChoiceLabel = 'Drag the cursor to slice.';

export type ShellPhase = 'menu' | 'playing' | 'results';

export type RoundEndReason = 'manual' | 'strikes' | 'time-up';

export interface RoundResultsOptions {
  bestCombo?: number;
  comboBonusScore?: number;
  missedFruits?: number;
  endReason?: RoundEndReason;
  bestScore?: number;
  isNewBest?: boolean;
}

/**
 * Pure accuracy percentage (`0..100`) across resolved fruits, or `null` when
 * no fruits were sliced or missed yet.
 */
export function roundAccuracyPercent(sliced: number, missed: number): number | null {
  const safeSliced = Number.isFinite(sliced) && sliced > 0 ? Math.trunc(sliced) : 0;
  const safeMissed = Number.isFinite(missed) && missed > 0 ? Math.trunc(missed) : 0;
  const total = safeSliced + safeMissed;
  if (total <= 0) {
    return null;
  }
  return Math.round((safeSliced / total) * 100);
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

  if (options.missedFruits !== undefined) {
    const accuracy = roundAccuracyPercent(sliced, options.missedFruits);
    if (accuracy !== null) {
      parts.push(`Accuracy: ${accuracy}%.`);
    }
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
