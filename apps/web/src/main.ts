import type { GameClock } from '@camera-slice/contracts';
import {
  SeededRandomSource,
  createGameSimulation,
  defaultGameConfig,
  defaultSimulationConfig,
} from '@camera-slice/game-core';
import { createMousePointerProvider, mouseTargetFromElement } from '@camera-slice/input-mouse';
import { createFreshPointerGate, createMinimalMouseScene } from '@camera-slice/renderer-playcanvas';
import type { MinimalMouseScene } from '@camera-slice/renderer-playcanvas';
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

    activeScene.start(() => {
      if (simulation.fruits().length === 0) {
        spawnMovingTarget();
      }
      const latest = provider.getLatest();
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

    window.addEventListener('pagehide', () => {
      activeScene.dispose();
      void provider.stop();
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
