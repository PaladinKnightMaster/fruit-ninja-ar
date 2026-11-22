import { describe, expect, it } from 'vitest';
import {
  createTouchPointerProvider,
  packageId,
  touchPixelsToNormalizedGameplay,
} from './index';

const rect = { left: 0, top: 0, width: 100, height: 200 };

function provider(mirrorX = false) {
  return createTouchPointerProvider({
    rect,
    maxContinuousGapMs: 100,
    minSpeed: 0.001,
    mirrorX,
  });
}

describe('@camera-slice/input-touch', () => {
  it('names the package and normalizes client pixels', () => {
    expect(packageId).toBe('@camera-slice/input-touch');
    expect(touchPixelsToNormalizedGameplay(25, 50, rect, false)).toEqual({ x: 0.25, y: 0.25 });
    expect(touchPixelsToNormalizedGameplay(25, 50, rect, true)).toEqual({ x: 0.75, y: 0.25 });
  });

  it('starts a touch with continuous=false, activates slash on fast touchmove, and drops tracking on touchend', async () => {
    const touch = provider();
    const states: string[] = [];
    touch.onStateChange?.((state) => {
      states.push(state);
    });
    await touch.start();

    const down = touch.pushTouchSample({
      phase: 'start',
      identifier: 1,
      clientX: 10,
      clientY: 100,
      timeStampMs: 0,
    });
    expect(down).toMatchObject({
      position: { x: 0.1, y: 0.5 },
      continuous: false,
      slashActive: false,
      trackingState: 'tracked',
    });

    const move = touch.pushTouchSample({
      phase: 'move',
      identifier: 1,
      clientX: 90,
      clientY: 100,
      timeStampMs: 20,
    });
    expect(move).toMatchObject({
      previousPosition: { x: 0.1, y: 0.5 },
      position: { x: 0.9, y: 0.5 },
      speed: 0.04,
      continuous: true,
      slashActive: true,
      trackingState: 'tracked',
    });

    const up = touch.pushTouchSample({
      phase: 'end',
      identifier: 1,
      clientX: 90,
      clientY: 100,
      timeStampMs: 30,
    });
    expect(up).toMatchObject({
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
      confidence: 0,
    });
    expect(states).toEqual(['tracked', 'lost']);
  });

  it('never connects two separate taps into a continuous slash and ignores secondary fingers', async () => {
    const touch = provider();
    await touch.start();

    touch.pushTouchSample({
      phase: 'start',
      identifier: 1,
      clientX: 10,
      clientY: 100,
      timeStampMs: 0,
    });
    // Secondary finger while touch 1 is active is ignored.
    expect(
      touch.pushTouchSample({
        phase: 'start',
        identifier: 2,
        clientX: 80,
        clientY: 100,
        timeStampMs: 5,
      }),
    ).toBeNull();

    touch.pushTouchSample({
      phase: 'end',
      identifier: 1,
      clientX: 10,
      clientY: 100,
      timeStampMs: 10,
    });

    // New tap at a distant location starts with continuous: false.
    const secondTap = touch.pushTouchSample({
      phase: 'start',
      identifier: 3,
      clientX: 90,
      clientY: 100,
      timeStampMs: 20,
    });
    expect(secondTap).toMatchObject({
      position: { x: 0.9, y: 0.5 },
      continuous: false,
      slashActive: false,
      trackingState: 'tracked',
    });
  });
});
