import { defaultGameConfig } from '@camera-slice/game-core';
import { cameraErrorMessage, createCameraPointerProvider } from '@camera-slice/input-camera';
import { describe, expect, it } from 'vitest';
import {
  beginCameraStart,
  cameraOnLabel,
  markCameraLive,
  releaseCameraToMouse,
  selectCursorOrTouchPointer,
  selectPointer,
  startCameraLabel,
} from './camera-session';
import type { CameraButtonControl, CameraPointerSelection, CameraStatusControl } from './camera-session';

const streamEndedMessage =
  'The camera stream ended. Press Start Camera to try again. Mouse play still works.';
const permissionDeniedMessage =
  'Camera permission was denied. Allow the camera, then press Start Camera again. Mouse play still works.';

describe('camera session recovery', () => {
  it('returns to the mouse after a track ended event', async () => {
    const track = fakeTrack();
    const button = controlButton();
    const status = controlStatus();
    const selection: CameraPointerSelection = { useCamera: false };
    const mousePointer = { id: 'mouse' } as unknown as ReturnType<typeof camera.getLatest>;
    let errorCode = '';

    const camera = createCameraPointerProvider({
      tracking: defaultGameConfig.tracking,
      minSpeed: defaultGameConfig.slash.minSpeed,
      analyze: () => Promise.resolve(null),
      parent: fakeParent(),
      createVideo: () => fakeVideo(),
      mediaDevices: {
        getUserMedia: () => Promise.resolve({ getTracks: () => [track] } as unknown as MediaStream),
      },
      onError: (error) => {
        errorCode = error.code;
        if (error.code === 'stream-ended') {
          releaseCameraToMouse(button, status, selection, cameraErrorMessage(error));
        }
      },
    });

    beginCameraStart(button, status);
    await camera.start();
    markCameraLive(button, selection);
    camera.pushObservation(
      {
        sourceTimestampMs: 10,
        handPresent: true,
        confidence: 0.95,
        indexTip: { x: 0.2, y: 0.4 },
      },
      12,
    );
    const cameraPointer = camera.getLatest();
    expect(cameraPointer).not.toBeNull();
    expect(selectPointer(selection.useCamera, cameraPointer, mousePointer)).toBe(cameraPointer);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe(cameraOnLabel);

    track.end();
    await flush();

    expect(errorCode).toBe('stream-ended');
    expect(selection.useCamera).toBe(false);
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe(startCameraLabel);
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe(streamEndedMessage);
    expect(selectPointer(selection.useCamera, camera.getLatest(), mousePointer)).toBe(mousePointer);
  });

  it('stays recoverable when permission is denied', async () => {
    const button = controlButton();
    const status = controlStatus();
    const selection: CameraPointerSelection = { useCamera: false };
    let calls = 0;
    const camera = createCameraPointerProvider({
      tracking: defaultGameConfig.tracking,
      minSpeed: defaultGameConfig.slash.minSpeed,
      analyze: () => Promise.resolve(null),
      parent: fakeParent(),
      createVideo: () => fakeVideo(),
      mediaDevices: {
        getUserMedia: () => {
          calls += 1;
          return Promise.reject(new DOMException('denied', 'NotAllowedError'));
        },
      },
    });

    beginCameraStart(button, status);
    let denied: unknown;
    try {
      await camera.start();
    } catch (error) {
      denied = error;
    }
    expect(denied).toMatchObject({ code: 'permission-denied' });
    releaseCameraToMouse(button, status, selection, cameraErrorMessage(denied));

    expect(calls).toBe(1);
    expect(selection.useCamera).toBe(false);
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe(startCameraLabel);
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe(permissionDeniedMessage);
    expect(selectPointer(selection.useCamera, { id: 'camera' }, { id: 'mouse' })).toEqual({ id: 'mouse' });

    await expect(camera.start()).rejects.toMatchObject({ code: 'permission-denied' });
    expect(calls).toBe(2);
  });

  it('prefers an actively tracked or fresher touch sample when useCamera is false', () => {
    const mouseLost = { id: 'mouse', trackingState: 'lost', sourceTimestampMs: 200 };
    const touchTracked = { id: 'touch', trackingState: 'tracked', sourceTimestampMs: 150 };
    expect(selectCursorOrTouchPointer(mouseLost, touchTracked)).toBe(touchTracked);
    expect(selectPointer(false, { id: 'cam', trackingState: 'tracked', sourceTimestampMs: 300 }, mouseLost, touchTracked)).toBe(touchTracked);

    const mouseTrackedNewer = { id: 'mouse2', trackingState: 'tracked', sourceTimestampMs: 250 };
    expect(selectCursorOrTouchPointer(mouseTrackedNewer, touchTracked)).toBe(mouseTrackedNewer);
  });
});

function flush(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function controlButton(): CameraButtonControl {
  return { disabled: false, textContent: startCameraLabel };
}

function controlStatus(): CameraStatusControl {
  return { hidden: true, textContent: '' };
}

interface FakeTrack {
  end(): void;
  stop(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

function fakeTrack(): FakeTrack {
  const listeners = new Set<() => void>();
  return {
    stop() {},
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
  setAttribute(name: string, value: string): void;
  play(): Promise<void>;
  pause(): void;
  requestVideoFrameCallback(callback: (now: number, metadata: VideoFrameCallbackMetadata) => void): number;
  cancelVideoFrameCallback(handle: number): void;
}

function fakeVideo(): HTMLVideoElement {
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
    setAttribute() {},
    play() {
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
    requestVideoFrameCallback() {
      return 1;
    },
    cancelVideoFrameCallback() {},
  };
  return video as unknown as HTMLVideoElement;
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
