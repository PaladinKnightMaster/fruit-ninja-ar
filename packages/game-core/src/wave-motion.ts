import type { RandomSource } from '@camera-slice/contracts';
import type { FruitMotionConfig } from './config';

export type WavePatternKind = 'cascade' | 'crisscross' | 'fountain';

export interface WaveFruitLaunchSpec {
  pattern: WavePatternKind;
  position: { x: number; y: number };
  velocity: { x: number; y: number };
  angularVelocity: number;
  targetApex: { x: number; y: number };
}

function lerp(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Distinct apex height bands (in normalized gameplay Y where 0 is top and 0.5 is center).
 * Every band peaks strictly above center (`y < 0.5`) while giving multi-fruit waves
 * visibly separated low, medium, and high arcs.
 */
const APEX_HEIGHT_BANDS: readonly (readonly [number, number])[] = [
  [0.16, 0.21], // High lofty arc near top of play area
  [0.28, 0.34], // Mid-screen arc
  [0.4, 0.45], // Low quick arc above center
];

const PATTERNS: readonly WavePatternKind[] = ['cascade', 'crisscross', 'fountain'];

/**
 * Solves initial velocity `(vx, vy)` so a fruit launched from `(spawnX, spawnY)`
 * under downward `gravity` peaks near `(apexX, apexY)`.
 */
export function solveLaunchVelocityForApex(
  spawn: { x: number; y: number },
  targetApex: { x: number; y: number },
  gravity: number,
  fixedStepMs: number,
): { x: number; y: number } {
  const verticalRise = Math.max(0.15, spawn.y - targetApex.y);
  // Semi-implicit Euler steps velocity before position each tick, which reduces peak
  // height by roughly half a gravity step (`0.5 * g * dt * v0`). Adding `0.5 * g * dt`
  // keeps the discrete peak aligned with `targetApex.y`.
  const speedY = Math.sqrt(2 * gravity * verticalRise) + 0.5 * gravity * fixedStepMs;
  const timeToApexMs = speedY / gravity;
  const vx = timeToApexMs > 0 ? (targetApex.x - spawn.x) / timeToApexMs : 0;
  return {
    x: vx,
    y: -speedY,
  };
}

function pickSpin(motion: FruitMotionConfig, random: RandomSource, directionSign: number): number {
  const maxMag = Math.max(Math.abs(motion.angularVelocityMin), Math.abs(motion.angularVelocityMax));
  const minMag = Math.max(0.0012, maxMag * 0.38);
  const mag = lerp(minMag, maxMag, random.next());
  return directionSign * mag;
}

export type WavePacingPhase = 'opening' | 'mid' | 'blitz';

export interface WavePacingProfile {
  phase: WavePacingPhase;
  intervalScale: number;
  singleThreshold: number;
  doubleThreshold: number;
}

/**
 * Progressive 60s arcade round pacing:
 * - Opening (`0..15s`): steady cadence (`1.0x`), 30% solo / 42% double / 28% triple
 * - Mid-Round (`15..40s`): brisker cadence (`0.85x`), 22% solo / 42% double / 36% triple
 * - Final Blitz (`40s+`): high-energy finale (`0.72x`), 12% solo / 40% double / 48% triple
 */
export function wavePacingForElapsedMs(elapsedRoundMs = 0): WavePacingProfile {
  const safeMs = Number.isFinite(elapsedRoundMs) && elapsedRoundMs >= 0 ? elapsedRoundMs : 0;
  if (safeMs >= 40_000) {
    return {
      phase: 'blitz',
      intervalScale: 0.72,
      singleThreshold: 0.12,
      doubleThreshold: 0.52,
    };
  }
  if (safeMs >= 15_000) {
    return {
      phase: 'mid',
      intervalScale: 0.85,
      singleThreshold: 0.22,
      doubleThreshold: 0.64,
    };
  }
  return {
    phase: 'opening',
    intervalScale: 1,
    singleThreshold: 0.3,
    doubleThreshold: 0.72,
  };
}

/**
 * Generates a choreographed wave motion graph of `1..maxWave` fruits with:
 * - staggered starter positions (`spawnX`, stepped `spawnY` lead),
 * - stratified max heights (`targetApex.y` across high / mid / low bands),
 * - pattern-specific lateral trajectories (`cascade`, `crisscross`, `fountain`),
 * - progressive multi-fruit wave density as `elapsedRoundMs` advances.
 */
export function buildWaveMotionGraph(
  motion: FruitMotionConfig,
  gravity: number,
  fixedStepMs: number,
  maxWave: number,
  random: RandomSource,
  elapsedRoundMs = 0,
): WaveFruitLaunchSpec[] {
  const pacing = wavePacingForElapsedMs(elapsedRoundMs);
  const waveRoll = random.next();
  const waveSize =
    waveRoll < pacing.singleThreshold
      ? 1
      : waveRoll < pacing.doubleThreshold
        ? Math.min(2, maxWave)
        : Math.min(3, maxWave);

  const patternIndex = Math.min(
    PATTERNS.length - 1,
    Math.floor(random.next() * PATTERNS.length),
  );
  const pattern: WavePatternKind = PATTERNS[patternIndex] ?? 'cascade';
  const directionFlip = random.next() < 0.5;

  // Single-fruit toss: full range of starter X, target apex X, and height tiers
  // so solo tosses also vary in max height and arc curvature.
  if (waveSize === 1) {
    const bandIndex = Math.min(
      APEX_HEIGHT_BANDS.length - 1,
      Math.floor(random.next() * APEX_HEIGHT_BANDS.length),
    );
    const band = APEX_HEIGHT_BANDS[bandIndex] ?? [0.24, 0.38];
    const spawnX = lerp(motion.spawnXMin, motion.spawnXMax, random.next());
    const spawnY = motion.spawnY;
    const apexX = clamp(
       0.5 + (0.5 - spawnX) * 0.35 + lerp(-0.14, 0.14, random.next()),
      0.24,
      0.76,
    );
    const apexY = lerp(band[0], band[1], random.next());
    const velocity = solveLaunchVelocityForApex(
      { x: spawnX, y: spawnY },
      { x: apexX, y: apexY },
      gravity,
      fixedStepMs,
    );
    return [
      {
        pattern,
        position: { x: spawnX, y: spawnY },
        velocity,
        angularVelocity: pickSpin(motion, random, directionFlip ? -1 : 1),
        targetApex: { x: apexX, y: apexY },
      },
    ];
  }

  // Permute the 3 height bands so every fruit in a multi-fruit wave has a distinct max height.
  const bandOrder = directionFlip ? [2, 1, 0] : [0, 1, 2];
  if (pattern === 'fountain' && waveSize === 3) {
    // Fountain puts the highest peak in the middle slot and mid/low on the flanks.
    bandOrder[0] = directionFlip ? 2 : 1;
    bandOrder[1] = 0;
    bandOrder[2] = directionFlip ? 1 : 2;
  } else if (pattern === 'crisscross') {
    // Crisscross separates crossing paths vertically (high vs low, plus mid for 3rd).
    bandOrder[0] = directionFlip ? 0 : 2;
    bandOrder[1] = directionFlip ? 2 : 0;
    bandOrder[2] = 1;
  }

  const specs: WaveFruitLaunchSpec[] = [];
  for (let slot = 0; slot < waveSize; slot += 1) {
    const orderedSlot = directionFlip ? waveSize - 1 - slot : slot;
    const bandIdx = bandOrder[slot % bandOrder.length] ?? 1;
    const band = APEX_HEIGHT_BANDS[bandIdx] ?? [0.28, 0.34];
    const apexY = lerp(band[0], band[1], random.next());

    // Stagger starter Y (`spawnY + slot * 0.07`) so fruits enter the bottom edge
    // in a visible rhythm instead of a flat horizontal line.
    const spawnY = motion.spawnY + slot * 0.07 + lerp(0, 0.012, random.next());

    let spawnX: number;
    let apexX: number;

    if (pattern === 'fountain') {
      // Cluster starters near bottom-center, fan outward to wide apexes.
      const centerOffset = (orderedSlot - (waveSize - 1) / 2) * 0.07;
      spawnX = clamp(0.5 + centerOffset + lerp(-0.02, 0.02, random.next()), 0.36, 0.64);
      const fanSpan = waveSize === 2 ? 0.36 : 0.5;
      const normalizedSlot = waveSize === 1 ? 0.5 : orderedSlot / (waveSize - 1);
      apexX = clamp(
        0.5 + (normalizedSlot - 0.5) * fanSpan + lerp(-0.03, 0.03, random.next()),
        0.2,
        0.8,
      );
    } else if (pattern === 'crisscross') {
      // Start near outer lanes and arc across center to the opposite side.
      if (slot === 0) {
        spawnX = lerp(0.18, 0.28, random.next());
        apexX = lerp(0.58, 0.72, random.next());
      } else if (slot === 1) {
        spawnX = lerp(0.72, 0.82, random.next());
        apexX = lerp(0.28, 0.42, random.next());
      } else {
        spawnX = directionFlip ? lerp(0.34, 0.44, random.next()) : lerp(0.56, 0.66, random.next());
        apexX = directionFlip ? lerp(0.56, 0.68, random.next()) : lerp(0.32, 0.44, random.next());
      }
    } else {
      // 'cascade': stepped horizontal lanes sweeping toward center/opposite side.
      const laneSpan = (motion.spawnXMax - motion.spawnXMin) / waveSize;
      const laneMin = motion.spawnXMin + orderedSlot * laneSpan;
      spawnX = lerp(laneMin + laneSpan * 0.12, laneMin + laneSpan * 0.88, random.next());
      const sweepShift = directionFlip ? -0.1 : 0.1;
      apexX = clamp(
        spawnX + (0.5 - spawnX) * 0.38 + sweepShift + lerp(-0.03, 0.03, random.next()),
        0.2,
        0.8,
      );
    }

    const velocity = solveLaunchVelocityForApex(
      { x: spawnX, y: spawnY },
      { x: apexX, y: apexY },
      gravity,
      fixedStepMs,
    );
    const spinSign = velocity.x >= 0 ? 1 : -1;

    specs.push({
      pattern,
      position: { x: spawnX, y: spawnY },
      velocity,
      angularVelocity: pickSpin(motion, random, spinSign),
      targetApex: { x: apexX, y: apexY },
    });
  }

  return specs;
}
