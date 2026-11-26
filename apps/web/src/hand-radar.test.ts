import type { PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildHandRadarModel,
  comfortZoomLabel,
  nextComfortZoomPreset,
} from './hand-radar';

const sampleRange = { top: 0.1, right: 0.2, bottom: 0.3, left: 0.1 };

function pointerAt(x: number, y: number, trackingState: PointerState['trackingState'] = 'tracked'): PointerState {
  return {
    sourceTimestampMs: 100,
    processedTimestampMs: 100,
    position: { x, y },
    previousPosition: { x, y },
    velocity: { x: 0, y: 0 },
    speed: 0,
    confidence: 0.95,
    trackingState,
    tipVisibility: 0.9,
    handScaleM: 0.08,
    continuous: true,
    slashActive: false,
  };
}

describe('hand radar model', () => {
  it('cycles comfort zoom presets and formats their labels', () => {
    expect(nextComfortZoomPreset('comfort')).toBe('wrist');
    expect(nextComfortZoomPreset('wrist')).toBe('full');
    expect(nextComfortZoomPreset('full')).toBe('comfort');
    expect(comfortZoomLabel('comfort')).toBe('Zoom: 1.35× Comfort');
    expect(comfortZoomLabel('wrist')).toBe('Zoom: 1.65× Wrist');
    expect(comfortZoomLabel('full')).toBe('Zoom: 1.0× Full');
  });

  it('reports HAND CENTERED inside the active range, MOVE HAND INWARD when clamped, and SHOW ONE HAND when lost', () => {
    const centered = buildHandRadarModel({
      visible: true,
      pointer: pointerAt(0.5, 0.5, 'tracked'),
      activeRange: sampleRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
    });
    expect(centered.statusTone).toBe('ok');
    expect(centered.statusLabel).toBe('HAND CENTERED');
    expect(centered.pointerDot?.clamped).toBe(false);

    const clamped = buildHandRadarModel({
      visible: true,
      pointer: pointerAt(1, 0.5, 'tracked'),
      activeRange: sampleRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
    });
    expect(clamped.statusTone).toBe('warn');
    expect(clamped.statusLabel).toBe('MOVE HAND INWARD');
    expect(clamped.pointerDot?.clamped).toBe(true);

    const lost = buildHandRadarModel({
      visible: true,
      pointer: pointerAt(0.5, 0.5, 'lost'),
      activeRange: sampleRange,
      baseBottomInset: 0.26,
      mirrorX: true,
      preset: 'comfort',
    });
    expect(lost.statusTone).toBe('searching');
    expect(lost.statusLabel).toBe('SHOW ONE HAND');
    expect(lost.pointerDot).toBeNull();
  });
});
