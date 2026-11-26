import { describe, expect, it } from 'vitest';
import type { PointerState } from '@camera-slice/contracts';
import {
  buildHandRadarModel,
  comfortZoomLabel,
  nextComfortZoomPreset,
} from './hand-radar';

function samplePointer(x: number, y: number, tracked = true): PointerState {
  return {
    sourceTimestampMs: 100,
    processedTimestampMs: 102,
    position: { x, y },
    previousPosition: { x, y },
    velocity: { x: 0, y: 0 },
    speed: 0,
    confidence: tracked ? 0.9 : 0,
    tipVisibility: null,
    handScaleM: null,
    trackingState: tracked ? 'tracked' : 'lost',
    continuous: tracked,
    slashActive: false,
  };
}

describe('hand-radar', () => {
  it('cycles presets and labels comfort zoom levels', () => {
    expect(comfortZoomLabel('comfort')).toBe('Zoom: 1.35× Comfort');
    expect(comfortZoomLabel('wrist')).toBe('Zoom: 1.65× Wrist');
    expect(comfortZoomLabel('full')).toBe('Zoom: 1.0× Full');

    expect(nextComfortZoomPreset('comfort')).toBe('wrist');
    expect(nextComfortZoomPreset('wrist')).toBe('full');
    expect(nextComfortZoomPreset('full')).toBe('comfort');
  });

  it('builds a player-facing radar model for centered, slash-locked, recentered, clamped, and lost states', () => {
    const activeRange = {
      top: 0.1,
      right: 0.15,
      bottom: 0.3,
      left: 0.15,
    };

    const centered = buildHandRadarModel({
      visible: true,
      pointer: samplePointer(0.5, 0.5, true),
      activeRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
      anchor: { x: 0.4, y: 0.45 },
      locked: false,
    });
    expect(centered.statusTone).toBe('ok');
    expect(centered.statusLabel).toBe('HAND CENTERED');
    expect(centered.pointerDot?.clamped).toBe(false);
    expect(centered.pointerDot?.x).toBeCloseTo(0.5, 4);
    expect(centered.anchorPoint).toEqual({ x: 0.6, y: 0.45, locked: false });

    const slashLocked = buildHandRadarModel({
      visible: true,
      pointer: samplePointer(0.5, 0.5, true),
      activeRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
      anchor: { x: 0.4, y: 0.45 },
      locked: true,
    });
    expect(slashLocked.statusTone).toBe('ok');
    expect(slashLocked.statusLabel).toBe('SLASH LOCKED');
    expect(slashLocked.anchorPoint?.locked).toBe(true);

    const recentered = buildHandRadarModel({
      visible: true,
      pointer: samplePointer(0.5, 0.5, true),
      activeRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
      recenteredFlash: true,
    });
    expect(recentered.statusTone).toBe('ok');
    expect(recentered.statusLabel).toBe('RECENTERED');

    const clamped = buildHandRadarModel({
      visible: true,
      pointer: samplePointer(0, 0.5, true),
      activeRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
    });
    expect(clamped.statusTone).toBe('warn');
    expect(clamped.statusLabel).toBe('MOVE HAND INWARD');
    expect(clamped.pointerDot?.clamped).toBe(true);

    const lost = buildHandRadarModel({
      visible: true,
      pointer: samplePointer(0.5, 0.5, false),
      activeRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
    });
    expect(lost.statusTone).toBe('searching');
    expect(lost.statusLabel).toBe('SHOW ONE HAND');
    expect(lost.pointerDot).toBeNull();
  });
});
