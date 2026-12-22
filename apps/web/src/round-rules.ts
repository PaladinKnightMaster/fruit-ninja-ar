import type { GameEvent } from '@camera-slice/contracts';
import type { ComfortZoomPreset } from '@camera-slice/input-core';
import { bladeStyleIds, bladeStyles, isBladeStyleUnlocked } from '@camera-slice/renderer-playcanvas';
import type { BladeStyleId } from '@camera-slice/renderer-playcanvas';
import type { GameModeId } from './game-modes';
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

/** LocalStorage key for persistent personal-best score (legacy / Arcade default). */
export const bestScoreStorageKey = 'camera-slice.best-score.v1';

/** Per-mode LocalStorage keys for personal-best scores. */
export function bestScoreStorageKeyForMode(mode: GameModeId = 'arcade'): string {
  return `camera-slice.best-score.${mode}.v1`;
}

export const savedGameModeStorageKey = 'camera-slice.game-mode.v1';
export const savedComfortPresetStorageKey = 'camera-slice.comfort-preset.v1';
export const savedAudioMutedStorageKey = 'camera-slice.audio-muted.v1';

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
  /** True while Freeze slow-motion is active, pausing the 60s countdown clock. */
  freezeActive?: boolean;
  /** True while Frenzy rapid-burst is active, displayed in the HUD badge bar. */
  frenzyActive?: boolean;
  /** True while the Final-Second Boss Pomegranate is active in the scene. */
  bossActive?: boolean;
  /** Number of hits (`0..5`) landed on the Boss Pomegranate this round. */
  bossHits?: number;
  /** True when a Dojo Bomb was sliced on this frame, adding 1 strike (`✕`) immediately. */
  bombHit?: boolean;
}

export interface RoundRulesSnapshot {
  readonly strikes: number;
  readonly maxStrikes: number;
  readonly strikesEnabled: boolean;
  readonly timerEnabled: boolean;
  readonly strikeAdded: boolean;
  readonly totalMissedFruits: number;
  readonly remainingMs: number;
  readonly roundDurationMs: number;
  readonly timerActive: boolean;
  readonly blitzActive: boolean;
  readonly blitzEntered: boolean;
  readonly freezeActive: boolean;
  readonly frenzyActive: boolean;
  readonly bossActive: boolean;
  readonly bossHits: number;
  readonly shouldEndRound: boolean;
  readonly endReason: RoundEndReason | null;
}

export interface RoundStartOptions {
  waitForTracking?: boolean;
  roundDurationMs?: number;
  strikesEnabled?: boolean;
  timerEnabled?: boolean;
}

export interface RoundRulesTracker {
  startRound(nowMs: number, options?: RoundStartOptions): void;
  advance(
    events: readonly GameEvent[],
    nowMs: number,
    options?: RoundAdvanceOptions,
  ): RoundRulesSnapshot;
  snapshot(): RoundRulesSnapshot;
}

export function createRoundRulesTracker(config?: RoundRulesConfig): RoundRulesTracker {
  const maxStrikes = Math.max(1, Math.trunc(config?.maxStrikes ?? defaultMaxStrikes));
  const defaultDuration = Math.max(
    1_000,
    Math.trunc(config?.roundDurationMs ?? defaultRoundDurationMs),
  );
  const strikeCooldownMs = Math.max(0, Math.trunc(config?.strikeCooldownMs ?? defaultStrikeCooldownMs));

  let roundDurationMs = defaultDuration;
  let strikesEnabled = true;
  let timerEnabled = true;
  let strikes = 0;
  let strikeAdded = false;
  let blitzEntered = false;
  let blitzAnnounced = false;
  let freezeActive = false;
  let frenzyActive = false;
  let bossActive = false;
  let bossHits = 0;
  let frozenAccumulatedMs = 0;
  let totalMissedFruits = 0;
  let roundStartedAtMs = 0;
  let activeStartedAtMs: number | null = 0;
  let lastStrikeAtMs = Number.NEGATIVE_INFINITY;
  let lastNowMs = 0;
  let endReason: RoundEndReason | null = null;

  function computeRemainingMs(nowMs: number): number {
    if (!timerEnabled) {
      return roundDurationMs;
    }
    if (activeStartedAtMs === null) {
      return roundDurationMs;
    }
    const elapsed = Math.max(0, nowMs - activeStartedAtMs - frozenAccumulatedMs);
    return Math.max(0, roundDurationMs - elapsed);
  }

  function buildSnapshot(nowMs: number, autoEndEnabled: boolean): RoundRulesSnapshot {
    const remainingMs = computeRemainingMs(nowMs);
    const timerActive = activeStartedAtMs !== null;
    const blitzThresholdMs = Math.min(defaultBlitzRemainingMs, Math.floor(roundDurationMs * 0.35));
    const blitzActive =
      timerEnabled && timerActive && remainingMs > 0 && remainingMs <= blitzThresholdMs;
    const shouldEndRound = autoEndEnabled && endReason !== null;
    return {
      strikes,
      maxStrikes,
      strikesEnabled,
      timerEnabled,
      strikeAdded,
      totalMissedFruits,
      remainingMs,
      roundDurationMs,
      timerActive,
      blitzActive,
      blitzEntered,
      freezeActive,
      frenzyActive,
      bossActive,
      bossHits,
      shouldEndRound,
      endReason,
    };
  }

  return {
    startRound(nowMs: number, options?: RoundStartOptions): void {
      const safeNow = Number.isFinite(nowMs) ? nowMs : 0;
      roundDurationMs =
        options?.roundDurationMs !== undefined && Number.isFinite(options.roundDurationMs)
          ? Math.max(1_000, Math.trunc(options.roundDurationMs))
          : defaultDuration;
      strikesEnabled = options?.strikesEnabled ?? true;
      timerEnabled = options?.timerEnabled ?? true;
      strikes = 0;
      strikeAdded = false;
      blitzEntered = false;
      blitzAnnounced = false;
      freezeActive = false;
      frenzyActive = false;
      bossActive = false;
      bossHits = 0;
      frozenAccumulatedMs = 0;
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
      const prevNow = lastNowMs;
      const safeNow = Number.isFinite(nowMs) ? nowMs : lastNowMs;
      const dtMs = Math.max(0, safeNow - prevNow);
      lastNowMs = safeNow;
      strikeAdded = false;
      blitzEntered = false;
      freezeActive = Boolean(options?.freezeActive);
      frenzyActive = Boolean(options?.frenzyActive);
      bossActive = Boolean(options?.bossActive);
      bossHits =
        options?.bossHits !== undefined && Number.isFinite(options.bossHits) && options.bossHits > 0
          ? Math.trunc(options.bossHits)
          : 0;
      const autoEndEnabled = options?.autoEndEnabled ?? true;

      if (
        activeStartedAtMs === null &&
        (options?.pointerTracked === true || safeNow - roundStartedAtMs >= cameraWarmupGraceMs)
      ) {
        activeStartedAtMs = safeNow;
      }

      if (activeStartedAtMs !== null) {
        if (freezeActive && dtMs > 0) {
          frozenAccumulatedMs += dtMs;
        }
        if (strikesEnabled && options?.bombHit && strikes < maxStrikes) {
          lastStrikeAtMs = safeNow;
          strikes += 1;
          strikeAdded = true;
        }
        for (const event of events) {
          if (event.type !== 'fruit-missed') {
            continue;
          }
          totalMissedFruits += 1;
          if (
            strikesEnabled &&
            safeNow - lastStrikeAtMs >= strikeCooldownMs &&
            strikes < maxStrikes
          ) {
            lastStrikeAtMs = safeNow;
            strikes += 1;
            strikeAdded = true;
          }
        }

        const remainingMs = computeRemainingMs(safeNow);
        const blitzThresholdMs = Math.min(defaultBlitzRemainingMs, Math.floor(roundDurationMs * 0.35));
        if (
          timerEnabled &&
          !blitzAnnounced &&
          remainingMs > 0 &&
          remainingMs <= blitzThresholdMs
        ) {
          blitzAnnounced = true;
          blitzEntered = true;
        }
        if (endReason === null) {
          if (strikesEnabled && strikes >= maxStrikes) {
            endReason = 'strikes';
          } else if (timerEnabled && remainingMs <= 0) {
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

/** Reads the saved personal-best score for `mode`, or `0` when absent/invalid. */
export function readBestScore(
  storage: StorageLike | null = defaultStorage(),
  mode: GameModeId = 'arcade',
): number {
  if (!storage) {
    return 0;
  }
  try {
    const modeKey = bestScoreStorageKeyForMode(mode);
    const raw =
      storage.getItem(modeKey) ??
      (mode === 'arcade' ? storage.getItem(bestScoreStorageKey) : null);
    if (!raw) {
      return 0;
    }
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/** Updates the saved personal-best score for `mode` if `score` beats it. */
export function recordBestScore(
  score: number,
  storage: StorageLike | null = defaultStorage(),
  mode: GameModeId = 'arcade',
): { bestScore: number; isNewBest: boolean } {
  const cleanScore = Number.isFinite(score) && score > 0 ? Math.trunc(score) : 0;
  const previousBest = readBestScore(storage, mode);
  if (cleanScore > previousBest) {
    try {
      storage?.setItem?.(bestScoreStorageKeyForMode(mode), String(cleanScore));
      if (mode === 'arcade') {
        storage?.setItem?.(bestScoreStorageKey, String(cleanScore));
      }
    } catch {
      // Ignore storage quota or privacy-mode errors.
    }
    return { bestScore: cleanScore, isNewBest: true };
  }
  return { bestScore: previousBest, isNewBest: false };
}

export function readSavedGameMode(storage: StorageLike | null = defaultStorage()): GameModeId {
  if (!storage) {
    return 'arcade';
  }
  try {
    const raw = storage.getItem(savedGameModeStorageKey);
    if (raw === 'arcade' || raw === 'classic' || raw === 'zen') {
      return raw;
    }
    return 'arcade';
  } catch {
    return 'arcade';
  }
}

export function saveGameMode(
  mode: GameModeId,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem?.(savedGameModeStorageKey, mode);
  } catch {
    // Ignore storage errors.
  }
}

export function readSavedComfortPreset(
  storage: StorageLike | null = defaultStorage(),
): ComfortZoomPreset {
  if (!storage) {
    return 'auto';
  }
  try {
    const raw = storage.getItem(savedComfortPresetStorageKey);
    if (raw === 'auto' || raw === 'comfort' || raw === 'wrist' || raw === 'full') {
      return raw;
    }
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function saveComfortPreset(
  preset: ComfortZoomPreset,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem?.(savedComfortPresetStorageKey, preset);
  } catch {
    // Ignore storage errors.
  }
}

export function readSavedAudioMuted(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) {
    return false;
  }
  try {
    return storage.getItem(savedAudioMutedStorageKey) === 'true';
  } catch {
    return false;
  }
}

export function saveAudioMuted(
  muted: boolean,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem?.(savedAudioMutedStorageKey, muted ? 'true' : 'false');
  } catch {
    // Ignore storage errors.
  }
}

export const savedBladeStyleStorageKey = 'camera-slice.blade-style.v1';
export const savedDualBladeBetaStorageKey = 'camera-slice.dual-blade-beta.v1';

/** Reads the opt-in Dual-Blade Two-Hand Beta flag (ADR-020). Defaults to `false`. */
export function readSavedDualBladeBeta(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) {
    return false;
  }
  try {
    return storage.getItem(savedDualBladeBetaStorageKey) === 'true';
  } catch {
    return false;
  }
}

export function saveDualBladeBeta(
  enabled: boolean,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem?.(savedDualBladeBetaStorageKey, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors.
  }
}

/** Returns the highest saved personal-best score across Arcade, Classic, and Zen. */
export function readMaxBestScore(storage: StorageLike | null = defaultStorage()): number {
  return Math.max(
    readBestScore(storage, 'arcade'),
    readBestScore(storage, 'classic'),
    readBestScore(storage, 'zen'),
  );
}

/** Reads the saved Dojo blade style if unlocked for `readMaxBestScore(storage)`, or `'steel'`. */
export function readSavedBladeStyle(storage: StorageLike | null = defaultStorage()): BladeStyleId {
  if (!storage) {
    return 'steel';
  }
  try {
    const raw = storage.getItem(savedBladeStyleStorageKey);
    if (
      raw === 'steel' ||
      raw === 'bamboo' ||
      raw === 'sakura' ||
      raw === 'frost' ||
      raw === 'dragon'
    ) {
      if (isBladeStyleUnlocked(raw, readMaxBestScore(storage))) {
        return raw;
      }
    }
    return 'steel';
  } catch {
    return 'steel';
  }
}

export function saveBladeStyle(
  style: BladeStyleId,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem?.(savedBladeStyleStorageKey, style);
  } catch {
    // Ignore storage errors.
  }
}

export function nextUnlockedBladeStyle(
  current: BladeStyleId,
  maxBestScore: number,
): BladeStyleId {
  const unlocked = bladeStyleIds.filter((id) => isBladeStyleUnlocked(id, maxBestScore));
  if (unlocked.length === 0) {
    return 'steel';
  }
  const index = unlocked.indexOf(current);
  return unlocked[(index + 1) % unlocked.length] ?? 'steel';
}

export function newlyUnlockedBlades(
  previousMaxBest: number,
  nextMaxBest: number,
): BladeStyleId[] {
  const prev = Math.max(0, Math.floor(previousMaxBest));
  const next = Math.max(0, Math.floor(nextMaxBest));
  if (next <= prev) {
    return [];
  }
  return bladeStyleIds.filter(
    (id) => bladeStyles[id].unlockScore > prev && bladeStyles[id].unlockScore <= next,
  );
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

  const freezeNode = document.createElement('span');
  freezeNode.id = 'freeze-badge';
  freezeNode.textContent = 'FREEZE';
  freezeNode.hidden = true;

  const frenzyNode = document.createElement('span');
  frenzyNode.id = 'frenzy-badge';
  frenzyNode.textContent = 'FRENZY';
  frenzyNode.hidden = true;

  const bossNode = document.createElement('span');
  bossNode.id = 'boss-badge';
  bossNode.textContent = 'BOSS ×5';
  bossNode.hidden = true;

  const frostVignette = document.createElement('div');
  frostVignette.id = 'freeze-vignette';
  frostVignette.hidden = true;
  frostVignette.setAttribute('aria-hidden', 'true');

  container.append(timerNode, strikesNode, freezeNode, frenzyNode, bossNode, blitzNode, bestNode);
  parent.append(frostVignette, container);

  let lastClockText = '';
  let lastUrgent = false;
  let lastBlitz = false;
  let lastFreeze = false;
  let lastFrenzy = false;
  let lastBossActive = false;
  let lastBossHits = -1;
  let lastStrikes = -1;
  let lastStrikesVisible = true;
  let lastBest = -1;

  return {
    paint(snapshot: RoundRulesSnapshot, bestScore: number): void {
      const clockText = snapshot.timerEnabled ? formatRoundClock(snapshot.remainingMs) : 'ENDLESS';
      if (clockText !== lastClockText) {
        lastClockText = clockText;
        timerNode.textContent = clockText;
      }
      const urgent =
        snapshot.timerEnabled && snapshot.remainingMs > 0 && snapshot.remainingMs <= 10_000;
      if (urgent !== lastUrgent) {
        lastUrgent = urgent;
        if (urgent) {
          timerNode.dataset['urgent'] = 'true';
        } else {
          delete timerNode.dataset['urgent'];
        }
      }
      if (snapshot.strikesEnabled !== lastStrikesVisible) {
        lastStrikesVisible = snapshot.strikesEnabled;
        strikesNode.hidden = !snapshot.strikesEnabled;
      }
      if (snapshot.blitzActive !== lastBlitz) {
        lastBlitz = snapshot.blitzActive;
        blitzNode.hidden = !snapshot.blitzActive;
      }
      if (snapshot.freezeActive !== lastFreeze) {
        lastFreeze = snapshot.freezeActive;
        freezeNode.hidden = !snapshot.freezeActive;
        frostVignette.hidden = !snapshot.freezeActive;
        if (snapshot.freezeActive) {
          timerNode.dataset['frozen'] = 'true';
        } else {
          delete timerNode.dataset['frozen'];
        }
      }
      if (snapshot.frenzyActive !== lastFrenzy) {
        lastFrenzy = snapshot.frenzyActive;
        frenzyNode.hidden = !snapshot.frenzyActive;
      }
      if (snapshot.bossActive !== lastBossActive || snapshot.bossHits !== lastBossHits) {
        lastBossActive = snapshot.bossActive;
        lastBossHits = snapshot.bossHits;
        bossNode.hidden = !snapshot.bossActive;
        if (snapshot.bossActive) {
          bossNode.textContent = `BOSS ${snapshot.bossHits}/5`;
        }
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
      if (!visible) {
        frostVignette.hidden = true;
        lastFreeze = false;
        lastFrenzy = false;
      }
    },
  };
}
