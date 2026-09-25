import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import type { GameDebugCounters } from '@camera-slice/game-core';
import { createMinimalMouseScene } from '@camera-slice/renderer-playcanvas';
import type { SceneFrame, SceneUpdateRecord } from '@camera-slice/renderer-playcanvas';
import { mountDevelopmentDebug } from './debug-panel';
import type { DebugFrame } from './debug-panel';

/**
 * Dev-only page for `pnpm measure:visual`. Not the product shell and not a
 * production bundle entry. It presents one pooled target, then that target's
 * two slice halves, with the debug canvas on. The fruit-sliced event is a
 * prepared presentation input. This page does not run collision.
 */
const measuredFrames = 240;

const pointer: PointerState = {
  sourceTimestampMs: 32,
  processedTimestampMs: 32,
  position: { x: 0.85, y: 0.5 },
  previousPosition: { x: 0.15, y: 0.5 },
  velocity: { x: 0.02, y: 0 },
  speed: 0.02,
  confidence: 1,
  trackingState: 'tracked',
  continuous: true,
  slashActive: true,
};

const activeFruit: FruitState = {
  id: 'pooled-target',
  type: 'target',
  lifecycle: 'active',
  position: { x: 0.5, y: 0.5 },
  velocity: { x: 0, y: 0 },
  rotation: 0,
  angularVelocity: 0,
  colliderRadius: 0.08,
};

const slicedFruit: FruitState = {
  ...activeFruit,
  lifecycle: 'sliced',
};

const sliceEvent: GameEvent = {
  type: 'fruit-sliced',
  payload: {
    fruitId: 'pooled-target',
    timestampMs: 32,
    hitPoint: { x: 0.5, y: 0.5 },
    slashDirection: { x: 1, y: 0 },
    slashSpeed: 0.02,
  },
};

const wholeFrame: SceneFrame = {
  fruits: [activeFruit],
  pointer,
  events: [],
};

const slicedFrame: SceneFrame = {
  fruits: [slicedFruit],
  pointer,
  events: [sliceEvent],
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
  fruitsSliced: 1,
  fruitsMissed: 0,
  duplicateHitAttemptsPrevented: 0,
} satisfies GameDebugCounters;

const wholeDebug: DebugFrame = {
  counters,
  pointer,
  fruits: [activeFruit],
};

const slicedDebug: DebugFrame = {
  counters,
  pointer,
  fruits: [slicedFruit],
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
  wholeTargetFrames: number;
  slicedHalfFrames: number;
  pointerFrames: number;
  debugCanvasInk: number;
  debugCanvasHidden: boolean;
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
  if (record.targetEnabled && !record.sliceHalfAEnabled && !record.sliceHalfBEnabled) {
    return 'whole';
  }
  if (!record.targetEnabled && record.sliceHalfAEnabled && record.sliceHalfBEnabled) {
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
  let acceptingCanvas = false;
  let hold: BurstPhase | null = null;
  let armed = false;
  let recorded = 0;
  let captureThisFrame = false;
  let wholeTargetFrames = 0;
  let slicedHalfFrames = 0;
  let pointerFrames = 0;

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
        wholeTargetFrames += 1;
      } else if (phase === 'sliced') {
        slicedHalfFrames += 1;
      }
      if (record.pointerEnabled) {
        pointerFrames += 1;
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
            wholeTargetFrames,
            slicedHalfFrames,
            pointerFrames,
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
    const showSliced = hold === 'sliced' || (hold === null && recorded % 2 === 1);
    captureThisFrame = armed && hold === null && recorded < measuredFrames;
    acceptingCanvas = captureThisFrame;
    debug.paint(showSliced ? slicedDebug : wholeDebug);
    return showSliced ? slicedFrame : wholeFrame;
  });
}

function publish(input: {
  graphics: SliceBurstMeasureSuccess['graphics'];
  canvas: HTMLCanvasElement;
  visual: HTMLCanvasElement;
  debugStartedOff: boolean;
  wholeTargetFrames: number;
  slicedHalfFrames: number;
  pointerFrames: number;
  updateMs: number[];
  frameMs: number[];
  canvasMs: number[];
}): void {
  const debugCanvasInkCount = debugCanvasInk(input.visual);
  const half = measuredFrames / 2;
  const reason = failureReason({
    debugStartedOff: input.debugStartedOff,
    graphics: input.graphics,
    wholeTargetFrames: input.wholeTargetFrames,
    slicedHalfFrames: input.slicedHalfFrames,
    pointerFrames: input.pointerFrames,
    canvasSamples: input.canvasMs.length,
    updateSamples: input.updateMs.length,
    frameSamples: input.frameMs.length,
    debugCanvasInkCount,
    debugCanvasHidden: input.visual.hidden,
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
    wholeTargetFrames: input.wholeTargetFrames,
    slicedHalfFrames: input.slicedHalfFrames,
    pointerFrames: input.pointerFrames,
    debugCanvasInk: debugCanvasInkCount,
    debugCanvasHidden: input.visual.hidden,
    updateMs: input.updateMs,
    frameMs: input.frameMs,
    canvasMs: input.canvasMs,
    userAgent: navigator.userAgent,
  };
}

function failureReason(input: {
  debugStartedOff: boolean;
  graphics: SliceBurstMeasureSuccess['graphics'];
  wholeTargetFrames: number;
  slicedHalfFrames: number;
  pointerFrames: number;
  canvasSamples: number;
  updateSamples: number;
  frameSamples: number;
  debugCanvasInkCount: number;
  debugCanvasHidden: boolean;
  half: number;
}): string | null {
  if (!input.debugStartedOff) {
    return 'debug control was on before the toggle';
  }
  if (input.graphics.backend !== 'WebGL2') {
    return `graphics backend ${input.graphics.backend}`;
  }
  if (input.wholeTargetFrames !== input.half || input.slicedHalfFrames !== input.half) {
    return `presentation counts whole=${input.wholeTargetFrames} sliced=${input.slicedHalfFrames}`;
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
  return null;
}
