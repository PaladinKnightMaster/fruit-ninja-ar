import { describe, expect, it } from 'vitest';
import type { PointerState } from '@camera-slice/contracts';
import { computeDojoRank, gameModes } from './game-modes';
import { createSlashRetryGate, slashRetryCooldownMs } from './hands-free-retry';

function makeSlash(x1: number, y1: number, x2: number, y2: number, active = true): PointerState {
  return {
    sourceTimestampMs: 1200,
    processedTimestampMs: 1202,
    previousPosition: { x: x1, y: y1 },
    position: { x: x2, y: y2 },
    velocity: { x: (x2 - x1) / 16, y: (y2 - y1) / 16 },
    speed: active ? 0.02 : 0.0001,
    confidence: 0.92,
    tipVisibility: null,
    handScaleM: null,
    trackingState: 'tracked',
    continuous: true,
    slashActive: active,
  };
}

describe('game modes, dojo ranks, and hands-free slash retry', () => {
  it('defines distinct Arcade, Classic, and Zen mode rules and grades Dojo Ranks S..C', () => {
    expect(gameModes.arcade.timerEnabled).toBe(true);
    expect(gameModes.arcade.strikesEnabled).toBe(true);
    expect(gameModes.arcade.specialTargets).toBe(true);

    expect(gameModes.classic.timerEnabled).toBe(false);
    expect(gameModes.classic.strikesEnabled).toBe(true);
    expect(gameModes.classic.specialTargets).toBe(true);

    expect(gameModes.zen.timerEnabled).toBe(true);
    expect(gameModes.zen.roundDurationMs).toBe(90_000);
    expect(gameModes.zen.strikesEnabled).toBe(false);
    expect(gameModes.zen.specialTargets).toBe(false);

    expect(computeDojoRank(52, 88).grade).toBe('S');
    expect(computeDojoRank(30, 74).grade).toBe('A');
    expect(computeDojoRank(16, 65).grade).toBe('B');
    expect(computeDojoRank(4, 50).grade).toBe('C');
  });

  it('arms the hands-free retry orb after slashRetryCooldownMs and triggers on a swept slash through (0.5, 0.72)', () => {
    const gate = createSlashRetryGate();
    gate.open(1000, true);

    // Before cooldown: slash across the orb does NOT trigger an accidental instant restart
    const early = gate.step(makeSlash(0.2, 0.72, 0.8, 0.72, true), 1000 + 300);
    expect(early.visible).toBe(true);
    expect(early.armed).toBe(false);
    expect(early.triggered).toBe(false);

    // Armed, but slash misses the orb
    const miss = gate.step(makeSlash(0.2, 0.2, 0.8, 0.2, true), 1000 + slashRetryCooldownMs + 20);
    expect(miss.armed).toBe(true);
    expect(miss.triggered).toBe(false);

    // Armed and continuous active slash sweeps through center orb (0.5, 0.72) -> 'arcade'
    const hit = gate.step(makeSlash(0.35, 0.72, 0.65, 0.72, true), 1000 + slashRetryCooldownMs + 50);
    expect(hit.triggered).toBe(true);
    expect(hit.triggeredMode).toBe('arcade');

    // Slashing left orb (0.24, 0.72) selects 'classic'
    gate.open(2000, true);
    const hitClassic = gate.step(
      makeSlash(0.12, 0.72, 0.34, 0.72, true),
      2000 + slashRetryCooldownMs + 40,
    );
    expect(hitClassic.triggered).toBe(true);
    expect(hitClassic.triggeredMode).toBe('classic');

    // Slashing right orb (0.76, 0.72) selects 'zen'
    gate.open(3000, true);
    const hitZen = gate.step(
      makeSlash(0.66, 0.72, 0.88, 0.72, true),
      3000 + slashRetryCooldownMs + 40,
    );
    expect(hitZen.triggered).toBe(true);
    expect(hitZen.triggeredMode).toBe('zen');
  });
});
