import type { TrackingConfig, VisionObservation } from '@camera-slice/contracts';
import { describe, expect, it } from 'vitest';
import { createVisionPointerProcessor } from './vision-pointer';

/**
 * Identity active range, so the whole image frame maps onto the play area and
 * these fixtures' expected positions stay readable. The mapping arithmetic
 * itself is owned by `mirror.test.ts`; this file covers what the processor
 * does with the result, plus that it actually passes the insets through.
 */
const tracking: TrackingConfig = {
  minConfidence: 0.5,
  enterConfidence: 0.85,
  remainConfidence: 0.7,
  temporaryLossMs: 150,
  maxContinuousGapMs: 100,
  mirrorX: false,
  activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
};

function tip(sourceTimestampMs: number, x: number, y: number): VisionObservation {
  return {
    sourceTimestampMs,
    handPresent: true,
    confidence: 1,
    indexTip: { x, y },
  };
}

function absent(sourceTimestampMs: number): VisionObservation {
  return {
    sourceTimestampMs,
    handPresent: false,
    confidence: 0,
  };
}

describe('vision pointer processor', () => {
  it('computes velocity from elapsed frame timestamps', () => {
    const processor = createVisionPointerProcessor({
      tracking,
      minSpeed: 0.001,
      filter: { alpha: 1 },
    });

    processor.push(tip(0, 0, 0.5), 0);
    const next = processor.push(tip(50, 1, 0.5), 50);

    expect(next).toMatchObject({
      sourceTimestampMs: 50,
      previousPosition: { x: 0, y: 0.5 },
      position: { x: 1, y: 0.5 },
      velocity: { x: 0.02, y: 0 },
      speed: 0.02,
      continuous: true,
      slashActive: true,
      trackingState: 'tracked',
    });
  });

  it('mirrors the image tip before filtering', () => {
    const processor = createVisionPointerProcessor({
      tracking: { ...tracking, mirrorX: true },
      minSpeed: 0.001,
      filter: { alpha: 1 },
    });

    expect(processor.push(tip(0, 0.25, 0.5), 0)?.position).toEqual({ x: 0.75, y: 0.5 });
  });

  it('applies the configured active range and holds position past its bottom edge', () => {
    // The processor is where config becomes geometry, so the wire itself is
    // worth a test: a processor built with a real inset must move the same
    // landmark, and a hand past that edge must stay tracked at the bottom of
    // the play area rather than reading as a hand that left the frame.
    const processor = createVisionPointerProcessor({
      tracking: { ...tracking, activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 } },
      minSpeed: 0.001,
      filter: { alpha: 1 },
    });

    const mapped = processor.push(tip(0, 0.5, 0.45), 0);
    expect(mapped?.position).toEqual({ x: 0.5, y: 0.5 });

    const overshot = processor.push(tip(16, 0.5, 1.4), 16);
    expect(overshot).toMatchObject({
      trackingState: 'tracked',
      position: { x: 0.5, y: 1 },
    });
  });

  it('clears slash on the way out and does not connect the way back in', () => {
    const processor = createVisionPointerProcessor({
      tracking,
      minSpeed: 0.001,
      filter: { alpha: 0.5 },
    });

    processor.push(tip(0, 0.1, 0.5), 0);
    const inside = processor.push(tip(20, 0.2, 0.5), 20);
    const left = processor.push(absent(40), 40);
    const returned = processor.push(tip(80, 0.9, 0.5), 80);

    expect(inside?.slashActive).toBe(true);
    expect(left).toMatchObject({
      trackingState: 'temporarily-lost',
      continuous: false,
      slashActive: false,
      velocity: { x: 0, y: 0 },
    });
    expect(left?.previousPosition).toEqual(left?.position);
    expect(returned).toMatchObject({
      trackingState: 'tracked',
      continuous: false,
      slashActive: false,
      position: { x: 0.9, y: 0.5 },
      previousPosition: { x: 0.9, y: 0.5 },
      velocity: { x: 0, y: 0 },
    });
  });

  it('drops slash immediately when the camera fails', () => {
    const processor = createVisionPointerProcessor({
      tracking,
      minSpeed: 0.001,
      filter: { alpha: 1 },
    });
    processor.push(tip(0, 0.2, 0.5), 0);
    processor.push(tip(16, 0.8, 0.5), 16);

    expect(processor.fail(32, 32)).toMatchObject({
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
    });
  });

  it('records input age and tracking transitions from the existing timestamps', () => {
    const processor = createVisionPointerProcessor({
      tracking,
      minSpeed: 0.001,
      filter: { alpha: 1 },
    });

    processor.push(tip(100, 0.2, 0.5), 112);
    processor.push(tip(120, 0.4, 0.5), 140);
    processor.push(absent(140), 155);
    processor.push(absent(300), 310);

    expect(processor.inputQuality()).toEqual({
      inputAgeMedianMs: 13.5,
      inputAgeP95Ms: 20,
      sampleCount: 4,
      trackingTransitions: 3,
    });
  });
});
