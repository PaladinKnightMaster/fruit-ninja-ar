import type { RandomSource } from '@camera-slice/contracts';
import type { FruitMotionConfig } from './config';
import { solveLaunchVelocityForApex } from './wave-motion';

export const BOMB_TARGET_TYPE = 'bomb' as const;
export const FREEZE_TARGET_TYPE = 'freeze' as const;
export const FRENZY_TARGET_TYPE = 'frenzy' as const;

/** Score penalty applied when a `bomb` hazard is sliced (clamped at 0 total score). */
export const bombSliceScorePenalty = 5;

/** Simulated duration of the Freeze slow-motion power-up (`4.5s` real clock time at `0.45x` step). */
export const freezeRealDurationMs = 4_500;

/** Kinematics integration scale while Freeze slow-motion is active. */
export const freezeTimeScale = 0.45;

/** Duration of a Frenzy fruit burst (`3.6s`). */
export const frenzyRealDurationMs = 3_600;

/** Spawn interval multiplier during Frenzy (`0.38x` -> rapid bomb-free fruit salvo). */
export const frenzySpawnIntervalScale = 0.38;

export interface SpecialEffectState {
  readonly freezeRemainingMs: number;
  readonly frenzyRemainingMs: number;
  readonly freezeActive: boolean;
  readonly frenzyActive: boolean;
  readonly timeScale: number;
}

export function isBombType(type: string | undefined): boolean {
  return type === BOMB_TARGET_TYPE;
}

export function isFreezeType(type: string | undefined): boolean {
  return type === FREEZE_TARGET_TYPE;
}

export function isFrenzyType(type: string | undefined): boolean {
  return type === FRENZY_TARGET_TYPE;
}

export function isSpecialFruitType(type: string | undefined): boolean {
  return type === BOMB_TARGET_TYPE || type === FREEZE_TARGET_TYPE || type === FRENZY_TARGET_TYPE;
}

/**
 * Assigns target types to a freshly generated wave when `specialTargets` is enabled:
 * - During active Frenzy, all targets stay normal fruit (bomb-free bonus shower).
 * - Before `6s` elapsed, no bombs spawn so the player settles into hand tracking.
 * - Multi-fruit waves (`>= 2`) have a `~22%` chance (`~28%` in Blitz) for one slot to be a `bomb`
 *   with a wider lateral separation from sibling fruits, or a `~14%` chance to spawn a `freeze`
 *   or `frenzy` power-up fruit (when neither power-up is currently active).
 */
export function assignWaveSpecialTypes(
  waveLength: number,
  random: RandomSource,
  elapsedRoundMs: number,
  options: { freezeActive: boolean; frenzyActive: boolean },
): string[] {
  const types = Array.from({ length: waveLength }, () => 'target');
  if (waveLength <= 0 || options.frenzyActive) {
    return types;
  }

  const powerupAvailable = !options.freezeActive && !options.frenzyActive && elapsedRoundMs >= 5_000;
  const roll = random.next();

  if (powerupAvailable && roll < 0.14) {
    const slot = Math.min(waveLength - 1, Math.floor(random.next() * waveLength));
    types[slot] = random.next() < 0.55 ? FREEZE_TARGET_TYPE : FRENZY_TARGET_TYPE;
    return types;
  }

  const bombChance = elapsedRoundMs >= 40_000 ? 0.34 : elapsedRoundMs >= 15_000 ? 0.28 : 0.2;
  if (elapsedRoundMs >= 6_000 && waveLength >= 2 && roll < 0.14 + bombChance) {
    const slot = Math.min(waveLength - 1, Math.floor(random.next() * waveLength));
    types[slot] = BOMB_TARGET_TYPE;
  }

  return types;
}

/**
 * Generates an immediate 3-fruit celebratory fan wave when a `frenzy` fruit is sliced,
 * arcing cleanly across left, center, and right lanes with zero bombs.
 */
export function buildFrenzyBurstSpecs(
  motion: FruitMotionConfig,
  gravity: number,
  fixedStepMs: number,
  random: RandomSource,
): { position: { x: number; y: number }; velocity: { x: number; y: number }; angularVelocity: number }[] {
  const lanes: readonly [number, number, number][] = [
    [0.18, 0.34, 0.24],
    [0.5, 0.5, 0.18],
    [0.82, 0.66, 0.24],
  ];
  return lanes.map(([spawnX, apexX, baseApexY], index) => {
    const jitterX = (random.next() - 0.5) * 0.04;
    const jitterY = (random.next() - 0.5) * 0.03;
    const start = {
      x: Math.max(0.14, Math.min(0.86, spawnX + jitterX)),
      y: motion.spawnY + index * 0.05,
    };
    const apex = {
      x: Math.max(0.22, Math.min(0.78, apexX + jitterX)),
      y: Math.max(0.16, Math.min(0.36, baseApexY + jitterY)),
    };
    const velocity = solveLaunchVelocityForApex(start, apex, gravity, fixedStepMs);
    const spinSign = index % 2 === 0 ? 1 : -1;
    const maxSpin = Math.max(Math.abs(motion.angularVelocityMin), Math.abs(motion.angularVelocityMax));
    return {
      position: start,
      velocity,
      angularVelocity: spinSign * maxSpin * 0.72,
    };
  });
}
