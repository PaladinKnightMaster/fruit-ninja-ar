import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PointerState } from '@camera-slice/contracts';
import type { GameDebugCounters } from '@camera-slice/game-core';
import { describe, expect, it } from 'vitest';
import {
  createDebugSessionRecorder,
  downloadDebugSessionReport,
  gameplayVerticalCenterY,
  readDebugClientEnvironment,
} from './debug-session';
import type { DebugDownloadEnv, DebugSessionBuildInput, DebugSessionReport } from './debug-session';

function pointer(overrides: Partial<PointerState> = {}): PointerState {
  return {
    sourceTimestampMs: 10,
    processedTimestampMs: 18,
    position: { x: 0.2, y: 0.4 },
    previousPosition: { x: 0.1, y: 0.4 },
    velocity: { x: 0.01, y: 0 },
    speed: 0.01,
    confidence: 0.9,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
    ...overrides,
  };
}

function counters(overrides: Partial<GameDebugCounters> = {}): GameDebugCounters {
  return {
    slashSegmentsConsidered: 4,
    slashSegmentsRejected: {
      'non-finite': 0,
      discontinuous: 1,
      'tracking-not-tracked': 2,
      'slash-inactive': 0,
      'below-min-speed': 3,
      'segment-too-long': 0,
    },
    discontinuities: 2,
    fruitsSpawned: 4,
    fruitsSliced: 1,
    fruitsMissed: 2,
    duplicateHitAttemptsPrevented: 5,
    ...overrides,
  };
}

function buildInput(overrides: Partial<DebugSessionBuildInput> = {}): DebugSessionBuildInput {
  return {
    nowMs: 100,
    roundStartedAtMs: 0,
    environment: readDebugClientEnvironment({
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/153.0.8010.12 Safari/537.36',
      platform: 'Linux x86_64',
      hardwareConcurrency: 4,
      deviceMemory: 16,
    }),
    viewport: { width: 1280, height: 720, devicePixelRatio: 1 },
    graphicsBackend: 'WebGL2; ANGLE (SwiftShader)',
    counters: counters(),
    score: 1,
    spawnApexes: [
      { fruitId: 'fruit-1', apexY: 0.25 },
      { fruitId: 'fruit-2', apexY: 0.72 },
    ],
    spawnApexAggregates: {
      fruitsSpawned: 2,
      apexesCrossedCenter: 1,
      apexesAtOrBelowCenter: 1,
    },
    ...overrides,
  };
}

function baseInput(nowMs: number): DebugSessionBuildInput {
  return buildInput({ nowMs });
}

describe('debug session report', () => {
  it('keeps whole-round aggregates and a capped timeline with a spike, a late pointer, a loss, and a low toss', () => {
    const recorder = createDebugSessionRecorder({ timelineCapacity: 2, exactSampleLimit: 8 });
    recorder.begin(0, 0);
    recorder.noteGameplay({
      nowMs: 0,
      pointer: pointer({ trackingState: 'searching', sourceTimestampMs: 0, processedTimestampMs: 0 }),
      activeFruitCount: 0,
      inputMode: 'mouse',
    });
    recorder.noteRenderMs(1);
    recorder.noteGameplay({
      nowMs: 16,
      pointer: pointer({
        trackingState: 'tracked',
        sourceTimestampMs: 16,
        processedTimestampMs: 166,
        position: { x: 0.4, y: 0.5 },
      }),
      activeFruitCount: 1,
      inputMode: 'camera',
    });
    recorder.noteVision({
      framesSubmitted: 3,
      framesSkipped: 1,
      maxInFlight: 1,
      inFlight: true,
      inferenceMs: null,
    });
    recorder.noteRenderMs(1);
    recorder.noteGameplay({
      nowMs: 40,
      pointer: pointer({
        trackingState: 'lost',
        sourceTimestampMs: 40,
        processedTimestampMs: 40,
        continuous: false,
        slashActive: false,
        position: { x: Number.NaN, y: 0.2 },
      }),
      activeFruitCount: 1,
      inputMode: 'camera',
    });
    recorder.noteVision({
      framesSubmitted: 4,
      framesSkipped: 2,
      maxInFlight: 1,
      inFlight: false,
      inferenceMs: 28.5,
    });
    recorder.noteRenderMs(80);

    const report = recorder.build(buildInput({ nowMs: 70, roundStartedAtMs: 0 }));
    expect(report).not.toBeNull();
    if (!report) {
      return;
    }

    expect(report.frameTime).toEqual({ count: 3, medianMs: 1, p95Ms: 80, maxMs: 80 });
    expect(report.inputAge.maxMs).toBe(150);
    expect(report.inputAge.count).toBe(3);
    expect(report.inferenceTime).toEqual({ count: 1, medianMs: 28.5, p95Ms: 28.5, maxMs: 28.5 });
    expect(report.framesSubmitted).toBe(1);
    expect(report.framesSkipped).toBe(1);
    expect(report.maxInFlightFrames).toBe(1);
    expect(report.trackingTransitionCount).toBe(2);
    expect(report.trackingTimeMs.lost).toBe(30);
    expect(report.discontinuityCount).toBe(2);
    expect(report.fruitsSpawned).toBe(4);
    expect(report.fruitsSliced).toBe(1);
    expect(report.fruitsMissed).toBe(2);
    expect(report.missRate).toBe(0.5);
    expect(report.score).toBe(1);
    expect(report.duplicateHitAttemptsPrevented).toBe(5);
    expect(report.slashSegmentsConsidered).toBe(4);
    expect(report.slashSegmentsRejected['below-min-speed']).toBe(3);
    expect(report.fruitsNeverReachedCenter).toBe(1);
    expect(report.spawnApexes).toEqual([
      { fruitId: 'fruit-1', apexY: 0.25 },
      { fruitId: 'fruit-2', apexY: 0.72 },
    ]);
    expect(report.spawnApexAggregates).toEqual({
      fruitsSpawned: 2,
      apexesCrossedCenter: 1,
      apexesAtOrBelowCenter: 1,
    });
    expect(report.gameplayVerticalCenterY).toBe(gameplayVerticalCenterY);
    expect(report.timelineSamplesDropped).toBe(1);
    expect(report.timeline).toHaveLength(2);
    expect(report.timeline[1]).toMatchObject({
      frameMs: 80,
      inferenceMs: 28.5,
      trackingState: 'lost',
      pointerX: null,
      inputAgeMs: 0,
    });
    expect(report.timeline.some((row) => row.inputAgeMs === 150)).toBe(true);
    expect(report.inputMode).toBe('camera');
    expect(report.graphicsBackend).toBe('WebGL2; ANGLE (SwiftShader)');
    expect(report.device.browser).toBe('Chromium (HeadlessChrome)');
    expect(report.device.browserVersion).toBe('153.0.8010.12');
    expect(report.device.os).toBe('Linux');
    expect(report.timingCoversFullRound).toBe(true);
    expect(recorder.build(buildInput())).toBeNull();
  });

  it('ignores samples until Debug recording starts and approximates a long run from the histogram', () => {
    const recorder = createDebugSessionRecorder({ exactSampleLimit: 2, timelineCapacity: 4 });
    recorder.noteRenderMs(50);
    recorder.begin(80, 0);
    recorder.noteGameplay({
      nowMs: 80,
      pointer: null,
      activeFruitCount: 0,
      inputMode: 'mouse',
    });
    recorder.noteRenderMs(1);
    recorder.noteGameplay({
      nowMs: 90,
      pointer: null,
      activeFruitCount: 0,
      inputMode: 'mouse',
    });
    recorder.noteRenderMs(2);
    recorder.noteGameplay({
      nowMs: 100,
      pointer: null,
      activeFruitCount: 0,
      inputMode: 'mouse',
    });
    recorder.noteRenderMs(10);

    const report = recorder.build(
      buildInput({
        nowMs: 100,
        spawnApexes: [],
        spawnApexAggregates: {
          fruitsSpawned: 0,
          apexesCrossedCenter: 0,
          apexesAtOrBelowCenter: 0,
        },
      }),
    );
    expect(report?.frameTime.count).toBe(3);
    expect(report?.frameTime.maxMs).toBe(10);
    expect(report?.frameTime.medianMs).toBe(2);
    expect(report?.frameTime.p95Ms).toBe(10);
    expect(report?.timingCoversFullRound).toBe(false);
    expect(report?.framesSubmitted).toBe(0);
    expect(report?.missRate).toBe(0.5);
    expect(report?.spawnApexCount).toBe(0);
    expect(report?.fruitsNeverReachedCenter).toBe(0);
  });

  it('keeps the latest apex rows when the spawn list exceeds the cap', () => {
    const recorder = createDebugSessionRecorder({ spawnApexLimit: 1 });
    recorder.begin(0, 0);
    const report = recorder.build(
      buildInput({
        spawnApexes: [
          { fruitId: 'early', apexY: 0.9 },
          { fruitId: 'late', apexY: 0.2 },
        ],
      }),
    );
    expect(report?.spawnApexCount).toBe(2);
    expect(report?.spawnApexesOmitted).toBe(1);
    expect(report?.spawnApexes).toEqual([{ fruitId: 'late', apexY: 0.2 }]);
    expect(report?.fruitsNeverReachedCenter).toBe(1);
    expect(report?.spawnApexAggregates.apexesAtOrBelowCenter).toBe(1);
  });

  it('keeps whole-round center counts after old apex rows drop', () => {
    const recorder = createDebugSessionRecorder({ spawnApexLimit: 1 });
    recorder.begin(0, 0);
    const report = recorder.build(
      buildInput({
        spawnApexes: [{ fruitId: 'late', apexY: 0.2 }],
        spawnApexAggregates: {
          fruitsSpawned: 4098,
          apexesCrossedCenter: 4096,
          apexesAtOrBelowCenter: 2,
        },
      }),
    );
    expect(report?.spawnApexes).toEqual([{ fruitId: 'late', apexY: 0.2 }]);
    expect(report?.fruitsNeverReachedCenter).toBe(0);
    expect(report?.spawnApexAggregates).toEqual({
      fruitsSpawned: 4098,
      apexesCrossedCenter: 4096,
      apexesAtOrBelowCenter: 2,
    });
  });

  it('downloads one json file and does not upload it', () => {
    const seen: string[] = [];
    const env: DebugDownloadEnv = {
      createObjectUrl(json: string): string {
        seen.push(json);
        return 'blob:local';
      },
      revokeObjectUrl(): void {},
      click(): void {},
    };
    const report = {
      schema: 'camera-slice.debug-session.v1',
      frameTime: { count: 1, medianMs: 80, p95Ms: 80, maxMs: 80 },
    } as DebugSessionReport;
    downloadDebugSessionReport(report, env);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('"maxMs":80');
    const source = readFileSync(fileURLToPath(new URL('./debug-session.ts', import.meta.url)), 'utf8');
    expect(source).not.toContain('fetch(');
    const shell = readFileSync(fileURLToPath(new URL('./main.ts', import.meta.url)), 'utf8');
    expect(shell).toContain('import.meta.env.DEV');
    expect(shell).toContain('createDebugSessionRecorder');
    expect(shell).not.toContain('fetch(');
  });

  it('records confidence diagnostics per timeline row', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recorder.noteGameplay({
      nowMs: 16,
      pointer: null,
      activeFruitCount: 0,
      inputMode: 'camera',
      confidence: 0.42,
      tipVisibility: 0.71,
      handScaleM: 0.083,
    });
    const report = recorder.build(baseInput(16));

    const row = report?.timeline[0];
    expect(row?.confidence).toBe(0.42);
    expect(row?.tipVisibility).toBe(0.71);
    expect(row?.handScaleM).toBe(0.083);
  });

  it('records absent diagnostics as null rather than zero', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recorder.noteGameplay({
      nowMs: 16,
      pointer: null,
      activeFruitCount: 0,
      inputMode: 'camera',
    });
    const report = recorder.build(baseInput(16));

    const row = report?.timeline[0];
    expect(row?.tipVisibility).toBeNull();
    expect(row?.handScaleM).toBeNull();
    // `toBeNull` above already rules out 0, and `not.toBe(0)` would also pass on
    // undefined. Collapsing both to one sentinel also catches the field going
    // missing entirely.
    expect(row?.tipVisibility ?? 'missing').toBe('missing');
    expect(row?.handScaleM ?? 'missing').toBe('missing');
  });

  it('embeds a defensive copy of the recorded config', () => {
    const activeRange = { top: 0.06, right: 0.08, bottom: 0.22, left: 0.08 };
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const report = recorder.build({
      ...baseInput(16),
      config: {
        activeRange,
        enterConfidence: 0.55,
        remainConfidence: 0.35,
        minConfidence: 0.5,
        temporaryLossMs: 150,
        maxContinuousGapMs: 100,
        mirrorX: true,
      },
    });

    activeRange.bottom = 0.9;
    expect(report?.config.activeRange.bottom).toBe(0.22);
  });

  it('records the capture size the browser actually granted', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const report = recorder.build({ ...baseInput(16), capture: { width: 1280, height: 720 } });

    expect(report?.capture).toEqual({ width: 1280, height: 720 });
  });

  it('serializes an absent config as null rather than a fake zero threshold', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const report = recorder.build(baseInput(16));

    // The in-memory value is NaN so it cannot be confused with a real 0; the
    // downloaded file is what downstream threshold work reads. Every field of
    // the absent config must be null, including the active-range edges, or a
    // downstream task would size the inset from an invented zero.
    expect(report?.config.enterConfidence).toBeNaN();
    expect(report?.config.activeRange.top).toBeNaN();
    expect(report?.config.activeRange.right).toBeNaN();
    expect(report?.config.activeRange.bottom).toBeNaN();
    expect(report?.config.activeRange.left).toBeNaN();
    expect(report?.capture).toEqual({ width: null, height: null });

    const serialized = JSON.parse(JSON.stringify(report));
    expect(serialized.config.enterConfidence).toBeNull();
    expect(serialized.config.activeRange).toEqual({
      top: null,
      right: null,
      bottom: null,
      left: null,
    });
  });
});

describe('debug client environment', () => {
  it('reads browser, version, and OS from the user agent', () => {
    const chrome = readDebugClientEnvironment({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      platform: 'Win32',
    });
    expect(chrome.browser).toBe('Chrome');
    expect(chrome.browserVersion).toBe('128.0.0.0');
    expect(chrome.os).toBe('Windows');
    expect(chrome.hardwareConcurrency).toBeNull();

    const firefox = readDebugClientEnvironment({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0',
      platform: 'MacIntel',
      hardwareConcurrency: 8,
    });
    expect(firefox.browser).toBe('Firefox');
    expect(firefox.browserVersion).toBe('130.0');
    expect(firefox.os).toBe('macOS');
    expect(firefox.hardwareConcurrency).toBe(8);
  });
});
