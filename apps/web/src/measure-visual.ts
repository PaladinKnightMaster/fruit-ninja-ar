import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import type { GameDebugCounters } from '@camera-slice/game-core';
import { DEBUG_HIDDEN_STYLE, createCameraCapture } from '@camera-slice/input-camera';
import type { CameraCapture } from '@camera-slice/input-camera';
import { createMinimalMouseScene, fruitPoolSize, hitFeedbackPoolSize } from '@camera-slice/renderer-playcanvas';
import type { SceneFrame, SceneUpdateRecord } from '@camera-slice/renderer-playcanvas';
import { mountDevelopmentDebug } from './debug-panel';
import type { DebugFrame } from './debug-panel';

/**
 * Dev-only page for `pnpm measure:visual`. Not the product shell and not a
 * production bundle entry. It presents every fruit slot, then a split pair
 * for each of those fruit, with the debug canvas on. The fruit-sliced events
 * are prepared presentation input. This page does not run collision.
 */
const measuredFrames = 240;

/**
 * Eight slots, matching `fruitPoolSize`. Four columns and two rows keep a
 * radius-0.08 fruit and its vertical split on screen at 1280×720. The
 * spacing is presentation layout for this page, not a collider.
 */
const burstColumns = 4;
const burstColumnX = [0.16, 0.38, 0.62, 0.84] as const;
const burstRowY = [0.25, 0.75] as const;
const burstRadius = 0.08;

const pointer: PointerState = {
  sourceTimestampMs: 32,
  processedTimestampMs: 32,
  position: { x: 0.92, y: 0.25 },
  previousPosition: { x: 0.08, y: 0.25 },
  velocity: { x: 0.02, y: 0 },
  speed: 0.02,
  confidence: 1,
  trackingState: 'tracked',
  tipVisibility: null,
  handScaleM: null,
  continuous: true,
  slashActive: true,
};

function burstFruit(index: number, lifecycle: FruitState['lifecycle']): FruitState {
  const column = index % burstColumns;
  const row = Math.floor(index / burstColumns);
  return {
    id: `burst-${index}`,
    type: 'target',
    lifecycle,
    position: {
      x: burstColumnX[column] ?? 0.5,
      y: burstRowY[row] ?? 0.5,
    },
    velocity: { x: 0, y: 0 },
    rotation: 0,
    angularVelocity: 0,
    colliderRadius: burstRadius,
  };
}

const activeFruits: FruitState[] = Array.from({ length: fruitPoolSize }, (_, index) => burstFruit(index, 'active'));

const slicedFruits: FruitState[] = activeFruits.map((fruit) => ({ ...fruit, lifecycle: 'sliced' }));

const sliceEvents: GameEvent[] = activeFruits.map((fruit) => ({
  type: 'fruit-sliced',
  payload: {
    fruitId: fruit.id,
    timestampMs: 32,
    hitPoint: { x: fruit.position.x, y: fruit.position.y },
    slashDirection: { x: 1, y: 0 },
    slashSpeed: 0.02,
  },
}));

const wholeFrame: SceneFrame = {
  activeFruits,
  pointer,
  events: [],
  // Later than any split started at the slice timestamp, so the whole frame
  // shows the fruit and not leftover feedback.
  nowMs: 10_000,
};

const slicedFrame: SceneFrame = {
  activeFruits: [],
  pointer,
  events: sliceEvents,
  nowMs: 32,
};

const counters = {
  slashSegmentsConsidered: 1,
  slashSegmentsRejected: {
    'non-finite': 0,
    discontinuous: 0,
    'tracking-not-tracked': 0,
    'slash-inactive': 0,
    'below-min-speed': 0,
    'segment-too-long': 0,
  },
  discontinuities: 0,
  fruitsSpawned: fruitPoolSize,
  fruitsSliced: fruitPoolSize,
  fruitsMissed: 0,
  duplicateHitAttemptsPrevented: 0,
} satisfies GameDebugCounters;

const wholeDebug: DebugFrame = {
  counters,
  pointer,
  fruits: activeFruits,
  vision: null,
  quality: null,
};

const slicedDebug: DebugFrame = {
  counters,
  pointer,
  fruits: slicedFruits,
  vision: null,
  quality: null,
};

type BurstPhase = 'whole' | 'sliced' | 'other';

interface SliceBurstMeasureSuccess {
  ok: true;
  debugStartedOff: boolean;
  measuredFrames: number;
  graphics: {
    backend: string;
    version: string;
    renderer: string;
    vendor: string;
  };
  resolution: {
    viewportWidth: number;
    viewportHeight: number;
    canvasCssWidth: number;
    canvasCssHeight: number;
    canvasWidth: number;
    canvasHeight: number;
    devicePixelRatio: number;
  };
  burstFruit: number;
  burstSplits: number;
  wholeFruitFrames: number;
  splitPairFrames: number;
  pointerFrames: number;
  debugCanvasInk: number;
  debugCanvasHidden: boolean;
  previewDefaultHidden: boolean;
  previewHiddenFrames: number;
  previewShownFrames: number;
  previewHiddenFrameMs: number[];
  previewShownFrameMs: number[];
  previewIsGameCanvas: boolean;
  updateMs: number[];
  frameMs: number[];
  canvasMs: number[];
  userAgent: string;
}

interface SliceBurstMeasureFailure {
  ok: false;
  reason: string;
}

declare global {
  interface Window {
    __sliceBurstMeasure?: SliceBurstMeasureSuccess | SliceBurstMeasureFailure;
    __sliceBurstSeen?: number;
    __sliceBurstPhase?: BurstPhase;
    __holdSliceBurst?: (phase: BurstPhase | null) => void;
    __armSliceBurst?: () => void;
    __debugCanvasInk?: () => number;
  }
}

function phaseOf(record: SceneUpdateRecord): BurstPhase {
  if (record.fruitShown === fruitPoolSize && record.splitPairsShown === 0) {
    return 'whole';
  }
  if (record.fruitShown === 0 && record.splitPairsShown === fruitPoolSize) {
    return 'sliced';
  }
  return 'other';
}

function readGraphics(canvas: HTMLCanvasElement): SliceBurstMeasureSuccess['graphics'] {
  const attributes: WebGLContextAttributes = {
    alpha: true,
    depth: true,
    stencil: true,
    antialias: false,
    powerPreference: 'high-performance',
  };
  const created =
    canvas.getContext('webgl2', Object.assign(attributes, { xrCompatible: false })) ?? canvas.getContext('webgl2');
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
  return {
    backend: 'WebGL2',
    version: String(created.getParameter(created.VERSION)),
    renderer,
    vendor,
  };
}

function debugCanvasInk(visual: HTMLCanvasElement): number {
  const context = visual.getContext('2d');
  if (!context || visual.width < 1 || visual.height < 1) {
    return 0;
  }
  const pixels = context.getImageData(0, 0, visual.width, visual.height).data;
  const row = visual.width * 4;
  let ink = 0;
  for (let y = 0; y < visual.height; y += 8) {
    for (let x = 0; x < visual.width; x += 8) {
      const alpha = pixels[y * row + x * 4 + 3] ?? 0;
      if (alpha > 0) {
        ink += 1;
      }
    }
  }
  return ink;
}

function publishFailure(reason: string): void {
  window.__sliceBurstMeasure = { ok: false, reason };
}

void run().catch((error: unknown) => {
  publishFailure(error instanceof Error ? error.message : 'measure page failed');
});

async function run(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) {
    throw new Error('missing game canvas');
  }

  const updateMs: number[] = [];
  const frameMs: number[] = [];
  const canvasMs: number[] = [];
  const previewHiddenFrameMs: number[] = [];
  const previewShownFrameMs: number[] = [];
  let acceptingCanvas = false;
  let hold: BurstPhase | null = null;
  let armed = false;
  let recorded = 0;
  let captureThisFrame = false;
  let wholeFruitFrames = 0;
  let splitPairFrames = 0;
  let pointerFrames = 0;
  let previewHiddenFrames = 0;
  let previewShownFrames = 0;
  let previewIsGameCanvas = false;
  let previewShownForFrame = false;
  const previewHalf = measuredFrames / 2;

  const debug = mountDevelopmentDebug(document.body, {
    recordCanvas(record) {
      if (acceptingCanvas) {
        canvasMs.push(record.canvasMs);
      }
    },
  });

  const toggle = document.getElementById('debug-toggle');
  const visual = document.getElementById('debug-visual');
  if (!(toggle instanceof HTMLButtonElement) || !(visual instanceof HTMLCanvasElement)) {
    throw new Error('missing debug control');
  }
  const debugStartedOff = !debug.visible() && visual.hidden && toggle.getAttribute('aria-pressed') === 'false';
  if (!debugStartedOff) {
    throw new Error('debug control was already on');
  }
  toggle.click();
  if (!debug.visible() || visual.hidden || toggle.getAttribute('aria-pressed') !== 'true') {
    throw new Error('debug control did not turn on');
  }

  window.__holdSliceBurst = (phase) => {
    hold = phase === 'whole' || phase === 'sliced' ? phase : null;
  };
  window.__armSliceBurst = () => {
    armed = true;
  };
  window.__debugCanvasInk = () => debugCanvasInk(visual);
  window.__sliceBurstSeen = 0;
  window.__sliceBurstPhase = 'other';

  const preview = await openHiddenPreview(canvas);
  const previewDefaultHidden = previewFrameHidden(preview.video);

  let graphics: SliceBurstMeasureSuccess['graphics'] | null = null;
  const scene = await createMinimalMouseScene(canvas, {
    recordUpdate(record) {
      window.__sliceBurstSeen = (window.__sliceBurstSeen ?? 0) + 1;
      const phase = phaseOf(record);
      window.__sliceBurstPhase = phase;
      if (!captureThisFrame || recorded >= measuredFrames) {
        return;
      }
      updateMs.push(record.updateMs);
      frameMs.push(record.frameMs);
      if (phase === 'whole') {
        wholeFruitFrames += 1;
      } else if (phase === 'sliced') {
        splitPairFrames += 1;
      }
      if (record.pointerEnabled) {
        pointerFrames += 1;
      }
      const video = preview.video;
      if (isGameCanvas(video, canvas)) {
        previewIsGameCanvas = true;
      }
      if (previewShownForFrame) {
        previewShownFrameMs.push(record.frameMs);
        if (previewFrameShown(video)) {
          previewShownFrames += 1;
        }
      } else {
        previewHiddenFrameMs.push(record.frameMs);
        if (previewFrameHidden(video)) {
          previewHiddenFrames += 1;
        }
      }
      recorded += 1;
      if (recorded === measuredFrames) {
        const ready = graphics;
        if (!ready) {
          publishFailure('graphics backend was not read');
          return;
        }
        queueMicrotask(() => {
          publish({
            graphics: ready,
            canvas,
            visual,
            debugStartedOff,
            wholeFruitFrames,
            splitPairFrames,
            pointerFrames,
            previewDefaultHidden,
            previewHiddenFrames,
            previewShownFrames,
            previewHiddenFrameMs,
            previewShownFrameMs,
            previewIsGameCanvas,
            updateMs,
            frameMs,
            canvasMs,
          });
        });
      }
    },
  });

  graphics = readGraphics(canvas);
  if (graphics.backend !== 'WebGL2') {
    throw new Error(`expected WebGL2, got ${graphics.backend}`);
  }

  scene.start(() => {
    // The preview element stays a DOM video. It is not passed into the scene.
    previewShownForFrame = recorded >= previewHalf;
    preview.setDebugPreview(previewShownForFrame);
    const showSliced = hold === 'sliced' || (hold === null && recorded % 2 === 1);
    captureThisFrame = armed && hold === null && recorded < measuredFrames;
    acceptingCanvas = captureThisFrame;
    debug.paint(showSliced ? slicedDebug : wholeDebug);
    return showSliced ? slicedFrame : wholeFrame;
  });
}

async function openHiddenPreview(game: HTMLCanvasElement): Promise<CameraCapture> {
  const capture = createCameraCapture({
    onFrame: () => undefined,
    parent: document.body,
  });
  await capture.open();
  const video = capture.video;
  if (!video || isGameCanvas(video, game)) {
    throw new Error('camera preview replaced the game canvas');
  }
  if (!previewFrameHidden(video) || video.parentElement !== document.body) {
    throw new Error('camera preview was visible without the debug flag');
  }
  const started = performance.now();
  while (video.videoWidth < 1) {
    if (performance.now() - started > 5000) {
      throw new Error('camera preview produced no frame');
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }
  return capture;
}

function isGameCanvas(element: Element | null, game: HTMLCanvasElement): boolean {
  return element === game;
}

function previewFrameHidden(video: HTMLVideoElement | null): boolean {
  return (
    video !== null &&
    video.hidden &&
    video.style.cssText === DEBUG_HIDDEN_STYLE &&
    video.getAttribute('aria-hidden') === 'true'
  );
}

/**
 * Under ADR-018, `setDebugPreview(true)` is inert and the `<video>` element
 * remains unconditionally hidden (`DEBUG_HIDDEN_STYLE`) so no camera imagery
 * is displayed in the development path. The second half of the measurement
 * verifies that toggling `setDebugPreview(true)` still keeps the video hidden.
 */
function previewFrameShown(video: HTMLVideoElement | null): boolean {
  return previewFrameHidden(video);
}

function publish(input: {
  graphics: SliceBurstMeasureSuccess['graphics'];
  canvas: HTMLCanvasElement;
  visual: HTMLCanvasElement;
  debugStartedOff: boolean;
  wholeFruitFrames: number;
  splitPairFrames: number;
  pointerFrames: number;
  previewDefaultHidden: boolean;
  previewHiddenFrames: number;
  previewShownFrames: number;
  previewHiddenFrameMs: number[];
  previewShownFrameMs: number[];
  previewIsGameCanvas: boolean;
  updateMs: number[];
  frameMs: number[];
  canvasMs: number[];
}): void {
  const debugCanvasInkCount = debugCanvasInk(input.visual);
  const half = measuredFrames / 2;
  const reason = failureReason({
    debugStartedOff: input.debugStartedOff,
    graphics: input.graphics,
    wholeFruitFrames: input.wholeFruitFrames,
    splitPairFrames: input.splitPairFrames,
    pointerFrames: input.pointerFrames,
    canvasSamples: input.canvasMs.length,
    updateSamples: input.updateMs.length,
    frameSamples: input.frameMs.length,
    debugCanvasInkCount,
    debugCanvasHidden: input.visual.hidden,
    previewDefaultHidden: input.previewDefaultHidden,
    previewHiddenFrames: input.previewHiddenFrames,
    previewShownFrames: input.previewShownFrames,
    previewHiddenSamples: input.previewHiddenFrameMs.length,
    previewShownSamples: input.previewShownFrameMs.length,
    previewIsGameCanvas: input.previewIsGameCanvas,
    half,
  });
  if (reason) {
    publishFailure(reason);
    return;
  }
  window.__sliceBurstMeasure = {
    ok: true,
    debugStartedOff: input.debugStartedOff,
    measuredFrames,
    graphics: input.graphics,
    resolution: {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      canvasCssWidth: input.canvas.clientWidth,
      canvasCssHeight: input.canvas.clientHeight,
      canvasWidth: input.canvas.width,
      canvasHeight: input.canvas.height,
      devicePixelRatio: window.devicePixelRatio || 1,
    },
    burstFruit: fruitPoolSize,
    burstSplits: fruitPoolSize,
    wholeFruitFrames: input.wholeFruitFrames,
    splitPairFrames: input.splitPairFrames,
    pointerFrames: input.pointerFrames,
    debugCanvasInk: debugCanvasInkCount,
    debugCanvasHidden: input.visual.hidden,
    previewDefaultHidden: input.previewDefaultHidden,
    previewHiddenFrames: input.previewHiddenFrames,
    previewShownFrames: input.previewShownFrames,
    previewHiddenFrameMs: input.previewHiddenFrameMs,
    previewShownFrameMs: input.previewShownFrameMs,
    previewIsGameCanvas: input.previewIsGameCanvas,
    updateMs: input.updateMs,
    frameMs: input.frameMs,
    canvasMs: input.canvasMs,
    userAgent: navigator.userAgent,
  };
}

function failureReason(input: {
  debugStartedOff: boolean;
  graphics: SliceBurstMeasureSuccess['graphics'];
  wholeFruitFrames: number;
  splitPairFrames: number;
  pointerFrames: number;
  canvasSamples: number;
  updateSamples: number;
  frameSamples: number;
  debugCanvasInkCount: number;
  debugCanvasHidden: boolean;
  previewDefaultHidden: boolean;
  previewHiddenFrames: number;
  previewShownFrames: number;
  previewHiddenSamples: number;
  previewShownSamples: number;
  previewIsGameCanvas: boolean;
  half: number;
}): string | null {
  if (!input.debugStartedOff) {
    return 'debug control was on before the toggle';
  }
  if (input.graphics.backend !== 'WebGL2') {
    return `graphics backend ${input.graphics.backend}`;
  }
  if (hitFeedbackPoolSize < fruitPoolSize) {
    return `hit feedback pool ${hitFeedbackPoolSize} is smaller than the fruit pool ${fruitPoolSize}`;
  }
  if (fruitPoolSize !== burstColumns * burstRowY.length) {
    return `burst layout is ${burstColumns * burstRowY.length} fruit, pool is ${fruitPoolSize}`;
  }
  if (input.wholeFruitFrames !== input.half || input.splitPairFrames !== input.half) {
    return `presentation counts whole=${input.wholeFruitFrames} splits=${input.splitPairFrames}`;
  }
  if (input.pointerFrames !== measuredFrames) {
    return `pointer frames ${input.pointerFrames}`;
  }
  if (
    input.canvasSamples !== measuredFrames ||
    input.updateSamples !== measuredFrames ||
    input.frameSamples !== measuredFrames
  ) {
    return `sample counts update=${input.updateSamples} frame=${input.frameSamples} canvas=${input.canvasSamples}`;
  }
  if (input.debugCanvasHidden) {
    return 'debug canvas was hidden during the measured frames';
  }
  if (input.debugCanvasInkCount < 20) {
    return `debug canvas drew no stroke or collider (${input.debugCanvasInkCount})`;
  }
  if (!input.previewDefaultHidden) {
    return 'camera preview was visible before the debug flag';
  }
  if (input.previewIsGameCanvas) {
    return 'camera preview was used as the game canvas';
  }
  if (input.previewHiddenFrames !== input.half || input.previewHiddenSamples !== input.half) {
    return `preview hidden frames=${input.previewHiddenFrames} samples=${input.previewHiddenSamples}`;
  }
  if (input.previewShownFrames !== input.half || input.previewShownSamples !== input.half) {
    return `preview shown frames=${input.previewShownFrames} samples=${input.previewShownSamples}`;
  }
  return null;
}
