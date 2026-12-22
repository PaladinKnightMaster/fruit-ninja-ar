import type { GameClock } from '@camera-slice/contracts';
import {
  SeededRandomSource,
  createPlayableSession,
  defaultGameConfig,
  defaultSimulationConfig,
} from '@camera-slice/game-core';
import type { PlayableSession } from '@camera-slice/game-core';
import { cameraErrorMessage, createCameraPointerProvider } from '@camera-slice/input-camera';
import type { CameraPointerProvider } from '@camera-slice/input-camera';
import { liveAdaptiveFilterConfig } from '@camera-slice/input-core';
import type { ComfortZoomPreset } from '@camera-slice/input-core';
import { createMousePointerProvider, mouseTargetFromElement } from '@camera-slice/input-mouse';
import { createTouchPointerProvider, touchTargetFromElement } from '@camera-slice/input-touch';
import {
  bladeStyles,
  createFreshPointerGate,
  createMinimalMouseScene,
  isBladeStyleUnlocked,
} from '@camera-slice/renderer-playcanvas';
import type {
  BladeStyleId,
  FreshPointerGate,
  MinimalMouseScene,
  SceneFrame,
} from '@camera-slice/renderer-playcanvas';
import { VisionAdapterError, createIndexTipWorkerClient, visionErrorMessage } from '@camera-slice/vision-mediapipe';
import type { IndexTipVision } from '@camera-slice/vision-mediapipe';
import { createCameraPreviewWrapper, mountCameraPreview } from './camera-preview';
import type { CameraPreviewControl } from './camera-preview';
import { mountPreviewAnnotation } from './preview-canvas';
import type { PreviewAnnotationCanvas } from './preview-canvas';
import {
  beginCameraStart,
  markCameraLive,
  releaseCameraToMouse,
  selectPointer,
} from './camera-session';
import type { CameraPointerSelection } from './camera-session';
import { mountDevelopmentDebug } from './debug-panel';
import type { DebugPanel } from './debug-panel';
import { countActiveFruit } from './debug-overlay';
import {
  browserDebugDownloadEnv,
  createDebugSessionRecorder,
  downloadDebugSessionReport,
  readDebugClientEnvironment,
} from './debug-session';
import type { DebugClientEnvironment, DebugInputMode, DebugRecordedConfig, DebugSessionRecorder } from './debug-session';
import { advancePlayableFrame } from './playable-frame';
import {
  createRoundRulesTracker,
  mountRoundStatusHud,
  newlyUnlockedBlades,
  nextUnlockedBladeStyle,
  readBestScore,
  readMaxBestScore,
  readSavedAudioMuted,
  readSavedBladeStyle,
  readSavedComfortPreset,
  readSavedDualBladeBeta,
  readSavedGameMode,
  recordBestScore,
  saveAudioMuted,
  saveBladeStyle,
  saveComfortPreset,
  saveDualBladeBeta,
  saveGameMode,
} from './round-rules';
import { cameraChoiceLabel, mouseChoiceLabel, resultsSummary, roundAccuracyPercent } from './shell-flow';
import type { RoundEndReason, ShellPhase } from './shell-flow';
import { computeDojoRank, gameModes } from './game-modes';
import type { GameModeId } from './game-modes';
import { createSlashRetryGate } from './hands-free-retry';
import {
  buildHandRadarModel,
  mountHandRadarHud,
  nextComfortZoomPreset,
} from './hand-radar';
import { createSliceCalloutTracker, mountSliceCalloutLayer } from './slice-callouts';

const browserClock: GameClock = {
  nowMs(): number {
    return performance.now();
  },
};

/**
 * Granted capture size, sampled from the live video element the camera
 * provider hands to `analyze`. `getUserMedia` treats the width and height as
 * ideal, so the browser may silently grant less than the constraint asked for.
 * Recording the granted size is the only way that shows up in a session.
 * Null before the first frame and for mouse rounds, which have no capture.
 */
let grantedCaptureSize: { width: number | null; height: number | null } | null = null;

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const menu = document.querySelector<HTMLElement>('#menu');
const menuChoices = document.querySelector<HTMLElement>('#menu-choices');
const startCamera = document.querySelector<HTMLButtonElement>('#start-camera');
const startMouse = document.querySelector<HTMLButtonElement>('#start-mouse');
const cameraStatus = document.querySelector<HTMLParagraphElement>('#camera-status');
const results = document.querySelector<HTMLElement>('#results');
const resultsSummaryNode = document.querySelector<HTMLParagraphElement>('#results-summary');
const playAgain = document.querySelector<HTMLButtonElement>('#play-again');
const finishRound = document.querySelector<HTMLButtonElement>('#finish-round');

if (
  !canvas ||
  !menu ||
  !menuChoices ||
  !startCamera ||
  !startMouse ||
  !cameraStatus ||
  !results ||
  !resultsSummaryNode ||
  !playAgain ||
  !finishRound
) {
  throw new Error('Camera Slice shell is missing required DOM nodes.');
}

startCamera.textContent = cameraChoiceLabel;
startMouse.textContent = mouseChoiceLabel;

void startMouseScene(canvas, {
  menu,
  menuChoices,
  startCamera,
  startMouse,
  cameraStatus,
  results,
  resultsSummaryNode,
  playAgain,
  finishRound,
});

interface ShellNodes {
  menu: HTMLElement;
  menuChoices: HTMLElement;
  startCamera: HTMLButtonElement;
  startMouse: HTMLButtonElement;
  cameraStatus: HTMLParagraphElement;
  results: HTMLElement;
  resultsSummaryNode: HTMLParagraphElement;
  playAgain: HTMLButtonElement;
  finishRound: HTMLButtonElement;
}

/**
 * Mouse and camera samples go to game-core unchanged, including lost tracking
 * and `continuous === false`. Only a new sample is submitted; a repeated read
 * would sweep the same segment again.
 * A round starts only after the camera choice or the mouse choice.
 * Debug stays off until a developer turns it on. Production does not record.
 */
async function startMouseScene(gameCanvas: HTMLCanvasElement, nodes: ShellNodes): Promise<void> {
  let scene: MinimalMouseScene | null = null;
  const provider = createMousePointerProvider({
    target: mouseTargetFromElement(gameCanvas),
    maxContinuousGapMs: defaultGameConfig.tracking.maxContinuousGapMs,
    minSpeed: defaultGameConfig.slash.minSpeed,
  });
  const touchProvider = createTouchPointerProvider({
    target: touchTargetFromElement(gameCanvas),
    maxContinuousGapMs: defaultGameConfig.tracking.maxContinuousGapMs,
    minSpeed: defaultGameConfig.slash.minSpeed,
  });

  try {
    let session: PlayableSession | null = null;
    let samples: FreshPointerGate = createFreshPointerGate();
    let secondarySamples: FreshPointerGate = createFreshPointerGate();
    let phase: ShellPhase = 'menu';
    let roundSeed = 0;
    let shownScore = 0;
    let slicedCount = 0;
    let roundStartedAtMs = 0;
    let lastCountdownSecond = -1;
    const recorder: DebugSessionRecorder | null = import.meta.env.DEV ? createDebugSessionRecorder() : null;

    scene = await createMinimalMouseScene(
      gameCanvas,
      recorder
        ? {
            recordUpdate: (record) => {
              recorder.noteRenderMs(record.frameMs);
            },
          }
        : undefined,
    );
    await provider.start();
    await touchProvider.start();
    const activeScene = scene;
    const cameraControls = { button: nodes.startCamera, status: nodes.cameraStatus };
    const scoreboard = mountScoreboard();
    const roundRules = createRoundRulesTracker();
    const roundStatusHud = mountRoundStatusHud(document.body);
    let selectedGameMode: GameModeId = readSavedGameMode();
    let currentComfortPreset: ComfortZoomPreset = readSavedComfortPreset();
    let selectedBladeStyle: BladeStyleId = readSavedBladeStyle();
    let dualBladeBeta = readSavedDualBladeBeta();
    let bestScore = readBestScore(undefined, selectedGameMode);
    let audioMuted = readSavedAudioMuted();
    activeScene.setAudioMuted(audioMuted);
    const calloutTracker = createSliceCalloutTracker();
    const calloutLayer = mountSliceCalloutLayer(document.body);
    let camera: CameraPointerProvider | null = null;
    let vision: IndexTipVision | null = null;
    const slashRetryGate = createSlashRetryGate();
    const modeDescription = document.querySelector<HTMLElement>('#mode-description');
    const modePills = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-pill'));
    const bladeDescription = document.querySelector<HTMLElement>('#blade-description');
    const bladePills = Array.from(document.querySelectorAll<HTMLButtonElement>('.blade-pill'));
    const dualBladeToggle = document.querySelector<HTMLButtonElement>('#dual-blade-toggle');
    const audioMuteToggle = document.querySelector<HTMLButtonElement>('#audio-mute-toggle');
    const resultsHeading = document.querySelector<HTMLElement>('#results-heading');
    const resultsNewBest = document.querySelector<HTMLElement>('#results-new-best');
    const resultsBladeUnlocked = document.querySelector<HTMLElement>('#results-blade-unlocked');
    const resultsRankBadge = document.querySelector<HTMLElement>('#results-rank-badge');
    const resultsRankTitle = document.querySelector<HTMLElement>('#results-rank-title');
    const resultsTotalScore = document.querySelector<HTMLElement>('#results-total-score');
    const resultsStatCombo = document.querySelector<HTMLElement>('#results-stat-combo');
    const resultsStatCritical = document.querySelector<HTMLElement>('#results-stat-critical');
    const resultsStatAccuracy = document.querySelector<HTMLElement>('#results-stat-accuracy');
    const resultsMenuBtn = document.querySelector<HTMLButtonElement>('#results-menu-btn');
    const slashRetryOrb = document.querySelector<HTMLElement>('#slash-retry-orb');
    const slashRetryLabel = document.querySelector<HTMLElement>('#slash-retry-label');
    const slashModeOrbs = Array.from(document.querySelectorAll<HTMLElement>('.slash-mode-orb'));

    function syncModeSelectorUi(): void {
      for (const candidate of modePills) {
        candidate.setAttribute(
          'aria-pressed',
          candidate.dataset['mode'] === selectedGameMode ? 'true' : 'false',
        );
      }
      for (const orb of slashModeOrbs) {
        if (orb.dataset['orbMode'] === selectedGameMode) {
          orb.dataset['selected'] = 'true';
        } else {
          delete orb.dataset['selected'];
        }
      }
      if (modeDescription) {
        modeDescription.textContent = gameModes[selectedGameMode].subtitle;
      }
    }
    syncModeSelectorUi();

    function syncAudioMuteUi(): void {
      if (!audioMuteToggle) {
        return;
      }
      audioMuteToggle.setAttribute('aria-pressed', audioMuted ? 'true' : 'false');
      audioMuteToggle.textContent = audioMuted ? 'Muted [M]' : 'Sound: ON [M]';
    }
    syncAudioMuteUi();

    function toggleAudioMute(): void {
      audioMuted = !audioMuted;
      activeScene.setAudioMuted(audioMuted);
      saveAudioMuted(audioMuted);
      syncAudioMuteUi();
    }

    audioMuteToggle?.addEventListener('click', () => {
      toggleAudioMute();
    });

    for (const pill of modePills) {
      pill.addEventListener('click', () => {
        const nextMode = pill.dataset['mode'];
        if (nextMode !== 'arcade' && nextMode !== 'classic' && nextMode !== 'zen') {
          return;
        }
        selectedGameMode = nextMode;
        saveGameMode(selectedGameMode);
        bestScore = readBestScore(undefined, selectedGameMode);
        syncModeSelectorUi();
      });
    }

    function syncBladeLockerUi(): void {
      const maxBest = readMaxBestScore();
      if (!isBladeStyleUnlocked(selectedBladeStyle, maxBest)) {
        selectedBladeStyle = 'steel';
      }
      for (const pill of bladePills) {
        const rawBlade = pill.dataset['blade'];
        if (
          rawBlade !== 'steel' &&
          rawBlade !== 'bamboo' &&
          rawBlade !== 'sakura' &&
          rawBlade !== 'frost' &&
          rawBlade !== 'dragon'
        ) {
          continue;
        }
        const desc = bladeStyles[rawBlade];
        const unlocked = isBladeStyleUnlocked(rawBlade, maxBest);
        const equipped = rawBlade === selectedBladeStyle;
        pill.setAttribute('aria-pressed', equipped ? 'true' : 'false');
        if (unlocked) {
          delete pill.dataset['locked'];
          pill.title = `${desc.label} · ${desc.subtitle}`;
        } else {
          pill.dataset['locked'] = 'true';
          pill.title = `Locked · Score ${desc.unlockScore}+ pts in any mode to unlock ${desc.label}`;
        }
        const tag = pill.querySelector<HTMLElement>('.blade-unlock-tag');
        if (tag) {
          tag.textContent = equipped
            ? 'EQUIPPED'
            : unlocked
              ? 'READY'
              : `${desc.unlockScore} PT`;
        }
      }
      if (bladeDescription) {
        const activeDesc = bladeStyles[selectedBladeStyle];
        bladeDescription.textContent = `${activeDesc.label} · ${activeDesc.subtitle}`;
      }
    }
    syncBladeLockerUi();

    for (const pill of bladePills) {
      pill.addEventListener('click', () => {
        const rawBlade = pill.dataset['blade'];
        if (
          rawBlade !== 'steel' &&
          rawBlade !== 'bamboo' &&
          rawBlade !== 'sakura' &&
          rawBlade !== 'frost' &&
          rawBlade !== 'dragon'
        ) {
          return;
        }
        if (!isBladeStyleUnlocked(rawBlade, readMaxBestScore())) {
          return;
        }
        selectedBladeStyle = rawBlade;
        saveBladeStyle(selectedBladeStyle);
        syncBladeLockerUi();
      });
    }

    function syncDualBladeUi(): void {
      if (!dualBladeToggle) {
        return;
      }
      dualBladeToggle.setAttribute('aria-pressed', dualBladeBeta ? 'true' : 'false');
      dualBladeToggle.textContent = dualBladeBeta
        ? 'Dual-Blade (2 Hands) · BETA: ON'
        : 'Dual-Blade (2 Hands) · BETA: OFF';
    }
    syncDualBladeUi();

    dualBladeToggle?.addEventListener('click', () => {
      dualBladeBeta = !dualBladeBeta;
      saveDualBladeBeta(dualBladeBeta);
      syncDualBladeUi();
      if (camera !== null) {
        selection.useCamera = false;
        void camera.stop();
        void vision?.stop();
        camera = null;
        vision = null;
        grantedCaptureSize = null;
        delete nodes.menu.dataset['cameraHandsfree'];
        slashRetryGate.close();
        if (slashRetryOrb) {
          slashRetryOrb.hidden = true;
        }
        handRadar.setVisible(false);
        nodes.startCamera.disabled = false;
        nodes.startCamera.textContent = cameraChoiceLabel;
      }
    });
    let recenteredFlashUntilMs = 0;
    const selection: CameraPointerSelection = { useCamera: false };

    function triggerComfortRecenter(): void {
      if (!camera) {
        return;
      }
      camera.recenterComfortZone();
      recenteredFlashUntilMs = browserClock.nowMs() + 900;
    }

    const handRadar = mountHandRadarHud(document.body, {
      onCyclePreset(): void {
        currentComfortPreset = nextComfortZoomPreset(currentComfortPreset);
        saveComfortPreset(currentComfortPreset);
        camera?.setComfortPreset(currentComfortPreset);
      },
      onRecenter(): void {
        triggerComfortRecenter();
      },
    });

    window.addEventListener('keydown', (event) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        return;
      }
      if (event.key === 'm' || event.key === 'M') {
        toggleAudioMute();
        return;
      }
      if (event.key === 'b' || event.key === 'B') {
        selectedBladeStyle = nextUnlockedBladeStyle(selectedBladeStyle, readMaxBestScore());
        saveBladeStyle(selectedBladeStyle);
        syncBladeLockerUi();
        return;
      }
      if (
        phase === 'playing' &&
        selection.useCamera &&
        camera !== null &&
        (event.key === 'c' || event.key === 'C')
      ) {
        triggerComfortRecenter();
      }
    });

    // The camera package appends its `<video>` to the parent it is given, so the
    // wrapper is that parent and the annotation canvas is positioned over it.
    // The annotation is a read-only projection of `PointerState`: it never
    // mutates game state, steps the game, or emits events.
    let previewWrapper: HTMLElement | null = null;
    let annotation: PreviewAnnotationCanvas | null = null;
    const cameraPreview: CameraPreviewControl | null = import.meta.env.DEV
      ? mountCameraPreview(document.body, (enabled) => {
          camera?.setDebugPreview(enabled);
          annotation?.setEnabled(enabled);
        })
      : null;
    if (import.meta.env.DEV) {
      const created = createCameraPreviewWrapper();
      previewWrapper = created.wrapper;
      annotation = mountPreviewAnnotation({
        createCanvas: () => created.canvas,
        activeRange: () => camera?.activeRange() ?? defaultGameConfig.tracking.activeRange,
        mirrorX: defaultGameConfig.tracking.mirrorX,
        // The hand's landmarks, for the wireframe. Debug only, per ADR-018:
        // these are never read by the pointer, collision, or confidence, and
        // they are not recorded in the session.
        landmarks: () => camera?.latestLandmarks() ?? null,
      });
      document.body.append(previewWrapper);
    }

    const debug: DebugPanel | null = import.meta.env.DEV
      ? mountDevelopmentDebug(document.body, {
          onVisibleChange(visible: boolean): void {
            cameraPreview?.setVisible(visible);
            annotation?.setDebugVisible(visible);
            if (!recorder) {
              return;
            }
            if (visible) {
              if (phase === 'playing' && !recorder.recording()) {
                recorder.begin(browserClock.nowMs(), roundStartedAtMs);
              }
              return;
            }
            publishRecording();
          },
        })
      : null;

    function parkChoices(): void {
      nodes.menuChoices.append(nodes.startCamera, nodes.startMouse);
      nodes.startCamera.classList.remove('floating');
    }

    function floatCameraRetry(): void {
      nodes.startCamera.classList.add('floating');
      document.body.append(nodes.startCamera);
      nodes.startCamera.hidden = false;
    }

    function publishRecording(): void {
      if (!import.meta.env.DEV) {
        return;
      }
      if (!recorder?.recording() || !session) {
        return;
      }
      const report = recorder.build({
        nowMs: browserClock.nowMs(),
        roundStartedAtMs,
        environment: currentEnvironment(),
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
          devicePixelRatio: window.devicePixelRatio || 1,
        },
        graphicsBackend: activeScene.graphicsBackend(),
        counters: session.debugCounters(),
        score: session.score(),
        spawnApexes: session.spawnApexes(),
        spawnApexAggregates: session.spawnApexAggregates(),
        capture: readCaptureSize(),
        config: recordedConfig(),
      });
      if (report) {
        downloadDebugSessionReport(report, browserDebugDownloadEnv());
      }
    }

    function beginRound(mode: DebugInputMode): void {
      if (phase === 'playing') {
        return;
      }
      publishRecording();
      if (mode === 'mouse') {
        selection.useCamera = false;
        void camera?.stop();
        void vision?.stop();
        camera = null;
        // A later round must not report the previous session's capture size.
        grantedCaptureSize = null;
        vision = null;
        nodes.startCamera.textContent = cameraChoiceLabel;
      }
      parkChoices();
      slashRetryGate.close();
      if (slashRetryOrb) {
        slashRetryOrb.hidden = true;
      }
      delete nodes.menu.dataset['cameraHandsfree'];
      delete nodes.results.dataset['cameraHandsfree'];
      const modeDescriptor = gameModes[selectedGameMode];
      roundSeed += 1;
      session = createPlayableSession({
        clock: browserClock,
        random: new SeededRandomSource(roundSeed),
        simulation: {
          ...defaultSimulationConfig,
          autoSpawn: true,
          maxSpawnWaveSize: 3,
          specialTargets: modeDescriptor.specialTargets,
          fruit: { ...defaultSimulationConfig.fruit },
        },
      });
      samples = createFreshPointerGate();
      secondarySamples = createFreshPointerGate();
      phase = 'playing';
      shownScore = 0;
      slicedCount = 0;
      lastCountdownSecond = -1;
      roundStartedAtMs = browserClock.nowMs();
      roundRules.startRound(roundStartedAtMs, {
        waitForTracking: mode === 'camera',
        roundDurationMs: modeDescriptor.roundDurationMs,
        strikesEnabled: modeDescriptor.strikesEnabled,
        timerEnabled: modeDescriptor.timerEnabled,
      });
      calloutTracker.reset();
      calloutLayer.clear();
      bestScore = readBestScore(undefined, selectedGameMode);
      scoreboard.show(0, 0);
      scoreboard.setVisible(true);
      roundStatusHud.paint(roundRules.snapshot(), bestScore);
      roundStatusHud.setVisible(true);
      nodes.menu.hidden = true;
      nodes.results.hidden = true;
      nodes.finishRound.hidden = false;
      activeScene.unlockAudio();
      activeScene.playRoundStart();
      if (debug?.visible()) {
        recorder?.begin(roundStartedAtMs, roundStartedAtMs);
      }
    }

    function showResults(endReason: RoundEndReason = 'manual'): void {
      if (phase !== 'playing') {
        return;
      }
      phase = 'results';
      calloutLayer.clear();
      roundStatusHud.setVisible(false);
      nodes.finishRound.hidden = true;
      nodes.results.hidden = false;
      const isCameraHandsfree = selection.useCamera && camera !== null;
      if (isCameraHandsfree) {
        nodes.results.dataset['cameraHandsfree'] = 'true';
        slashRetryGate.open(browserClock.nowMs(), true);
        if (slashRetryOrb) {
          slashRetryOrb.hidden = false;
          slashRetryOrb.dataset['armed'] = 'false';
        }
      } else {
        handRadar.setVisible(false);
        slashRetryGate.close();
        if (slashRetryOrb) {
          slashRetryOrb.hidden = true;
        }
        delete nodes.results.dataset['cameraHandsfree'];
      }
      const calloutSnapshot = calloutTracker.snapshot();
      const rulesSnapshot = roundRules.snapshot();
      const previousMaxBest = readMaxBestScore();
      const recordedBest = recordBestScore(shownScore, undefined, selectedGameMode);
      const nextMaxBest = readMaxBestScore();
      const unlockedThisRound = newlyUnlockedBlades(previousMaxBest, nextMaxBest);
      if (unlockedThisRound.length > 0) {
        const newestBlade = unlockedThisRound[unlockedThisRound.length - 1]!;
        selectedBladeStyle = newestBlade;
        saveBladeStyle(selectedBladeStyle);
        if (resultsBladeUnlocked) {
          resultsBladeUnlocked.textContent = `NEW BLADE: ${bladeStyles[newestBlade].label.toUpperCase()}!`;
          resultsBladeUnlocked.hidden = false;
        }
      } else if (resultsBladeUnlocked) {
        resultsBladeUnlocked.hidden = true;
      }
      syncBladeLockerUi();
      bestScore = recordedBest.bestScore;
      activeScene.playRoundEnd(endReason, recordedBest.isNewBest);

      const accuracy = roundAccuracyPercent(slicedCount, rulesSnapshot.totalMissedFruits);
      const rank = computeDojoRank(shownScore, accuracy);
      if (resultsHeading) {
        resultsHeading.textContent =
          endReason === 'strikes'
            ? 'Three Strikes!'
            : endReason === 'time-up'
              ? 'Time Up!'
              : `${gameModes[selectedGameMode].label} Complete`;
      }
      if (resultsNewBest) {
        resultsNewBest.hidden = !(recordedBest.isNewBest && shownScore > 0);
      }
      if (resultsRankBadge) {
        resultsRankBadge.textContent = rank.grade;
        resultsRankBadge.dataset['grade'] = rank.grade;
      }
      if (resultsRankTitle) {
        resultsRankTitle.textContent = rank.title;
      }
      if (resultsTotalScore) {
        resultsTotalScore.textContent = `${shownScore} pts`;
      }
      if (resultsStatCombo) {
        resultsStatCombo.textContent = `×${Math.max(1, calloutSnapshot.bestCombo)}`;
      }
      if (resultsStatCritical) {
        resultsStatCritical.textContent = String(calloutSnapshot.criticalCount);
      }
      if (resultsStatAccuracy) {
        resultsStatAccuracy.textContent = accuracy !== null ? `${accuracy}%` : '—';
      }

      nodes.resultsSummaryNode.textContent = resultsSummary(slicedCount, {
        bestCombo: calloutSnapshot.bestCombo,
        comboBonusScore: calloutSnapshot.comboBonusScore,
        missedFruits: rulesSnapshot.totalMissedFruits,
        endReason,
        bestScore: recordedBest.bestScore,
        isNewBest: recordedBest.isNewBest,
      });
    }

    function showMenu(): void {
      phase = 'menu';
      delete nodes.results.dataset['cameraHandsfree'];
      calloutTracker.reset();
      calloutLayer.clear();
      roundStatusHud.setVisible(false);
      nodes.results.hidden = true;
      nodes.menu.hidden = false;
      nodes.finishRound.hidden = true;
      scoreboard.setVisible(false);
      parkChoices();
      nodes.startMouse.disabled = false;
      nodes.startCamera.disabled = false;
      nodes.startCamera.textContent = cameraChoiceLabel;
      syncBladeLockerUi();

      const isCameraHandsfree = selection.useCamera && camera !== null;
      if (isCameraHandsfree) {
        nodes.menu.dataset['cameraHandsfree'] = 'true';
        slashRetryGate.open(browserClock.nowMs(), true);
        if (slashRetryOrb) {
          slashRetryOrb.hidden = false;
          slashRetryOrb.dataset['armed'] = 'false';
        }
      } else {
        delete nodes.menu.dataset['cameraHandsfree'];
        slashRetryGate.close();
        if (slashRetryOrb) {
          slashRetryOrb.hidden = true;
        }
        handRadar.setVisible(false);
      }
    }

    activeScene.start(() => {
      // Draw from the latest pointer. This callback does not wait on the vision worker.
      const frameNowMs = browserClock.nowMs();
      if ((phase === 'results' || phase === 'menu') && selection.useCamera && camera !== null) {
        const cameraPointer = camera.getLatest();
        const secondaryPointer = dualBladeBeta ? camera.getSecondaryLatest() : null;
        const primaryRetry = slashRetryGate.step(cameraPointer, frameNowMs);
        const retryStep =
          !primaryRetry.triggered && secondaryPointer?.slashActive
            ? slashRetryGate.step(secondaryPointer, frameNowMs)
            : primaryRetry;
        if (slashRetryOrb && slashRetryLabel) {
          slashRetryOrb.hidden = !retryStep.visible;
          slashRetryOrb.dataset['armed'] = retryStep.armed ? 'true' : 'false';
          slashRetryLabel.textContent = retryStep.label;
        }
        handRadar.paint(
          buildHandRadarModel({
            visible: true,
            pointer: cameraPointer,
            activeRange: camera.activeRange(),
            baseBottomInset: defaultGameConfig.tracking.activeRange.bottom,
            mirrorX: defaultGameConfig.tracking.mirrorX,
            preset: camera.comfortPreset(),
            zoomScale: camera.zoomScale(),
            landmarks: camera.latestLandmarks(),
            ...(dualBladeBeta
              ? {
                  secondaryPointer,
                  secondaryLandmarks: camera.latestSecondaryLandmarks(),
                }
              : {}),
            anchor: camera.comfortAnchor(),
            locked: camera.comfortLocked(),
            recenteredFlash: frameNowMs < recenteredFlashUntilMs,
          }),
          camera.videoElement(),
        );
        if (retryStep.triggered) {
          if (retryStep.triggeredMode) {
            selectedGameMode = retryStep.triggeredMode;
            saveGameMode(selectedGameMode);
            syncModeSelectorUi();
          }
          beginRound('camera');
        }
        return {
          activeFruits: [],
          pointer: cameraPointer,
          ...(secondaryPointer ? { secondaryPointer } : {}),
          events: [],
          nowMs: frameNowMs,
          bladeStyle: selectedBladeStyle,
        };
      }
      if (phase !== 'playing' || !session) {
        return idleFrame(frameNowMs);
      }
      const latest = selectPointer(
        selection.useCamera,
        camera?.getLatest() ?? null,
        provider.getLatest(),
        touchProvider.getLatest(),
      );
      const secondaryLatest =
        selection.useCamera && camera !== null && dualBladeBeta
          ? camera.getSecondaryLatest()
          : null;
      const advanced = advancePlayableFrame(
        session,
        samples.push(latest),
        frameNowMs,
        secondarySamples.push(secondaryLatest),
      );
      const allFruits = session.fruits();
      const specialEffects = session.specialEffectState();
      const bombHitThisFrame = advanced.frame.events.some((event) => {
        if (event.type !== 'fruit-sliced') {
          return false;
        }
        const matched = allFruits.find((item) => item.id === event.payload.fruitId);
        return matched?.type === 'bomb' || event.payload.fruitId.startsWith('bomb-');
      });
      const rulesState = roundRules.advance(advanced.frame.events, frameNowMs, {
        pointerTracked: latest?.trackingState === 'tracked',
        autoEndEnabled: !(debug?.soakMode() ?? false),
        freezeActive: specialEffects.freezeActive,
        frenzyActive: specialEffects.frenzyActive,
        bossActive: specialEffects.bossActive,
        bossHits: specialEffects.bossHits,
        bombHit: bombHitThisFrame,
      });
      let callouts = calloutTracker.advance(
        advanced.frame.events,
        frameNowMs,
        allFruits,
      );
      if (
        rulesState.timerEnabled &&
        rulesState.timerActive &&
        rulesState.remainingMs > 0 &&
        rulesState.remainingMs <= 6_500
      ) {
        const spawnedBoss = session.triggerBossFinale();
        if (spawnedBoss !== null) {
          callouts = calloutTracker.noteBossAppear(frameNowMs);
          activeScene.playComboFanfare(5);
        }
      }
      if (callouts.comboBonusAwarded > 0) {
        activeScene.playComboFanfare(callouts.currentStreak);
      }
      if (rulesState.blitzEntered) {
        callouts = calloutTracker.noteBlitz(frameNowMs);
        activeScene.playComboFanfare(4);
      }
      if (rulesState.strikeAdded) {
        callouts = calloutTracker.noteStrike(frameNowMs, rulesState.strikes, rulesState.maxStrikes);
      }
      if (rulesState.timerActive && rulesState.remainingMs > 0 && rulesState.remainingMs <= 10_000) {
        const secondsLeft = Math.ceil(rulesState.remainingMs / 1000);
        if (secondsLeft !== lastCountdownSecond) {
          lastCountdownSecond = secondsLeft;
          activeScene.playCountdownTick(secondsLeft);
        }
      }
      slicedCount = advanced.score;
      shownScore = advanced.score + callouts.comboBonusScore;
      if (shownScore > bestScore) {
        bestScore = shownScore;
      }
      scoreboard.show(shownScore, callouts.currentStreak);
      roundStatusHud.paint(rulesState, bestScore);
      calloutLayer.paint(callouts);
      handRadar.paint(
        buildHandRadarModel({
          visible: selection.useCamera && camera !== null,
          pointer: latest,
          activeRange: camera?.activeRange() ?? defaultGameConfig.tracking.activeRange,
          baseBottomInset: defaultGameConfig.tracking.activeRange.bottom,
          mirrorX: defaultGameConfig.tracking.mirrorX,
          preset: camera?.comfortPreset() ?? currentComfortPreset,
          ...(camera ? { zoomScale: camera.zoomScale() } : {}),
          landmarks: camera?.latestLandmarks() ?? null,
          ...(selection.useCamera && camera !== null && dualBladeBeta
            ? {
                secondaryPointer: secondaryLatest,
                secondaryLandmarks: camera.latestSecondaryLandmarks(),
              }
            : {}),
          anchor: camera?.comfortAnchor() ?? null,
          locked: camera?.comfortLocked() ?? false,
          recenteredFlash: browserClock.nowMs() < recenteredFlashUntilMs,
        }),
        camera?.videoElement() ?? null,
      );
      if (recorder?.recording()) {
        recorder.noteGameplay({
          nowMs: browserClock.nowMs(),
          pointer: latest,
          activeFruitCount: countActiveFruit(session.fruits()),
          inputMode: selection.useCamera ? 'camera' : 'mouse',
          ...(latest ? { confidence: latest.confidence } : {}),
          ...(latest?.tipVisibility != null ? { tipVisibility: latest.tipVisibility } : {}),
          ...(latest?.handScaleM != null ? { handScaleM: latest.handScaleM } : {}),
        });
        // The same `events` the renderer presents this frame. game-core splices
        // its pending queue, so a slice appears on exactly one frame; the
        // recorder also dedupes by fruit id so a redelivered frame cannot
        // double-count one speed into the distribution.
        recorder.noteSliceEvents(advanced.frame.events);
        if (selection.useCamera && camera) {
          const counts = camera.frameCounts();
          recorder.noteVision({
            framesSubmitted: counts.submitted,
            framesSkipped: counts.skipped,
            maxInFlight: counts.maxInFlight,
            inFlight: counts.inFlight,
            inferenceMs: vision?.lastInferenceMs() ?? null,
          });
        }
      }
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
          quality: selection.useCamera && camera ? camera.inputQuality() : provider.inputQuality(),
        });
        // Repainted here rather than in its own loop, so the annotation costs
        // at most one draw per debug frame and never draws at all when the
        // debug control is off. It reads the same `PointerState` the game just
        // advanced on, in the same frame, and never mutates it.
        annotation?.paint(latest);
      }
      if (rulesState.shouldEndRound) {
        publishRecording();
        showResults(rulesState.endReason ?? 'manual');
      }
      return {
        ...advanced.frame,
        comboStreak: callouts.currentStreak,
        bladeStyle: selectedBladeStyle,
      };
    });

    nodes.startCamera.addEventListener('click', () => {
      if (phase !== 'playing' && selection.useCamera && camera) {
        beginRound('camera');
        return;
      }
      nodes.startMouse.disabled = true;
      void enableCamera(
        cameraControls,
        selection,
        cameraPreview?.enabled() ?? false,
        currentComfortPreset,
        dualBladeBeta ? 2 : 1,
        (nextCamera, nextVision) => {
          camera = nextCamera;
          vision = nextVision;
          nextCamera.setDebugPreview(cameraPreview?.enabled() ?? false);
          if (phase === 'playing') {
            parkChoices();
            return;
          }
          beginRound('camera');
        },
        () => {
          // Every release path funnels here, including a mid-round stream end.
          // Without this, a dead session's capture size would ride along on the
          // report it is no longer producing frames for, and the next camera
          // round would inherit it until its first analyzed frame.
          grantedCaptureSize = null;
          if (phase === 'playing') {
            floatCameraRetry();
            return;
          }
          nodes.startMouse.disabled = false;
        },
        previewWrapper,
      ).finally(() => {
        if (phase !== 'playing') {
          nodes.startMouse.disabled = false;
        }
      });
    });

    nodes.startMouse.disabled = false;
    nodes.startCamera.disabled = false;
    nodes.startMouse.addEventListener('click', () => {
      beginRound('mouse');
    });
    nodes.playAgain.addEventListener('click', () => {
      if (selection.useCamera && camera !== null) {
        beginRound('camera');
        return;
      }
      showMenu();
    });
    resultsMenuBtn?.addEventListener('click', () => {
      showMenu();
    });
    nodes.finishRound.addEventListener('click', () => {
      publishRecording();
      showResults();
    });

    window.addEventListener('pagehide', () => {
      activeScene.dispose();
      void provider.stop();
      void touchProvider.stop();
      void camera?.stop();
      void vision?.stop();
    });
  } catch (error) {
    scene?.dispose();
    void provider.stop();
    void touchProvider.stop();
    showStartError(error);
  }
}

/**
 * Remember the size the browser actually granted. Zero means the element has no
 * decoded frame yet, which is unmeasured rather than a zero-pixel capture.
 */
function noteGrantedCaptureSize(video: HTMLVideoElement): void {
  const { videoWidth: width, videoHeight: height } = video;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return;
  }
  grantedCaptureSize = { width, height };
}

/** Last granted capture size, or null when no camera frame has been analyzed. */
function readCaptureSize(): { width: number | null; height: number | null } {
  const granted = grantedCaptureSize;
  if (!granted) {
    return { width: null, height: null };
  }
  // A fresh object, so a caller cannot reach back into module state. The
  // config snapshot is copied for the same reason.
  return { width: granted.width, height: granted.height };
}

/**
 * Tunables this round ran under, snapshotted with the recording.
 *
 * A downloaded session is what later threshold work reads, so it has to name
 * the insets this build actually applied. The absent-config snapshot in
 * `debug-session.ts` still covers the case where no config was recorded at
 * all, and still serializes as `null` rather than as a fake `0`.
 */
function recordedConfig(): DebugRecordedConfig {
  return {
    activeRange: { ...defaultGameConfig.tracking.activeRange },
    enterConfidence: defaultGameConfig.tracking.enterConfidence,
    remainConfidence: defaultGameConfig.tracking.remainConfidence,
    minConfidence: defaultGameConfig.tracking.minConfidence,
    temporaryLossMs: defaultGameConfig.tracking.temporaryLossMs,
    maxContinuousGapMs: defaultGameConfig.tracking.maxContinuousGapMs,
    mirrorX: defaultGameConfig.tracking.mirrorX,
  };
}

function currentEnvironment(): DebugClientEnvironment {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const base = {
    userAgent: nav.userAgent,
    platform: nav.platform,
    hardwareConcurrency: nav.hardwareConcurrency,
  };
  if (typeof nav.deviceMemory === 'number') {
    return readDebugClientEnvironment({ ...base, deviceMemory: nav.deviceMemory });
  }
  return readDebugClientEnvironment(base);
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
function mountScoreboard(): {
  show(score: number, streak?: number): void;
  setVisible(visible: boolean): void;
} {
  const node = document.createElement('p');
  node.id = 'score';
  node.hidden = true;
  node.setAttribute('aria-label', 'Score');
  node.textContent = '0';
  document.body.append(node);
  let shown = Number.NaN;
  let shownStreak = 0;
  return {
    show(score: number, streak = 0): void {
      const normalizedStreak = Number.isFinite(streak) && streak >= 2 ? Math.trunc(streak) : 0;
      if (!Number.isFinite(score) || (score === shown && normalizedStreak === shownStreak)) {
        return;
      }
      shown = score;
      shownStreak = normalizedStreak;
      if (normalizedStreak >= 2) {
        node.dataset['comboActive'] = 'true';
        node.textContent = `${score} · ×${normalizedStreak}`;
      } else {
        delete node.dataset['comboActive'];
        node.textContent = String(score);
      }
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

/**
 * Start Camera is the explicit permission gesture.
 * The live video stays hidden unless the developer preview flag is on.
 * That flag shows the camera element. It is not drawn into the game scene.
 * After the camera provider starts, it moves the same pointer marker as the mouse.
 * Denial leaves the button enabled so the player can retry.
 */
async function enableCamera(
  controls: { button: HTMLButtonElement; status: HTMLParagraphElement },
  selection: CameraPointerSelection,
  debugPreview: boolean,
  comfortPreset: ComfortZoomPreset,
  numHands: 1 | 2,
  onReady: (camera: CameraPointerProvider, vision: IndexTipVision) => void,
  onReleased: () => void,
  /**
   * Where the camera `<video>` is attached. The debug preview wrapper, so the
   * video lands inside the box the annotation canvas is positioned over. Null
   * keeps the package default, which attaches to the document body.
   */
  previewParent?: HTMLElement | null,
): Promise<void> {
  beginCameraStart(controls.button, controls.status);
  const vision = createIndexTipWorkerClient({
    minConfidence: defaultGameConfig.tracking.minConfidence,
    numHands,
  });
  let streamEnded = false;
  const camera = createCameraPointerProvider({
    tracking: defaultGameConfig.tracking,
    minSpeed: defaultGameConfig.slash.minSpeed,
    filter: liveAdaptiveFilterConfig,
    comfortPreset,
    idealFrameRate: 60,
    debugPreview,
    // Only supply the parent in dev. In production there is no wrapper, and
    // passing null would be a change of behaviour rather than a default.
    ...(previewParent ? { parent: previewParent } : {}),
    prepare: () => vision.start(),
    analyze: (video, sourceTimestampMs) => {
      // The provider already passes the live element, so the granted size is
      // readable here without widening any package's public surface.
      noteGrantedCaptureSize(video);
      return vision.analyze(video, sourceTimestampMs);
    },
    onError: (error) => {
      if (error.code === 'stream-ended') {
        streamEnded = true;
        releaseCameraToMouse(controls.button, controls.status, selection, cameraErrorMessage(error));
        onReleased();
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
    onReleased();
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
