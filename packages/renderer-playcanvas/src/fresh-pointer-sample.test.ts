import type { PointerState } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { createFreshPointerGate } from './fresh-pointer-sample';

function pointer(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 10,
    processedTimestampMs: 12,
    position: { x: 0.2, y: 0.4 },
    previousPosition: { x: 0.1, y: 0.4 },
    velocity: { x: 0.01, y: 0 },
    speed: 0.01,
    confidence: 1,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

describe('createFreshPointerGate', () => {
  it('returns the first sample and drops an unchanged reread', () => {
    const gate = createFreshPointerGate();
    const sample = pointer();
    expect(gate.push(sample)).toBe(sample);
    expect(gate.push(pointer())).toBeNull();
  });

  it('forwards a later sample', () => {
    const gate = createFreshPointerGate();
    gate.push(pointer());
    const next = pointer({ sourceTimestampMs: 26, position: { x: 0.4, y: 0.4 } });
    expect(gate.push(next)).toBe(next);
  });

  it('forwards a lost discontinuous sample once', () => {
    const gate = createFreshPointerGate();
    gate.push(pointer());
    const lost = pointer({
      sourceTimestampMs: 40,
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
      speed: 0,
      velocity: { x: 0, y: 0 },
    });
    expect(gate.push(lost)).toBe(lost);
    expect(gate.push(pointer({
      sourceTimestampMs: 40,
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
      speed: 0,
      velocity: { x: 0, y: 0 },
    }))).toBeNull();
  });

  it('clears the previous sample when the provider has nothing', () => {
    const gate = createFreshPointerGate();
    const sample = pointer();
    gate.push(sample);
    expect(gate.push(null)).toBeNull();
    expect(gate.push(pointer())).toBeTruthy();
  });
});
