import { describe, expect, it } from 'vitest';
import { imageLandmarkToNormalizedGameplay } from '@camera-slice/input-core';
import type { ActiveRange } from '@camera-slice/input-core';
import {
  activeRangeRect,
  deadBandTop,
  invertActiveRange,
  markOnVisibleCrop,
  pinMarkToVisibleCrop,
  previewAnnotationModel,
  previewAnnotationText,
  visibleFrameRect,
} from './preview-annotation';
import type { PointerState } from '@camera-slice/contracts';

const shippedRange: ActiveRange = { top: 0.06, right: 0.08, bottom: 0.26, left: 0.08 };

/**
 * The forward transform lives in `input-core` and is the authority for what
 * this overlay inverts. These tests run the real function rather than a copy, so
 * a change there shows up here instead of silently desynchronising the overlay.
 */
function forward(
  image: { x: number; y: number },
  range: ActiveRange,
  mirrorX: boolean,
): { x: number; y: number } | null {
  return imageLandmarkToNormalizedGameplay(image, { mirrorX, activeRange: range });
}

describe('invertActiveRange', () => {
  it('round-trips a gameplay position inside the active range', () => {
    for (const mirrorX of [false, true]) {
      for (const image of [
        { x: 0.2, y: 0.2 },
        { x: 0.5, y: 0.4 },
        { x: 0.9, y: 0.7 },
        // Strictly inside the insets. A frame point exactly on an edge maps to
        // gameplay 0 or 1, which the edge case below covers separately.
        { x: 0.09, y: 0.07 },
        { x: 0.5, y: 0.73 },
      ]) {
        const gameplay = forward(image, shippedRange, mirrorX);
        expect(gameplay).not.toBeNull();

        const back = invertActiveRange(gameplay!, shippedRange, mirrorX);
        expect(back).not.toBeNull();
        expect(back!.clamped).toBe(false);
        expect(back!.x).toBeCloseTo(image.x, 10);
        expect(back!.y).toBeCloseTo(image.y, 10);
      }
    }
  });

  it('round-trips an interior point for every quadrant of the range', () => {
    // A mirror or extent bug tends to hide in one corner. Sweep the interior.
    for (const mirrorX of [false, true]) {
      for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        for (const y of [0.1, 0.35, 0.6, 0.72]) {
          const gameplay = forward({ x, y }, shippedRange, mirrorX)!;
          const back = invertActiveRange(gameplay, shippedRange, mirrorX);
          expect(back!.x).toBeCloseTo(x, 9);
          expect(back!.y).toBeCloseTo(y, 9);
        }
      }
    }
  });

  it('puts a mirrored mark on the same side as the hand', () => {
    // A hand at frame x 0.2 with mirroring lands at gameplay
    // 1 - ((0.2 - 0.08) / 0.84) = 0.857. The mark has to come back to frame
    // x 0.2, not to 0.857: applying the mirror twice, or not at all, would put
    // the dot on the opposite side of the preview.
    const mirrored = forward({ x: 0.2, y: 0.4 }, shippedRange, true);
    expect(mirrored).not.toBeNull();
    expect(mirrored!.x).toBeCloseTo(1 - (0.2 - 0.08) / 0.84, 10);

    const back = invertActiveRange(mirrored!, shippedRange, true);
    expect(back!.x).toBeCloseTo(0.2, 10);

    // Same hand, unmirrored config: gameplay x 0.143 maps back to frame x 0.2.
    const plain = forward({ x: 0.2, y: 0.4 }, shippedRange, false);
    const plainBack = invertActiveRange(plain!, shippedRange, false);
    expect(plainBack!.x).toBeCloseTo(0.2, 10);
  });

  it('mirroring actually changes the inverted x, so the two configs are not the same code path', () => {
    const position = { x: 0.75, y: 0.5 };
    const mirrored = invertActiveRange(position, shippedRange, true);
    const plain = invertActiveRange(position, shippedRange, false);
    expect(mirrored).not.toBeNull();
    expect(plain).not.toBeNull();
    expect(mirrored!.x).not.toBeCloseTo(plain!.x, 6);
    // Mirrored in, mirrored out. The pair is symmetric.
    expect(mirrored!.x + plain!.x).toBeCloseTo(1, 10);
  });

  it('reports the clamped edge for a position held at a range boundary', () => {
    // The forward transform saturates gameplay into [0, 1], so a pointer the
    // transform held at an edge arrives as exactly 0 or exactly 1. Gameplay 0
    // can only have come from a landmark at or left of the left inset, so the
    // mark belongs on the active rectangle's edge, flagged as clamped.
    const left = invertActiveRange({ x: 0, y: 0.5 }, shippedRange, false);
    expect(left).not.toBeNull();
    expect(left!.clamped).toBe(true);
    expect(left!.x).toBeCloseTo(shippedRange.left, 10);

    const top = invertActiveRange({ x: 0.5, y: 0 }, shippedRange, false);
    expect(top!.clamped).toBe(true);
    expect(top!.y).toBeCloseTo(shippedRange.top, 10);

    const far = invertActiveRange({ x: 1, y: 1 }, shippedRange, true);
    expect(far!.clamped).toBe(true);
  });

  it('does not flag an interior position as clamped', () => {
    for (const mirrorX of [false, true]) {
      const mid = invertActiveRange({ x: 0.5, y: 0.5 }, shippedRange, mirrorX);
      expect(mid!.clamped).toBe(false);
    }
    // A position part-way out is not a saturating clamp. The transform does
    // not emit one, and this must not claim a clamp that the transform never
    // applied, nor silently move the mark.
    const partial = invertActiveRange({ x: 0.05, y: 0.5 }, shippedRange, false);
    expect(partial!.clamped).toBe(false);
    expect(partial!.x).toBeCloseTo(0.05 * 0.84 + 0.08, 10);
  });

  it('never places a clamped mark outside the frame', () => {
    for (const position of [
      { x: -4, y: -4 },
      { x: 9, y: 9 },
      { x: 0.5, y: 12 },
    ]) {
      const back = invertActiveRange(position, shippedRange, false);
      expect(back).not.toBeNull();
      expect(back!.clamped).toBe(true);
      expect(back!.x).toBeGreaterThanOrEqual(0);
      expect(back!.x).toBeLessThanOrEqual(1);
      expect(back!.y).toBeGreaterThanOrEqual(0);
      expect(back!.y).toBeLessThanOrEqual(1);
    }
  });

  it('distinguishes two out-of-range points only by the clamped flag, never by position', () => {
    // This is the reason the overlay may not report a distance. Once clamped,
    // the inverse is lossy: a hand just past the edge and one much further past
    // both land on the same frame position. Any distance the overlay showed
    // here would be invented.
    //
    // The transform already saturated both to gameplay x 0 before this module
    // saw them, so the two inputs below are the most a caller can distinguish.
    // They must still produce an identical mark, because nothing in the
    // pipeline preserves how far past the edge either hand was.
    const justPast = invertActiveRange({ x: 0, y: 0.5 }, shippedRange, false);
    const farPast = invertActiveRange({ x: -30, y: 0.5 }, shippedRange, false);
    expect(justPast).not.toBeNull();
    expect(farPast).not.toBeNull();
    expect(farPast!.x).toBe(justPast!.x);
    expect(farPast!.y).toBe(justPast!.y);
    expect(justPast!.clamped).toBe(true);
    expect(farPast!.clamped).toBe(true);
  });

  it('agrees with the transform on a degenerate range instead of inventing null', () => {
    // `input-core` sanitises a degenerate pair by shrinking both insets
    // proportionally, so the transform keeps working on a thin range. The
    // overlay has to invert THAT range, not refuse: returning null here would
    // leave the overlay silent while the game still clamped to the shrunk
    // range, which is the silent disagreement the geometry exists to prevent.
    const degenerate: ActiveRange = { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 };
    const result = invertActiveRange({ x: 0.5, y: 0.5 }, degenerate, false);
    expect(result).not.toBeNull();
    expect(Number.isFinite(result!.x)).toBe(true);
    expect(Number.isFinite(result!.y)).toBe(true);

    // And it must be the same thin range the transform applies: forward then
    // inverse still round-trips.
    const gameplay = forward({ x: 0.5, y: 0.5 }, degenerate, false);
    const back = invertActiveRange(gameplay!, degenerate, false);
    expect(back!.x).toBeCloseTo(0.5, 6);
    expect(back!.y).toBeCloseTo(0.5, 6);
  });

  it('never emits NaN coordinates for any non-finite range value', () => {
    for (const range of [
      { top: Number.NaN, right: 0.08, bottom: 0.26, left: 0.08 },
      { top: 0.06, right: Number.POSITIVE_INFINITY, bottom: 0.26, left: 0.08 },
      { top: Number.NaN, right: Number.NaN, bottom: Number.NaN, left: Number.NaN },
    ] satisfies ActiveRange[]) {
      const back = invertActiveRange({ x: 0.2, y: 0.2 }, range, false);
      if (back) {
        expect(Number.isFinite(back.x)).toBe(true);
        expect(Number.isFinite(back.y)).toBe(true);
      }
    }
  });

  it('returns null for a non-finite position, so nothing is drawn at all', () => {
    expect(invertActiveRange({ x: Number.NaN, y: 0.5 }, shippedRange, false)).toBeNull();
    expect(invertActiveRange({ x: 0.5, y: Number.POSITIVE_INFINITY }, shippedRange, false)).toBeNull();
    expect(invertActiveRange({ x: Number.NEGATIVE_INFINITY, y: 0.5 }, shippedRange, true)).toBeNull();
  });
});

describe('active range geometry', () => {
  it('draws the rectangle at the insets the transform actually uses', () => {
    const rect = activeRangeRect(shippedRange);
    expect(rect).not.toBeNull();
    expect(rect!.left).toBeCloseTo(shippedRange.left, 10);
    expect(rect!.top).toBeCloseTo(shippedRange.top, 10);
    expect(rect!.right).toBeCloseTo(1 - shippedRange.right, 10);
    expect(rect!.bottom).toBeCloseTo(1 - shippedRange.bottom, 10);
  });

  it('puts the dead band boundary at exactly 1 - bottom', () => {
    expect(deadBandTop(shippedRange)).toBe(1 - shippedRange.bottom);
    // The shipped insets put the edge at frame y 0.74.
    //
    // Worth flagging rather than hiding: `docs/05-delivery/07-tracking-
    // measurements.md` and the `config.ts` comment describe the measured loss
    // boundary as frame y 0.744, while the shipped `bottom: 0.26` yields 0.74.
    // The playable span 0.68 is what the config comment quotes, so the shipped
    // value rounds the measured edge down by 0.004. The overlay draws whatever
    // the config says, because a drawn edge that disagrees with the applied one
    // is the failure this module exists to prevent. The 0.004 gap belongs to
    // the config, not to the overlay, and no package file is edited here.
    expect(deadBandTop(shippedRange)).toBeCloseTo(0.74, 10);
    expect(1 - (shippedRange.top + shippedRange.bottom)).toBeCloseTo(0.68, 10);
  });

  it('moves the drawn region when the range changes, so it cannot silently disagree with config', () => {
    const wider = { top: 0.06, right: 0.02, bottom: 0.1, left: 0.02 };
    const narrower = { top: 0.2, right: 0.2, bottom: 0.5, left: 0.2 };
    expect(activeRangeRect(wider)).not.toEqual(activeRangeRect(narrower));
    expect(deadBandTop(wider)).not.toBe(deadBandTop(narrower));
    expect(deadBandTop(narrower)).toBe(0.5);
  });

  it('draws the degenerate range the transform would apply, rather than nothing', () => {
    // A degenerate pair is sanitised to a thin range by the transform. The
    // rectangle has to reflect the range actually in force, so the two cannot
    // disagree about what is happening to a pointer.
    const degenerate: ActiveRange = { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 };
    const rect = activeRangeRect(degenerate);
    expect(rect).not.toBeNull();
    expect(rect!.right - rect!.left).toBeGreaterThan(0);
  });

  it('returns null band geometry only for a non-finite bottom inset', () => {
    expect(deadBandTop({ top: 0, right: 0, bottom: Number.NaN, left: 0 })).toBeNull();
  });
});

describe('preview annotation text', () => {
  it('says filtered, never raw', () => {
    const text = previewAnnotationText({
      visible: true,
      pointer: pointer({ position: { x: 0.4, y: 0.5 } }),
      activeRange: shippedRange,
      clamped: false,
    });
    expect(text).toContain('filtered');
    expect(text).not.toContain('raw');
  });

  it('names the active range as measured rather than safe or guaranteed', () => {
    const text = previewAnnotationText({
      visible: true,
      pointer: pointer({ position: { x: 0.4, y: 0.5 } }),
      activeRange: shippedRange,
      clamped: false,
    });
    expect(text).toContain('measured');
    expect(text).not.toContain('safe');
    expect(text).not.toContain('guaranteed');
  });

  it('reports clamped as a state and never as a distance', () => {
    const text = previewAnnotationText({
      visible: true,
      pointer: pointer({ position: { x: -0.4, y: 0.5 } }),
      activeRange: shippedRange,
      clamped: true,
    });
    expect(text).toContain('clamped');
    // No distance may be reported next to the clamp state. The inverse is
    // lossy past the edge, so any such number would be fabricated.
    expect(text).not.toMatch(/past/i);
    expect(text).not.toMatch(/beyond/i);
    expect(text).not.toMatch(/\d+\s*(px|units)\b/i);
  });

  it('renders unmeasured diagnostics as unmeasured, not as zero', () => {
    const text = previewAnnotationText({
      visible: true,
      pointer: pointer({ handScaleM: null, tipVisibility: null }),
      activeRange: shippedRange,
      clamped: false,
    });
    expect(text).toContain('hand scale m: unmeasured');
    expect(text).toContain('tip visibility: unmeasured');
    // A bare `0` here would be a fabricated measurement: the producer never
    // measured these, and `null` is a different claim from a measured zero.
    expect(text).not.toContain('hand scale m: 0.000');
    expect(text).not.toContain('tip visibility: 0.000');
  });

  it('shows the measured hand scale so a distance change is visible live', () => {
    const text = previewAnnotationText({
      visible: true,
      pointer: pointer({ handScaleM: 0.083, tipVisibility: 0.71 }),
      activeRange: shippedRange,
      clamped: false,
    });
    expect(text).toContain('0.083');
    expect(text).toContain('0.71');
    expect(text).not.toContain('unmeasured');
  });

  it('shows the shipped active range and the tracking state', () => {
    const text = previewAnnotationText({
      visible: true,
      pointer: pointer({ trackingState: 'tracked' }),
      activeRange: shippedRange,
      clamped: false,
    });
    expect(text).toContain('0.06');
    expect(text).toContain('0.26');
    expect(text).toContain('tracked');
  });

  it('is empty when the control is off', () => {
    const text = previewAnnotationText({
      visible: false,
      pointer: pointer({}),
      activeRange: shippedRange,
      clamped: false,
    });
    expect(text).toBe('');
  });
});

describe('preview annotation model', () => {
  it('produces no geometry when the control is off', () => {
    const model = previewAnnotationModel({
      visible: false,
      previewEnabled: true,
      pointer: pointer({ position: { x: 0.4, y: 0.5 } }),
      activeRange: shippedRange,
      mirrorX: true,
    });
    expect(model.mark).toBeNull();
    expect(model.rect).toBeNull();
    expect(model.deadBand).toBeNull();
    expect(model.text).toBe('');
  });

  it('produces no geometry when the preview itself is off', () => {
    const model = previewAnnotationModel({
      visible: true,
      previewEnabled: false,
      pointer: pointer({ position: { x: 0.4, y: 0.5 } }),
      activeRange: shippedRange,
      mirrorX: true,
    });
    expect(model.mark).toBeNull();
    expect(model.rect).toBeNull();
    expect(model.deadBand).toBeNull();
    expect(model.text).toBe('');
  });

  it('carries the inverted mark and the text together', () => {
    const model = previewAnnotationModel({
      visible: true,
      previewEnabled: true,
      pointer: pointer({ position: { x: 0.8, y: 0.5 } }),
      activeRange: shippedRange,
      mirrorX: true,
    });
    expect(model.rect).not.toBeNull();
    expect(model.mark).not.toBeNull();
    expect(model.text).toContain('filtered');
  });

  it('carries no mark for a non-finite pointer position', () => {
    const model = previewAnnotationModel({
      visible: true,
      previewEnabled: true,
      pointer: pointer({ position: { x: Number.NaN, y: 0.5 } }),
      activeRange: shippedRange,
      mirrorX: true,
    });
    expect(model.mark).toBeNull();
    // The range and the text still draw: the loss is in the mark alone.
    expect(model.rect).not.toBeNull();
  });
});

describe('visible frame rect', () => {
  it('maps the whole frame when the box aspect matches the source aspect', () => {
    const visible = visibleFrameRect(1280, 720, 320, 180);
    expect(visible).not.toBeNull();
    expect(visible!.left).toBeCloseTo(0, 10);
    expect(visible!.top).toBeCloseTo(0, 10);
    expect(visible!.right).toBeCloseTo(1, 10);
    expect(visible!.bottom).toBeCloseTo(1, 10);
    expect(visible!.cropped).toBe(false);
  });

  it('crops the sides for a 16:9 source in a 4:3 box, which is the shipped preview', () => {
    // The debug preview is 160x120 and the capture is 1280x720, so `cover`
    // crops the left and right of the frame. The visible band is
    // 0.125-0.875: a mark drawn at canvas x 0 would otherwise be placed on a
    // frame region the tester cannot even see.
    const visible = visibleFrameRect(1280, 720, 160, 120);
    expect(visible!.cropped).toBe(true);
    expect(visible!.top).toBeCloseTo(0, 10);
    expect(visible!.bottom).toBeCloseTo(1, 10);
    expect(visible!.left).toBeCloseTo(0.125, 10);
    expect(visible!.right).toBeCloseTo(0.875, 10);
  });

  it('crops top and bottom for a narrow source in a wide box', () => {
    // 720x1280 is 0.5625 aspect in a 320x180 box (1.778). `cover` scales the
    // source to the box width, so the overflow is vertical: visible fraction
    // 0.5625/1.778 = 0.3164, inset evenly.
    const visible = visibleFrameRect(720, 1280, 320, 180);
    expect(visible!.cropped).toBe(true);
    expect(visible!.left).toBeCloseTo(0, 10);
    expect(visible!.right).toBeCloseTo(1, 10);
    expect(visible!.top).toBeCloseTo(0.341796875, 8);
    expect(visible!.bottom).toBeCloseTo(0.658203125, 8);
  });

  it('crops top and bottom for a source narrower than the box', () => {
    // 1000x2000 is 0.5 aspect in a 300x180 box (1.667): visible 0.5/1.667 =
    // 0.3, inset 0.35 on each side of the vertical axis.
    const visible = visibleFrameRect(1000, 2000, 300, 180);
    expect(visible!.cropped).toBe(true);
    expect(visible!.left).toBeCloseTo(0, 10);
    expect(visible!.right).toBeCloseTo(1, 10);
    expect(visible!.top).toBeCloseTo(0.35, 10);
    expect(visible!.bottom).toBeCloseTo(0.65, 10);
  });

  it('crops top and bottom for a portrait source in a square box', () => {
    const visible = visibleFrameRect(1000, 2000, 300, 300);
    expect(visible!.left).toBeCloseTo(0, 10);
    expect(visible!.right).toBeCloseTo(1, 10);
    expect(visible!.top).toBeCloseTo(0.25, 10);
    expect(visible!.bottom).toBeCloseTo(0.75, 10);
  });

  it('returns null for a degenerate size rather than a nonsense mapping', () => {
    expect(visibleFrameRect(0, 720, 160, 120)).toBeNull();
    expect(visibleFrameRect(1280, 0, 160, 120)).toBeNull();
    expect(visibleFrameRect(1280, 720, 0, 120)).toBeNull();
    expect(visibleFrameRect(1280, 720, 160, 0)).toBeNull();
    expect(visibleFrameRect(Number.NaN, 720, 160, 120)).toBeNull();
  });
});

describe('mark visibility under the preview crop', () => {
  // The shipped preview is a 4:3 box holding a 16:9 capture, so `cover` hides
  // frame x 0-0.125 and 0.875-1. The active range's lateral edges sit at 0.08
  // and 0.92, which means BOTH clamped edges fall in the hidden band. A mark
  // drawn only at its true position would be invisible exactly when the clamp
  // is active, which is the state the tester most needs to see.
  const visible = visibleFrameRect(1280, 720, 160, 120)!;

  it('reports that the shipped clamped edges are off the visible crop', () => {
    const leftEdge = invertActiveRange({ x: 0, y: 0.5 }, shippedRange, false)!;
    const rightEdge = invertActiveRange({ x: 0, y: 0.5 }, shippedRange, true)!;
    expect(markOnVisibleCrop(leftEdge, visible)).toBe('off-crop-left');
    expect(markOnVisibleCrop(rightEdge, visible)).toBe('off-crop-right');
  });

  it('reports an in-band mark as visible', () => {
    const centre = invertActiveRange({ x: 0.5, y: 0.5 }, shippedRange, false)!;
    expect(centre.clamped).toBe(false);
    expect(markOnVisibleCrop(centre, visible)).toBe('visible');
  });

  it('pins an off-crop mark to the visible edge it lies beyond, never off the canvas', () => {
    const pinned = pinMarkToVisibleCrop(
      invertActiveRange({ x: 0, y: 0.5 }, shippedRange, false)!,
      visible,
    );
    expect(pinned).not.toBeNull();
    expect(pinned!.placement).toBe('off-crop-left');
    // Pinned to the left edge of the visible band, not to canvas x 0 and not
    // off-screen: the tester can see where the hand went.
    expect(pinned!.x).toBeCloseTo(visible.left, 10);
    expect(pinned!.y).toBeGreaterThanOrEqual(0);
    expect(pinned!.y).toBeLessThanOrEqual(1);
  });

  it('keeps the clamp state on a pinned mark rather than dropping it', () => {
    const pinned = pinMarkToVisibleCrop(
      invertActiveRange({ x: -9, y: 0.5 }, shippedRange, false)!,
      visible,
    );
    expect(pinned!.clamped).toBe(true);
    expect(pinned!.placement).toBe('off-crop-left');
  });

  it('still reports a distance nowhere in the pinned result', () => {
    // Two positions that clamp to the same edge stay indistinguishable. The
    // crop placement is a property of the preview, not a measurement of how
    // far out the hand is, so it must not become a proxy for one.
    const justPast = pinMarkToVisibleCrop(
      invertActiveRange({ x: -0.01, y: 0.5 }, shippedRange, false)!,
      visible,
    )!;
    const farPast = pinMarkToVisibleCrop(
      invertActiveRange({ x: -30, y: 0.5 }, shippedRange, false)!,
      visible,
    )!;
    expect(farPast.x).toBe(justPast.x);
    expect(farPast.y).toBe(justPast.y);
  });

  it('returns null for a non-finite mark rather than pinning NaN', () => {
    expect(pinMarkToVisibleCrop({ x: Number.NaN, y: 0.5, clamped: true }, visible)).toBeNull();
    expect(markOnVisibleCrop({ x: Number.NaN, y: 0.5, clamped: true }, visible)).toBe('hidden');
  });
});

function pointer(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 0,
    processedTimestampMs: 0,
    position: { x: 0.4, y: 0.5 },
    previousPosition: { x: 0.4, y: 0.5 },
    velocity: { x: 0, y: 0 },
    speed: 0,
    confidence: 0.9,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}
