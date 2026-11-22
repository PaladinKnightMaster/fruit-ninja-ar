import { describe, expect, it } from 'vitest';
import { captureVideoConstraints, createCameraCapture } from './camera-capture';
import { CameraAdapterError, cameraErrorFromUnknown } from './errors';

interface FakeTrack {
  stopped: boolean;
  stop(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  end(): void;
}

function fakeTrack(): FakeTrack {
  const listeners = new Set<() => void>();
  return {
    stopped: false,
    stop() {
      this.stopped = true;
    },
    addEventListener(_type: string, listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: string, listener: () => void) {
      listeners.delete(listener);
    },
    end() {
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
}

describe('camera errors', () => {
  it('maps permission denial at the adapter edge', () => {
    const error = cameraErrorFromUnknown(new DOMException('denied', 'NotAllowedError'));
    expect(error).toBeInstanceOf(CameraAdapterError);
    expect(error.code).toBe('permission-denied');
  });
});

describe('camera capture', () => {
  it('requests 1280x720 for inference quality at a seated distance', () => {
    const constraints = captureVideoConstraints();
    expect(constraints).toEqual({ width: { ideal: 1280 }, height: { ideal: 720 } });
    expect(captureVideoConstraints(60)).toEqual({
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60 },
    });
  });

  it('keeps the size an ideal request so the browser may still grant less', () => {
    const constraints = captureVideoConstraints();
    expect(constraints.width).not.toHaveProperty('min');
    expect(constraints.width).not.toHaveProperty('exact');
    expect(constraints.height).not.toHaveProperty('min');
    expect(constraints.height).not.toHaveProperty('exact');
  });

  it('does not call getUserMedia until open, then releases the stream on stop', async () => {
    const track = fakeTrack();
    let calls = 0;
    let constraints: MediaStreamConstraints | undefined;
    const video = fakeVideo();
    const parent = fakeParent();
    const capture = createCameraCapture({
      onFrame: () => undefined,
      parent,
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: (requested) => {
          calls += 1;
          constraints = requested;
          return Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream);
        },
      },
    });

    expect(calls).toBe(0);
    await capture.open();
    expect(calls).toBe(1);
    expect(constraints).toEqual({
      audio: false,
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    // Hidden with no debug flag, and the element is still attached: inference
    // needs the stream even though nothing is ever displayed.
    expect(video.hidden).toBe(true);
    expect(video.style.cssText).toBe('display: none;');
    expect(parent.child).toBe(video);

    await capture.stop();
    expect(track.stopped).toBe(true);
    expect(video.srcObject).toBeNull();
    expect(parent.child).toBeNull();
  });

  it('maps a denied getUserMedia call without playing the video', async () => {
    const video = fakeVideo();
    const capture = createCameraCapture({
      onFrame: () => undefined,
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      },
    });

    await expect(capture.open()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(video.playCalls).toBe(0);
  });

  it('skips a video frame while the previous frame is still in flight', async () => {
    const video = fakeVideo();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let frames = 0;
    const capture = createCameraCapture({
      onFrame: () => {
        frames += 1;
        return gate;
      },
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });
    await capture.open();
    capture.watch();

    const metadata = { presentationTime: 15 } as VideoFrameCallbackMetadata;
    video.callbacks[0]?.(10, metadata);
    video.callbacks[1]?.(20, { presentationTime: 25 } as VideoFrameCallbackMetadata);

    expect(frames).toBe(1);
    expect(capture.frameCounts()).toEqual({ submitted: 1, skipped: 1, maxInFlight: 1, inFlight: true });
    release?.();
    await gate;
  });

  it('never displays the camera element, even with the debug flag on', async () => {
    const video = fakeVideo();
    const capture = createCameraCapture({
      onFrame: () => undefined,
      debugPreview: true,
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });
    await capture.open();

    // ADR-018: no camera imagery anywhere in the development path. Debug output
    // gets pasted into issues and screen recordings, and a live preview
    // captures whatever was behind the developer. The element still streams,
    // because inference needs frames; only the display is removed, and the
    // debug panel draws a landmark wireframe instead.
    expect(video.hidden).toBe(true);
    expect(video.style.cssText).toContain('display: none');
  });

  it('falls back to new video times when requestVideoFrameCallback is missing', async () => {
    const video = fakeVideo();
    delete (video as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback;
    const queue: Array<(now: number) => void> = [];
    const seen: number[] = [];
    const capture = createCameraCapture({
      onFrame: (frame) => {
        seen.push(frame.sourceTimestampMs);
      },
      parent: fakeParent(),
      createVideo: () => video,
      requestAnimationFrame: (callback) => {
        queue.push(callback);
        return queue.length;
      },
      cancelAnimationFrame: () => undefined,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });
    await capture.open();
    capture.watch();

    queue[0]?.(10);
    await Promise.resolve();
    queue[1]?.(11);
    video.currentTime = 0.5;
    queue[2]?.(30);

    expect(seen).toEqual([10, 30]);
    expect(video.callbacks).toEqual([]);
  });

  it('reports stream-ended when a track ends after a successful open', async () => {
    const track = fakeTrack();
    const errors: string[] = [];
    const capture = createCameraCapture({
      onFrame: () => undefined,
      onError: (error) => {
        errors.push(error.code);
      },
      parent: fakeParent(),
      createVideo: () => fakeVideo(),
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream),
      },
    });

    await capture.open();
    expect(errors).toEqual([]);
    track.end();
    expect(errors).toEqual(['stream-ended']);
    await capture.stop();
  });

  it('records a finite path time for a submitted frame and not for a skipped one', async () => {
    const video = fakeVideo();
    const seen: number[] = [];
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const capture = createCameraCapture({
      onFrame: () => gate,
      recordFrame: (timing) => {
        seen.push(timing.pathMs);
      },
      parent: fakeParent(),
      createVideo: () => video,
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [fakeTrack()] } as unknown as MediaStream),
      },
    });
    await capture.open();
    capture.watch();

    video.callbacks[0]?.(10, { presentationTime: 15 } as VideoFrameCallbackMetadata);
    video.callbacks[1]?.(20, { presentationTime: 25 } as VideoFrameCallbackMetadata);
    expect(seen).toEqual([]);
    expect(capture.frameCounts()).toEqual({ submitted: 1, skipped: 1, maxInFlight: 1, inFlight: true });

    release?.();
    await gate;
    await Promise.resolve();
    expect(seen).toHaveLength(1);
    expect(Number.isFinite(seen[0])).toBe(true);
  });
});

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
  playCalls: number;
  callbacks: Array<(now: number, metadata: VideoFrameCallbackMetadata) => void>;
  setAttribute(name: string, value: string): void;
  play(): Promise<void>;
  pause(): void;
  requestVideoFrameCallback?: (callback: (now: number, metadata: VideoFrameCallbackMetadata) => void) => number;
  cancelVideoFrameCallback(handle: number): void;
  parentElement: HTMLElement | null;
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
    playCalls: 0,
    callbacks: [],
    parentElement: null,
    setAttribute() {},
    play() {
      this.playCalls += 1;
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

function fakeParent(): HTMLElement & { child: Node | null } {
  const parent = {
    child: null as Node | null,
    appendChild(node: Node) {
      this.child = node;
      const element = node as unknown as FakeVideo;
      element.parentElement = parent as unknown as HTMLElement;
      return node;
    },
    removeChild(node: Node) {
      this.child = null;
      const element = node as unknown as FakeVideo;
      element.parentElement = null;
      return node;
    },
  };
  return parent as unknown as HTMLElement & { child: Node | null };
}
