import type { PointerState } from '@camera-slice/contracts';
import { sweptSegmentCircle } from '@camera-slice/game-core';
import type { GameModeId } from './game-modes';

/**
 * Delay after entering the Results/Menu screen before a camera air-slash can
 * trigger a mode orb, preventing a round-ending slash from accidentally restarting immediately.
 */
export const slashRetryCooldownMs = 950;

/** Normalized gameplay position and radius of the center Slash-to-Retry target orb. */
export const slashRetryOrbCenter = { x: 0.5, y: 0.72 } as const;
export const slashRetryOrbRadius = 0.095;

export interface SlashModeOrbTarget {
  readonly mode: GameModeId;
  readonly center: { readonly x: number; readonly y: number };
  readonly radius: number;
  readonly title: string;
}

/**
 * Three horizontal hands-free mode orbs across the lower dojo arena (`y = 0.72`).
 * Slashing any orb selects that mode and starts the camera round immediately.
 */
export const slashModeOrbTargets: readonly SlashModeOrbTarget[] = [
  {
    mode: 'classic',
    center: { x: 0.24, y: 0.72 },
    radius: slashRetryOrbRadius,
    title: 'SLASH · CLASSIC',
  },
  {
    mode: 'arcade',
    center: slashRetryOrbCenter,
    radius: slashRetryOrbRadius,
    title: 'SLASH · ARCADE 60S',
  },
  {
    mode: 'zen',
    center: { x: 0.76, y: 0.72 },
    radius: slashRetryOrbRadius,
    title: 'SLASH · ZEN 90S',
  },
];

export interface SlashRetryState {
  readonly visible: boolean;
  readonly armed: boolean;
  readonly triggered: boolean;
  readonly triggeredMode: GameModeId | null;
  readonly label: string;
}

export interface SlashRetryGate {
  open(nowMs: number, cameraActive: boolean): void;
  close(): void;
  step(pointer: PointerState | null, nowMs: number): SlashRetryState;
}

/**
 * Pure hands-free retry & mode-selection gate for Camera Mode on the Results
 * and Menu screens: waits `slashRetryCooldownMs`, then triggers `triggered: true`
 * and `triggeredMode` as soon as a continuous active slash sweeps through one of
 * the three mode orbs (`classic`, `arcade`, or `zen`).
 */
export function createSlashRetryGate(): SlashRetryGate {
  let openedAtMs: number | null = null;
  let cameraActive = false;

  return {
    open(nowMs: number, isCameraActive: boolean): void {
      openedAtMs = Number.isFinite(nowMs) ? nowMs : 0;
      cameraActive = isCameraActive;
    },

    close(): void {
      openedAtMs = null;
      cameraActive = false;
    },

    step(pointer: PointerState | null, nowMs: number): SlashRetryState {
      if (openedAtMs === null || !cameraActive) {
        return {
          visible: false,
          armed: false,
          triggered: false,
          triggeredMode: null,
          label: '',
        };
      }

      const safeNow = Number.isFinite(nowMs) ? nowMs : openedAtMs;
      const armed = safeNow - openedAtMs >= slashRetryCooldownMs;
      if (!armed) {
        return {
          visible: true,
          armed: false,
          triggered: false,
          triggeredMode: null,
          label: 'GET READY TO SLASH…',
        };
      }

      if (
        pointer &&
        pointer.trackingState === 'tracked' &&
        pointer.continuous &&
        pointer.slashActive &&
        Number.isFinite(pointer.position.x) &&
        Number.isFinite(pointer.position.y) &&
        Number.isFinite(pointer.previousPosition.x) &&
        Number.isFinite(pointer.previousPosition.y)
      ) {
        let bestHit: { mode: GameModeId; distance: number } | null = null;
        for (const orb of slashModeOrbTargets) {
          const hit = sweptSegmentCircle(
            pointer.previousPosition,
            pointer.position,
            orb.center,
            orb.radius,
            0.002,
          );
          if (hit.intersects && (bestHit === null || hit.distance < bestHit.distance)) {
            bestHit = { mode: orb.mode, distance: hit.distance };
          }
        }
        if (bestHit) {
          openedAtMs = null;
          return {
            visible: true,
            armed: true,
            triggered: true,
            triggeredMode: bestHit.mode,
            label: `SLASHED ${bestHit.mode.toUpperCase()}! STARTING…`,
          };
        }
      }

      return {
        visible: true,
        armed: true,
        triggered: false,
        triggeredMode: null,
        label: 'SLASH AN ORB WITH FINGER TO PLAY',
      };
    },
  };
}
