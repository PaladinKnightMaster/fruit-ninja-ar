import type { PointerState } from '@camera-slice/contracts';
import { sweptSegmentCircle } from '@camera-slice/game-core';

/**
 * Delay after entering the Results screen before a camera air-slash can trigger
 * a retry, preventing a round-ending slash from accidentally restarting immediately.
 */
export const slashRetryCooldownMs = 950;

/** Normalized gameplay position and radius of the floating Slash-to-Retry target orb. */
export const slashRetryOrbCenter = { x: 0.5, y: 0.72 } as const;
export const slashRetryOrbRadius = 0.11;

export interface SlashRetryState {
  readonly visible: boolean;
  readonly armed: boolean;
  readonly triggered: boolean;
  readonly label: string;
}

export interface SlashRetryGate {
  open(nowMs: number, cameraActive: boolean): void;
  close(): void;
  step(pointer: PointerState | null, nowMs: number): SlashRetryState;
}

/**
 * Pure hands-free retry gate for Camera Mode on the Results screen:
 * waits `slashRetryCooldownMs` after round end, then triggers `triggered: true`
 * as soon as a continuous active slash sweeps through `slashRetryOrbCenter`.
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
        const hit = sweptSegmentCircle(
          pointer.previousPosition,
          pointer.position,
          slashRetryOrbCenter,
          slashRetryOrbRadius,
          0.002,
        );
        if (hit.intersects) {
          openedAtMs = null;
          return {
            visible: true,
            armed: true,
            triggered: true,
            label: 'SLASHED! STARTING…',
          };
        }
      }

      return {
        visible: true,
        armed: true,
        triggered: false,
        label: 'SLASH HERE WITH FINGER TO PLAY AGAIN',
      };
    },
  };
}
