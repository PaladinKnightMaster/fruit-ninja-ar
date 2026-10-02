/**
 * The hand wireframe the debug preview draws in place of the camera feed.
 * Developer tool, presentation only. ADR-018.
 *
 * Two properties of this module are load-bearing, and both are enforced by
 * tests rather than by convention:
 *
 * 1. **Landmarks are in IMAGE space.** They arrive already mirrored by the
 *    camera, and the active-range inset does not apply to them. This module
 *    therefore takes NO `activeRange` and NO `mirrorX`. Passing either here
 *    would displace every landmark, and the result would still look plausible,
 *    which is what makes it dangerous. The pointer mark is the opposite case: it
 *    is in gameplay space and must still be inverted through both, which
 *    `invertActiveRange` in `preview-annotation.ts` continues to do.
 *
 * 2. **Absent landmarks mean no wireframe.** A missing, short, or partially
 *    non-finite array draws nothing and reports `unmeasured`. It is never
 *    interpolated, padded, or drawn partially: a fabricated pose is a
 *    measurement the system does not have, and this repository treats that as
 *    worse than silence.
 *
 * The geometry is DOM-free and returns plain numbers, so the part that can be
 * wrong is testable without a canvas.
 */

import type { NormalizedImageVec2 } from '@camera-slice/contracts';

/**
 * Landmarks in a hand result. A fixed MediaPipe convention, not a choice this
 * project made: see the Hand Landmarker chart cited by ADR-003.
 *
 * Pinned by a test. If a different model ever supplies a different count or
 * ordering, the topology below becomes silently wrong, and the only cheap
 * defence is a test that fails when the number moves.
 */
export const HAND_LANDMARK_COUNT = 21;

/**
 * Edges connecting landmarks into the hand's shape.
 *
 * Standard MediaPipe hand topology: the palm outline plus one chain per finger.
 * Index order follows the hand: wrist (0), thumb (1-4), index (5-8), middle
 * (9-12), ring (13-16), pinky (17-20).
 *
 * Edges are pairs rather than a path because the palm outline is a closed loop
 * and the finger chains branch off it; a single path cannot express that.
 */
export const HAND_EDGES: readonly (readonly [number, number])[] = [
  // Palm outline: wrist around the four MCP knuckles and back.
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  // Thumb back along its metacarpal.
  [4, 5],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [5, 9],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 13],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

/**
 * The chain the pointer is derived from: wrist (0) to index MCP (5) to index
 * tip (8). Drawn distinctly because this is the chain whose loss loses
 * tracking, per ADR-004.
 */
export const INDEX_CHAIN: readonly number[] = [0, 5, 8];

/** Landmark indices on the index chain, for a caller that labels them. */
export const INDEX_CHAIN_MARKS = Object.freeze({
  wrist: 0,
  indexMcp: 5,
  indexTip: 8,
} as const);

/**
 * Edges of the index chain as pairs, so the chain can be drawn with the same
 * code path as any other edge set.
 */
export const INDEX_CHAIN_EDGES: readonly (readonly [number, number])[] = [
  [INDEX_CHAIN_MARKS.wrist, INDEX_CHAIN_MARKS.indexMcp],
  [INDEX_CHAIN_MARKS.indexMcp, INDEX_CHAIN_MARKS.indexTip],
];

/**
 * A landmark set that is complete enough to draw, in normalized image space.
 * `readonly` because nothing here may adjust a landmark; the wireframe shows
 * what the model reported, and nudging a point would misrepresent it.
 */
export type DrawableLandmarks = readonly NormalizedImageVec2[];

/**
 * The wireframe geometry in normalized panel units, ready to scale to pixels.
 *
 * `status` says what was drawn and is the only place the "unmeasured" claim is
 * made, so a caller cannot accidentally render a partial hand while believing
 * it drew a whole one.
 */
export interface HandWireframe {
  status: 'drawn' | 'unmeasured';
  /** Panel-space positions, index-aligned with the input array. */
  points: readonly NormalizedImageVec2[];
  /** Panel-space edges referencing indices into `points`. */
  edges: readonly (readonly [number, number])[];
  /** Panel-space edges for the index chain, referencing indices into `points`. */
  indexEdges: readonly (readonly [number, number])[];
}

/** Why nothing was drawn. Named so the reason is never inferred from a null. */
export const WIREFRAME_UNMEASURED = 'unmeasured' as const;

/**
 * Map landmarks into the panel, or report that nothing is measurable.
 *
 * The mapping is the identity on normalized image coordinates: the panel shows
 * the whole frame by construction, because there is no video being scaled into
 * a differently-shaped box any more. What this function actually enforces is
 * the refusal — a short array, or one containing a non-finite coordinate,
 * yields no wireframe at all.
 *
 * Values outside [0, 1] are NOT rejected. MediaPipe can report a landmark
 * outside the frame, and drawing it clipped at the edge is a faithful report of
 * what the model said. Only non-finite values are refused, because those are
 * not a position at all.
 */
export function handWireframe(
  landmarks: readonly NormalizedImageVec2[] | null | undefined,
): HandWireframe | null {
  if (!isDrawable(landmarks)) {
    return null;
  }
  const points = landmarks.map((landmark) => ({ x: landmark.x, y: landmark.y }));
  return {
    status: 'drawn',
    points,
    edges: HAND_EDGES,
    indexEdges: INDEX_CHAIN_EDGES,
  };
}

/**
 * Whether a landmark array is complete and entirely finite.
 *
 * Exact count, not "at least": a 20-landmark array is a truncated hand, and
 * drawing the 20 points it does have would present a partial pose as a whole
 * one. A 22-point array is equally suspect, because the topology below indexes
 * by position and the extra point would mean the ordering changed.
 */
export function isDrawable(
  landmarks: readonly NormalizedImageVec2[] | null | undefined,
): landmarks is DrawableLandmarks {
  if (!Array.isArray(landmarks) || landmarks.length !== HAND_LANDMARK_COUNT) {
    return false;
  }
  return landmarks.every(
    (landmark) =>
      !!landmark &&
      typeof landmark === 'object' &&
      Number.isFinite(landmark.x) &&
      Number.isFinite(landmark.y),
  );
}

/**
 * Scale panel-unit geometry onto a pixel canvas.
 *
 * Kept separate from `handWireframe` so the geometry can be asserted in
 * normalized units and the pixel mapping stays the trivial last step. Returns
 * null rather than emitting `NaN` pixels for a degenerate box.
 */
export function wireframeToPixels(
  wireframe: HandWireframe,
  size: { width: number; height: number },
): {
  points: readonly { x: number; y: number }[];
  edges: readonly (readonly [number, number])[];
  indexEdges: readonly (readonly [number, number])[];
} | null {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || !(size.width > 0) || !(size.height > 0)) {
    return null;
  }
  return {
    points: wireframe.points.map((point) => ({ x: point.x * size.width, y: point.y * size.height })),
    edges: wireframe.edges,
    indexEdges: wireframe.indexEdges,
  };
}