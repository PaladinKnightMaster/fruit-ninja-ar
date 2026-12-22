import type { FruitState, GameEvent, NormalizedGameplayVec2 } from '@camera-slice/contracts';

/** Maximum gap between `fruit-sliced` events that still counts as one combo swipe. */
export const comboWindowMs = 280;

/** Lifetime of a floating slice/combo callout on screen. */
export const calloutDurationMs = 680;

/** Fixed pool capacity so the frame loop never allocates DOM nodes. */
export const calloutPoolSize = 6;

/**
 * Maximum ratio of `distance(hitPoint, fruitCenter) / colliderRadius` that
 * qualifies as a bullseye Critical Slice (`CRITICAL +2!`).
 */
export const criticalCenterRatio = 0.25;

/**
 * Returns true when `hitPoint` lies within the bullseye center (`<= 25%` of
 * `colliderRadius`) of the sliced fruit.
 */
export function isCriticalCenterCut(
  hitPoint: NormalizedGameplayVec2,
  fruitCenter: NormalizedGameplayVec2,
  colliderRadius: number,
): boolean {
  if (
    !Number.isFinite(hitPoint.x) ||
    !Number.isFinite(hitPoint.y) ||
    !Number.isFinite(fruitCenter.x) ||
    !Number.isFinite(fruitCenter.y) ||
    !Number.isFinite(colliderRadius) ||
    !(colliderRadius > 0)
  ) {
    return false;
  }
  const distance = Math.hypot(hitPoint.x - fruitCenter.x, hitPoint.y - fruitCenter.y);
  return distance <= colliderRadius * criticalCenterRatio;
}

export interface SliceCallout {
  id: number;
  kind: 'slice' | 'combo' | 'miss';
  label: string;
  /** Normalized `[0..1]` horizontal hit coordinate. */
  x: number;
  /** Normalized `[0..1]` vertical hit coordinate. */
  y: number;
  bornAtMs: number;
  /** Normalized `[0..1]` age within `calloutDurationMs`. */
  progress: number;
  comboSize: number;
}

export interface SliceCalloutSnapshot {
  readonly callouts: readonly SliceCallout[];
  readonly currentStreak: number;
  readonly bestCombo: number;
  readonly criticalCount: number;
  readonly comboBonusScore: number;
  readonly comboBonusAwarded: number;
}

export interface SliceCalloutTracker {
  advance(
    events: readonly GameEvent[],
    nowMs: number,
    fruits?: readonly FruitState[],
  ): SliceCalloutSnapshot;
  noteStrike(nowMs: number, strikeNumber: number, maxStrikes: number): SliceCalloutSnapshot;
  noteBlitz(nowMs: number): SliceCalloutSnapshot;
  noteBossAppear(nowMs: number): SliceCalloutSnapshot;
  reset(): void;
  snapshot(): SliceCalloutSnapshot;
}

interface StoredCallout {
  id: number;
  kind: 'slice' | 'combo' | 'miss';
  label: string;
  x: number;
  y: number;
  bornAtMs: number;
  comboSize: number;
  streakId: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }
  return Math.max(0.08, Math.min(0.92, value));
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.min(1, value);
}

/**
 * Pure frame-stepped tracker that turns `fruit-sliced` events into floating
 * `+1` and `COMBO ×N!` callouts plus round-level combo statistics.
 */
export function createSliceCalloutTracker(): SliceCalloutTracker {
  const active: StoredCallout[] = [];
  let nextId = 1;
  let streakId = 0;
  let currentStreak = 0;
  let bestCombo = 0;
  let criticalCount = 0;
  let comboBonusScore = 0;
  let comboBonusAwarded = 0;
  let lastSliceAtMs = Number.NEGATIVE_INFINITY;
  let lastNowMs = 0;

  function pushCallout(entry: Omit<StoredCallout, 'id'>): void {
    if (active.length >= calloutPoolSize) {
      active.shift();
    }
    active.push({
      ...entry,
      id: nextId,
    });
    nextId += 1;
  }

  function buildSnapshot(nowMs: number): SliceCalloutSnapshot {
    const callouts: SliceCallout[] = active.map((item) => ({
      id: item.id,
      kind: item.kind,
      label: item.label,
      x: item.x,
      y: item.y,
      bornAtMs: item.bornAtMs,
      progress: clampProgress((nowMs - item.bornAtMs) / calloutDurationMs),
      comboSize: item.comboSize,
    }));
    return {
      callouts,
      currentStreak,
      bestCombo,
      criticalCount,
      comboBonusScore,
      comboBonusAwarded,
    };
  }

  return {
    advance(
      events: readonly GameEvent[],
      nowMs: number,
      fruits?: readonly FruitState[],
    ): SliceCalloutSnapshot {
      const safeNowMs = Number.isFinite(nowMs) ? nowMs : lastNowMs;
      lastNowMs = safeNowMs;
      comboBonusAwarded = 0;

      if (safeNowMs - lastSliceAtMs > comboWindowMs) {
        currentStreak = 0;
      }

      for (const event of events) {
        if (event.type !== 'fruit-sliced') {
          continue;
        }
        const x = clamp01(event.payload.hitPoint.x);
        const y = clamp01(event.payload.hitPoint.y);
        const matchedFruit = fruits?.find((item) => item.id === event.payload.fruitId);
        const fruitType = matchedFruit?.type;
        const isBomb =
          fruitType === 'bomb' ||
          event.payload.fruitId.startsWith('bomb-') ||
          event.payload.fruitId === 'bomb';
        const isFreeze =
          fruitType === 'freeze' ||
          event.payload.fruitId.startsWith('freeze-') ||
          event.payload.fruitId === 'freeze';
        const isFrenzy =
          fruitType === 'frenzy' ||
          event.payload.fruitId.startsWith('frenzy-') ||
          event.payload.fruitId === 'frenzy';
        const isBoss =
          fruitType === 'boss' ||
          event.payload.fruitId.startsWith('boss-') ||
          event.payload.fruitId === 'boss';
        const bossStageMatch = /^boss-stage-(\d+)-/.exec(event.payload.fruitId);
        const bossStage = bossStageMatch?.[1]
          ? Math.max(1, Math.min(5, Number.parseInt(bossStageMatch[1], 10)))
          : 1;

        if (isBomb) {
          currentStreak = 0;
          lastSliceAtMs = Number.NEGATIVE_INFINITY;
          pushCallout({
            kind: 'miss',
            label: 'BOMB! -5',
            x,
            y,
            bornAtMs: safeNowMs,
            comboSize: 0,
            streakId: 0,
          });
          continue;
        }

        if (safeNowMs - lastSliceAtMs <= comboWindowMs) {
          currentStreak += 1;
        } else {
          currentStreak = 1;
          streakId += 1;
        }
        lastSliceAtMs = safeNowMs;
        if (currentStreak > bestCombo) {
          bestCombo = currentStreak;
        }

        const isCritical =
          !isFreeze &&
          !isFrenzy &&
          !isBoss &&
          matchedFruit !== undefined &&
          isCriticalCenterCut(
            event.payload.hitPoint,
            matchedFruit.position,
            matchedFruit.colliderRadius,
          );

        if (isBoss) {
          const bossBonus = bossStage >= 5 ? 3 : 1;
          comboBonusScore += bossBonus;
          comboBonusAwarded += bossBonus;
        } else if (isCritical) {
          criticalCount += 1;
          comboBonusScore += 1;
          comboBonusAwarded += 1;
        }

        const sliceLabel = isBoss
          ? bossStage >= 5
            ? 'BOSS FINISHER! +8'
            : `BOSS ${bossStage}/5!`
          : isFreeze
            ? 'FREEZE! SLOW-MO'
            : isFrenzy
              ? 'FRENZY! BURST'
              : isCritical
                ? 'CRITICAL +2!'
                : '+1';

        pushCallout({
          kind: isBoss || isFreeze || isFrenzy || isCritical ? 'combo' : 'slice',
          label: sliceLabel,
          x,
          y,
          bornAtMs: safeNowMs,
          comboSize: isBoss ? 4 : isFreeze || isFrenzy ? 3 : isCritical ? 2 : 1,
          streakId,
        });

        if (currentStreak >= 2) {
          comboBonusScore += 1;
          comboBonusAwarded += 1;
          const comboBonusForStreak = currentStreak - 1;
          const comboLabel = `COMBO ×${currentStreak} +${comboBonusForStreak}!`;
          const comboY = Math.max(0.1, y - 0.06);
          const existingCombo = active.find(
            (item) => item.kind === 'combo' && item.streakId === streakId,
          );
          if (existingCombo) {
            existingCombo.label = comboLabel;
            existingCombo.x = x;
            existingCombo.y = comboY;
            existingCombo.bornAtMs = safeNowMs;
            existingCombo.comboSize = currentStreak;
          } else {
            pushCallout({
              kind: 'combo',
              label: comboLabel,
              x,
              y: comboY,
              bornAtMs: safeNowMs,
              comboSize: currentStreak,
              streakId,
            });
          }
        }
      }

      for (let index = active.length - 1; index >= 0; index -= 1) {
        const item = active[index];
        if (!item || safeNowMs - item.bornAtMs >= calloutDurationMs) {
          active.splice(index, 1);
        }
      }

      return buildSnapshot(safeNowMs);
    },

    noteStrike(nowMs: number, strikeNumber: number, maxStrikes: number): SliceCalloutSnapshot {
      const safeNowMs = Number.isFinite(nowMs) ? nowMs : lastNowMs;
      lastNowMs = safeNowMs;
      currentStreak = 0;
      comboBonusAwarded = 0;
      pushCallout({
        kind: 'miss',
        label: `✕ ${strikeNumber}/${maxStrikes}`,
        x: 0.5,
        y: 0.86,
        bornAtMs: safeNowMs,
        comboSize: 0,
        streakId: 0,
      });
      return buildSnapshot(safeNowMs);
    },

    noteBlitz(nowMs: number): SliceCalloutSnapshot {
      const safeNowMs = Number.isFinite(nowMs) ? nowMs : lastNowMs;
      lastNowMs = safeNowMs;
      comboBonusAwarded = 0;
      pushCallout({
        kind: 'combo',
        label: 'FINAL BLITZ!',
        x: 0.5,
        y: 0.24,
        bornAtMs: safeNowMs,
        comboSize: 3,
        streakId: 0,
      });
      return buildSnapshot(safeNowMs);
    },

    noteBossAppear(nowMs: number): SliceCalloutSnapshot {
      const safeNowMs = Number.isFinite(nowMs) ? nowMs : lastNowMs;
      lastNowMs = safeNowMs;
      comboBonusAwarded = 0;
      pushCallout({
        kind: 'combo',
        label: 'BOSS POMEGRANATE! SLASH ×5!',
        x: 0.5,
        y: 0.28,
        bornAtMs: safeNowMs,
        comboSize: 4,
        streakId: 0,
      });
      return buildSnapshot(safeNowMs);
    },

    reset(): void {
      active.length = 0;
      currentStreak = 0;
      bestCombo = 0;
      criticalCount = 0;
      comboBonusScore = 0;
      comboBonusAwarded = 0;
      lastSliceAtMs = Number.NEGATIVE_INFINITY;
      lastNowMs = 0;
    },

    snapshot(): SliceCalloutSnapshot {
      return buildSnapshot(lastNowMs);
    },
  };
}

export interface SliceCalloutLayer {
  paint(snapshot: SliceCalloutSnapshot): void;
  clear(): void;
}

/**
 * Mounts a fixed pool of `calloutPoolSize` floating HUD badges above the canvas.
 * Pointer events pass straight through to the game canvas.
 */
export function mountSliceCalloutLayer(parent: HTMLElement): SliceCalloutLayer {
  const container = document.createElement('div');
  container.id = 'slice-callouts';
  container.setAttribute('aria-hidden', 'true');
  const slots: HTMLSpanElement[] = [];

  for (let index = 0; index < calloutPoolSize; index += 1) {
    const slot = document.createElement('span');
    slot.className = 'slice-callout';
    slot.hidden = true;
    container.append(slot);
    slots.push(slot);
  }
  parent.append(container);

  return {
    paint(snapshot: SliceCalloutSnapshot): void {
      for (let index = 0; index < slots.length; index += 1) {
        const slot = slots[index];
        const callout = snapshot.callouts[index];
        if (!slot) {
          continue;
        }
        if (!callout) {
          slot.hidden = true;
          continue;
        }
        slot.hidden = false;
        slot.className =
          callout.kind === 'combo'
            ? 'slice-callout slice-callout-combo'
            : callout.kind === 'miss'
              ? 'slice-callout slice-callout-miss'
              : 'slice-callout';
        slot.textContent = callout.label;
        const liftPx = Math.round(callout.progress * (callout.kind === 'combo' ? 46 : 34));
        const popScale =
          callout.kind === 'combo'
            ? 1 + Math.sin(Math.min(1, callout.progress * 2.4) * Math.PI) * 0.22
            : 1 + Math.sin(Math.min(1, callout.progress * 2.2) * Math.PI) * 0.1;
        const opacity = callout.progress < 0.65 ? 1 : Math.max(0, (1 - callout.progress) / 0.35);
        slot.style.left = `${(callout.x * 100).toFixed(1)}%`;
        slot.style.top = `${(callout.y * 100).toFixed(1)}%`;
        slot.style.transform = `translate(-50%, calc(-50% - ${liftPx}px)) scale(${popScale.toFixed(3)})`;
        slot.style.opacity = opacity.toFixed(2);
      }
    },
    clear(): void {
      for (const slot of slots) {
        slot.hidden = true;
      }
    },
  };
}
