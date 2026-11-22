import type { GameEvent } from '@camera-slice/contracts';
import type { RoundEndReason } from './shell-flow';

/** Three missed waves end a standard arcade round. */
export const defaultMaxStrikes = 3;

/** Standard arcade round duration (60 seconds). */
export const defaultRoundDurationMs = 60_000;

/**
 * Cooldown between strikes so a multi-fruit salvo dropping unsliced at the
 * same moment costs one strike (`✕`) rather than instant game over.
 */
export const defaultStrikeCooldownMs = 350;

/** Grace window when waiting for initial camera hand acquisition. */
export const cameraWarmupGraceMs = 4_000;

/** Final 20 seconds of a 60s round trigger the Final Blitz wave phase. */
export const defaultBlitzRemainingMs = 20_000;

/** LocalStorage key for persistent personal-best score. */
export const bestScoreStorageKey = 'camera-slice.best-score.v1';

export interface RoundRulesConfig {
  maxStrikes?: number;
  roundDurationMs?: number;
  strikeCooldownMs?: number;
}

export interface RoundAdvanceOptions {
  /** True when the active input provider currently has a tracked pointer. */
  pointerTracked?: boolean;
  /** False while the developer debug panel is open so capture sessions are not cut short. */
  autoEndEnabled?: boolean;
}

export interface RoundRulesSnapshot {
  readonly strikes: number;
  readonly maxStrikes: number;
  readonly strikeAdded: boolean;
  readonly totalMissedFruits: number;
  readonly remainingMs: number;
  readonly roundDurationMs: number;
  readonly timerActive: boolean;
  readonly blitzActive: boolean;
  readonly blitzEntered: boolean;
  readonly shouldEndRound: boolean;
  readonly endReason: RoundEndReason | null;
}

export interface RoundRulesTracker {
  startRound(nowMs: number, options?: { waitForTracking?: boolean }): void;
  advance(
    events: readonly GameEvent[],
    nowMs: number,
    options?: RoundAdvanceOptions,
  ): RoundRulesSnapshot;
  snapshot(): RoundRulesSnapshot;
}

export function createRoundRulesTracker(config?: RoundRulesConfig): RoundRulesTracker {
  const maxStrikes = Math.max(1, Math.trunc(config?.maxStrikes ?? defaultMaxStrikes));
  const roundDurationMs = Math.max(1_000, Math.trunc(config?.roundDurationMs ?? defaultRoundDurationMs));
  const strikeCooldownMs = Math.max(0, Math.trunc(config?.strikeCooldownMs ?? defaultStrikeCooldownMs));

  let strikes = 0;
  let strikeAdded = false;
  let blitzEntered = false;
  let blitzAnnounced = false;
  let totalMissedFruits = 0;
  let roundStartedAtMs = 0;
  let activeStartedAtMs: number | null = 0;
  let lastStrikeAtMs = Number.NEGATIVE_INFINITY;
  let lastNowMs = 0;
  let endReason: RoundEndReason | null = null;

  function computeRemainingMs(nowMs: number): number {
    if (activeStartedAtMs === null) {
      return roundDurationMs;
    }
    const elapsed = Math.max(0, nowMs - activeStartedAtMs);
    return Math.max(0, roundDurationMs - elapsed);
  }

  function buildSnapshot(nowMs: number, autoEndEnabled: boolean): RoundRulesSnapshot {
    const remainingMs = computeRemainingMs(nowMs);
    const timerActive = activeStartedAtMs !== null;
    const blitzThresholdMs = Math.min(defaultBlitzRemainingMs, Math.floor(roundDurationMs * 0.35));
    const blitzActive = timerActive && remainingMs > 0 && remainingMs <= blitzThresholdMs;
    const shouldEndRound = autoEndEnabled && endReason !== null;
    return {
      strikes,
      maxStrikes,
      strikeAdded,
      totalMissedFruits,
      remainingMs,
      roundDurationMs,
      timerActive,
      blitzActive,
      blitzEntered,
      shouldEndRound,
      endReason,
    };
  }

  return {
    startRound(nowMs: number, options?: { waitForTracking?: boolean }): void {
      const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
      strikes = 0;
      strikeAdded = false;
      blitzEntered = false;
      blitzAnnounced = false;
      totalMissedFruits = 0;
      roundStartedAtMs = safeNow;
      activeStartedAtMs = options?.waitForTracking ? null : safeNow;
      lastStrikeAtMs = Number.NEGATIVE_INFINITY;
      lastNowMs = safeNow;
      endReason = null;
    },

    advance(
      events: readonly GameEvent[],
      nowMs: number,
      options?: RoundAdvanceOptions,
    ): RoundRulesSnapshot {
      const safeNow = Number.isFinite(nowMs) ? nowMs : lastNowMs;
      lastNowMs = safeNow;
      strikeAdded = false;
      blitzEntered = false;
      const autoEndEnabled = options?.autoEndEnabled ?? true;

      if (
        activeStartedAtMs === null &&
        (options?.pointerTracked === true || safeNow - roundStartedAtMs >= cameraWarmupGraceMs)
      ) {
        activeStartedAtMs = safeNow;
      }

      if (activeStartedAtMs !== null) {
        for (const event of events) {
          if (event.type !== 'fruit-missed') {
            continue;
          }
          totalMissedFruits += 1;
          if (safeNow - lastStrikeAtMs >= strikeCooldownMs && strikes < maxStrikes) {
            lastStrikeAtMs = safeNow;
            strikes += 1;
            strikeAdded = true;
          }
        }

        const remainingMs = computeRemainingMs(safeNow);
        const blitzThresholdMs = Math.min(defaultBlitzRemainingMs, Math.floor(roundDurationMs * 0.35));
        if (!blitzAnnounced && remainingMs > 0 && remainingMs <= blitzThresholdMs) {
          blitzAnnounced = true;
          blitzEntered = true;
        }
        if (endReason === null) {
          if (strikes >= maxStrikes) {
            endReason = 'strikes';
          } else if (remainingMs <= 0) {
            endReason = 'time-up';
          }
        }
      }

      return buildSnapshot(safeNow, autoEndEnabled);
    },

    snapshot(): RoundRulesSnapshot {
      return buildSnapshot(lastNowMs, true);
    },
  };
}

/** Formats remaining milliseconds as `M:SS` (e.g. `1:00`, `0:45`, `0:00`). */
export function formatRoundClock(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return '0:00';
  }
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem?(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Reads the saved personal-best score, or `0` when absent/invalid. */
export function readBestScore(storage: StorageLike | null = defaultStorage()): number {
  if (!storage) {
    return 0;
  }
  try {
    const raw = storage.getItem(bestScoreStorageKey);
    if (!raw) {
      return 0;
    }
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/** Updates the saved personal-best score if `score` beats it. */
export function recordBestScore(
  score: number,
  storage: StorageLike | null = defaultStorage(),
): { bestScore: number; isNewBest: boolean } {
  const cleanScore = Number.isFinite(score) && score > 0 ? Math.trunc(score) : 0;
  const previousBest = readBestScore(storage);
  if (cleanScore > previousBest) {
    try {
      storage?.setItem?.(bestScoreStorageKey, String(cleanScore));
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
    return { bestScore: cleanScore, isNewBest: true };
  }
  return { bestScore: previousBest, isNewBest: false };
}

export interface RoundStatusHud {
  paint(snapshot: RoundRulesSnapshot, bestScore: number): void;
  setVisible(visible: boolean): void;
}

/**
 * Mounts the arcade timer (`1:00`), 3-strike indicator (`✕ ✕ ✕`), and `BEST`
 * badge in the top HUD bar. Pre-creates all DOM nodes up front.
 */
export function mountRoundStatusHud(parent: HTMLElement, maxStrikes = defaultMaxStrikes): RoundStatusHud {
  const container = document.createElement('div');
  container.id = 'round-hud';
  container.hidden = true;
  container.setAttribute('aria-label', 'Round status');

  const timerNode = document.createElement('span');
  timerNode.id = 'round-timer';
  timerNode.textContent = '1:00';

  const strikesNode = document.createElement('span');
  strikesNode.id = 'round-strikes';
  strikesNode.setAttribute('aria-label', 'Misses');
  const strikeIcons: HTMLSpanElement[] = [];
  for (let index = 0; index < maxStrikes; index += 1) {
    const icon = document.createElement('span');
    icon.className = 'strike-icon';
    icon.textContent = '✕';
    strikesNode.append(icon);
    strikeIcons.push(icon);
  }

  const bestNode = document.createElement('span');
  bestNode.id = 'best-score-badge';
  bestNode.hidden = true;

  const blitzNode = document.createElement('span');
  blitzNode.id = 'blitz-badge';
  blitzNode.textContent = 'BLITZ';
  blitzNode.hidden = true;

  container.append(timerNode, strikesNode, blitzNode, bestNode);
  parent.append(container);

  let lastClockText = '';
  let lastUrgent = false;
  let lastBlitz = false;
  let lastStrikes = -1;
  let lastBest = -1;

  return {
    paint(snapshot: RoundRulesSnapshot, bestScore: number): void {
      const clockText = formatRoundClock(snapshot.remainingMs);
      if (clockText !== lastClockText) {
        lastClockText = clockText;
        timerNode.textContent = clockText;
      }
      const urgent = snapshot.remainingMs > 0 && snapshot.remainingMs <= 10_000;
      if (urgent !== lastUrgent) {
        lastUrgent = urgent;
        if (urgent) {
          timerNode.dataset['urgent'] = 'true';
        } else {
          delete timerNode.dataset['urgent'];
        }
      }
      if (snapshot.blitzActive !== lastBlitz) {
        lastBlitz = snapshot.blitzActive;
        blitzNode.hidden = !snapshot.blitzActive;
      }

      if (snapshot.strikes !== lastStrikes) {
        lastStrikes = snapshot.strikes;
        for (let index = 0; index < strikeIcons.length; index += 1) {
          const icon = strikeIcons[index];
          if (!icon) {
            continue;
          }
          icon.className = index < snapshot.strikes ? 'strike-icon strike-icon-active' : 'strike-icon';
        }
      }

      const cleanBest = Number.isFinite(bestScore) && bestScore > 0 ? Math.trunc(bestScore) : 0;
      if (cleanBest !== lastBest) {
        lastBest = cleanBest;
        bestNode.hidden = cleanBest <= 0;
        if (cleanBest > 0) {
          bestNode.textContent = `BEST ${cleanBest}`;
        }
      }
    },
    setVisible(visible: boolean): void {
      container.hidden = !visible;
    },
  };
}
