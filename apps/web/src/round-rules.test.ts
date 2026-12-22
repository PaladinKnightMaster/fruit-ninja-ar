import type { GameEvent } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import {
  cameraWarmupGraceMs,
  createRoundRulesTracker,
  defaultRoundDurationMs,
  defaultStrikeCooldownMs,
  formatRoundClock,
  newlyUnlockedBlades,
  nextUnlockedBladeStyle,
  readBestScore,
  readMaxBestScore,
  readSavedAudioMuted,
  readSavedBladeStyle,
  readSavedComfortPreset,
  readSavedGameMode,
  recordBestScore,
  saveAudioMuted,
  saveBladeStyle,
  saveComfortPreset,
  saveGameMode,
} from './round-rules';

function missedEvent(fruitId: string): GameEvent {
  return {
    type: 'fruit-missed',
    fruitId,
  };
}

describe('round rules tracker', () => {
  it('counts strikes with a per-wave cooldown and ends the round at 3 strikes', () => {
    const tracker = createRoundRulesTracker();
    tracker.startRound(1_000);

    // Two fruits from the same wave missed at the same instant count as 1 strike.
    const firstWave = tracker.advance([missedEvent('fruit-1'), missedEvent('fruit-2')], 2_000);
    expect(firstWave.strikes).toBe(1);
    expect(firstWave.strikeAdded).toBe(true);
    expect(firstWave.totalMissedFruits).toBe(2);
    expect(firstWave.shouldEndRound).toBe(false);

    // Second wave after cooldown adds strike 2.
    const secondWave = tracker.advance(
      [missedEvent('fruit-3')],
      2_000 + defaultStrikeCooldownMs + 50,
    );
    expect(secondWave.strikes).toBe(2);
    expect(secondWave.shouldEndRound).toBe(false);

    // Third wave adds strike 3 and ends the round with reason 'strikes'.
    const thirdWave = tracker.advance(
      [missedEvent('fruit-4')],
      2_000 + defaultStrikeCooldownMs * 2 + 100,
    );
    expect(thirdWave.strikes).toBe(3);
    expect(thirdWave.shouldEndRound).toBe(true);
    expect(thirdWave.endReason).toBe('strikes');
  });

  it('ends the round with time-up when the 60s countdown reaches zero', () => {
    const tracker = createRoundRulesTracker();
    tracker.startRound(500);

    const midRound = tracker.advance([], 30_500);
    expect(midRound.remainingMs).toBe(30_000);
    expect(midRound.blitzActive).toBe(false);
    expect(midRound.blitzEntered).toBe(false);
    expect(midRound.shouldEndRound).toBe(false);

    // Entering the final 20 seconds activates Final Blitz once.
    const blitzStart = tracker.advance([], 40_500);
    expect(blitzStart.remainingMs).toBe(20_000);
    expect(blitzStart.blitzActive).toBe(true);
    expect(blitzStart.blitzEntered).toBe(true);

    const blitzContinue = tracker.advance([], 45_500);
    expect(blitzContinue.blitzActive).toBe(true);
    expect(blitzContinue.blitzEntered).toBe(false);

    const expired = tracker.advance([], 500 + defaultRoundDurationMs);
    expect(expired.remainingMs).toBe(0);
    expect(expired.blitzActive).toBe(false);
    expect(expired.shouldEndRound).toBe(true);
    expect(expired.endReason).toBe('time-up');
  });

  it('waits for initial hand tracking in camera mode and pauses auto-end while debug is open', () => {
    const tracker = createRoundRulesTracker();
    tracker.startRound(0, { waitForTracking: true });

    // Miss before hand tracking is acquired does not penalize the player.
    const beforeTrack = tracker.advance([missedEvent('fruit-1')], 1_000, {
      pointerTracked: false,
    });
    expect(beforeTrack.timerActive).toBe(false);
    expect(beforeTrack.strikes).toBe(0);
    expect(beforeTrack.remainingMs).toBe(defaultRoundDurationMs);

    // Once hand is tracked, timer and strikes become active.
    const tracked = tracker.advance([missedEvent('fruit-2')], 1_500, {
      pointerTracked: true,
    });
    expect(tracked.timerActive).toBe(true);
    expect(tracked.strikes).toBe(1);

    // If hand never appears, warmup grace eventually activates the round.
    tracker.startRound(0, { waitForTracking: true });
    const afterGrace = tracker.advance([], cameraWarmupGraceMs, { pointerTracked: false });
    expect(afterGrace.timerActive).toBe(true);

    // With autoEndEnabled: false (debug panel open), 3 strikes do not force-close the round.
    tracker.startRound(0);
    tracker.advance([missedEvent('f1')], 1_000, { autoEndEnabled: false });
    tracker.advance([missedEvent('f2')], 2_000, { autoEndEnabled: false });
    const debugThird = tracker.advance([missedEvent('f3')], 3_000, { autoEndEnabled: false });
    expect(debugThird.strikes).toBe(3);
    expect(debugThird.endReason).toBe('strikes');
    expect(debugThird.shouldEndRound).toBe(false);
  });

  it('formats the countdown clock and persists personal-best scores', () => {
    expect(formatRoundClock(60_000)).toBe('1:00');
    expect(formatRoundClock(45_100)).toBe('0:46');
    expect(formatRoundClock(9_000)).toBe('0:09');
    expect(formatRoundClock(0)).toBe('0:00');

    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };

    expect(readBestScore(storage)).toBe(0);
    expect(recordBestScore(8, storage)).toEqual({ bestScore: 8, isNewBest: true });
    expect(recordBestScore(5, storage)).toEqual({ bestScore: 8, isNewBest: false });
    expect(recordBestScore(14, storage)).toEqual({ bestScore: 14, isNewBest: true });
    expect(readBestScore(storage)).toBe(14);

    // Classic and Zen modes track independent personal bests.
    expect(readBestScore(storage, 'classic')).toBe(0);
    expect(recordBestScore(22, storage, 'classic')).toEqual({ bestScore: 22, isNewBest: true });
    expect(readBestScore(storage, 'zen')).toBe(0);
    expect(recordBestScore(45, storage, 'zen')).toEqual({ bestScore: 45, isNewBest: true });
    expect(readBestScore(storage, 'arcade')).toBe(14);
    expect(readBestScore(storage, 'classic')).toBe(22);
    expect(readBestScore(storage, 'zen')).toBe(45);

    // Game mode, comfort preset, and audio mute preferences persist cleanly.
    expect(readSavedGameMode(storage)).toBe('arcade');
    saveGameMode('zen', storage);
    expect(readSavedGameMode(storage)).toBe('zen');

    expect(readSavedComfortPreset(storage)).toBe('auto');
    saveComfortPreset('wrist', storage);
    expect(readSavedComfortPreset(storage)).toBe('wrist');

    expect(readSavedAudioMuted(storage)).toBe(false);
    saveAudioMuted(true, storage);
    expect(readSavedAudioMuted(storage)).toBe(true);

    // Dojo blade locker checks max best score across all 3 modes (45 in Zen unlocks up to frost).
    expect(readMaxBestScore(storage)).toBe(45);
    expect(readSavedBladeStyle(storage)).toBe('steel');
    saveBladeStyle('frost', storage);
    expect(readSavedBladeStyle(storage)).toBe('frost');
    // Dragon requires 50 pts, so saving dragon while maxBest is 45 falls back to steel.
    saveBladeStyle('dragon', storage);
    expect(readSavedBladeStyle(storage)).toBe('steel');

    expect(nextUnlockedBladeStyle('steel', 20)).toBe('bamboo');
    expect(nextUnlockedBladeStyle('bamboo', 20)).toBe('sakura');
    expect(nextUnlockedBladeStyle('sakura', 20)).toBe('steel');
    expect(newlyUnlockedBlades(10, 32)).toEqual(['sakura', 'frost']);
    expect(newlyUnlockedBlades(32, 32)).toEqual([]);
  });

  it('pauses the 60s countdown while freezeActive is true and adds a strike on bombHit', () => {
    const tracker = createRoundRulesTracker();
    tracker.startRound(1_000);

    const beforeFreeze = tracker.advance([], 11_000);
    expect(beforeFreeze.remainingMs).toBe(50_000);

    // 4 seconds while freezeActive = true do not reduce remainingMs.
    const duringFreeze = tracker.advance([], 15_000, { freezeActive: true });
    expect(duringFreeze.freezeActive).toBe(true);
    expect(duringFreeze.remainingMs).toBe(50_000);

    // Bomb hit adds 1 strike immediately.
    const afterBomb = tracker.advance([], 16_000, { freezeActive: false, bombHit: true });
    expect(afterBomb.strikes).toBe(1);
    expect(afterBomb.strikeAdded).toBe(true);
    expect(afterBomb.remainingMs).toBe(49_000);
  });
});
