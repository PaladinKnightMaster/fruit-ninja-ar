/**
 * The annotation canvas that sits over the debug camera preview.
 *
 * Presentation only. It draws a geometry model produced by
 * `preview-annotation.ts` and holds nothing else: a canvas, its context, and
 * the two booleans that decide whether anything is drawn. No game state, no
 * event emission, no call into the game loop.
 *
 * The canvas is hidden and nothing is drawn whenever the debug control is off
 * or the camera preview is off. Turning either off also clears the pixels, so a
 * later re-show cannot reveal a stale frame.
 */

import type { PointerState } from '@camera-slice/contracts';
import type { ActiveRange } from '@camera-slice/input-core';
import { pinMarkToVisibleCrop, previewAnnotationModel, visibleFrameRect } from './preview-annotation';
import type { FrameRect } from './preview-annotation';

export interface PreviewAnnotationCanvas {
  /** Turn the debug control on or off. Off hides the canvas and clears it. */
  setDebugVisible(visible: boolean): void;
  /** Turn the camera preview on or off. Off hides the canvas and clears it. */
  setEnabled(enabled: boolean): void;
  /** Repaint for this frame. Draws nothing when either control is off. */
  paint(pointer: PointerState | null): void;
  readonly canvas: HTMLCanvasElement;
}

export interface PreviewAnnotationOptions {
  createCanvas?: () => HTMLCanvasElement;
  /** Injected so tests do not depend on a real device pixel ratio. */
  pixelRatio?: () => number;
  /**
   * Capture size in pixels, for the `object-fit: cover` crop. The overlay
   * cannot place a frame coordinate without it, because the preview box is
   * 4:3 and the capture is usually not.
   */
  captureSize?: () => { width: number | null; height: number | null } | null;
  activeRange: ActiveRange;
  mirrorX: boolean;
}

/** The overlay canvas id, so a developer can find it in devtools. */
export const previewAnnotationCanvasId = 'camera-preview-annotation';

/**
 * Width and height of the shipped debug preview box.
 *
 * These MUST match `DEBUG_PREVIEW_STYLE` in
 * `packages/input-camera/src/camera-capture.ts` and `debugPreviewBoxStyle` in
 * `camera-preview.ts`. The video is positioned by the camera package, the
 * wrapper and the annotation canvas are sized here, and a mismatch would put
 * every mark in the wrong place while the overlay still looked plausible.
 *
 * 16:9 to match the 1280x720 capture. A 4:3 box with `object-fit: cover` crops
 * the sides of a 16:9 frame, which hid both lateral active-range edges at frame
 * x 0.08 and 0.92 exactly when the pointer was clamped there.
 */
export const PREVIEW_BOX_WIDTH = 384;
export const PREVIEW_BOX_HEIGHT = 216;

/** Corner placement shared by the wrapper and the camera package's video style. */
export const PREVIEW_BOX_STYLE = `position:fixed;right:12px;bottom:12px;width:${PREVIEW_BOX_WIDTH}px;height:${PREVIEW_BOX_HEIGHT}px;`;

/** Colour of the active-range rectangle. Deliberately not a "safe" green. */
const RANGE_STROKE = 'rgba(120, 200, 255, 0.95)';
/** Shading over the measured dead band below the active range. */
const DEAD_BAND_FILL = 'rgba(255, 96, 96, 0.18)';
/** Colour of the filtered-pointer mark. */
const MARK_STROKE = 'rgba(255, 226, 120, 0.98)';
/** Colour used when the pointer is clamped to an edge of the active range. */
const CLAMPED_STROKE = 'rgba(255, 140, 60, 1)';
const TEXT_COLOUR = 'rgba(240, 240, 240, 0.95)';
const TEXT_SHADOW = 'rgba(0, 0, 0, 0.85)';

/** Mark radius in CSS pixels, and the ring drawn around a clamped mark. */
const MARK_RADIUS_PX = 6;
const CLAMP_RING_RADIUS_PX = 11;

/** Line width for the range rectangle, in CSS pixels. */
const RANGE_LINE_WIDTH_PX = 2;

/** Font for the on-canvas text block. Sized for the 384x216 preview. */
const TEXT_FONT_PX = 11;

/** Padding between the canvas edge and the text block, in CSS pixels. */
const TEXT_PADDING_PX = 6;

/** Leading between text lines, in CSS pixels. */
const TEXT_LINE_HEIGHT_PX = 13;

/** Horizontal inset of the range label along the top of the rectangle, in frame units. */
const RANGE_LABEL_INSET_X = 0.04;

/** Vertical offset of the range label below the rectangle's top edge, in frame units. */
const RANGE_LABEL_OFFSET_Y = 0.05;

/**
 * Mount the annotation canvas. It is returned rather than appended, so the
 * caller places it inside the preview wrapper next to the `<video>`.
 */
export function mountPreviewAnnotation(options: PreviewAnnotationOptions): PreviewAnnotationCanvas {
  const canvas = options.createCanvas?.() ?? document.createElement('canvas');
  canvas.id = previewAnnotationCanvasId;
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '2';

  const context = canvas.getContext('2d');
  let debugVisible = false;
  let enabled = false;
  // Scaled font shorthand, rebuilt rather than mutated per frame.
  let font = '';

  function active(): boolean {
    return debugVisible && enabled;
  }

  function syncVisibility(): void {
    canvas.hidden = !active();
    if (active()) {
      return;
    }
    clear();
  }

  function clear(): void {
    if (!context) {
      return;
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
  }

  function sizeContext(): { width: number; height: number } | null {
    const width = canvas.clientWidth || PREVIEW_BOX_WIDTH;
    const height = canvas.clientHeight || PREVIEW_BOX_HEIGHT;
    if (!context || !(width > 0) || !(height > 0)) {
      return null;
    }
    const ratio = options.pixelRatio?.() ?? (globalThis.devicePixelRatio || 1);
    const bufferWidth = Math.max(1, Math.round(width * ratio));
    const bufferHeight = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
      canvas.width = bufferWidth;
      canvas.height = bufferHeight;
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    return { width, height };
  }

  /**
   * Map a frame-space coordinate onto the canvas, accounting for the part of
   * the frame the `cover` crop hides. A frame coordinate outside the visible
   * band has no honest position on screen, so it is not drawn.
   */
  function project(
    frame: { x: number; y: number },
    size: { width: number; height: number },
    visible: FrameRect & { cropped: boolean } | null,
  ): { x: number; y: number } | null {
    if (!visible) {
      return null;
    }
    const spanX = visible.right - visible.left;
    const spanY = visible.bottom - visible.top;
    if (!(spanX > 0) || !(spanY > 0)) {
      return null;
    }
    const u = (frame.x - visible.left) / spanX;
    const v = (frame.y - visible.top) / spanY;
    if (!Number.isFinite(u) || !Number.isFinite(v)) {
      return null;
    }
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      return null;
    }
    return { x: u * size.width, y: v * size.height };
  }

  function strokeRect(rect: FrameRect, size: { width: number; height: number }): void {
    if (!context) {
      return;
    }
    const left = rect.left * size.width;
    const top = rect.top * size.height;
    const width = (rect.right - rect.left) * size.width;
    const height = (rect.bottom - rect.top) * size.height;
    context.beginPath();
    context.rect(left, top, width, height);
    context.stroke();
  }

  function fillRect(rect: FrameRect, size: { width: number; height: number }): void {
    if (!context) {
      return;
    }
    context.beginPath();
    context.rect(
      rect.left * size.width,
      rect.top * size.height,
      (rect.right - rect.left) * size.width,
      (rect.bottom - rect.top) * size.height,
    );
    context.fill();
  }

  function text(value: string, x: number, y: number): void {
    if (!context) {
      return;
    }
    // A shadow rather than a fill style swap, so the text stays legible over
    // both the live video and the dead-band shading.
    context.fillStyle = TEXT_SHADOW;
    context.fillText(value, x + 1, y + 1);
    context.fillStyle = TEXT_COLOUR;
    context.fillText(value, x, y);
  }

  function drawMark(
    mark: { x: number; y: number; clamped: boolean },
    size: { width: number; height: number },
    visible: FrameRect & { cropped: boolean } | null,
  ): void {
    // Pin an off-crop mark to the visible edge rather than dropping it: both of
    // the shipped active range's lateral edges sit outside the 4:3 crop, so
    // the clamped case would otherwise be the one case never drawn.
    const placed = visible ? pinMarkToVisibleCrop(mark, visible) : null;
    if (!placed || !context) {
      return;
    }
    const point = project(placed, size, visible);
    if (!point) {
      return;
    }
    context.beginPath();
    context.arc(point.x, point.y, MARK_RADIUS_PX, 0, Math.PI * 2);
    context.strokeStyle = placed.clamped ? CLAMPED_STROKE : MARK_STROKE;
    context.stroke();
    if (!placed.clamped) {
      return;
    }
    // A ring for the clamped state. This is a state marker, deliberately not
    // an arrow or an offset: the inverse is lossy past the edge, so the
    // overlay cannot honestly say how far out the pointer is.
    context.beginPath();
    context.arc(point.x, point.y, CLAMP_RING_RADIUS_PX, 0, Math.PI * 2);
    context.strokeStyle = CLAMPED_STROKE;
    context.stroke();
    const label = placed.placement === 'visible' ? 'clamped' : 'clamped (off preview crop)';
    text(label, point.x + CLAMP_RING_RADIUS_PX + 1, point.y - 1);
  }

  return {
    canvas,
    setDebugVisible(visible: boolean): void {
      debugVisible = visible;
      syncVisibility();
    },
    setEnabled(next: boolean): void {
      enabled = next;
      syncVisibility();
    },
    paint(pointer: PointerState | null): void {
      if (!active() || !context) {
        return;
      }
      const model = previewAnnotationModel({
        visible: true,
        previewEnabled: true,
        pointer,
        activeRange: options.activeRange,
        mirrorX: options.mirrorX,
      });
      const size = sizeContext();
      if (!size) {
        return;
      }
      const capture = options.captureSize?.() ?? null;
      const visible = visibleFrameRect(
        capture?.width ?? 16,
        capture?.height ?? 9,
        size.width,
        size.height,
      );

      if (model.deadBand) {
        context.fillStyle = DEAD_BAND_FILL;
        fillRect(model.deadBand, size);
      }
      if (model.rect) {
        // Labelled "measured" on the canvas, not "safe": this rectangle is
        // where loss was measured low for one player on one machine.
        context.strokeStyle = RANGE_STROKE;
        context.lineWidth = RANGE_LINE_WIDTH_PX;
        strokeRect(model.rect, size);
        text(
          'measured active range',
          model.rect.left * size.width + RANGE_LABEL_INSET_X * size.width,
          model.rect.top * size.height + RANGE_LABEL_OFFSET_Y * size.height,
        );
      }
      if (model.mark) {
        drawMark(model.mark, size, visible);
      }
      font = `${TEXT_FONT_PX}px monospace`;
      context.font = font;
      drawTextBlock(model.text, size);
    },
  };

  function drawTextBlock(value: string, size: { width: number; height: number }): void {
    if (!context || !value) {
      return;
    }
    const lines = value.split('\n');
    let y = TEXT_PADDING_PX + TEXT_FONT_PX;
    for (const line of lines) {
      if (y > size.height) {
        return;
      }
      text(line, TEXT_PADDING_PX, y);
      y += TEXT_LINE_HEIGHT_PX;
    }
  }
}
