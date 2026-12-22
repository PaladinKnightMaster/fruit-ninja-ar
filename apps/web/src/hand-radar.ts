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
  mirrorX: boolean;
  viewportRect: FrameRect | null;
  anchorPoint: { x: number; y: number; locked: boolean } | null;
  deadBandTopY: number;
  pointerDot: { x: number; y: number; clamped: boolean } | null;
  wireframePoints: readonly { x: number; y: number }[] | null;
  secondaryPointerDot?: { x: number; y: number; clamped: boolean } | null;
  secondaryWireframePoints?: readonly { x: number; y: number }[] | null;
}

export function comfortZoomLabel(preset: ComfortZoomPreset, zoomScale?: number): string {
  if (preset === 'auto') {
    const scaleText =
      zoomScale !== undefined && Number.isFinite(zoomScale)
        ? `${zoomScale.toFixed(2)}×`
        : '1.40×';
    return `Zoom: Auto (${scaleText})`;
  }
  if (preset === 'wrist') {
    return 'Zoom: 1.65× Wrist';
  }
  if (preset === 'full') {
    return 'Zoom: 1.0× Full';
  }
  return 'Zoom: 1.35× Comfort';
}

export function nextComfortZoomPreset(current: ComfortZoomPreset): ComfortZoomPreset {
  if (current === 'auto') {
    return 'comfort';
  }
  if (current === 'comfort') {
    return 'wrist';
  }
  if (current === 'wrist') {
    return 'full';
  }
  return 'auto';
}

function mirrorFrameX(x: number, mirrorX: boolean): number {
  return mirrorX ? 1 - x : x;
}

/**
 * Pure, DOM-free radar model builder for the camera Hand Zone Radar HUD.
 * Displays the active comfort-zone viewport rectangle, anchor reticle, dead-band
 * line, and mirrored hand wireframe (ADR-018 / ADR-019) in player-facing coordinates.
 */
export function buildHandRadarModel(input: {
  visible: boolean;
  pointer: PointerState | null;
  activeRange: ActiveRange;
  baseBottomInset: number;
  mirrorX: boolean;
  preset: ComfortZoomPreset;
  zoomScale?: number;
  landmarks?: readonly NormalizedImageVec2[] | null;
  secondaryPointer?: PointerState | null;
  secondaryLandmarks?: readonly NormalizedImageVec2[] | null;
  anchor?: { x: number; y: number } | null;
  locked?: boolean;
  recenteredFlash?: boolean;
}): HandRadarModel {
  const deadBandTopY = Number.isFinite(input.baseBottomInset)
    ? Math.max(0, Math.min(1, 1 - input.baseBottomInset))
    : 0.74;
  const zoomLabel = comfortZoomLabel(input.preset, input.zoomScale);

  if (!input.visible) {
    return {
      visible: false,
      zoomLabel,
      statusLabel: 'SHOW ONE HAND',
      statusTone: 'searching',
      mirrorX: input.mirrorX,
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

  const secondaryMark =
    input.secondaryPointer && input.secondaryPointer.trackingState === 'tracked'
      ? invertActiveRange(input.secondaryPointer.position, input.activeRange, input.mirrorX)
      : null;

  const secondaryPointerDot = secondaryMark
    ? {
        x: mirrorFrameX(secondaryMark.x, input.mirrorX),
        y: secondaryMark.y,
        clamped: secondaryMark.clamped,
      }
    : null;

  let secondaryWireframePoints: readonly { x: number; y: number }[] | null = null;
  if (
    input.secondaryLandmarks &&
    input.secondaryLandmarks.length === HAND_LANDMARK_COUNT &&
    input.secondaryLandmarks.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y))
  ) {
    secondaryWireframePoints = input.secondaryLandmarks.map((pt) => ({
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
      mirrorX: input.mirrorX,
      viewportRect,
      anchorPoint,
      deadBandTopY,
      pointerDot,
      wireframePoints,
      secondaryPointerDot,
      secondaryWireframePoints,
    };
  }

  if (!input.pointer || input.pointer.trackingState !== 'tracked' || !pointerDot) {
    return {
      visible: true,
      zoomLabel,
      statusLabel: 'SHOW ONE HAND',
      statusTone: 'searching',
      mirrorX: input.mirrorX,
      viewportRect,
      anchorPoint,
      deadBandTopY,
      pointerDot: null,
      wireframePoints,
      secondaryPointerDot,
      secondaryWireframePoints,
    };
  }

  if (pointerDot.clamped) {
    const nearBottom = viewportRect ? pointerDot.y >= viewportRect.bottom - 0.015 : pointerDot.y >= 0.72;
    return {
      visible: true,
      zoomLabel,
      statusLabel: nearBottom ? 'RAISE HAND SLIGHTLY' : 'MOVE HAND INWARD',
      statusTone: 'warn',
      mirrorX: input.mirrorX,
      viewportRect,
      anchorPoint,
      deadBandTopY,
      pointerDot,
      wireframePoints,
      secondaryPointerDot,
      secondaryWireframePoints,
    };
  }

  const autoStatus =
    secondaryPointerDot !== null
      ? 'DUAL BLADE · 2 HANDS'
      : input.preset === 'auto' && input.zoomScale !== undefined && Number.isFinite(input.zoomScale)
        ? input.zoomScale <= 1.06
          ? 'CLOSE · WIDE VIEW'
          : input.zoomScale >= 1.62
            ? 'FAR · AUTO ZOOMED'
            : 'AUTO ZOOM · GOOD'
        : 'HAND CENTERED';

  return {
    visible: true,
    zoomLabel,
    statusLabel: input.locked ? 'SLASH LOCKED' : autoStatus,
    statusTone: 'ok',
    mirrorX: input.mirrorX,
    viewportRect,
    anchorPoint,
    deadBandTopY,
    pointerDot,
    wireframePoints,
    secondaryPointerDot,
    secondaryWireframePoints,
  };
}

export interface HandRadarHud {
  paint(model: HandRadarModel, videoSource?: HTMLVideoElement | null): void;
  setVisible(visible: boolean): void;
  pipEnabled(): boolean;
}

/**
 * Mounts the compact Camera Hand Zone Radar + Distance Auto-Zoom toggle +
 * Quick Recenter + Opt-In Mirrored `Cam PiP` framing toggle (ADR-019) in the
 * bottom-right corner during camera play.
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
  canvas.width = 164;
  canvas.height = 92;

  const statusNode = document.createElement('span');
  statusNode.id = 'hand-radar-status';
  statusNode.textContent = 'SHOW ONE HAND';

  const actionsRow = document.createElement('div');
  actionsRow.className = 'hand-radar-actions';

  const zoomButton = document.createElement('button');
  zoomButton.id = 'hand-radar-zoom';
  zoomButton.type = 'button';
  zoomButton.textContent = comfortZoomLabel('auto');
  zoomButton.title = 'Cycle camera viewport zoom (Auto distance / 1.35× / 1.65× / 1.0×)';
  zoomButton.addEventListener('click', () => {
    options.onCyclePreset();
  });

  const secondaryRow = document.createElement('div');
  secondaryRow.className = 'hand-radar-secondary-row';

  const recenterButton = document.createElement('button');
  recenterButton.id = 'hand-radar-recenter';
  recenterButton.type = 'button';
  recenterButton.textContent = 'Recenter [C]';
  recenterButton.title = 'Snap the Comfort-Zone window center to your hand (Shortcut: C)';
  recenterButton.addEventListener('click', () => {
    options.onRecenter();
  });

  let livePipEnabled = false;
  const pipButton = document.createElement('button');
  pipButton.id = 'hand-radar-pip';
  pipButton.type = 'button';
  pipButton.setAttribute('aria-pressed', 'false');
  pipButton.textContent = 'Cam PiP';
  pipButton.title = 'Toggle mirrored live camera framing preview inside this mini radar (Off by default)';
  pipButton.addEventListener('click', () => {
    livePipEnabled = !livePipEnabled;
    pipButton.setAttribute('aria-pressed', livePipEnabled ? 'true' : 'false');
    pipButton.textContent = livePipEnabled ? 'PiP: ON' : 'Cam PiP';
  });

  secondaryRow.append(recenterButton, pipButton);
  actionsRow.append(zoomButton, secondaryRow);
  container.append(canvas, statusNode, actionsRow);
  parent.append(container);

  let lastStatus = '';
  let lastTone = '';
  let lastZoom = '';

  return {
    pipEnabled(): boolean {
      return livePipEnabled;
    },

    paint(model: HandRadarModel, videoSource?: HTMLVideoElement | null): void {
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

      const canPaintPip =
        livePipEnabled &&
        videoSource !== null &&
        videoSource !== undefined &&
        videoSource.readyState >= 2 &&
        videoSource.videoWidth > 0 &&
        videoSource.videoHeight > 0;

      if (canPaintPip) {
        // ADR-019 opt-in player framing PiP: mirrored to match player movement,
        // confined strictly to this 164x92 HUD canvas, never in #game or sessions.
        ctx.save();
        if (model.mirrorX) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(videoSource, 0, 0, w, h);
        ctx.restore();
        ctx.fillStyle = 'rgba(8, 12, 18, 0.30)';
        ctx.fillRect(0, 0, w, h);
      } else {
        // Default opaque wireframe-only sensor backdrop (ADR-018 / ADR-019)
        ctx.fillStyle = 'rgba(10, 14, 20, 0.92)';
        ctx.fillRect(0, 0, w, h);
      }

      // Subtle rule-of-thirds sensor grid
      ctx.strokeStyle = 'rgba(120, 180, 220, 0.12)';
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
      ctx.fillStyle = canPaintPip ? 'rgba(255, 58, 76, 0.26)' : 'rgba(255, 72, 88, 0.16)';
      ctx.fillRect(0, deadY, w, h - deadY);
      ctx.strokeStyle = 'rgba(255, 108, 120, 0.55)';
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
            ? 'rgba(255, 184, 48, 0.15)'
            : 'rgba(88, 224, 255, 0.13)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle =
          model.statusTone === 'warn' ? '#ffb830' : '#5ce1ff';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rx, ry, rw, rh);
      }

      // Floating Comfort-Zone anchor crosshair (+)
      if (model.anchorPoint) {
        const ax = model.anchorPoint.x * w;
        const ay = model.anchorPoint.y * h;
        ctx.strokeStyle = model.anchorPoint.locked
          ? 'rgba(255, 226, 120, 0.92)'
          : 'rgba(92, 225, 255, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(ax - 4, ay);
        ctx.lineTo(ax + 4, ay);
        ctx.moveTo(ax, ay - 4);
        ctx.lineTo(ax, ay + 4);
        ctx.stroke();
      }

      // 21-point mini hand wireframe + highlighted index finger chain (ADR-018 / ADR-020)
      for (const wf of [model.wireframePoints, model.secondaryWireframePoints]) {
        if (!wf) {
          continue;
        }
        ctx.strokeStyle = canPaintPip ? 'rgba(150, 255, 228, 0.75)' : 'rgba(130, 225, 205, 0.58)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        for (const [a, b] of HAND_EDGES) {
          const pa = wf[a];
          const pb = wf[b];
          if (!pa || !pb) {
            continue;
          }
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
        }
        ctx.stroke();

        // Highlighted index chain (wrist 0 -> index MCP 5 -> index tip 8)
        ctx.strokeStyle = 'rgba(255, 226, 120, 0.98)';
        ctx.lineWidth = 1.85;
        ctx.beginPath();
        for (const [a, b] of INDEX_CHAIN_EDGES) {
          const pa = wf[a];
          const pb = wf[b];
          if (!pa || !pb) {
            continue;
          }
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
        }
        ctx.stroke();

        // Landmark joint dots
        ctx.fillStyle = 'rgba(200, 245, 230, 0.85)';
        for (const pt of wf) {
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Index fingertip dots (primary + optional Dual-Blade secondary)
      for (const dot of [model.pointerDot, model.secondaryPointerDot]) {
        if (!dot) {
          continue;
        }
        const px = dot.x * w;
        const py = dot.y * h;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = dot.clamped ? '#ffb830' : '#5eff9e';
        ctx.fill();
        if (dot.clamped) {
          ctx.beginPath();
          ctx.arc(px, py, 6.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#ffb830';
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
      }
    },

    setVisible(visible: boolean): void {
      if (!visible && livePipEnabled) {
        // Clear any video pixels when hidden so no stale frame lingers in memory.
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      container.hidden = !visible;
    },
  };
}
