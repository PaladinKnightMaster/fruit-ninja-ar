/**
 * Local slash diagnostics. A rejected segment returns no gameplay event, so
 * these counters are the record a miss can show. They do not affect collision.
 */

export const slashRejectReasons = [
  'non-finite',
  'discontinuous',
  'tracking-not-tracked',
  'slash-inactive',
  'below-min-speed',
  'segment-too-long',
] as const;

/** Why a considered segment was not allowed to slice. One reason per segment. */
export type SlashRejectReason = (typeof slashRejectReasons)[number];

export type SlashRejectCounts = Record<SlashRejectReason, number>;

export interface GameDebugCounters {
  slashSegmentsConsidered: number;
  slashSegmentsRejected: SlashRejectCounts;
  discontinuities: number;
  /** Manual and automatic spawns that entered the world. A rejected spawn is not counted. */
  fruitsSpawned: number;
  fruitsSliced: number;
  fruitsMissed: number;
  duplicateHitAttemptsPrevented: number;
}

export function createDebugCounters(): GameDebugCounters {
  return {
    slashSegmentsConsidered: 0,
    slashSegmentsRejected: {
      'non-finite': 0,
      discontinuous: 0,
      'tracking-not-tracked': 0,
      'slash-inactive': 0,
      'below-min-speed': 0,
      'segment-too-long': 0,
    },
    discontinuities: 0,
    fruitsSpawned: 0,
    fruitsSliced: 0,
    fruitsMissed: 0,
    duplicateHitAttemptsPrevented: 0,
  };
}

/** Copy so a reader cannot change the simulation's counts. */
export function copyDebugCounters(counters: GameDebugCounters): GameDebugCounters {
  return {
    slashSegmentsConsidered: counters.slashSegmentsConsidered,
    slashSegmentsRejected: { ...counters.slashSegmentsRejected },
    discontinuities: counters.discontinuities,
    fruitsSpawned: counters.fruitsSpawned,
    fruitsSliced: counters.fruitsSliced,
    fruitsMissed: counters.fruitsMissed,
    duplicateHitAttemptsPrevented: counters.duplicateHitAttemptsPrevented,
  };
}
