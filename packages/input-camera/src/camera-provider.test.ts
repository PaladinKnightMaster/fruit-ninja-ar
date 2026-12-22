import type { PointerState, VisionObservation } from '@camera-slice/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCameraPointerProvider } from './camera-provider';

/**
 * `PointerState` carries gameplay input only, so the rebuilt observation is not
 * visible on the provider's public surface. The spy records what actually
 * reaches the processor, which is where `withFrameTime` output lands. It wraps
 * the real processor, so every other test in this file behaves as before.
 */
const pushed: VisionObservation[] = [];

vi.mock('@camera-slice/input-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@camera-slice/input-core')>();
  return {
    ...actual,
    createVisionPointerProcessor(options: Parameters<typeof actual.createVisionPointerProcessor>[0]) {
      const real = actual.createVisionPointerProcessor(options);
      return {
        ...real,
        push(observation: VisionObservation, processedTimestampMs: number): PointerState | null {
          pushed.push(observation);
          return real.push(observation, processedTimestampMs);
        },
      };
    },
  };
});

afterEach(() => {
  pushed.length = 0;
});

describe('camera vision diagnostics', () => {
  it('keeps tip visibility and hand scale on the live camera path', async () => {
    const video = fakeVideo();
    const camera = createCameraPointerProvider({
      tracking: tracking,
      minSpeed: 0.001,
      nowMs: () => 500,
      analyze: () =>
        Promise.resolve({
          sourceTimestampMs: 40,
          handPresent: true,
          confidence: 0.9,
          indexTip: { x: 0.2, y: 0.4 },
          tipVisibility: 0.66,
          handScaleM: 0.08,
        }),
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });

    await camera.start();
    video.callbacks[0]?.(10, { presentationTime: 40 } as VideoFrameCallbackMetadata);
    await flush();

    // The frame time is still re-stamped from the frame, not from the analysis.
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toEqual({
      sourceTimestampMs: 40,
      handPresent: true,
      confidence: 0.9,
      indexTip: { x: 0.2, y: 0.4 },
      tipVisibility: 0.66,
      handScaleM: 0.08,
    });
    expect(camera.getLatest()).toMatchObject({ trackingState: 'tracked' });
  });

  it('keeps a measured zero visible and an unmeasured scale absent', async () => {
    const video = fakeVideo();
    const camera = createCameraPointerProvider({
      tracking: tracking,
      minSpeed: 0.001,
      analyze: () =>
        Promise.resolve({
          sourceTimestampMs: 40,
          handPresent: true,
          confidence: 0.9,
          indexTip: { x: 0.2, y: 0.4 },
          tipVisibility: 0,
        }),
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });

    await camera.start();
    video.callbacks[0]?.(10, { presentationTime: 40 } as VideoFrameCallbackMetadata);
    await flush();

    // A measured zero tip visibility must survive as 0 rather than vanish.
    expect(pushed[0]).toMatchObject({ tipVisibility: 0 });
    // A hand scale that was never measured must stay absent, never become 0.
    expect(pushed[0]).not.toHaveProperty('handScaleM');
    expect(pushed[0]?.handScaleM).toBeUndefined();
  });

  it('preserves landmarks through withFrameTime and exposes them on latestLandmarks()', async () => {
    const video = fakeVideo();
    const callbacks = (video as unknown as FakeVideo).callbacks;
    const landmarks = Array.from({ length: 21 }, (_, index) => ({
      x: index / 20,
      y: 1 - index / 20,
    }));
    let frameCount = 0;
    const camera = createCameraPointerProvider({
      tracking: tracking,
      minSpeed: 0.001,
      nowMs: () => 500,
      analyze: () => {
        frameCount += 1;
        if (frameCount === 1) {
          return Promise.resolve({
            sourceTimestampMs: 999,
            handPresent: true,
            confidence: 0.9,
            indexTip: { x: 0.2, y: 0.4 },
            landmarks,
          });
        }
        return Promise.resolve({
          sourceTimestampMs: 1000,
          handPresent: false,
          confidence: 0,
        });
      },
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });

    expect(camera.latestLandmarks()).toBeNull();
    await camera.start();
    callbacks[0]?.(10, { presentationTime: 40 } as VideoFrameCallbackMetadata);
    await flush();

    expect(pushed[0]).toEqual({
      sourceTimestampMs: 40,
      handPresent: true,
      confidence: 0.9,
      indexTip: { x: 0.2, y: 0.4 },
      landmarks,
    });
    expect(camera.latestLandmarks()).toEqual(landmarks);

    callbacks[1]?.(20, { presentationTime: 80 } as VideoFrameCallbackMetadata);
    await flush();

    expect(pushed[1]).toEqual({
      sourceTimestampMs: 80,
      handPresent: false,
      confidence: 0,
    });
    expect(camera.latestLandmarks()).toBeNull();
  });
});

describe('camera pointer quality', () => {
  it('reports input age as processed time minus source time', async () => {
    const camera = createCameraPointerProvider({
      tracking: tracking,
      minSpeed: 0.001,
      liveCamera: false,
    });
    await camera.start();
    camera.pushObservation(
      {
        sourceTimestampMs: 100,
        handPresent: true,
        confidence: 1,
        indexTip: { x: 0.2, y: 0.5 },
      },
      119,
    );

    expect(camera.inputQuality()).toEqual({
      inputAgeMedianMs: 19,
      inputAgeP95Ms: 19,
      sampleCount: 1,
      trackingTransitions: 1,
    });
  });

  it('tracks a secondary hand in Dual-Blade mode (ADR-020), preserves slot identity across array swaps, and disables slash on loss', async () => {
    const camera = createCameraPointerProvider({
      tracking,
      minSpeed: 0.001,
      liveCamera: false,
    });
    await camera.start();

    // Frame 1: Left hand at x=0.2, Right hand at x=0.8
    camera.pushObservation(
      {
        sourceTimestampMs: 100,
        handPresent: true,
        confidence: 0.95,
        indexTip: { x: 0.2, y: 0.5 },
        secondaryHand: {
          handPresent: true,
          confidence: 0.92,
          indexTip: { x: 0.8, y: 0.5 },
        },
      },
      110,
    );

    expect(camera.getLatest()?.position.x).toBeCloseTo(0.2, 2);
    expect(camera.getSecondaryLatest()?.position.x).toBeCloseTo(0.8, 2);

    // Frame 2: MediaPipe swaps landmarks[0] and landmarks[1] order, while each hand moved slightly
    camera.pushObservation(
      {
        sourceTimestampMs: 120,
        handPresent: true,
        confidence: 0.93,
        indexTip: { x: 0.82, y: 0.48 },
        secondaryHand: {
          handPresent: true,
          confidence: 0.94,
          indexTip: { x: 0.22, y: 0.48 },
        },
      },
      130,
    );

    // Nearest-neighbor association keeps primary near 0.22 and secondary near 0.82
    expect(camera.getLatest()?.position.x).toBeLessThan(0.35);
    expect(camera.getSecondaryLatest()?.position.x).toBeGreaterThan(0.65);

    // Frame 3: Second hand leaves frame -> secondary slashActive & continuous immediately become false
    camera.pushObservation(
      {
        sourceTimestampMs: 140,
        handPresent: true,
        confidence: 0.95,
        indexTip: { x: 0.24, y: 0.48 },
      },
      150,
    );

    expect(camera.getSecondaryLatest()).toMatchObject({
      trackingState: 'temporarily-lost',
      slashActive: false,
      continuous: false,
    });
  });
});

describe('camera vision failures', () => {
  it('reports a detector init failure and rejects start', async () => {
    const video = fakeVideo();
    const seen: unknown[] = [];
    const camera = createCameraPointerProvider({
      tracking: tracking,
      minSpeed: 0.001,
      analyze: () => Promise.resolve(null),
      prepare: () => Promise.reject(Object.assign(new Error('detector'), { code: 'model-load-failed' })),
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
      onVisionError: (error) => {
        seen.push(error);
      },
    });

    await expect(camera.start()).rejects.toMatchObject({ code: 'model-load-failed' });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ code: 'model-load-failed' });
    expect(camera.getLatest()).toBeNull();
    expect(camera.inputQuality().trackingTransitions).toBe(1);
  });

  it('turns an in-flight vision error into tracking state and onVisionError', async () => {
    const video = fakeVideo();
    const seen: unknown[] = [];
    let frames = 0;
    const camera = createCameraPointerProvider({
      tracking: tracking,
      minSpeed: 0.001,
      analyze: () => {
        frames += 1;
        if (frames === 1) {
          return Promise.resolve({
            sourceTimestampMs: 40,
            handPresent: true,
            confidence: 0.9,
            indexTip: { x: 0.2, y: 0.4 },
          });
        }
        return Promise.reject(
          Object.assign(new Error('unusable frame'), { code: 'malformed-result' }),
        );
      },
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
      onVisionError: (error) => {
        seen.push(error);
      },
    });

    await camera.start();
    video.callbacks[0]?.(10, { presentationTime: 40 } as VideoFrameCallbackMetadata);
    await flush();
    expect(camera.getLatest()).toMatchObject({
      trackingState: 'tracked',
      slashActive: false,
      continuous: false,
    });

    video.callbacks[1]?.(20, { presentationTime: 80 } as VideoFrameCallbackMetadata);
    await flush();

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ code: 'malformed-result' });
    expect(camera.getLatest()).toMatchObject({
      trackingState: 'temporarily-lost',
      slashActive: false,
      continuous: false,
    });
  });
});

const tracking = {
  minConfidence: 0.5,
  // The shipped hysteresis floors. Every confidence in this file is at least
  // 0.9, so the acquire floor never changes what these tests observe.
  enterConfidence: 0.85,
  remainConfidence: 0.7,
  temporaryLossMs: 150,
  maxContinuousGapMs: 100,
  mirrorX: false,
  // This path does run the image -> gameplay transform, so the inset is
  // load-bearing here: identity keeps the image tips pushed below landing on
  // the positions this file expects.
  activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
};

function flush(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

interface FakeTrack {
  stop(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

function fakeTrack(): FakeTrack {
  return {
    stop() {},
    addEventListener() {},
    removeEventListener() {},
  };
}

interface FakeVideo {
  muted: boolean;
  autoplay: boolean;
  playsInline: boolean;
  hidden: boolean;
  paused: boolean;
  currentTime: number;
  videoWidth: number;
  videoHeight: number;
  srcObject: MediaStream | null;
  style: { cssText: string };
  parentElement: HTMLElement | null;
  callbacks: Array<(now: number, metadata: VideoFrameCallbackMetadata) => void>;
  setAttribute(name: string, value: string): void;
  play(): Promise<void>;
  pause(): void;
  requestVideoFrameCallback(callback: (now: number, metadata: VideoFrameCallbackMetadata) => void): number;
  cancelVideoFrameCallback(handle: number): void;
}

function fakeVideo(): HTMLVideoElement & FakeVideo {
  const video: FakeVideo = {
    muted: false,
    autoplay: false,
    playsInline: false,
    hidden: false,
    paused: true,
    currentTime: 0,
    videoWidth: 640,
    videoHeight: 480,
    srcObject: null,
    style: { cssText: '' },
    parentElement: null,
    callbacks: [],
    setAttribute() {},
    play() {
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
    requestVideoFrameCallback(callback) {
      this.callbacks.push(callback);
      return this.callbacks.length;
    },
    cancelVideoFrameCallback() {},
  };
  return video as unknown as HTMLVideoElement & FakeVideo;
}

function fakeParent(): HTMLElement {
  const parent = {
    appendChild(node: Node) {
      (node as unknown as FakeVideo).parentElement = parent as unknown as HTMLElement;
      return node;
    },
    removeChild(node: Node) {
      (node as unknown as FakeVideo).parentElement = null;
      return node;
    },
  };
  return parent as unknown as HTMLElement;
}
