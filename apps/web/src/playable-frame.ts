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
): { score: number; frame: SceneFrame } {
  const events = session.update(pointer);
  return {
    score: session.score(),
    frame: {
      activeFruits: session.activeFruits(),
      pointer,
      events,
      nowMs,
    },
  };
}
