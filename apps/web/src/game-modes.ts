export type GameModeId = 'arcade' | 'classic' | 'zen';

export interface GameModeDescriptor {
  readonly id: GameModeId;
  readonly label: string;
  readonly subtitle: string;
  readonly roundDurationMs: number;
  readonly maxStrikes: number;
  /** When false (`zen`), missed fruits never add strikes or end the round early. */
  readonly strikesEnabled: boolean;
  /** When false (`classic`), the round has no countdown limit and runs until 3 strikes. */
  readonly timerEnabled: boolean;
  /** Enables Dojo Bombs, Freeze Slow-Mo, and Frenzy Burst targets (`arcade` & `classic`). */
  readonly specialTargets: boolean;
}

export const gameModes: Readonly<Record<GameModeId, GameModeDescriptor>> = {
  arcade: {
    id: 'arcade',
    label: 'Arcade · 60s',
    subtitle: '60s blitz + Freeze, Frenzy & Dojo Bombs',
    roundDurationMs: 60_000,
    maxStrikes: 3,
    strikesEnabled: true,
    timerEnabled: true,
    specialTargets: true,
  },
  classic: {
    id: 'classic',
    label: 'Classic · Endless',
    subtitle: 'Survive until 3 strikes — avoid Bombs!',
    roundDurationMs: 3_600_000,
    maxStrikes: 3,
    strikesEnabled: true,
    timerEnabled: false,
    specialTargets: true,
  },
  zen: {
    id: 'zen',
    label: 'Zen · 90s',
    subtitle: '90s pure slicing — no strikes, no bombs',
    roundDurationMs: 90_000,
    maxStrikes: 3,
    strikesEnabled: false,
    timerEnabled: true,
    specialTargets: false,
  },
};

export const gameModeOrder: readonly GameModeId[] = ['arcade', 'classic', 'zen'];

export type DojoRankGrade = 'S' | 'A' | 'B' | 'C';

export interface DojoRankSummary {
  readonly grade: DojoRankGrade;
  readonly title: string;
}

/**
 * Computes the Dojo Rank (`S` / `A` / `B` / `C`) from total round score and accuracy.
 */
export function computeDojoRank(
  totalScore: number,
  accuracyPercent: number | null,
): DojoRankSummary {
  const safeScore = Number.isFinite(totalScore) && totalScore > 0 ? Math.trunc(totalScore) : 0;
  const acc = accuracyPercent !== null && Number.isFinite(accuracyPercent) ? accuracyPercent : 0;

  if (safeScore >= 45 && acc >= 80) {
    return { grade: 'S', title: 'GRANDMASTER NINJA' };
  }
  if (safeScore >= 28 || (safeScore >= 22 && acc >= 85)) {
    return { grade: 'A', title: 'MASTER BLADE' };
  }
  if (safeScore >= 12) {
    return { grade: 'B', title: 'DOJO DISCIPLE' };
  }
  return { grade: 'C', title: 'NOVICE SLICER' };
}
