import type { NormalizedImageVec2, PointerState } from '@camera-slice/contracts';
import type { ActiveRange, ComfortZoomPreset } from '@camera-slice/input-core';
import { activeRangeRect, invertActiveRange } from './preview-annotation';
import type { FrameRect } from './preview-annotation';
import { HAND_EDGES, HAND_LANDMARK_COUNT } from './preview-wireframe';

export type HandRadarTone = 'ok' | 'warn' | 'searching';

export interface HandRadarModel {
  visible: boolean;
  zoomLabel: string;
  statusLabel: string;
  statusTone: HandRadarTone;
  viewportRect: FrameRect | null;
  deadBandTopY: number;
  pointerDot: { x: number; y: number; clamped: boolean } | null;
  wireframePoints: readonly { x: number; y: number }[] | null;
}

export function comfortZoomLabel(preset: ComfortZoomPreset): string {
  if (preset === 'wrist') {
    return 'Zoom: 1.65× Wrist';
  }
  if (preset === 'full') {
    return 'Zoom: 1.0× Full';
  }
  return 'Zoom: 1.35× Comfort';
}

export function nextComfortZoomPreset(current: ComfortZoomPreset): ComfortZoomPreset {
  if (current === 'comfort') {
    return 'wrist';
  }
  if (current === 'wrist') {
    return 'full';
  }
  return 'comfort';
}

function mirrorFrameX(x: number, mirrorX: boolean): number {
  return mirrorX ? 1 - x : x;
}

/**
 * Pure, DOM-free radar model builder for the camera Hand Zone Radar HUD.
 * Displays the active comfort-zone viewport rectangle, dead-band line, and
 * mirrored hand silhouette in player-facing coordinates (left on radar = left on screen).
 */
export function buildHandRadarModel(input: {
  visible: boolean;
  pointer: PointerState | null;
  activeRange: ActiveRange;
  baseBottomInset: number;
  mirrorX: boolean;
  preset: ComfortZoomPreset;
  landmarks?: readonly NormalizedImageVec2[] | null;
}): HandRadarModel {
  const deadBandTopY = Number.isFinite(input.baseBottomInset)
    ? Math.max(0, Math.min(1, 1 - input.baseBottomInset))
    : 0.74;
  const zoomLabel = comfortZoomLabel(input.preset);

  if (!input.visible) {
    return {
      visible: false,
      zoomLabel,
      statusLabel: 'SHOW ONE HAND',
      statusTone: 'searching',
      viewportRect: null,
      deadBandTopY,
      pointerDot: null,
      wireframePoints: null,
    };
  }

  const rawRect = activeRangeRect(input.activeRange);
  const viewportRect: FrameRect | null = rawRect
    ? input.mirrorX
      ? {
          left: Math.max(0, Math.min(1, 1 - rawRect.right)),
          top: rawRect.top,
          right: Math.max(0, Math.min(1, 1 - rawRect.left)),
          bottom: rawRect.bottom,
        }
      : rawRect
    : null;

  const mark =
    input.pointer && input.pointer.trackingState === 'tracked'
      ? invertActiveRange(input.pointer.position, input.activeRange, input.mirrorX)
      : null;

  const pointerDot = mark
    ? {
        x: mirrorFrameX(mark.x, input.mirrorX),
        y: mark.y,
        clamped: mark.clamped,
      }
    : null;

  let wireframePoints: readonly { x: number; y: number }[] | null = null;
  if (
    input.landmarks &&
    input.landmarks.length === HAND_LANDMARK_COUNT &&
    input.landmarks.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))
  ) {
    wireframePoints = input.landmarks.map((pt) => ({
      x: mirrorFrameX(pt.x, input.mirrorX),
      y: pt.y,
    }));
  }

  if (!input.pointer || input.pointer.trackingState !== 'tracked' || !pointerDot) {
    return {
      visible: true,
      zoomLabel,
      statusLabel: 'SHOW ONE HAND',
      statusTone: 'searching',
      viewportRect,
      deadBandTopY,
      pointerDot: null,
      wireframePoints,
    };
  }

  if (pointerDot.clamped) {
    return {
      visible: true,
      zoomLabel,
      statusLabel: 'MOVE HAND INWARD',
      statusTone: 'warn',
      viewportRect,
      deadBandTopY,
      pointerDot,
      wireframePoints,
    };
  }

  return {
    visible: true,
    zoomLabel,
    statusLabel: 'HAND CENTERED',
    statusTone: 'ok',
    viewportRect,
    deadBandTopY,
    pointerDot,
    wireframePoints,
  };
}

export interface HandRadarHud {
  paint(model: HandRadarModel): void;
  setVisible(visible: boolean): void;
}

/**
 * Mounts the compact Camera Hand Zone Radar + Zoom preset toggle in the
 * bottom-right corner during camera play.
 */
export function mountHandRadarHud(
  parent: HTMLElement,
  options: { onCyclePreset: () => void },
): HandRadarHud {
  const container = document.createElement('div');
  container.id = 'hand-radar-hud';
  container.hidden = true;
  container.setAttribute('aria-label', 'Camera hand zone radar');

  const canvas = document.createElement('canvas');
  canvas.id = 'hand-radar-canvas';
  canvas.width = 132;
  canvas.height = 80;

  const statusNode = document.createElement('span');
  statusNode.id = 'hand-radar-status';
  statusNode.textContent = 'SHOW ONE HAND';

  const zoomButton = document.createElement('button');
  zoomButton.id = 'hand-radar-zoom';
  zoomButton.type = 'button';
  zoomButton.textContent = comfortZoomLabel('comfort');
  zoomButton.addEventListener('click', () => {
    options.onCyclePreset();
  });

  container.append(canvas, statusNode, zoomButton);
  parent.append(container);

  let lastStatus = '';
  let lastTone = '';
  let lastZoom = '';

  return {
    paint(model: HandRadarModel): void {
      container.hidden = !model.visible;
      if (!model.visible) {
        return;
      }

      if (model.statusLabel !== lastStatus) {
        lastStatus = model.statusLabel;
        statusNode.textContent = model.statusLabel;
      }
      if (model.statusTone !== lastTone) {
        lastTone = model.statusTone;
        statusNode.dataset['tone'] = model.statusTone;
      }
      if (model.zoomLabel !== lastZoom) {
        lastZoom = model.zoomLabel;
        zoomButton.textContent = model.zoomLabel;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Sensor background
      ctx.fillStyle = 'rgba(12, 16, 22, 0.88)';
      ctx.fillRect(0, 0, w, h);

      // Bottom dead-band shading
      const deadY = Math.round(model.deadBandTopY * h);
      ctx.fillStyle = 'rgba(255, 72, 88, 0.16)';
      ctx.fillRect(0, deadY, w, h - deadY);

      // Active comfort-zone viewport rectangle
      if (model.viewportRect) {
        const rx = model.viewportRect.left * w;
        const ry = model.viewportRect.top * h;
        const rw = (model.viewportRect.right - model.viewportRect.left) * w;
        const rh = (model.viewportRect.bottom - model.viewportRect.top) * h;
        ctx.fillStyle =
          model.statusTone === 'warn'
            ? 'rgba(255, 184, 48, 0.12)'
            : 'rgba(88, 224, 255, 0.12)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle =
          model.statusTone === 'warn' ? '#ffb830' : '#5ce1ff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx, ry, rw, rh);
      }

      // 21-point mini hand wireframe
      if (model.wireframePoints) {
        ctx.strokeStyle = 'rgba(156, 240, 255, 0.72)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (const [a, b] of HAND_EDGES) {
          const pa = model.wireframePoints[a];
          const pb = model.wireframePoints[b];
          if (!pa || !pb) {
            continue;
          }
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
        }
        ctx.stroke();
      }

      // Index fingertip dot
      if (model.pointerDot) {
        ctx.beginPath();
        ctx.arc(model.pointerDot.x * w, model.pointerDot.y * h, 4, 0, Math.PI * 2);
        ctx.fillStyle = model.pointerDot.clamped ? '#ffb830' : '#5eff9e';
        ctx.fill();
      }
    },

    setVisible(visible: boolean): void {
      container.hidden = !visible;
    },
  };
}
