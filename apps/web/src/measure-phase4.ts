import { createCameraCapture } from '@camera-slice/input-camera';
import { createIndexTipVision, createIndexTipWorkerClient } from '@camera-slice/vision-mediapipe';
import type { IndexTipVision } from '@camera-slice/vision-mediapipe';

/**
 * Dev-only page for `pnpm measure:phase4`. Not the product shell.
 * Times the live camera path: requestVideoFrameCallback, one frame in flight,
 * then either the main-thread landmarker or the vision worker.
 * Capture size stays the camera adapter's ideal 640×480. Wall-clock numbers
 * are not a CI budget.
 */

interface TimingSummary {
  samples: number;
  medianMs: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
}

interface Phase4MeasureSuccess {
  ok: true;
  runtime: 'main' | 'worker';
  scheduler: 'requestVideoFrameCallback';
  delegate: 'CPU';
  previewHidden: boolean;
  gameTexture: false;
  renderCallbackAwaitsInference: false;
  frameWidth: number;
  frameHeight: number;
  durationMs: number;
  steadySkipMs: number;
  captureIdealWidth: 640;
  captureIdealHeight: 480;
  maxOverlap: number;
  maxQueueDepth: number;
  inFlightAtEnd: number;
  queueDepthSamples: number[];
  framesSubmitted: number;
  framesSkipped: number;
  inputAge: TimingSummary;
  inputAgeAfterWarmup: TimingSummary;
  inputAgeSteady: TimingSummary;
  inference: TimingSummary;
  inferenceAfterWarmup: TimingSummary;
  inferenceSteady: TimingSummary;
  rafInterval: TimingSummary;
  longRafGapsOver50Ms: number;
  rafFrames: number;
  webglDraws: number;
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
  sourceTimestampFinite: boolean;
}

interface Phase4MeasureFailure {
  ok: false;
  reason: string;
}

interface Phase4Progress {
  measuring: boolean;
  elapsedMs: number;
  queueDepth: number;
}

declare global {
  interface Window {
    __phase4Measure?: Phase4MeasureSuccess | Phase4MeasureFailure;
    __phase4Progress?: () => Phase4Progress;
  }
}

const LONG_RAF_GAP_MS = 50;

function publishFailure(reason: string): void {
  window.__phase4Measure = { ok: false, reason };
}

window.__phase4Progress = () => ({
  measuring: false,
  elapsedMs: 0,
  queueDepth: 0,
});

void run().catch((error: unknown) => {
  publishFailure(error instanceof Error ? error.message : 'measure page failed');
});

async function run(): Promise<void> {
  const runtime = readRuntime();
  const durationMs = readPositive('durationMs', 8_000);
  const steadySkipMs = readNonNegative('steadySkipMs', 0);
  const vision: IndexTipVision =
    runtime === 'worker' ? createIndexTipWorkerClient() : createIndexTipVision();
  await vision.start();

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const gl = canvas.getContext('webgl2');

  const inputAges: number[] = [];
  const inputAgeTimes: number[] = [];
  const inferences: number[] = [];
  const inferenceTimes: number[] = [];
  const rafIntervals: number[] = [];
  const queueDepthSamples: number[] = [];
  let overlap = 0;
  let maxOverlap = 0;
  let maxQueueDepth = 0;
  let rafFrames = 0;
  let webglDraws = 0;
  let lastCallbackMs: number | null = null;
  let sourceTimestampFinite = true;
  let measureStart = 0;
  let rafHandle = 0;

  window.__phase4Progress = () => ({
    measuring: measureStart > 0,
    elapsedMs: measureStart > 0 ? performance.now() - measureStart : 0,
    queueDepth: overlap,
  });

  function sampleQueue(): void {
    queueDepthSamples.push(overlap);
    if (overlap > maxQueueDepth) {
      maxQueueDepth = overlap;
    }
  }

  function onRaf(): void {
    // `requestAnimationFrame`'s timestamp stays on the vsync even when the
    // callback runs late. The gap between callback entry times shows whether
    // inference blocked the thread that draws.
    const started = performance.now();
    rafFrames += 1;
    if (lastCallbackMs !== null) {
      const gap = started - lastCallbackMs;
      if (Number.isFinite(gap) && gap >= 0) {
        rafIntervals.push(gap);
      }
    }
    lastCallbackMs = started;
    if (gl) {
      gl.clearColor(0.08, 0.09, 0.11, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      webglDraws += 1;
    }
    rafHandle = requestAnimationFrame(onRaf);
  }

  rafHandle = requestAnimationFrame(onRaf);

  const capture = createCameraCapture({
    async onFrame(frame) {
      overlap += 1;
      if (overlap > maxOverlap) {
        maxOverlap = overlap;
      }
      try {
        const observation = await vision.analyze(frame.video, frame.sourceTimestampMs);
        const processedMs = performance.now();
        if (!Number.isFinite(frame.sourceTimestampMs)) {
          sourceTimestampFinite = false;
          return;
        }
        if (!observation || measureStart === 0) {
          return;
        }
        const age = processedMs - frame.sourceTimestampMs;
        const elapsed = processedMs - measureStart;
        if (Number.isFinite(age) && Number.isFinite(elapsed)) {
          inputAges.push(age);
          inputAgeTimes.push(elapsed);
        }
        const inference = vision.lastInferenceMs();
        if (inference !== null && Number.isFinite(inference) && Number.isFinite(elapsed)) {
          inferences.push(inference);
          inferenceTimes.push(elapsed);
        }
      } finally {
        overlap -= 1;
      }
    },
  });

  await capture.open();
  const video = capture.video;
  if (!video) {
    throw new Error('camera video was not created');
  }
  if (!video.hidden || video.style.cssText !== '') {
    throw new Error('camera preview was visible without the debug flag');
  }
  if (typeof video.requestVideoFrameCallback !== 'function') {
    throw new Error('requestVideoFrameCallback is missing');
  }

  measureStart = performance.now();
  sampleQueue();
  const queueTimer = setInterval(sampleQueue, 1_000);
  capture.watch();

  await sleep(durationMs);
  clearInterval(queueTimer);
  sampleQueue();
  const previewHidden = video.hidden === true && video.style.cssText === '';
  const frameWidth = video.videoWidth;
  const frameHeight = video.videoHeight;
  const counts = capture.frameCounts();
  const graphics = readGraphics(gl);
  await capture.stop();

  const drainUntil = performance.now() + 5_000;
  while (overlap > 0 && performance.now() < drainUntil) {
    await sleep(50);
  }
  const inFlightAtEnd = overlap;

  cancelAnimationFrame(rafHandle);
  await vision.stop();
  if (gl) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  const longRafGapsOver50Ms = rafIntervals.filter((gap) => gap > LONG_RAF_GAP_MS).length;
  const result: Phase4MeasureSuccess = {
    ok: true,
    runtime,
    scheduler: 'requestVideoFrameCallback',
    delegate: 'CPU',
    previewHidden,
    gameTexture: false,
    renderCallbackAwaitsInference: false,
    frameWidth,
    frameHeight,
    durationMs,
    steadySkipMs,
    captureIdealWidth: 640,
    captureIdealHeight: 480,
    maxOverlap,
    maxQueueDepth,
    inFlightAtEnd,
    queueDepthSamples,
    framesSubmitted: counts.submitted,
    framesSkipped: counts.skipped,
    inputAge: summarize(inputAges),
    inputAgeAfterWarmup: summarize(inputAges.slice(1)),
    inputAgeSteady: summarize(valuesAfter(inputAges, inputAgeTimes, steadySkipMs)),
    inference: summarize(inferences),
    inferenceAfterWarmup: summarize(inferences.slice(1)),
    inferenceSteady: summarize(valuesAfter(inferences, inferenceTimes, steadySkipMs)),
    rafInterval: summarize(rafIntervals),
    longRafGapsOver50Ms,
    rafFrames,
    webglDraws,
    graphics,
    resolution: {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
    },
    userAgent: navigator.userAgent,
    sourceTimestampFinite,
  };

  const reason = failureReason(result);
  if (reason) {
    publishFailure(reason);
    return;
  }
  window.__phase4Measure = result;
}

function failureReason(result: Phase4MeasureSuccess): string | null {
  if (!result.previewHidden || result.gameTexture !== false) {
    return 'the measured video was visible or used as a game texture';
  }
  if (result.frameWidth < 1 || result.frameHeight < 1) {
    return 'camera frame had no size';
  }
  if (!result.sourceTimestampFinite) {
    return 'source timestamps were not finite';
  }
  if (result.maxOverlap > 1 || result.maxQueueDepth > 1) {
    return `frame queue grew beyond one in flight (overlap ${result.maxOverlap}, depth ${result.maxQueueDepth})`;
  }
  if (result.inFlightAtEnd !== 0) {
    return `a frame was still in flight after the camera stopped (${result.inFlightAtEnd})`;
  }
  if (result.inputAge.samples < 1 || result.inference.samples < 1) {
    return `sample counts age=${result.inputAge.samples} inference=${result.inference.samples}`;
  }
  if (result.graphics.backend !== 'WebGL2') {
    return `graphics backend ${result.graphics.backend}`;
  }
  if (result.rafFrames < 1 || result.webglDraws < 1) {
    return 'the render loop did not draw';
  }
  return null;
}

function readRuntime(): 'main' | 'worker' {
  const value = new URLSearchParams(window.location.search).get('runtime');
  return value === 'main' ? 'main' : 'worker';
}

function readPositive(name: string, fallback: number): number {
  const value = Number(new URLSearchParams(window.location.search).get(name));
  if (!Number.isFinite(value) || value < 1) {
    return fallback;
  }
  return value;
}

function readNonNegative(name: string, fallback: number): number {
  const value = Number(new URLSearchParams(window.location.search).get(name));
  if (!Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

function valuesAfter(values: readonly number[], times: readonly number[], skipMs: number): number[] {
  const kept: number[] = [];
  for (let index = 0; index < values.length; index += 1) {
    const time = times[index];
    const value = values[index];
    if (time === undefined || value === undefined || time < skipMs) {
      continue;
    }
    kept.push(value);
  }
  return kept;
}

function summarize(samples: readonly number[]): TimingSummary {
  if (samples.length === 0) {
    return { samples: 0, medianMs: 0, p95Ms: 0, minMs: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil(0.95 * sorted.length) - 1));
  return {
    samples: sorted.length,
    medianMs,
    p95Ms: sorted[rank] ?? 0,
    minMs: sorted[0] ?? 0,
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

function readGraphics(gl: WebGL2RenderingContext | null): Phase4MeasureSuccess['graphics'] {
  if (!gl) {
    return { backend: 'unavailable', version: '', renderer: '', vendor: '' };
  }
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = ext
    ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    : String(gl.getParameter(gl.RENDERER));
  const vendor = ext
    ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL))
    : String(gl.getParameter(gl.VENDOR));
  return {
    backend: 'WebGL2',
    version: String(gl.getParameter(gl.VERSION)),
    renderer,
    vendor,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
