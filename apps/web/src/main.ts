import type { GameClock } from '@camera-slice/contracts';
import {
  SeededRandomSource,
  createPlayableSession,
  defaultGameConfig,
} from '@camera-slice/game-core';
import type { PlayableSession } from '@camera-slice/game-core';
import { cameraErrorMessage, createCameraPointerProvider } from '@camera-slice/input-camera';
import type { CameraPointerProvider } from '@camera-slice/input-camera';
import { createMousePointerProvider, mouseTargetFromElement } from '@camera-slice/input-mouse';
import { createFreshPointerGate, createMinimalMouseScene } from '@camera-slice/renderer-playcanvas';
import type { FreshPointerGate, MinimalMouseScene, SceneFrame } from '@camera-slice/renderer-playcanvas';
import { VisionAdapterError, createIndexTipWorkerClient, visionErrorMessage } from '@camera-slice/vision-mediapipe';
import type { IndexTipVision } from '@camera-slice/vision-mediapipe';
import { mountCameraPreview } from './camera-preview';
import type { CameraPreviewControl } from './camera-preview';
import {
  beginCameraStart,
  markCameraLive,
  releaseCameraToMouse,
  selectPointer,
} from './camera-session';
import type { CameraPointerSelection } from './camera-session';
import { mountDevelopmentDebug } from './debug-panel';
import type { DebugPanel } from './debug-panel';
import { advancePlayableFrame } from './playable-frame';
import { menuInstruction, resultsSummary } from './shell-flow';
import type { ShellPhase } from './shell-flow';

const browserClock: GameClock = {
  nowMs(): number {
    return performance.now();
  },
};

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const menu = document.querySelector<HTMLElement>('#menu');
const startPlay = document.querySelector<HTMLButtonElement>('#start-play');
const results = document.querySelector<HTMLElement>('#results');
const resultsSummaryNode = document.querySelector<HTMLParagraphElement>('#results-summary');
const playAgain = document.querySelector<HTMLButtonElement>('#play-again');
const finishRound = document.querySelector<HTMLButtonElement>('#finish-round');
const instruction = document.querySelector<HTMLParagraphElement>('#menu-instruction');

if (
  !canvas ||
  !menu ||
  !startPlay ||
  !results ||
  !resultsSummaryNode ||
  !playAgain ||
  !finishRound ||
  !instruction
) {
  throw new Error('Camera Slice shell is missing required DOM nodes.');
}

instruction.textContent = menuInstruction;

void startMouseScene(canvas, {
  menu,
  startPlay,
  results,
  resultsSummaryNode,
  playAgain,
  finishRound,
});

interface ShellNodes {
  menu: HTMLElement;
  startPlay: HTMLButtonElement;
  results: HTMLElement;
  resultsSummaryNode: HTMLParagraphElement;
  playAgain: HTMLButtonElement;
  finishRound: HTMLButtonElement;
}

/**
 * Mouse samples go to game-core unchanged, including lost tracking and
 * `continuous === false`. Only a new sample is submitted; a repeated read
 * would sweep the same segment again.
 * The round starts from the menu. Debug controls stay off until a developer turns them on.
 */
async function startMouseScene(gameCanvas: HTMLCanvasElement, nodes: ShellNodes): Promise<void> {
  let scene: MinimalMouseScene | null = null;
  const provider = createMousePointerProvider({
    target: mouseTargetFromElement(gameCanvas),
    maxContinuousGapMs: defaultGameConfig.tracking.maxContinuousGapMs,
    minSpeed: defaultGameConfig.slash.minSpeed,
  });

  try {
    let session: PlayableSession | null = null;
    let samples: FreshPointerGate = createFreshPointerGate();
    let phase: ShellPhase = 'menu';
    let roundSeed = 0;
    let shownScore = 0;

    scene = await createMinimalMouseScene(gameCanvas);
    await provider.start();
    const activeScene = scene;
    const debug: DebugPanel | null = import.meta.env.DEV ? mountDevelopmentDebug(document.body) : null;
    const cameraControls = mountStartCamera();
    const scoreboard = mountScoreboard();
    let camera: CameraPointerProvider | null = null;
    let vision: IndexTipVision | null = null;
    const selection: CameraPointerSelection = { useCamera: false };
    const cameraPreview: CameraPreviewControl | null = import.meta.env.DEV
      ? mountCameraPreview(document.body, (enabled) => {
          camera?.setDebugPreview(enabled);
        })
      : null;

    function beginRound(): void {
      if (phase === 'playing') {
        return;
      }
      roundSeed += 1;
      session = createPlayableSession({
        clock: browserClock,
        random: new SeededRandomSource(roundSeed),
      });
      samples = createFreshPointerGate();
      phase = 'playing';
      shownScore = 0;
      scoreboard.show(0);
      scoreboard.setVisible(true);
      nodes.menu.hidden = true;
      nodes.results.hidden = true;
      nodes.finishRound.hidden = false;
      activeScene.unlockAudio();
    }

    function showResults(): void {
      if (phase !== 'playing') {
        return;
      }
      phase = 'results';
      nodes.finishRound.hidden = true;
      nodes.results.hidden = false;
      nodes.resultsSummaryNode.textContent = resultsSummary(shownScore);
    }

    activeScene.start(() => {
      // Draw from the latest pointer. This callback does not wait on the vision worker.
      if (phase !== 'playing' || !session) {
        return idleFrame(browserClock.nowMs());
      }
      const latest = selectPointer(selection.useCamera, camera?.getLatest() ?? null, provider.getLatest());
      const advanced = advancePlayableFrame(session, samples.push(latest), browserClock.nowMs());
      shownScore = advanced.score;
      scoreboard.show(advanced.score);
      if (debug?.visible()) {
        const counts = selection.useCamera ? camera?.frameCounts() : undefined;
        debug.paint({
          counters: session.debugCounters(),
          pointer: latest,
          fruits: session.fruits(),
          vision: counts
            ? {
                framesSubmitted: counts.submitted,
                framesSkipped: counts.skipped,
                inferenceMs: vision?.lastInferenceMs() ?? null,
              }
            : null,
          quality:
            selection.useCamera && camera ? camera.inputQuality() : provider.inputQuality(),
        });
      }
      return advanced.frame;
    });

    cameraControls.button.addEventListener('click', () => {
      void enableCamera(
        cameraControls,
        selection,
        cameraPreview?.enabled() ?? false,
        (nextCamera, nextVision) => {
          camera = nextCamera;
          vision = nextVision;
          nextCamera.setDebugPreview(cameraPreview?.enabled() ?? false);
          beginRound();
        },
      );
    });

    nodes.startPlay.disabled = false;
    nodes.startPlay.addEventListener('click', () => {
      beginRound();
    });
    nodes.playAgain.addEventListener('click', () => {
      beginRound();
    });
    nodes.finishRound.addEventListener('click', () => {
      showResults();
    });

    window.addEventListener('pagehide', () => {
      activeScene.dispose();
      void provider.stop();
      void camera?.stop();
      void vision?.stop();
    });
  } catch (error) {
    scene?.dispose();
    void provider.stop();
    showStartError(error);
  }
}

function idleFrame(nowMs: number): SceneFrame {
  return {
    activeFruits: [],
    pointer: null,
    events: [],
    nowMs,
  };
}

/**
 * Session score. The number changes only when `createPlayableSession` folds
 * a `fruit-sliced` event. Pointer events pass through to the canvas.
 */
function mountScoreboard(): { show(score: number): void; setVisible(visible: boolean): void } {
  const node = document.createElement('p');
  node.id = 'score';
  node.hidden = true;
  node.setAttribute('aria-label', 'Score');
  node.textContent = '0';
  document.body.append(node);
  let shown = Number.NaN;
  return {
    show(score: number): void {
      if (!Number.isFinite(score) || score === shown) {
        return;
      }
      shown = score;
      node.textContent = String(score);
    },
    setVisible(visible: boolean): void {
      node.hidden = !visible;
    },
  };
}

function showStartError(error: unknown): void {
  const note = document.createElement('p');
  note.textContent = error instanceof Error ? error.message : 'Camera Slice could not start';
  note.style.margin = '16px';
  note.style.fontFamily = 'sans-serif';
  document.body.appendChild(note);
}

interface CameraControls {
  button: HTMLButtonElement;
  status: HTMLParagraphElement;
}

/**
 * Start Camera is the explicit permission gesture.
 * The live video stays hidden unless the developer preview flag is on.
 * That flag shows the camera element. It is not drawn into the game scene.
 * After the camera provider starts, it moves the same pointer marker as the mouse.
 * Denial leaves the button enabled so the player can retry.
 */
function mountStartCamera(): CameraControls {
  const button = document.createElement('button');
  button.id = 'start-camera';
  button.type = 'button';
  button.textContent = 'Start Camera';

  const status = document.createElement('p');
  status.id = 'camera-status';
  status.hidden = true;

  document.body.append(button, status);
  return { button, status };
}

async function enableCamera(
  controls: CameraControls,
  selection: CameraPointerSelection,
  debugPreview: boolean,
  onReady: (camera: CameraPointerProvider, vision: IndexTipVision) => void,
): Promise<void> {
  beginCameraStart(controls.button, controls.status);
  const vision = createIndexTipWorkerClient({
    minConfidence: defaultGameConfig.tracking.minConfidence,
  });
  let streamEnded = false;
  const camera = createCameraPointerProvider({
    tracking: defaultGameConfig.tracking,
    minSpeed: defaultGameConfig.slash.minSpeed,
    debugPreview,
    prepare: () => vision.start(),
    analyze: (video, sourceTimestampMs) => vision.analyze(video, sourceTimestampMs),
    onError: (error) => {
      if (error.code === 'stream-ended') {
        streamEnded = true;
        releaseCameraToMouse(controls.button, controls.status, selection, cameraErrorMessage(error));
        void vision.stop();
        return;
      }
      showCameraStatus(controls.status, cameraErrorMessage(error));
    },
    onVisionError: (error) => {
      showCameraStatus(controls.status, visionErrorMessage(error));
    },
  });

  try {
    await camera.start();
    if (streamEnded) {
      return;
    }
    onReady(camera, vision);
    markCameraLive(controls.button, selection);
  } catch (error) {
    await camera.stop();
    await vision.stop();
    releaseCameraToMouse(controls.button, controls.status, selection, cameraFailureMessage(error));
  }
}

function showCameraStatus(status: HTMLParagraphElement, message: string): void {
  status.hidden = false;
  status.textContent = message;
}

function cameraFailureMessage(error: unknown): string {
  if (error instanceof VisionAdapterError) {
    return visionErrorMessage(error);
  }
  return cameraErrorMessage(error);
}
