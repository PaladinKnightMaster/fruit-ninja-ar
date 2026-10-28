import { DEBUG_HIDDEN_STYLE, createCameraCapture } from '@camera-slice/input-camera';
import { createIndexTipVision } from '@camera-slice/vision-mediapipe';

/**
 * Dev-only page for `pnpm measure:video-frame`. Not the product shell.
 * Times requestVideoFrameCallback → analyze → Hand Landmarker on a hidden
 * camera element. The video is not a game texture. Times are not a CI budget.
 */
const measuredSamples = 24;

interface VideoFrameMeasureSuccess {
  ok: true;
  measuredSamples: number;
  scheduler: 'requestVideoFrameCallback';
  delegate: 'CPU';
  previewHidden: boolean;
  gameTexture: false;
  frameWidth: number;
  frameHeight: number;
  sourceTimestampFinite: boolean;
  firstSourceTimestampMs: number;
  lastSourceTimestampMs: number;
  pathMs: number[];
  inferenceMs: number[];
  graphics: {
    backend: string;
    version: string;
    renderer: string;
    vendor: string;
  };
  resolution: {
    viewportWidth: number;
    viewportHeight: number;
    devicePixelRatio: number;
  };
  userAgent: string;
}

interface VideoFrameMeasureFailure {
  ok: false;
  reason: string;
}

declare global {
  interface Window {
    __videoFrameMeasure?: VideoFrameMeasureSuccess | VideoFrameMeasureFailure;
  }
}

function publishFailure(reason: string): void {
  window.__videoFrameMeasure = { ok: false, reason };
}

void run().catch((error: unknown) => {
  publishFailure(error instanceof Error ? error.message : 'measure page failed');
});

async function run(): Promise<void> {
  const vision = createIndexTipVision();
  await vision.start();

  const pathMs: number[] = [];
  const inferenceMs: number[] = [];
  const sourceTimestamps: number[] = [];
  let settled = false;

  const capture = createCameraCapture({
    async onFrame(frame) {
      const observation = await vision.analyze(frame.video, frame.sourceTimestampMs);
      const inference = vision.lastInferenceMs();
      if (observation && inference !== null && Number.isFinite(inference)) {
        inferenceMs.push(inference);
        sourceTimestamps.push(frame.sourceTimestampMs);
      }
    },
    recordFrame(timing) {
      if (!Number.isFinite(timing.pathMs) || pathMs.length >= measuredSamples) {
        return;
      }
      pathMs.push(timing.pathMs);
      if (pathMs.length === measuredSamples) {
        settled = true;
        queueMicrotask(() => {
          void finish({ capture, vision, pathMs, inferenceMs, sourceTimestamps });
        });
      }
    },
  });

  await capture.open();
  const video = capture.video;
  if (!video) {
    throw new Error('camera video was not created');
  }
  if (!video.hidden || video.style.cssText !== DEBUG_HIDDEN_STYLE) {
    throw new Error('camera preview was visible without the debug flag');
  }
  if (typeof video.requestVideoFrameCallback !== 'function') {
    throw new Error('requestVideoFrameCallback is missing');
  }
  capture.watch();

  const started = performance.now();
  while (!settled) {
    if (performance.now() - started > 30_000) {
      throw new Error(`video-frame path produced ${pathMs.length} samples`);
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 50);
    });
  }
}

async function finish(input: {
  capture: { stop(): Promise<void>; video: HTMLVideoElement | null };
  vision: { stop(): Promise<void> };
  pathMs: number[];
  inferenceMs: number[];
  sourceTimestamps: number[];
}): Promise<void> {
  const video = input.capture.video;
  const previewHidden = video?.hidden === true && video.style.cssText === DEBUG_HIDDEN_STYLE;
  const frameWidth = video?.videoWidth ?? 0;
  const frameHeight = video?.videoHeight ?? 0;
  const graphics = readGraphics();
  await input.capture.stop();
  await input.vision.stop();

  const reason = failureReason({
    pathMs: input.pathMs,
    inferenceMs: input.inferenceMs,
    sourceTimestamps: input.sourceTimestamps,
    previewHidden,
    frameWidth,
    frameHeight,
    graphics,
  });
  if (reason) {
    publishFailure(reason);
    return;
  }
  const first = input.sourceTimestamps[0] ?? Number.NaN;
  const last = input.sourceTimestamps[input.sourceTimestamps.length - 1] ?? Number.NaN;
  window.__videoFrameMeasure = {
    ok: true,
    measuredSamples,
    scheduler: 'requestVideoFrameCallback',
    delegate: 'CPU',
    previewHidden,
    gameTexture: false,
    frameWidth,
    frameHeight,
    sourceTimestampFinite: input.sourceTimestamps.every((value) => Number.isFinite(value)),
    firstSourceTimestampMs: first,
    lastSourceTimestampMs: last,
    pathMs: input.pathMs,
    inferenceMs: input.inferenceMs,
    graphics,
    resolution: {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
    },
    userAgent: navigator.userAgent,
  };
}

function failureReason(input: {
  pathMs: number[];
  inferenceMs: number[];
  sourceTimestamps: number[];
  previewHidden: boolean;
  frameWidth: number;
  frameHeight: number;
  graphics: VideoFrameMeasureSuccess['graphics'];
}): string | null {
  if (!input.previewHidden) {
    return 'camera preview was visible during the video-frame path';
  }
  if (input.frameWidth < 1 || input.frameHeight < 1) {
    return 'camera frame had no size';
  }
  if (input.pathMs.length !== measuredSamples || input.inferenceMs.length !== measuredSamples) {
    return `sample counts path=${input.pathMs.length} inference=${input.inferenceMs.length}`;
  }
  if (
    !input.pathMs.every((value) => Number.isFinite(value)) ||
    !input.inferenceMs.every((value) => Number.isFinite(value)) ||
    !input.sourceTimestamps.every((value) => Number.isFinite(value))
  ) {
    return 'timing samples were non-finite';
  }
  if (input.graphics.backend !== 'WebGL2') {
    return `graphics backend ${input.graphics.backend}`;
  }
  return null;
}

function readGraphics(): VideoFrameMeasureSuccess['graphics'] {
  const probe = document.createElement('canvas');
  const created = probe.getContext('webgl2');
  if (!(created instanceof WebGL2RenderingContext)) {
    return { backend: 'unavailable', version: '', renderer: '', vendor: '' };
  }
  const ext = created.getExtension('WEBGL_debug_renderer_info');
  const renderer = ext
    ? String(created.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    : String(created.getParameter(created.RENDERER));
  const vendor = ext
    ? String(created.getParameter(ext.UNMASKED_VENDOR_WEBGL))
    : String(created.getParameter(created.VENDOR));
  const info = {
    backend: 'WebGL2',
    version: String(created.getParameter(created.VERSION)),
    renderer,
    vendor,
  };
  created.getExtension('WEBGL_lose_context')?.loseContext();
  return info;
}
