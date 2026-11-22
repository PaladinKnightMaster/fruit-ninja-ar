import { describe, expect, it } from 'vitest';
import { packageId } from './index';
import { createMousePointerProvider } from './mouse-provider';
import type { MousePointerEvent, MousePointerEventType, MousePointerTarget } from './mouse-provider';
import { clientPixelsToNormalizedGameplay } from './normalize';

const rect = { left: 0, top: 0, width: 100, height: 200 };

function provider(mirrorX = false) {
  return createMousePointerProvider({
    rect,
    maxContinuousGapMs: 100,
    minSpeed: 0.001,
    mirrorX,
  });
}

function fakeTarget(): MousePointerTarget & {
  dispatch(type: MousePointerEventType, event: MousePointerEvent): void;
  listenerCount(type: MousePointerEventType): number;
} {
  const listeners = new Map<MousePointerEventType, Set<(event: MousePointerEvent) => void>>();
  return {
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 100 }),
    addEventListener(type, listener) {
      const group = listeners.get(type) ?? new Set();
      group.add(listener);
      listeners.set(type, group);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type, event) {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

describe('@camera-slice/input-mouse', () => {
  it('names the package', () => {
    expect(packageId).toBe('@camera-slice/input-mouse');
  });

  it('maps client pixels into normalized gameplay coordinates', () => {
    expect(clientPixelsToNormalizedGameplay(25, 50, rect, false)).toEqual({ x: 0.25, y: 0.25 });
    expect(clientPixelsToNormalizedGameplay(25, 50, rect, true)).toEqual({ x: 0.75, y: 0.25 });
    expect(clientPixelsToNormalizedGameplay(Number.NaN, 50, rect, false)).toBeNull();
    expect(
      clientPixelsToNormalizedGameplay(25, 50, { left: 0, top: 0, width: 0, height: 10 }, false),
    ).toBeNull();
  });

  it('tracks a pointer inside the gameplay rectangle and derives slash speed', async () => {
    const mouse = provider();
    const states: string[] = [];
    mouse.onStateChange?.((state) => {
      states.push(state);
    });
    await mouse.start();

    expect(mouse.pushClientSample({ clientX: 10, clientY: 100, timeStampMs: 0, inside: true })).toMatchObject({
      position: { x: 0.1, y: 0.5 },
      previousPosition: { x: 0.1, y: 0.5 },
      continuous: false,
      slashActive: false,
      trackingState: 'tracked',
      confidence: 1,
    });

    const slash = mouse.pushClientSample({
      clientX: 90,
      clientY: 100,
      timeStampMs: 20,
      inside: true,
    });

    expect(slash).toMatchObject({
      position: { x: 0.9, y: 0.5 },
      previousPosition: { x: 0.1, y: 0.5 },
      velocity: { x: 0.04, y: 0 },
      speed: 0.04,
      continuous: true,
      slashActive: true,
      trackingState: 'tracked',
    });
    expect(states).toEqual(['tracked']);
    expect(mouse.getLatest()).toEqual(slash);
  });

  it('mirrors normalized x when asked', async () => {
    const mouse = provider(true);
    await mouse.start();
    mouse.pushClientSample({ clientX: 20, clientY: 0, timeStampMs: 0, inside: true });

    expect(mouse.getLatest()?.position).toEqual({ x: 0.8, y: 0 });
  });

  it('does not slash a slow move or a gap that exceeds the continuity limit', async () => {
    const mouse = provider();
    await mouse.start();
    mouse.pushClientSample({ clientX: 40, clientY: 100, timeStampMs: 0, inside: true });

    const slow = mouse.pushClientSample({
      clientX: 41,
      clientY: 100,
      timeStampMs: 100,
      inside: true,
    });
    expect(slow?.continuous).toBe(true);
    expect(slow?.slashActive).toBe(false);

    const gap = mouse.pushClientSample({
      clientX: 90,
      clientY: 100,
      timeStampMs: 201,
      inside: true,
    });
    expect(gap?.continuous).toBe(false);
    expect(gap?.slashActive).toBe(false);
  });

  it('clears slash eligibility when the pointer leaves or the provider stops', async () => {
    const mouse = provider();
    const states: string[] = [];
    const unsubscribe = mouse.onStateChange?.((state) => {
      states.push(state);
    });
    await mouse.start();
    mouse.pushClientSample({ clientX: 10, clientY: 100, timeStampMs: 0, inside: true });
    mouse.pushClientSample({ clientX: 90, clientY: 100, timeStampMs: 20, inside: true });

    const left = mouse.pushClientSample({
      clientX: 140,
      clientY: 100,
      timeStampMs: 30,
      inside: false,
    });
    expect(left).toMatchObject({
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
      confidence: 0,
    });
    expect(Number.isFinite(left?.position.x)).toBe(true);
    expect(Number.isFinite(left?.position.y)).toBe(true);

    unsubscribe?.();
    await mouse.stop();
    expect(states).toEqual(['tracked', 'lost']);
  });

  it('drops slash eligibility on stop even if the pointer never left', async () => {
    const mouse = provider();
    await mouse.start();
    mouse.pushClientSample({ clientX: 10, clientY: 100, timeStampMs: 0, inside: true });
    mouse.pushClientSample({ clientX: 90, clientY: 100, timeStampMs: 20, inside: true });

    await mouse.stop();

    expect(mouse.getLatest()).toMatchObject({
      trackingState: 'lost',
      continuous: false,
      slashActive: false,
    });
    expect(mouse.pushClientSample({ clientX: 50, clientY: 100, timeStampMs: 40, inside: true })).toBeNull();
  });

  it('does not publish a non-finite pointer', async () => {
    const mouse = provider();
    await mouse.start();

    expect(
      mouse.pushClientSample({ clientX: Number.NaN, clientY: 100, timeStampMs: 0, inside: true }),
    ).toBeNull();
    expect(mouse.getLatest()).toBeNull();

    mouse.pushClientSample({ clientX: 10, clientY: 100, timeStampMs: 10, inside: true });
    const held = mouse.pushClientSample({
      clientX: Number.POSITIVE_INFINITY,
      clientY: 100,
      timeStampMs: 20,
      inside: true,
    });

    expect(held?.position).toEqual({ x: 0.1, y: 0.5 });
    expect(held?.trackingState).toBe('lost');
    expect(held?.slashActive).toBe(false);
  });

  it('ignores samples before start and listens through the target', async () => {
    const target = fakeTarget();
    const mouse = createMousePointerProvider({ target, minSpeed: 0.001, maxContinuousGapMs: 100 });

    expect(
      mouse.pushClientSample({ clientX: 10, clientY: 20, timeStampMs: 0, inside: true }),
    ).toBeNull();

    await mouse.start();
    await mouse.start();
    expect(target.listenerCount('pointermove')).toBe(1);

    target.dispatch('pointermove', { clientX: 60, clientY: 70, timeStamp: 5 });
    expect(mouse.getLatest()?.position).toEqual({ x: 0.5, y: 0.5 });

    await mouse.stop();
    expect(target.listenerCount('pointermove')).toBe(0);
    target.dispatch('pointermove', { clientX: 10, clientY: 20, timeStamp: 15 });
    expect(mouse.getLatest()?.trackingState).toBe('lost');
  });

  it('returns an independent copy from getLatest', async () => {
    const mouse = provider();
    await mouse.start();
    const published = mouse.pushClientSample({
      clientX: 10,
      clientY: 100,
      timeStampMs: 0,
      inside: true,
    });
    const latest = mouse.getLatest();
    if (!published || !latest) {
      throw new Error('expected a pointer sample');
    }
    published.position.x = 4;
    latest.position.y = 4;

    expect(mouse.getLatest()?.position).toEqual({ x: 0.1, y: 0.5 });
  });

  it('counts tracking transitions and zero mouse input age', async () => {
    const mouse = provider();
    await mouse.start();
    mouse.pushClientSample({ clientX: 10, clientY: 20, timeStampMs: 100, inside: true });
    mouse.pushClientSample({ clientX: 40, clientY: 20, timeStampMs: 120, inside: true });
    mouse.pushClientSample({ clientX: 40, clientY: 20, timeStampMs: 140, inside: false });

    expect(mouse.inputQuality()).toEqual({
      inputAgeMedianMs: 0,
      inputAgeP95Ms: 0,
      sampleCount: 3,
      trackingTransitions: 2,
    });
  });
});
