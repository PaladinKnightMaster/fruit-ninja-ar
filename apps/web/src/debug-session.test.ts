import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GameEvent, PointerState } from '@camera-slice/contracts';
import {
  DeterministicClock,
  SeededRandomSource,
  createPlayableSession,
  defaultSimulationConfig,
} from '@camera-slice/game-core';
import type { GameDebugCounters, PlayableSession } from '@camera-slice/game-core';
import { describe, expect, it } from 'vitest';
import { advancePlayableFrame } from './playable-frame';
import {
  createDebugSessionRecorder,
  debugLossBands,
  downloadDebugSessionReport,
  gameplayVerticalCenterY,
  readDebugClientEnvironment,
} from './debug-session';
import type {
  DebugDownloadEnv,
  DebugLossBandAggregate,
  DebugSessionBuildInput,
  DebugSessionReport,
} from './debug-session';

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

/** One `fruit-sliced` event carrying a real or deliberately bad speed. */
function sliced(fruitId: string, slashSpeed: number): GameEvent {
  return {
    type: 'fruit-sliced',
    payload: {
      fruitId,
      timestampMs: 16,
      hitPoint: { x: 0.4, y: 0.5 },
      slashDirection: { x: 1, y: 0 },
      slashSpeed,
    },
  };
}

/** Same shape, for the other event types that must not reach the summary. */
function spawned(fruitId: string): GameEvent {
  return { type: 'fruit-spawned', fruitId };
}

function missed(fruitId: string): GameEvent {
  return { type: 'fruit-missed', fruitId };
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

describe('debug slash speed summary', () => {
  it('reports a zero count and null percentiles for a round with no slices', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    // Spawn and miss traffic shares the frame with a slice on a busy round.
    recorder.noteSliceEvents([spawned('fruit-1'), missed('fruit-1')]);
    const report = recorder.build(baseInput(16));

    // A missing measurement is null, never 0. A fake 0 here would drag a later
    // reference speed toward "no slash at all" once someone reads this file.
    expect(report?.slashSpeed).toEqual({
      count: 0,
      medianUnitsPerMs: null,
      p95UnitsPerMs: null,
      maxUnitsPerMs: null,
    });
  });

  it('names the unit of the summary in the legend', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const report = recorder.build(baseInput(16));

    expect(report?.legend.slashSpeed).toContain('normalized gameplay units per millisecond');
  });

  it('computes median and p95 from the recorded values with the exact-sample method', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recorder.noteSliceEvents([
      sliced('a', 0.001),
      sliced('b', 0.002),
      sliced('c', 0.0025),
      sliced('d', 0.003),
      sliced('e', 0.004),
      sliced('f', 0.005),
    ]);
    const report = recorder.build(baseInput(16));

    // Same helpers as `frameTime` / `inferenceTime` / `inputAge`: exact sorted
    // values below the limit, `medianOfSorted` and `nearestRank` above it.
    expect(report?.slashSpeed).toEqual({
      count: 6,
      medianUnitsPerMs: 0.00275,
      p95UnitsPerMs: 0.005,
      maxUnitsPerMs: 0.005,
    });
  });

  it('skips a non-finite speed instead of recording it as zero', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recorder.noteSliceEvents([
      sliced('a', Number.NaN),
      sliced('b', Number.POSITIVE_INFINITY),
      sliced('c', 0.004),
    ]);
    const report = recorder.build(baseInput(16));

    expect(report?.slashSpeed.count).toBe(1);
    expect(report?.slashSpeed.medianUnitsPerMs).toBe(0.004);
    expect(report?.slashSpeed.maxUnitsPerMs).toBe(0.004);
  });

  it('does not record a negative speed', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recorder.noteSliceEvents([sliced('a', -0.004), sliced('b', 0.002)]);
    const report = recorder.build(baseInput(16));

    expect(report?.slashSpeed.count).toBe(1);
    expect(report?.slashSpeed.maxUnitsPerMs).toBe(0.002);
  });

  it('stays bounded past the exact sample limit and approximates from the histogram', () => {
    const recorder = createDebugSessionRecorder({ exactSampleLimit: 4 });
    recorder.begin(0, 0);
    for (let index = 0; index < 5000; index += 1) {
      recorder.noteSliceEvents([sliced(`fruit-${index}`, 0.001 + index * 1e-6)]);
    }
    const report = recorder.build(baseInput(16));

    // count covers every slice even though only the bounded sample and the
    // fixed histogram are retained. Exact values below the limit,
    // `histogramPercentile` above it, with a bin width that must resolve a
    // slash speed rather than collapse the whole distribution into bin zero.
    expect(report?.slashSpeed.count).toBe(5000);
    expect(report?.slashSpeed.maxUnitsPerMs).toBeCloseTo(0.001 + 4999 * 1e-6, 9);
    expect(report?.slashSpeed.medianUnitsPerMs).toBeCloseTo(0.00349, 12);
    expect(report?.slashSpeed.p95UnitsPerMs).toBeCloseTo(0.00574, 12);
  });

  it('ignores slice events before Debug recording starts', () => {
    const recorder = createDebugSessionRecorder();
    recorder.noteSliceEvents([sliced('early', 0.004)]);
    recorder.begin(80, 0);
    const report = recorder.build(baseInput(96));

    expect(report?.slashSpeed.count).toBe(0);
  });

  it('records a slice exactly once even when the same fruit id is sliced again', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const first = sliced('fruit-1', 0.004);
    // game-core only ever emits one `fruit-sliced` per fruit, so a repeat of an
    // already-recorded id is a double delivery, not a second real slice.
    recorder.noteSliceEvents([first]);
    recorder.noteSliceEvents([first, sliced('fruit-1', 0.02)]);

    const report = recorder.build(baseInput(16));
    expect(report?.slashSpeed.count).toBe(1);
    expect(report?.slashSpeed.maxUnitsPerMs).toBe(0.004);
  });

  it('records one speed per fruit across the real game loop', () => {
    const { clock, session } = sliceSession();
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);

    // Drive the same call path the frame loop uses, and feed every frame's
    // events to the recorder once, exactly as the shell does.
    const deliveries: string[] = [];
    for (let step = 0; step < 40; step += 1) {
      clock.advance(16);
      const sample = step === 4 ? slashSample(0.004) : null;
      const advanced = advancePlayableFrame(session, sample, clock.nowMs());
      recorder.noteSliceEvents(advanced.frame.events);
      for (const event of advanced.frame.events) {
        if (event.type === 'fruit-sliced') {
          deliveries.push(event.payload.fruitId);
        }
      }
    }
    const report = recorder.build(baseInput(clock.nowMs()));

    // The evidence that an event really lands on exactly one frame: across 40
    // frames game-core delivered each slice id once. The recorder's count must
    // match that, and the session's own counter must agree with it, so a
    // double-count could not hide behind a matching pair of wrong numbers.
    expect(deliveries).toEqual(['left', 'right']);
    expect(new Set(deliveries).size).toBe(deliveries.length);
    expect(report?.slashSpeed.count).toBe(session.debugCounters().fruitsSliced);
    expect(report?.slashSpeed.count).toBe(2);
    expect(report?.slashSpeed.medianUnitsPerMs).toBe(0.004);
    expect(report?.slashSpeed.p95UnitsPerMs).toBe(0.004);
    expect(report?.slashSpeed.maxUnitsPerMs).toBe(0.004);
  });

  it('records one speed when the same frame is presented twice', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const frame = { events: [sliced('a', 0.004)] };
    recorder.noteSliceEvents(frame.events);
    recorder.noteSliceEvents(frame.events);
    const report = recorder.build(baseInput(16));

    // game-core splices its pending queue, so a replayed frame is a redelivery
    // rather than a second slice. Deduplicating by fruit id keeps the count at
    // the number of real slices.
    expect(report?.slashSpeed.count).toBe(1);
  });
});

/**
 * Real session with two resting fruit and a single horizontal slash, so the
 * only `fruit-sliced` events come from game-core collision itself.
 */
function sliceSession(): { clock: DeterministicClock; session: PlayableSession } {
  const clock = new DeterministicClock(0);
  const session = createPlayableSession({
    clock,
    random: new SeededRandomSource(1),
    simulation: {
      ...defaultSimulationConfig,
      autoSpawn: false,
      gravity: 0,
      missBelowY: 1.2,
      fruit: { ...defaultSimulationConfig.fruit },
    },
  });
  session.spawnFruit({ id: 'left', position: { x: 0.3, y: 0.5 }, velocity: { x: 0, y: 0 } });
  session.spawnFruit({ id: 'right', position: { x: 0.7, y: 0.5 }, velocity: { x: 0, y: 0 } });
  return { clock, session };
}

function slashSample(speed: number): PointerState {
  return {
    sourceTimestampMs: 16,
    processedTimestampMs: 16,
    position: { x: 1, y: 0.5 },
    previousPosition: { x: 0, y: 0.5 },
    velocity: { x: speed, y: 0 },
    speed,
    confidence: 1,
    trackingState: 'tracked',
    tipVisibility: null,
    handScaleM: null,
    continuous: true,
    slashActive: true,
  };
}

describe('debug per-band loss aggregate', () => {
  /** Midpoint of each band, so every sample lands unambiguously inside one band. */
  const bandMidpoints = [0.125, 0.375, 0.625, 0.85, 0.975];

  /**
   * A non-null report, so an assertion can reach a band without an optional
   * chain that would silently pass on a missing field.
   */
  function builtReport(
    recorder: ReturnType<typeof createDebugSessionRecorder>,
    nowMs: number,
  ): DebugSessionReport {
    const report = recorder.build(baseInput(nowMs));
    expect(report).not.toBeNull();
    if (!report) {
      throw new Error('Expected a report.');
    }
    return report;
  }

  /** One recorded frame: a pointer at `y` in `state`, committed to a row. */
  function recordBandSample(
    recorder: ReturnType<typeof createDebugSessionRecorder>,
    index: number,
    y: number,
    state: PointerState['trackingState'] = 'tracked',
  ): void {
    const nowMs = index * 16;
    recorder.noteGameplay({
      nowMs,
      pointer: pointer({
        position: { x: 0.5, y },
        trackingState: state,
        sourceTimestampMs: nowMs,
        processedTimestampMs: nowMs,
      }),
      activeFruitCount: 0,
      inputMode: 'camera',
    });
    recorder.noteRenderMs(1);
  }

  /** One recorded frame with no pointer at all, so no row has a position. */
  function recordMissingPointerSample(
    recorder: ReturnType<typeof createDebugSessionRecorder>,
    index: number,
  ): void {
    recorder.noteGameplay({
      nowMs: index * 16,
      pointer: null,
      activeFruitCount: 0,
      inputMode: 'camera',
    });
    recorder.noteRenderMs(1);
  }

  /** Sum of every band's sample count: the number of samples that had a band. */
  function totalCounted(bands: readonly DebugLossBandAggregate[]): number {
    return bands.reduce((sum, band) => sum + band.sampleCount, 0);
  }

  /**
   * One band by index, asserting it exists. `noUncheckedIndexedAccess` makes a
   * bare index an `| undefined`, and an optional chain would let a missing band
   * read as a passing expectation.
   */
  function bandAt(bands: readonly DebugLossBandAggregate[], index: number): DebugLossBandAggregate {
    expect(bands).toHaveLength(debugLossBands.length);
    const band = bands[index];
    expect(band ?? 'missing').not.toBe('missing');
    if (!band) {
      throw new Error(`Expected band ${index}.`);
    }
    return band;
  }

  it('lands a sample at every band edge in exactly one band, highest band wins', () => {
    // Shared edges: 0.25, 0.50, 0.75 and 0.95 belong to the higher band, and
    // 1.00 is closed so the bottom edge of the play area counts. 0.00 is closed
    // at the top. Pinned here because the other convention would shift every
    // borderline row between two bands without changing any total.
    const edges = [0.0, 0.25, 0.5, 0.75, 0.95, 1.0];
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    edges.forEach((y, index) => recordBandSample(recorder, index, y));

    const bands = builtReport(recorder, 200).lossByBand;
    expect(bands.map((band) => band.sampleCount)).toEqual([1, 1, 1, 1, 2]);

    // Bands never double-count: every edge row is in exactly one band, so the
    // per-band totals sum to the number of samples pushed and not more.
    expect(totalCounted(bands)).toBe(edges.length);
  });

  it('counts a pointer at exactly y = 1.0 in the last band', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recordBandSample(recorder, 0, 1.0);

    const bands = builtReport(recorder, 50).lossByBand;
    expect(bandAt(bands, 4)).toMatchObject({ sampleCount: 1, untrackedCount: 0 });
    expect(bands.slice(0, 4).some((band) => band.sampleCount > 0)).toBe(false);
  });

  it('counts untracked samples in their band and leaves tracked ones at zero', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recordBandSample(recorder, 0, 0.625, 'lost');
    recordBandSample(recorder, 1, 0.625, 'tracked');
    recordBandSample(recorder, 2, 0.625, 'temporarily-lost');
    recordBandSample(recorder, 3, 0.625, 'lost');

    const bands = builtReport(recorder, 100).lossByBand;
    expect(bandAt(bands, 2)).toMatchObject({
      sampleCount: 4,
      untrackedCount: 3,
      untrackedRatio: 0.75,
    });
    // A band's untracked count of 0 is a real zero, unlike a missing band.
    expect(bandAt(bands, 0).untrackedCount).toBe(0);
  });

  it('reports a null untracked ratio for an empty band rather than a zero', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recordBandSample(recorder, 0, 0.1);

    const bands = builtReport(recorder, 50).lossByBand;
    expect(bandAt(bands, 4).sampleCount).toBe(0);
    expect(bandAt(bands, 4).untrackedCount).toBe(0);
    // A missing measurement is null. A zero here would read as "no loss in this
    // band", which is a claim about a band nobody pointed at.
    expect(bandAt(bands, 4).untrackedRatio).toBeNull();
  });

  it('excludes a sample with no finite pointerY from every band and counts it separately', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recordBandSample(recorder, 0, 0.1);
    // Absent pointer: no row has a position at all.
    recordMissingPointerSample(recorder, 1);
    // Non-finite position: the row exists and reports `lost`, but the coordinate
    // cannot be bucketed.
    recorder.noteGameplay({
      nowMs: 32,
      pointer: pointer({
        position: { x: Number.NaN, y: Number.NaN },
        trackingState: 'lost',
        sourceTimestampMs: 32,
        processedTimestampMs: 32,
      }),
      activeFruitCount: 0,
      inputMode: 'camera',
    });
    recorder.noteRenderMs(1);
    recorder.noteGameplay({
      nowMs: 48,
      pointer: pointer({
        position: { x: 0.5, y: Number.POSITIVE_INFINITY },
        sourceTimestampMs: 48,
        processedTimestampMs: 48,
      }),
      activeFruitCount: 0,
      inputMode: 'camera',
    });
    recorder.noteRenderMs(1);

    const report = builtReport(recorder, 100);
    expect(report.samplesWithoutPosition).toBe(3);
    // Only the one real position reached a band. Folding the other three in
    // would make a round with three unusable rows look like a clean round.
    expect(bandAt(report.lossByBand, 0).sampleCount).toBe(1);
    expect(totalCounted(report.lossByBand)).toBe(1);
  });

  it('aggregates every sample the ring buffer dropped, not only the retained suffix', () => {
    // The case that motivated the field: a 106-second round wraps a 3000-row
    // timeline and keeps only the suffix, so per-band loss read from the rows is
    // a windowed figure. The aggregate must cover all of them.
    const capacity = 8;
    const pushed = 40;
    const perBand = pushed / bandMidpoints.length;
    const recorder = createDebugSessionRecorder({ timelineCapacity: capacity });
    recorder.begin(0, 0);
    for (let index = 0; index < pushed; index += 1) {
      const state = index % 2 === 0 ? 'tracked' : 'lost';
      const y = bandMidpoints[index % bandMidpoints.length];
      recordBandSample(recorder, index, y ?? 0.5, state);
    }

    const report = builtReport(recorder, 1000);
    // The timeline really did wrap, so the rows and the aggregate disagree.
    expect(report.timelineSamplesDropped).toBeGreaterThan(0);
    expect(report.timeline).toHaveLength(capacity);
    expect(report.timeline.length).toBeLessThan(pushed);

    expect(totalCounted(report.lossByBand)).toBe(pushed);
    expect(bandAt(report.lossByBand, 2).sampleCount).toBe(perBand);
    expect(bandAt(report.lossByBand, 2).untrackedCount).toBe(perBand / 2);
  });

  it('says in the legend that the aggregate is whole-round and the timeline is a suffix', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);

    const legend = builtReport(recorder, 50).legend.lossByBand;
    // Without this sentence a reader compares a whole-round aggregate against a
    // windowed figure from the timeline and calls the difference a degradation.
    expect(legend).toContain('whole round');
    expect(legend).toContain('suffix');
    expect(legend).toContain('samplesWithoutPosition');
  });

  it('resets the aggregate so a second round does not inherit the first', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    recordBandSample(recorder, 0, 0.625, 'lost');
    expect(bandAt(builtReport(recorder, 50).lossByBand, 2).untrackedCount).toBe(1);

    recorder.begin(50, 0);
    const second = builtReport(recorder, 100);
    expect(bandAt(second.lossByBand, 2)).toMatchObject({ sampleCount: 0, untrackedCount: 0 });
    expect(bandAt(second.lossByBand, 2).untrackedRatio).toBeNull();
    expect(second.samplesWithoutPosition).toBe(0);
  });

  it('uses the band edges the analysis document uses', () => {
    expect(debugLossBands).toEqual([
      { top: 0.0, bottom: 0.25 },
      { top: 0.25, bottom: 0.5 },
      { top: 0.5, bottom: 0.75 },
      { top: 0.75, bottom: 0.95 },
      { top: 0.95, bottom: 1.0 },
    ]);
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
