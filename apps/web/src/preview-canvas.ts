/**
 * The debug preview panel.
 *
 * Presentation only. It draws a geometry model produced by
 * `preview-annotation.ts` and a hand wireframe produced by
 * `preview-wireframe.ts`, and holds nothing else: a canvas, its context, and
 * the two booleans that decide whether anything is drawn. No game state, no
 * event emission, no call into the game loop.
 *
 * No camera imagery is drawn. ADR-018 removed the live feed from the
 * development path, so the panel is opaque and shows the hand as a wireframe
 * instead.
 *
 * The canvas is hidden and nothing is drawn whenever the debug control is off
 * or the camera preview is off. Turning either off also clears the pixels, so a
 * later re-show cannot reveal a stale frame.
 */

import type { NormalizedImageVec2, PointerState } from '@camera-slice/contracts';
import type { ActiveRange } from '@camera-slice/input-core';
import { previewAnnotationModel } from './preview-annotation';
import type { FrameRect } from './preview-annotation';
import {
  HAND_EDGES,
  INDEX_CHAIN_EDGES,
  handWireframe,
  wireframeToPixels,
} from './preview-wireframe';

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
   * The hand's landmarks in normalized image coordinates, or null.
   *
   * Debug only, per ADR-018. These are already mirrored by the camera and are
   * NOT subject to the active-range inset, so the wireframe does not move when
   * `activeRange` or `mirrorX` changes. A null means unmeasured and draws no
   * hand at all.
   */
  landmarks?: () => readonly NormalizedImageVec2[] | null | undefined;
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

/**
 * Hand wireframe colours and sizes.
 *
 * The hand is a debug diagram, not artwork: the index chain is brighter
 * because it is the chain the gameplay pointer derives from, and the rest is
 * deliberately dim so it does not compete with the active range.
 */
const HAND_EDGE_STROKE = 'rgba(150, 220, 190, 0.55)';
const HAND_EDGE_WIDTH_PX = 1;
const INDEX_CHAIN_STROKE = 'rgba(255, 226, 120, 0.98)';
const INDEX_CHAIN_WIDTH_PX = 2;
const LANDMARK_DOT_FILL = 'rgba(200, 240, 220, 0.8)';
const LANDMARK_DOT_RADIUS_PX = 2;

/**
 * Panel background.
 *
 * Opaque dark, close to the game's own background so the panel does not read
 * as a separate window. The wireframe and the annotation are the only things
 * that should be legible on it.
 */
const PANEL_BACKGROUND = 'rgba(14, 16, 22, 0.92)';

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
    // Opaque, because this panel no longer has a camera image behind it. It
    // would otherwise draw a thin wireframe directly over the running game,
    // which is both hard to read and a different privacy posture than ADR-018
    // intends: the panel is a diagram, not an overlay on live play.
    context.fillStyle = PANEL_BACKGROUND;
    context.fillRect(0, 0, width, height);
    return { width, height };
  }

  /**
   * Frame coordinates to panel pixels.
   *
   * The panel shows the whole frame, so this is a straight 1:1 scale. A
   * coordinate outside the frame is not drawn rather than clamped: that would
   * mean the geometry disagreed with the frame, and drawing it at the edge
   * would hide the disagreement.
   */
  /**
   * Frame coordinates to panel pixels.
   *
   * The panel shows the whole frame, so this is a straight 1:1 scale with a
   * guard. A point outside the frame is not drawn rather than clamped: a
   * coordinate past the edge means the geometry disagreed with the frame, and
   * drawing it at the edge would hide that.
   */
  function project(
    frame: { x: number; y: number },
    size: { width: number; height: number },
  ): { x: number; y: number } | null {
    if (!Number.isFinite(frame.x) || !Number.isFinite(frame.y)) {
      return null;
    }
    if (frame.x < 0 || frame.x > 1 || frame.y < 0 || frame.y > 1) {
      return null;
    }
    return { x: frame.x * size.width, y: frame.y * size.height };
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
  ): void {
    // The panel is no longer a differently-shaped window onto a video, so the
    // whole frame is visible by construction and there is nothing to crop or
    // pin. The mark sits at its true frame position.
    if (!context) {
      return;
    }
    const point = project(mark, size);
    if (!point) {
      return;
    }
    context.beginPath();
    context.arc(point.x, point.y, MARK_RADIUS_PX, 0, Math.PI * 2);
    context.strokeStyle = mark.clamped ? CLAMPED_STROKE : MARK_STROKE;
    context.stroke();
    if (!mark.clamped) {
      return;
    }
    // A ring for the clamped state. This is a state marker, deliberately not
    // an arrow or an offset: the inverse is lossy past the edge, so the
    // overlay cannot honestly say how far out the pointer is.
    context.beginPath();
    context.arc(point.x, point.y, CLAMP_RING_RADIUS_PX, 0, Math.PI * 2);
    context.strokeStyle = CLAMPED_STROKE;
    context.stroke();
    text('clamped', point.x + CLAMP_RING_RADIUS_PX + 1, point.y - 1);
  }

  /**
   * The hand, drawn from its landmarks.
   *
   * This is a debug display of the model's own geometry, not a picture of the
   * player. ADR-018 removes the camera feed from the development path, and this
   * replaces it: a wireframe shows pose and occlusion, which a video could not,
   * without putting imagery of the developer or their surroundings into a
   * screenshot.
   */
  function drawWireframe(size: { width: number; height: number }): void {
    if (!context) {
      return;
    }
    const hand = handWireframe(options.landmarks?.() ?? null);
    if (!hand || hand.status !== 'drawn') {
      // Absent landmarks mean no hand is drawn. Never a partial or
      // interpolated one: that would be a pose the system does not have.
      text('hand: unmeasured', TEXT_PADDING_PX, size.height - TEXT_PADDING_PX);
      return;
    }
    const pixels = wireframeToPixels(hand, size);
    if (!pixels) {
      text('hand: unmeasured', TEXT_PADDING_PX, size.height - TEXT_PADDING_PX);
      return;
    }
    context.strokeStyle = HAND_EDGE_STROKE;
    context.lineWidth = HAND_EDGE_WIDTH_PX;
    for (const [from, to] of HAND_EDGES) {
      const a = pixels.points[from];
      const b = pixels.points[to];
      if (!a || !b) {
        continue;
      }
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    // The index chain is drawn last and brighter: it is the chain the gameplay
    // pointer is derived from, so it is the part worth finding at a glance.
    context.strokeStyle = INDEX_CHAIN_STROKE;
    context.lineWidth = INDEX_CHAIN_WIDTH_PX;
    for (const [from, to] of INDEX_CHAIN_EDGES) {
      const a = pixels.points[from];
      const b = pixels.points[to];
      if (!a || !b) {
        continue;
      }
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    context.fillStyle = LANDMARK_DOT_FILL;
    for (const point of pixels.points) {
      context.beginPath();
      context.arc(point.x, point.y, LANDMARK_DOT_RADIUS_PX, 0, Math.PI * 2);
      context.fill();
    }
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

      drawWireframe(size);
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
        drawMark(model.mark, size);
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
