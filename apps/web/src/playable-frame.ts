import type { PointerState } from '@camera-slice/contracts';
import type { PlayableSession } from '@camera-slice/game-core';
import type { SceneFrame } from '@camera-slice/renderer-playcanvas';

/**
 * One shell step. The session decides spawns, misses, slices, and score.
 * The frame carries the active set and the events from that update.
 * Score is `session.score()` after the update. A miss does not change it.
 */
export function advancePlayableFrame(
  session: PlayableSession,
  pointer: PointerState | null,
  nowMs: number,
  secondaryPointer: PointerState | null = null,
): { score: number; frame: SceneFrame } {
  const primaryEvents = session.update(pointer);
  const secondaryEvents =
    secondaryPointer !== null ? session.update(secondaryPointer) : [];
  const events =
    secondaryEvents.length > 0 ? [...primaryEvents, ...secondaryEvents] : primaryEvents;
  return {
    score: session.score(),
    frame: {
      activeFruits: session.activeFruits(),
      pointer,
      ...(secondaryPointer ? { secondaryPointer } : {}),
      events,
      nowMs,
    },
  };
}
