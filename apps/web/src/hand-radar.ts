import type { NormalizedImageVec2, PointerState } from '@camera-slice/contracts';
import type { ActiveRange, ComfortZoomPreset } from '@camera-slice/input-core';
import { activeRangeRect, invertActiveRange } from './preview-annotation';
import type { FrameRect } from './preview-annotation';
import { HAND_EDGES, HAND_LANDMARK_COUNT, INDEX_CHAIN_EDGES } from './preview-wireframe';

export type HandRadarTone = 'ok' | 'warn' | 'searching';

export interface HandRadarModel {
  visible: boolean;
  zoomLabel: string;
  statusLabel: string;
  statusTone: HandRadarTone;
  viewportRect: FrameRect | null;
  anchorPoint: { x: number; y: number; locked: boolean } | null;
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
 * Displays the active comfort-zone viewport rectangle, anchor reticle, dead-band
 * line, and mirrored hand wireframe (ADR-018) in player-facing coordinates.
 */
export function buildHandRadarModel(input: {
  visible: boolean;
  pointer: PointerState | null;
  activeRange: ActiveRange;
  baseBottomInset: number;
  mirrorX: boolean;
  preset: ComfortZoomPreset;
  landmarks?: readonly NormalizedImageVec2[] | null;
  anchor?: { x: number; y: number } | null;
  locked?: boolean;
  recenteredFlash?: boolean;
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
      anchorPoint: null,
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

  const anchorPoint =
    input.anchor && Number.isFinite(input.anchor.x) && Number.isFinite(input.anchor.y)
      ? {
          x: mirrorFrameX(input.anchor.x, input.mirrorX),
          y: input.anchor.y,
          locked: Boolean(input.locked),
        }
      : viewportRect
        ? {
            x: (viewportRect.left + viewportRect.right) * 0.5,
            y: (viewportRect.top + viewportRect.bottom) * 0.5,
            locked: Boolean(input.locked),
          }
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

  if (input.recenteredFlash) {
    return {
      visible: true,
      zoomLabel,
      statusLabel: 'RECENTERED',
      statusTone: 'ok',
      viewportRect,
      anchorPoint,
      deadBandTopY,
      pointerDot,
      wireframePoints,
    };
  }

  if (!input.pointer || input.pointer.trackingState !== 'tracked' || !pointerDot) {
    return {
      visible: true,
      zoomLabel,
      statusLabel: 'SHOW ONE HAND',
      statusTone: 'searching',
      viewportRect,
      anchorPoint,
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
      anchorPoint,
      deadBandTopY,
      pointerDot,
      wireframePoints,
    };
  }

  return {
    visible: true,
    zoomLabel,
    statusLabel: input.locked ? 'SLASH LOCKED' : 'HAND CENTERED',
    statusTone: 'ok',
    viewportRect,
    anchorPoint,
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
 * Mounts the compact Camera Hand Zone Radar + Zoom preset toggle + Quick Recenter
 * in the bottom-right corner during camera play.
 */
export function mountHandRadarHud(
  parent: HTMLElement,
  options: { onCyclePreset: () => void; onRecenter: () => void },
): HandRadarHud {
  const container = document.createElement('div');
  container.id = 'hand-radar-hud';
  container.hidden = true;
  container.setAttribute('aria-label', 'Camera hand zone radar');

  const canvas = document.createElement('canvas');
  canvas.id = 'hand-radar-canvas';
  canvas.width = 148;
  canvas.height = 84;

  const statusNode = document.createElement('span');
  statusNode.id = 'hand-radar-status';
  statusNode.textContent = 'SHOW ONE HAND';

  const actionsRow = document.createElement('div');
  actionsRow.className = 'hand-radar-actions';

  const zoomButton = document.createElement('button');
  zoomButton.id = 'hand-radar-zoom';
  zoomButton.type = 'button';
  zoomButton.textContent = comfortZoomLabel('comfort');
  zoomButton.addEventListener('click', () => {
    options.onCyclePreset();
  });

  const recenterButton = document.createElement('button');
  recenterButton.id = 'hand-radar-recenter';
  recenterButton.type = 'button';
  recenterButton.textContent = 'Recenter [C]';
  recenterButton.title = 'Snap the Comfort-Zone window center to your hand (Shortcut: C)';
  recenterButton.addEventListener('click', () => {
    options.onRecenter();
  });

  actionsRow.append(zoomButton, recenterButton);
  container.append(canvas, statusNode, actionsRow);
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

      // Opaque sensor backdrop (ADR-011 / ADR-018: geometry only, no raw camera video)
      ctx.fillStyle = 'rgba(10, 14, 20, 0.92)';
      ctx.fillRect(0, 0, w, h);

      // Subtle rule-of-thirds sensor grid
      ctx.strokeStyle = 'rgba(120, 180, 220, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 3, 0);
      ctx.lineTo(w / 3, h);
      ctx.moveTo((w * 2) / 3, 0);
      ctx.lineTo((w * 2) / 3, h);
      ctx.moveTo(0, h / 3);
      ctx.lineTo(w, h / 3);
      ctx.moveTo(0, (h * 2) / 3);
      ctx.lineTo(w, (h * 2) / 3);
      ctx.stroke();

      // Bottom dead-band shading + boundary line
      const deadY = Math.round(model.deadBandTopY * h);
      ctx.fillStyle = 'rgba(255, 72, 88, 0.16)';
      ctx.fillRect(0, deadY, w, h - deadY);
      ctx.strokeStyle = 'rgba(255, 108, 120, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, deadY);
      ctx.lineTo(w, deadY);
      ctx.stroke();

      // Active comfort-zone viewport rectangle
      if (model.viewportRect) {
        const rx = model.viewportRect.left * w;
        const ry = model.viewportRect.top * h;
        const rw = (model.viewportRect.right - model.viewportRect.left) * w;
        const rh = (model.viewportRect.bottom - model.viewportRect.top) * h;
        ctx.fillStyle =
          model.statusTone === 'warn'
            ? 'rgba(255, 184, 48, 0.13)'
            : 'rgba(88, 224, 255, 0.12)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle =
          model.statusTone === 'warn' ? '#ffb830' : '#5ce1ff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx, ry, rw, rh);
      }

      // Floating Comfort-Zone anchor crosshair (+)
      if (model.anchorPoint) {
        const ax = model.anchorPoint.x * w;
        const ay = model.anchorPoint.y * h;
        ctx.strokeStyle = model.anchorPoint.locked
          ? 'rgba(255, 226, 120, 0.88)'
          : 'rgba(92, 225, 255, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ax - 4, ay);
        ctx.lineTo(ax + 4, ay);
        ctx.moveTo(ax, ay - 4);
        ctx.lineTo(ax, ay + 4);
        ctx.stroke();
      }

      // 21-point mini hand wireframe + highlighted index finger chain (ADR-018)
      if (model.wireframePoints) {
        ctx.strokeStyle = 'rgba(130, 225, 205, 0.58)';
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

        // Highlighted index chain (wrist 0 -> index MCP 5 -> index tip 8)
        ctx.strokeStyle = 'rgba(255, 226, 120, 0.96)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (const [a, b] of INDEX_CHAIN_EDGES) {
          const pa = model.wireframePoints[a];
          const pb = model.wireframePoints[b];
          if (!pa || !pb) {
            continue;
          }
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
        }
        ctx.stroke();

        // Landmark joint dots
        ctx.fillStyle = 'rgba(200, 245, 230, 0.82)';
        for (const pt of model.wireframePoints) {
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Index fingertip dot
      if (model.pointerDot) {
        const px = model.pointerDot.x * w;
        const py = model.pointerDot.y * h;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = model.pointerDot.clamped ? '#ffb830' : '#5eff9e';
        ctx.fill();
        if (model.pointerDot.clamped) {
          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#ffb830';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }
    },

    setVisible(visible: boolean): void {
      container.hidden = !visible;
    },
  };
}
