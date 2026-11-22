import { CameraAdapterError, cameraErrorFromUnknown } from './errors';

/**
 * Requested capture size. A hand at a comfortable seated distance is small in
 * frame, so 640x480 left the fingertip only a few pixels across and per-landmark
 * visibility low.
 *
 * 1280x720 is a REQUEST, not a verified setting. Whether the browser grants it,
 * and what it costs in inference time, is unmeasured until a debug session is
 * recorded at this size. 960x540 is the intended fallback if measured inference
 * p95 exceeds its budget.
 */
const IDEAL_FRAME_WIDTH = 1280;
const IDEAL_FRAME_HEIGHT = 720;

/**
 * Requested capture size. `ideal` lets the browser choose a nearby mode.
 *
 * This must stay `ideal` rather than `exact` or a `min` floor: a request the
 * browser may decline is what makes a silent downgrade observable. The
 * recording shell stores the size the browser actually granted, so a refused
 * request shows up in the session file instead of passing as applied.
 */
export function captureVideoConstraints(idealFrameRate?: number): MediaTrackConstraints {
  if (idealFrameRate !== undefined && Number.isFinite(idealFrameRate) && idealFrameRate > 0) {
    return {
      width: { ideal: IDEAL_FRAME_WIDTH },
      height: { ideal: IDEAL_FRAME_HEIGHT },
      frameRate: { ideal: Math.trunc(idealFrameRate) },
    };
  }
  return {
    width: { ideal: IDEAL_FRAME_WIDTH },
    height: { ideal: IDEAL_FRAME_HEIGHT },
  };
}

/**
 * The camera element is never displayed.
 *
 * ADR-018 removes the live feed from the development path: debug output gets
 * pasted into issues and screen recordings, and a preview showing a live feed
 * captures whatever was behind the developer. The element still streams,
 * because `detectForVideo` needs frames; it is simply never shown. The debug
 * panel draws a landmark wireframe instead.
 */
export const DEBUG_HIDDEN_STYLE = 'display: none;';

export interface CameraFrame {
  video: HTMLVideoElement;
  sourceTimestampMs: number;
  width: number;
  height: number;
}

export interface CameraFrameCounts {
  submitted: number;
  skipped: number;
  /**
   * High-water mark of analyzes in flight together. This capture never queues,
   * so the mark is 0 or 1.
   */
  maxInFlight: number;
  /** True while the current analyze has not settled. */
  inFlight: boolean;
}

export interface CameraCapture {
  open(): Promise<void>;
  /** Start `requestVideoFrameCallback` after `open`. Does not open the camera. */
  watch(): void;
  stop(): Promise<void>;
  /**
   * Deprecated and inert since ADR-018: the camera element is never shown.
   * The argument is accepted and ignored so existing callers keep working.
   */
  setDebugPreview(enabled?: boolean): void;
  frameCounts(): CameraFrameCounts;
  readonly video: HTMLVideoElement | null;
}

/** Measurement hook payload. The game shell does not record this. */
export interface CameraFramePathTiming {
  /** Milliseconds from the video-frame callback until that frame's `onFrame` settles. */
  pathMs: number;
}

export interface CameraCaptureOptions {
  onFrame: (frame: CameraFrame) => void | Promise<void>;
  onError?: (error: CameraAdapterError) => void;
  /**
   * Set only by the video-frame measurement page.
   * Absent on the game-shell path, which does not read the clock here.
   */
  recordFrame?: (timing: CameraFramePathTiming) => void;
  /**
   * Deprecated and inert since ADR-018. The camera element is never displayed,
   * so this controls nothing. It is retained so existing callers keep working.
   */
  debugPreview?: boolean;
  idealFrameRate?: number;
  mediaDevices?: Pick<MediaDevices, 'getUserMedia'>;
  document?: Document;
  parent?: HTMLElement;
  createVideo?: () => HTMLVideoElement;
  /** Used only when `requestVideoFrameCallback` is missing. */
  requestAnimationFrame?: (callback: (now: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  nowMs?: () => number;
}

/**
 * Hidden user-facing camera.
 * `open` is the explicit start. Frames are scheduled from
 * `requestVideoFrameCallback`. If inference is still running, the frame is
 * skipped. There is no frame queue. `stop` releases the stream.
 */
export function createCameraCapture(options: CameraCaptureOptions): CameraCapture {
  let video: HTMLVideoElement | null = null;
  let stream: MediaStream | null = null;
  let opened = false;
  let watching = false;
  let stopped = false;
  let acceptEnded = false;
  let inflight = false;
  let submitted = 0;
  let skipped = 0;
  let maxInFlight = 0;
  let frameHandle: number | null = null;
  let rafHandle: number | null = null;
  let lastMediaTime = Number.NaN;
  const endedListeners: { track: MediaStreamTrack; listener: () => void }[] = [];

  function report(error: unknown, fallback: CameraAdapterError): void {
    const mapped = error instanceof CameraAdapterError ? error : fallback;
    options.onError?.(mapped);
  }

  function applyPreview(element: HTMLVideoElement): void {
    // ADR-018: the camera feed is not displayed anywhere in the development
    // path. The element still exists and still streams, because inference
    // needs frames; only the display is removed. The debug panel draws a
    // landmark wireframe instead, which carries no imagery of the player.
    element.hidden = true;
    element.setAttribute('aria-hidden', 'true');
    element.style.cssText = DEBUG_HIDDEN_STYLE;
  }

  function mediaDevices(): Pick<MediaDevices, 'getUserMedia'> {
    if (options.mediaDevices) {
      return options.mediaDevices;
    }
    const devices = globalThis.navigator?.mediaDevices;
    if (!devices?.getUserMedia) {
      throw new CameraAdapterError('unsupported', 'This browser cannot open a camera.');
    }
    return devices;
  }

  function createVideo(): HTMLVideoElement {
    if (options.createVideo) {
      return options.createVideo();
    }
    const doc = options.document ?? globalThis.document;
    if (typeof doc?.createElement !== 'function') {
      throw new CameraAdapterError('unsupported', 'This browser cannot create a video element.');
    }
    return doc.createElement('video');
  }

  function parentElement(): HTMLElement {
    if (options.parent) {
      return options.parent;
    }
    const body = options.document?.body ?? globalThis.document?.body;
    if (!body) {
      throw new CameraAdapterError('unsupported', 'This page has nowhere to attach the camera video.');
    }
    return body;
  }

  function bindEnded(next: MediaStream): void {
    acceptEnded = true;
    for (const track of next.getTracks()) {
      const listener = (): void => {
        if (!acceptEnded) {
          return;
        }
        acceptEnded = false;
        options.onError?.(new CameraAdapterError('stream-ended', 'The camera stream ended.'));
      };
      track.addEventListener('ended', listener);
      endedListeners.push({ track, listener });
    }
  }

  function unbindEnded(): void {
    acceptEnded = false;
    for (const binding of endedListeners) {
      binding.track.removeEventListener('ended', binding.listener);
    }
    endedListeners.length = 0;
  }

  function releaseStream(): void {
    unbindEnded();
    const tracks = stream?.getTracks() ?? [];
    for (const track of tracks) {
      track.stop();
    }
    stream = null;
    if (video) {
      video.srcObject = null;
    }
  }

  function sourceTimestamp(now: number, presentationTime: number | undefined): number {
    if (presentationTime !== undefined && Number.isFinite(presentationTime)) {
      return presentationTime;
    }
    if (Number.isFinite(now)) {
      return now;
    }
    const fallback = options.nowMs?.() ?? now;
    return Number.isFinite(fallback) ? fallback : 0;
  }

  async function deliver(sourceTimestampMs: number): Promise<void> {
    const element = video;
    if (!element || stopped) {
      return;
    }
    if (inflight) {
      skipped += 1;
      return;
    }
    inflight = true;
    if (maxInFlight < 1) {
      maxInFlight = 1;
    }
    submitted += 1;
    try {
      await options.onFrame({
        video: element,
        sourceTimestampMs,
        width: element.videoWidth,
        height: element.videoHeight,
      });
    } catch (error) {
      report(
        error,
        new CameraAdapterError('camera-unavailable', 'The camera frame could not be read.', {
          cause: error,
        }),
      );
    } finally {
      inflight = false;
    }
  }

  function armVideoFrame(element: HTMLVideoElement): void {
    if (stopped || typeof element.requestVideoFrameCallback !== 'function') {
      return;
    }
    frameHandle = element.requestVideoFrameCallback((now, metadata) => {
      frameHandle = null;
      if (stopped) {
        return;
      }
      armVideoFrame(element);
      handoff(sourceTimestamp(now, metadata.presentationTime));
    });
  }

  function requestFrame(callback: (now: number) => void): number {
    const requester = options.requestAnimationFrame ?? globalThis.requestAnimationFrame;
    if (typeof requester !== 'function') {
      throw new CameraAdapterError('unsupported', 'This browser cannot schedule camera frames.');
    }
    return requester(callback);
  }

  function cancelFrame(handle: number): void {
    const cancel = options.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
    cancel?.(handle);
  }

  function armFallback(element: HTMLVideoElement): void {
    if (stopped) {
      return;
    }
    rafHandle = requestFrame((now) => {
      rafHandle = null;
      if (stopped) {
        return;
      }
      armFallback(element);
      if (element.currentTime === lastMediaTime) {
        return;
      }
      lastMediaTime = element.currentTime;
      handoff(sourceTimestamp(now, undefined));
    });
  }

  function handoff(sourceTimestampMs: number): void {
    const record = options.recordFrame;
    if (!record) {
      void deliver(sourceTimestampMs);
      return;
    }
    const submittedBefore = submitted;
    const started = globalThis.performance?.now() ?? 0;
    void deliver(sourceTimestampMs).finally(() => {
      if (submitted === submittedBefore) {
        return;
      }
      const ended = globalThis.performance?.now() ?? started;
      const pathMs = ended - started;
      if (Number.isFinite(pathMs)) {
        record({ pathMs });
      }
    });
  }

  return {
    get video(): HTMLVideoElement | null {
      return video;
    },
    frameCounts(): CameraFrameCounts {
      return { submitted, skipped, maxInFlight, inFlight: inflight };
    },
    setDebugPreview(enabled?: boolean): void {
      // Deprecated and inert. ADR-018 removed the camera display entirely, so
      // there is nothing left for this to show or hide. The argument is
      // accepted and ignored so existing callers keep working, and this
      // deliberately does NOT control anything. The debug panel has its own
      // separate control.
      void enabled;
      if (video) {
        applyPreview(video);
      }
    },
    async open(): Promise<void> {
      if (opened) {
        return;
      }
      stopped = false;
      const element = video ?? createVideo();
      video = element;
      element.muted = true;
      element.autoplay = true;
      element.playsInline = true;
      element.setAttribute('playsinline', '');
      applyPreview(element);
      let openedStream: MediaStream;
      try {
        openedStream = await mediaDevices().getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'user' },
            ...captureVideoConstraints(options.idealFrameRate),
          },
        });
      } catch (error) {
        throw error instanceof CameraAdapterError ? error : cameraErrorFromUnknown(error);
      }
      if (stopped) {
        for (const track of openedStream.getTracks()) {
          track.stop();
        }
        return;
      }
      stream = openedStream;
      bindEnded(openedStream);
      element.srcObject = openedStream;
      try {
        await element.play();
      } catch (error) {
        releaseStream();
        throw new CameraAdapterError('playback-failed', 'The camera stream could not play.', {
          cause: error,
        });
      }
      parentElement().appendChild(element);
      opened = true;
    },
    watch(): void {
      const element = video;
      if (!opened || !element || watching || stopped) {
        return;
      }
      watching = true;
      if (typeof element.requestVideoFrameCallback === 'function') {
        armVideoFrame(element);
        return;
      }
      armFallback(element);
    },
    async stop(): Promise<void> {
      stopped = true;
      watching = false;
      opened = false;
      if (video && frameHandle !== null && typeof video.cancelVideoFrameCallback === 'function') {
        video.cancelVideoFrameCallback(frameHandle);
      }
      frameHandle = null;
      if (rafHandle !== null) {
        cancelFrame(rafHandle);
        rafHandle = null;
      }
      releaseStream();
      if (video) {
        video.pause();
        if (video.parentElement) {
          video.parentElement.removeChild(video);
        }
      }
    },
  };
}
