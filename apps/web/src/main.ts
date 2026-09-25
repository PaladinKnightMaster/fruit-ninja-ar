import type { GameClock } from '@camera-slice/contracts';
import {
  SeededRandomSource,
  createGameSimulation,
  defaultGameConfig,
  defaultSimulationConfig,
} from '@camera-slice/game-core';
import { cameraErrorMessage, createCameraPointerProvider } from '@camera-slice/input-camera';
import type { CameraPointerProvider } from '@camera-slice/input-camera';
import { createMousePointerProvider, mouseTargetFromElement } from '@camera-slice/input-mouse';
import { createFreshPointerGate, createMinimalMouseScene } from '@camera-slice/renderer-playcanvas';
import type { MinimalMouseScene } from '@camera-slice/renderer-playcanvas';
import { VisionAdapterError, createIndexTipVision, visionErrorMessage } from '@camera-slice/vision-mediapipe';
import type { IndexTipVision } from '@camera-slice/vision-mediapipe';
import { mountCameraPreview } from './camera-preview';
import type { CameraPreviewControl } from './camera-preview';
import { mountDevelopmentDebug } from './debug-panel';
import type { DebugPanel } from './debug-panel';
import { createMovingTargetSpawner } from './moving-target';

/** Repeatable session seed. Manual spawn does not draw from it. */
const sessionSeed = 1;

const browserClock: GameClock = {
  nowMs(): number {
    return performance.now();
  },
};

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) {
  throw new Error('Camera Slice shell is missing the game canvas.');
}

void startMouseScene(canvas);

/**
 * Mouse samples go to game-core unchanged, including lost tracking and
 * `continuous === false`. Only a new sample is submitted; a repeated read
 * would sweep the same segment again.
 */
async function startMouseScene(gameCanvas: HTMLCanvasElement): Promise<void> {
  let scene: MinimalMouseScene | null = null;
  const provider = createMousePointerProvider({
    target: mouseTargetFromElement(gameCanvas),
    maxContinuousGapMs: defaultGameConfig.tracking.maxContinuousGapMs,
    minSpeed: defaultGameConfig.slash.minSpeed,
  });

  try {
    const simulation = createGameSimulation({
      clock: browserClock,
      random: new SeededRandomSource(sessionSeed),
      config: defaultGameConfig,
      simulation: defaultSimulationConfig,
    });
    const spawnMovingTarget = createMovingTargetSpawner(simulation);
    const samples = createFreshPointerGate();

    scene = await createMinimalMouseScene(gameCanvas);
    await provider.start();
    const activeScene = scene;
    const debug: DebugPanel | null = import.meta.env.DEV ? mountDevelopmentDebug(document.body) : null;
    const cameraControls = mountStartCamera();
    let camera: CameraPointerProvider | null = null;
    let vision: IndexTipVision | null = null;
    let useCamera = false;
    const cameraPreview: CameraPreviewControl | null = import.meta.env.DEV
      ? mountCameraPreview(document.body, (enabled) => {
          camera?.setDebugPreview(enabled);
        })
      : null;

    activeScene.start(() => {
      if (simulation.fruits().length === 0) {
        spawnMovingTarget();
      }
      const latest = useCamera ? (camera?.getLatest() ?? null) : provider.getLatest();
      const events = simulation.update(samples.push(latest));
      const fruits = simulation.fruits();
      if (debug?.visible()) {
        debug.paint({
          counters: simulation.debugCounters(),
          pointer: latest,
          fruits,
        });
      }
      return {
        fruits,
        pointer: latest,
        events,
      };
    });

    cameraControls.button.addEventListener('click', () => {
      void enableCamera(cameraControls, cameraPreview?.enabled() ?? false, (nextCamera, nextVision) => {
        camera = nextCamera;
        vision = nextVision;
        useCamera = true;
        nextCamera.setDebugPreview(cameraPreview?.enabled() ?? false);
      });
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
  debugPreview: boolean,
  onReady: (camera: CameraPointerProvider, vision: IndexTipVision) => void,
): Promise<void> {
  controls.button.disabled = true;
  controls.status.hidden = true;
  const vision = createIndexTipVision({
    minConfidence: defaultGameConfig.tracking.minConfidence,
  });
  const camera = createCameraPointerProvider({
    tracking: defaultGameConfig.tracking,
    minSpeed: defaultGameConfig.slash.minSpeed,
    debugPreview,
    prepare: () => vision.start(),
    analyze: (video, sourceTimestampMs) => vision.analyze(video, sourceTimestampMs),
    onError: (error) => {
      showCameraStatus(controls.status, cameraErrorMessage(error));
    },
  });

  try {
    await camera.start();
    onReady(camera, vision);
    controls.button.textContent = 'Camera on';
  } catch (error) {
    await camera.stop();
    await vision.stop();
    controls.button.disabled = false;
    showCameraStatus(controls.status, cameraFailureMessage(error));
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
