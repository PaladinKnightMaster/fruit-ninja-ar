import type { PointerState } from '@camera-slice/contracts';
import {
  SeededRandomSource,
  createPlayableSession,
  defaultGameConfig,
} from '@camera-slice/game-core';
import { DEBUG_HIDDEN_STYLE, createCameraCapture, captureVideoConstraints } from '@camera-slice/input-camera';
import { createFreshPointerGate, createMinimalMouseScene } from '@camera-slice/renderer-playcanvas';
import { createIndexTipVision, createIndexTipWorkerClient } from '@camera-slice/vision-mediapipe';
import type { IndexTipVision } from '@camera-slice/vision-mediapipe';
import { advancePlayableFrame } from './playable-frame';

/**
 * Dev-only page for `pnpm measure:phase4`. Not the product shell.
 * Times the live camera path: requestVideoFrameCallback, one frame in flight,
 * then either the main-thread landmarker or the vision worker.
 * `scene=fruit` times the playable scene's update-through-frameend while that
 * worker is in flight. The default scene is a 32×32 clear used for the
 * main-thread versus worker comparison. Capture size stays the camera
 * adapter's ideal 1280×720. Wall-clock numbers are not a CI budget.
 */

/**
 * What the adapter asked for, read from the adapter itself so this report
 * cannot silently claim a different size than the one requested.
 */
const REQUESTED_CAPTURE = captureVideoConstraints();
const CAPTURE_IDEAL_WIDTH = idealOf(REQUESTED_CAPTURE.width);
const CAPTURE_IDEAL_HEIGHT = idealOf(REQUESTED_CAPTURE.height);

/**
 * `ConstrainULong` is `number | ConstrainULongRange`, so only a range carries
 * `ideal`.
 *
 * A missing `ideal` throws rather than reporting `0`. A `0` here would land in
 * a performance report as a plausible-looking capture size, and a fabricated
 * measurement is worse than a failed measurement.
 */
function idealOf(constraint: MediaTrackConstraints['width']): number {
  if (typeof constraint === 'object' && constraint !== null && 'ideal' in constraint) {
    return constraint.ideal;
  }
  throw new Error('Camera capture constraint carries no ideal size to report.');
}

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
  captureIdealWidth: number;
  captureIdealHeight: number;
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
  /** `clear` is the 32×32 probe. `fruit` is the playable scene. */
  visualScene: 'clear' | 'fruit';
  /**
   * PlayCanvas update through `frameend` while a vision analyze is in flight,
   * after `steadySkipMs`, on frames that draw active fruit or hit feedback.
   */
  renderSimulation: TimingSummary;
  sceneFrames: number;
  framesWithActiveFruit: number;
  framesWithHitFeedback: number;
  framesWithFruitAndFeedback: number;
  framesWithVisionInFlight: number;
  maxFruitShown: number;
  maxSplitPairsShown: number;
  canvas: {
    cssWidth: number;
    cssHeight: number;
    width: number;
    height: number;
  };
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

  if (readScene() === 'fruit') {
    await runFruitScene({ vision, runtime, durationMs, steadySkipMs });
    return;
  }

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
  if (!video.hidden || video.style.cssText !== DEBUG_HIDDEN_STYLE) {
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
  const previewHidden = video.hidden === true && video.style.cssText === DEBUG_HIDDEN_STYLE;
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
    captureIdealWidth: CAPTURE_IDEAL_WIDTH,
    captureIdealHeight: CAPTURE_IDEAL_HEIGHT,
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
    visualScene: 'clear',
    renderSimulation: summarize([]),
    sceneFrames: 0,
    framesWithActiveFruit: 0,
    framesWithHitFeedback: 0,
    framesWithFruitAndFeedback: 0,
    framesWithVisionInFlight: 0,
    maxFruitShown: 0,
    maxSplitPairsShown: 0,
    canvas: {
      cssWidth: canvas.clientWidth,
      cssHeight: canvas.clientHeight,
      width: canvas.width,
      height: canvas.height,
    },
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
  if (result.visualScene === 'fruit') {
    if (result.sceneFrames < 1) {
      return 'the playable scene did not draw';
    }
    if (result.maxFruitShown < 1 || result.maxSplitPairsShown < 1) {
      return `playable scene fruit=${result.maxFruitShown} splits=${result.maxSplitPairsShown}`;
    }
    if (result.framesWithVisionInFlight < 1) {
      return 'vision was not in flight during the playable scene';
    }
    if (result.framesWithFruitAndFeedback < 1) {
      return 'active fruit and hit feedback were not on screen together';
    }
    if (result.renderSimulation.samples < 1) {
      return 'no render-plus-simulation sample drew the playable scene while vision was in flight';
    }
    if (result.canvas.cssWidth < 100 || result.canvas.cssHeight < 100) {
      return 'the playable scene canvas was not the viewport';
    }
  }
  return null;
}

function readScene(): 'clear' | 'fruit' {
  return new URLSearchParams(window.location.search).get('scene') === 'fruit' ? 'fruit' : 'clear';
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

/**
 * Playable scene while the vision worker is in flight.
 * The blade is a measurement path so the existing session keeps some fruit
 * active and slices others. It is not a collider and it does not change slash rules.
 */
async function runFruitScene(input: {
  vision: IndexTipVision;
  runtime: 'main' | 'worker';
  durationMs: number;
  steadySkipMs: number;
}): Promise<void> {
  const canvas = mountPlayableCanvas();
  await nextFrame();
  if (canvas.clientWidth < 100 || canvas.clientHeight < 100) {
    throw new Error('the playable scene canvas was not the viewport');
  }

  const session = createPlayableSession({
    clock: { nowMs: () => performance.now() },
    random: new SeededRandomSource(1),
  });
  const samples = createFreshPointerGate();
  const blade = createMeasurementBlade();
  const renderSamples: number[] = [];
  const sceneGaps: number[] = [];
  let lastSceneMs: number | null = null;
  const inputAges: number[] = [];
  const inputAgeTimes: number[] = [];
  const inferences: number[] = [];
  const inferenceTimes: number[] = [];
  const queueDepthSamples: number[] = [];
  let sceneFrames = 0;
  let framesWithActiveFruit = 0;
  let framesWithHitFeedback = 0;
  let framesWithFruitAndFeedback = 0;
  let framesWithVisionInFlight = 0;
  let maxFruitShown = 0;
  let maxSplitPairsShown = 0;
  let overlap = 0;
  let maxOverlap = 0;
  let maxQueueDepth = 0;
  let sourceTimestampFinite = true;
  let measureStart = 0;
  let recording = true;

  const scene = await createMinimalMouseScene(canvas, {
    recordUpdate(record) {
      const entered = performance.now();
      sceneFrames += 1;
      if (lastSceneMs !== null) {
        const gap = entered - lastSceneMs;
        if (Number.isFinite(gap) && gap >= 0) {
          sceneGaps.push(gap);
        }
      }
      lastSceneMs = entered;
      if (record.fruitShown > maxFruitShown) {
        maxFruitShown = record.fruitShown;
      }
      if (record.splitPairsShown > maxSplitPairsShown) {
        maxSplitPairsShown = record.splitPairsShown;
      }
      if (record.fruitShown > 0) {
        framesWithActiveFruit += 1;
      }
      if (record.splitPairsShown > 0) {
        framesWithHitFeedback += 1;
      }
      const both = record.fruitShown > 0 && record.splitPairsShown > 0;
      if (both) {
        framesWithFruitAndFeedback += 1;
      }
      const drawing = record.fruitShown > 0 || record.splitPairsShown > 0;
      const inFlight = overlap >= 1;
      if (inFlight) {
        framesWithVisionInFlight += 1;
      }
      if (!recording || measureStart === 0 || !drawing || !inFlight) {
        return;
      }
      const elapsed = performance.now() - measureStart;
      if (elapsed >= input.steadySkipMs && Number.isFinite(record.frameMs)) {
        renderSamples.push(record.frameMs);
      }
    },
  });

  scene.start(() => {
    const nowMs = performance.now();
    return advancePlayableFrame(session, samples.push(blade.at(nowMs)), nowMs).frame;
  });

  function sampleQueue(): void {
    queueDepthSamples.push(overlap);
    if (overlap > maxQueueDepth) {
      maxQueueDepth = overlap;
    }
  }

  const capture = createCameraCapture({
    async onFrame(frame) {
      overlap += 1;
      if (overlap > maxOverlap) {
        maxOverlap = overlap;
      }
      try {
        const observation = await input.vision.analyze(frame.video, frame.sourceTimestampMs);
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
        const inference = input.vision.lastInferenceMs();
        if (inference !== null && Number.isFinite(inference) && Number.isFinite(elapsed)) {
          inferences.push(inference);
          inferenceTimes.push(elapsed);
        }
      } finally {
        overlap -= 1;
      }
    },
  });

  try {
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

    measureStart = performance.now();
    sampleQueue();
    const queueTimer = setInterval(sampleQueue, 1_000);
    capture.watch();

    window.__phase4Progress = () => ({
      measuring: measureStart > 0,
      elapsedMs: measureStart > 0 ? performance.now() - measureStart : 0,
      queueDepth: overlap,
    });

    await sleep(input.durationMs);
    recording = false;
    clearInterval(queueTimer);
    sampleQueue();
    const previewHidden = video.hidden === true && video.style.cssText === DEBUG_HIDDEN_STYLE;
    const frameWidth = video.videoWidth;
    const frameHeight = video.videoHeight;
    const counts = capture.frameCounts();
    await capture.stop();

    const drainUntil = performance.now() + 5_000;
    while (overlap > 0 && performance.now() < drainUntil) {
      await sleep(50);
    }
    const inFlightAtEnd = overlap;
    await input.vision.stop();
    const graphics = readCanvasGraphics(canvas);
    const longRafGapsOver50Ms = sceneGaps.filter((gap) => gap > LONG_RAF_GAP_MS).length;
    const result: Phase4MeasureSuccess = {
      ok: true,
      runtime: input.runtime,
      scheduler: 'requestVideoFrameCallback',
      delegate: 'CPU',
      previewHidden,
      gameTexture: false,
      renderCallbackAwaitsInference: false,
      frameWidth,
      frameHeight,
      durationMs: input.durationMs,
      steadySkipMs: input.steadySkipMs,
      captureIdealWidth: CAPTURE_IDEAL_WIDTH,
      captureIdealHeight: CAPTURE_IDEAL_HEIGHT,
      maxOverlap,
      maxQueueDepth,
      inFlightAtEnd,
      queueDepthSamples,
      framesSubmitted: counts.submitted,
      framesSkipped: counts.skipped,
      inputAge: summarize(inputAges),
      inputAgeAfterWarmup: summarize(inputAges.slice(1)),
      inputAgeSteady: summarize(valuesAfter(inputAges, inputAgeTimes, input.steadySkipMs)),
      inference: summarize(inferences),
      inferenceAfterWarmup: summarize(inferences.slice(1)),
      inferenceSteady: summarize(valuesAfter(inferences, inferenceTimes, input.steadySkipMs)),
      rafInterval: summarize(sceneGaps),
      longRafGapsOver50Ms,
      rafFrames: sceneFrames,
      webglDraws: sceneFrames,
      graphics,
      resolution: {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio || 1,
      },
      userAgent: navigator.userAgent,
      sourceTimestampFinite,
      visualScene: 'fruit',
      renderSimulation: summarize(renderSamples),
      sceneFrames,
      framesWithActiveFruit,
      framesWithHitFeedback,
      framesWithFruitAndFeedback,
      framesWithVisionInFlight,
      maxFruitShown,
      maxSplitPairsShown,
      canvas: {
        cssWidth: canvas.clientWidth,
        cssHeight: canvas.clientHeight,
        width: canvas.width,
        height: canvas.height,
      },
    };
    const reason = failureReason(result);
    if (reason) {
      publishFailure(reason);
      return;
    }
    window.__phase4Measure = result;
  } finally {
    scene.dispose();
  }
}

function mountPlayableCanvas(): HTMLCanvasElement {
  const style = document.createElement('style');
  style.textContent =
    'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#14171c}#game{position:fixed;inset:0;display:block;width:100%;height:100%;touch-action:none}';
  document.head.append(style);
  const canvas = document.createElement('canvas');
  canvas.id = 'game';
  document.body.append(canvas);
  return canvas;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

function readCanvasGraphics(canvas: HTMLCanvasElement): Phase4MeasureSuccess['graphics'] {
  const gl = canvas.getContext('webgl2');
  if (!(gl instanceof WebGL2RenderingContext)) {
    return { backend: 'unavailable', version: '', renderer: '', vendor: '' };
  }
  return readGraphics(gl);
}

/**
 * Left-side slash for the fruit-scene measurement.
 * Fruit spawn across the playfield, so fruit on the right stay active while
 * fruit on the left can be sliced by the existing session.
 */
function createMeasurementBlade(): { at(nowMs: number): PointerState } {
  let previous = { x: 0.12, y: 0.85, t: 0 };
  let primed = false;
  return {
    at(nowMs: number): PointerState {
      const xPeriod = 180;
      const xPhase = positiveModulo(nowMs, xPeriod * 2);
      const across = xPhase <= xPeriod ? xPhase / xPeriod : 1 - (xPhase - xPeriod) / xPeriod;
      const x = 0.12 + 0.3 * across;
      const ySpan = 2_000;
      const yPhase = positiveModulo(nowMs, ySpan);
      const yAcross = yPhase <= ySpan / 2 ? yPhase / (ySpan / 2) : 1 - (yPhase - ySpan / 2) / (ySpan / 2);
      const y = 0.15 + 0.75 * yAcross;
      const dt = nowMs - previous.t;
      const dx = x - previous.x;
      const dy = y - previous.y;
      const speed = dt > 0 ? Math.hypot(dx, dy) / dt : 0;
      const continuous = primed && dt > 0 && dt <= defaultGameConfig.tracking.maxContinuousGapMs;
      const pointer: PointerState = {
        sourceTimestampMs: nowMs,
        processedTimestampMs: nowMs,
        position: { x, y },
        previousPosition: { x: previous.x, y: previous.y },
        velocity: { x: dt > 0 ? dx / dt : 0, y: dt > 0 ? dy / dt : 0 },
        speed,
        confidence: 1,
        trackingState: 'tracked',
        tipVisibility: null,
        handScaleM: null,
        continuous,
        slashActive: continuous && speed >= defaultGameConfig.slash.minSpeed,
      };
      previous = { x, y, t: nowMs };
      primed = true;
      return pointer;
    },
  };
}

function positiveModulo(value: number, span: number): number {
  if (!(span > 0) || !Number.isFinite(value)) {
    return 0;
  }
  const wrapped = value % span;
  return wrapped < 0 ? wrapped + span : wrapped;
}
