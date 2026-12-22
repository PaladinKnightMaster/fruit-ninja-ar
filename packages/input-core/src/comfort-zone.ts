import type { NormalizedImageVec2 } from '@camera-slice/contracts';
import type { ActiveRange } from './mirror';

export type ComfortZoomPreset = 'auto' | 'full' | 'comfort' | 'wrist';

export const comfortZoomScales: Readonly<Record<ComfortZoomPreset, number>> = {
  auto: 1.4,
  full: 1,
  comfort: 1.35,
  wrist: 1.65,
};

/**
 * Image-space step per frame above which the comfort-zone anchor and auto-zoom
 * scale lock in place so a fast slash never shifts coordinate mapping mid-swipe.
 */
export const defaultSlashLockStep = 0.018;

/**
 * Slow exponential smoothing factor for the resting hand center anchor.
 */
export const defaultAnchorAlpha = 0.045;

/**
 * Slow exponential smoothing factor for distance-based auto-zoom (`apparentSpan`).
 */
export const defaultAutoZoomAlpha = 0.035;

/**
 * Reference apparent wrist-to-middle-MCP image span (`~0.165` when seated ~55 cm
 * from a 720p webcam). Larger spans zoom out toward `1.0x`; smaller spans zoom
 * in up to `maxAutoZoomScale` (`1.85x`) per ADR-019.
 */
export const referenceApparentSpan = 0.22;
export const minAutoZoomScale = 1.0;
export const maxAutoZoomScale = 1.85;

/**
 * Computes the target zoom scale (`1.0 .. 1.85`) from 2D image-space `apparentSpan`.
 * - Close hand (`apparentSpan >= 0.22`): `1.0x` (full wide viewport, zero edge-clamping)
 * - Medium desk distance (`apparentSpan = 0.14`): `~1.48x`
 * - Standing / leaning back (`apparentSpan <= 0.07`): `1.85x`
 */
export function targetZoomForApparentSpan(apparentSpan: number | null | undefined): number {
  if (apparentSpan === null || apparentSpan === undefined || !Number.isFinite(apparentSpan) || !(apparentSpan > 0)) {
    return comfortZoomScales.auto;
  }
  const clampedSpan = clamp(apparentSpan, 0.055, 0.28);
  const rawZoom = Math.pow(referenceApparentSpan / clampedSpan, 0.8);
  return clamp(rawZoom, minAutoZoomScale, maxAutoZoomScale);
}

export interface ComfortZoneOptions {
  baseRange: ActiveRange;
  preset?: ComfortZoomPreset;
  anchorAlpha?: number;
  autoZoomAlpha?: number;
  slashLockStep?: number;
}

export interface ComfortZoneTracker {
  update(
    indexTip: NormalizedImageVec2 | null,
    handPresent: boolean,
    apparentSpan?: number | null,
  ): ActiveRange;
  currentRange(): ActiveRange;
  anchor(): { x: number; y: number };
  locked(): boolean;
  preset(): ComfortZoomPreset;
  zoomScale(): number;
  setPreset(preset: ComfortZoomPreset): ActiveRange;
  recenter(targetTip?: NormalizedImageVec2 | null): ActiveRange;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function sanitizeBaseRange(range: ActiveRange): {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
} {
  const left = clamp(range.left, 0, 0.45);
  const right = clamp(range.right, 0, 0.45);
  const top = clamp(range.top, 0, 0.45);
  const bottom = clamp(range.bottom, 0, 0.45);
  const width = Math.max(0.1, 1 - left - right);
  const height = Math.max(0.1, 1 - top - bottom);
  return {
    left,
    right,
    top,
    bottom,
    width,
    height,
    centerX: left + width * 0.5,
    centerY: top + height * 0.5,
  };
}

/**
 * Computes a zoomed `ActiveRange` centered at `(anchorX, anchorY)` while
 * clamping strictly within `baseRange` so the zoomed window never enters the
 * bottom dead-band or leaves the safe camera area.
 */
export function computeZoomedActiveRange(
  baseRange: ActiveRange,
  zoomScale: number,
  anchor: { x: number; y: number },
): ActiveRange {
  const base = sanitizeBaseRange(baseRange);
  const safeZoom = Number.isFinite(zoomScale) && zoomScale > 1.005 ? Math.min(2.2, zoomScale) : 1;
  if (safeZoom <= 1.005) {
    return {
      top: base.top,
      right: base.right,
      bottom: base.bottom,
      left: base.left,
    };
  }

  const zoomedWidth = Math.max(0.2, base.width / safeZoom);
  const zoomedHeight = Math.max(0.2, base.height / safeZoom);

  const minCenterX = base.left + zoomedWidth * 0.5;
  const maxCenterX = 1 - base.right - zoomedWidth * 0.5;
  const minCenterY = base.top + zoomedHeight * 0.5;
  const maxCenterY = 1 - base.bottom - zoomedHeight * 0.5;

  const cx = clamp(anchor.x, minCenterX, maxCenterX);
  const cy = clamp(anchor.y, minCenterY, maxCenterY);

  const left = clamp(cx - zoomedWidth * 0.5, base.left, 1 - base.right - zoomedWidth);
  const right = clamp(1 - (left + zoomedWidth), base.right, 1 - base.left - zoomedWidth);
  const top = clamp(cy - zoomedHeight * 0.5, base.top, 1 - base.bottom - zoomedHeight);
  const bottom = clamp(1 - (top + zoomedHeight), base.bottom, 1 - base.top - zoomedHeight);

  return { top, right, bottom, left };
}

/**
 * Tracks the player's resting hand zone and computes a zoomed, auto-centered
 * `ActiveRange` that adapts to camera distance (`apparentSpan` in `'auto'` mode)
 * and locks during fast slashes.
 */
export function createComfortZoneTracker(options: ComfortZoneOptions): ComfortZoneTracker {
  const base = sanitizeBaseRange(options.baseRange);
  const anchorAlpha = clamp(options.anchorAlpha ?? defaultAnchorAlpha, 0.005, 0.25);
  const autoZoomAlpha = clamp(options.autoZoomAlpha ?? defaultAutoZoomAlpha, 0.005, 0.25);
  const slashLockStep = Math.max(0.004, options.slashLockStep ?? defaultSlashLockStep);

  let currentPreset: ComfortZoomPreset = options.preset ?? 'full';
  let smoothedAutoZoom = comfortZoomScales.auto;
  let hasInitialSpan = false;
  let anchorX = base.centerX;
  let anchorY = base.centerY;
  let lastTip: { x: number; y: number } | null = null;
  let isLocked = false;

  function effectiveZoom(): number {
    return currentPreset === 'auto' ? smoothedAutoZoom : comfortZoomScales[currentPreset];
  }

  let activeRange = computeZoomedActiveRange(options.baseRange, effectiveZoom(), {
    x: anchorX,
    y: anchorY,
  });

  function rebuildRange(): ActiveRange {
    activeRange = computeZoomedActiveRange(options.baseRange, effectiveZoom(), {
      x: anchorX,
      y: anchorY,
    });
    return { ...activeRange };
  }

  return {
    update(
      indexTip: NormalizedImageVec2 | null,
      handPresent: boolean,
      apparentSpan?: number | null,
    ): ActiveRange {
      if (
        !handPresent ||
        !indexTip ||
        !Number.isFinite(indexTip.x) ||
        !Number.isFinite(indexTip.y)
      ) {
        lastTip = null;
        isLocked = false;
        return { ...activeRange };
      }

      if (currentPreset === 'full') {
        lastTip = { x: indexTip.x, y: indexTip.y };
        isLocked = false;
        return { ...activeRange };
      }

      if (lastTip) {
        const step = Math.hypot(indexTip.x - lastTip.x, indexTip.y - lastTip.y);
        isLocked = step >= slashLockStep;
      } else {
        isLocked = false;
      }
      lastTip = { x: indexTip.x, y: indexTip.y };

      if (!isLocked) {
        if (
          currentPreset === 'auto' &&
          apparentSpan !== null &&
          apparentSpan !== undefined &&
          Number.isFinite(apparentSpan) &&
          apparentSpan > 0
        ) {
          const targetZoom = targetZoomForApparentSpan(apparentSpan);
          if (!hasInitialSpan) {
            hasInitialSpan = true;
            smoothedAutoZoom = targetZoom;
          } else {
            smoothedAutoZoom += (targetZoom - smoothedAutoZoom) * autoZoomAlpha;
          }
        }
        // Subtle downward bias (+0.025) when zoomed in so resting hands naturally held
        // in the lower half of the comfortable camera zone map near gameplay Y = 0.52
        // instead of clamping against `pointerY = 1.0`.
        const restingBiasY = effectiveZoom() > 1.12 ? 0.024 : 0;
        const targetY = clamp(indexTip.y + restingBiasY, base.top + 0.08, 1 - base.bottom - 0.08);
        anchorX += (indexTip.x - anchorX) * anchorAlpha;
        anchorY += (targetY - anchorY) * anchorAlpha;
        return rebuildRange();
      }

      return { ...activeRange };
    },

    currentRange(): ActiveRange {
      return { ...activeRange };
    },

    anchor(): { x: number; y: number } {
      return { x: anchorX, y: anchorY };
    },

    locked(): boolean {
      return isLocked;
    },

    preset(): ComfortZoomPreset {
      return currentPreset;
    },

    zoomScale(): number {
      return effectiveZoom();
    },

    setPreset(preset: ComfortZoomPreset): ActiveRange {
      currentPreset = preset;
      return rebuildRange();
    },

    recenter(targetTip?: NormalizedImageVec2 | null): ActiveRange {
      if (targetTip && Number.isFinite(targetTip.x) && Number.isFinite(targetTip.y)) {
        anchorX = targetTip.x;
        anchorY = targetTip.y;
      } else if (lastTip) {
        anchorX = lastTip.x;
        anchorY = lastTip.y;
      } else {
        anchorX = base.centerX;
        anchorY = base.centerY;
      }
      isLocked = false;
      return rebuildRange();
    },
  };
}
