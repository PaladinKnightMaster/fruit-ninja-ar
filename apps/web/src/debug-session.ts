import type { GameEvent, PointerState, TrackingState } from '@camera-slice/contracts';
import type {
  GameDebugCounters,
  SlashRejectCounts,
  SpawnApexAggregates,
  SpawnApexRecord,
} from '@camera-slice/game-core';

/** Last timeline rows kept in the download. Older rows stay in the aggregates. */
export const debugTimelineCapacity = 3000;

/**
 * Exact samples used for median and p95. A longer recording keeps a fixed
 * histogram so the aggregates still cover the whole recording.
 */
export const debugExactSampleLimit = 8192;

/** Apex rows copied into the file. The count still covers every spawn. */
export const debugSpawnApexLimit = 4096;

/**
 * Histogram bin width for recordings that exceed the exact sample limit.
 * The last bin also holds every larger value. The timeline keeps the raw spike.
 */
const histogramBinMs = 0.1;

/**
 * Bin width for slash speed, in normalized gameplay units per millisecond.
 *
 * A slash speed is roughly a thousandth of the millisecond-scale values the
 * duration series holds, so reusing the millisecond bin width would drop every
 * real sample into bin zero and report a median of `0`. That is the one thing
 * this summary must never say. With `histogramBinCount` bins this covers
 * 0 to 0.1 units/ms, and anything faster lands in the final bin.
 */
const histogramBinUnitsPerMs = 0.00001;
const histogramBinCount = 10_000;

/** Gameplay y of the vertical center. +y is down. */
export const gameplayVerticalCenterY = 0.5;

/**
 * Vertical bands, in gameplay space (+y down), matching the analysis docs
 * (`docs/05-delivery/07-tracking-measurements.md`) so an existing per-band table
 * carries over. Fixed at five, so the aggregate below cannot grow with a round.
 *
 * Edge convention, pinned by a test: a band owns `top <= y < bottom`, and the
 * last band also owns `y === 1.0` so the bottom edge of the play area counts.
 * A pointer exactly on a shared edge therefore belongs to the higher band and
 * no row can land in two bands. The other convention would move every
 * borderline row between neighbours without changing any total.
 */
export const debugLossBands = [
  { top: 0.0, bottom: 0.25 },
  { top: 0.25, bottom: 0.5 },
  { top: 0.5, bottom: 0.75 },
  { top: 0.75, bottom: 0.95 },
  { top: 0.95, bottom: 1.0 },
] as const;

const trackingStates = ['searching', 'tracked', 'temporarily-lost', 'lost'] as const;

export type DebugInputMode = 'camera' | 'mouse';

export interface DebugDurationSummary {
  count: number;
  medianMs: number | null;
  p95Ms: number | null;
  /** Largest sample in the recording. A single spike stays visible here. */
  maxMs: number | null;
}

/**
 * Same aggregation as `DebugDurationSummary`, in normalized gameplay units per
 * millisecond. `slashSpeed` is a rate, not a duration, so it does not borrow
 * the `Ms` suffix that would misname it as an elapsed time. The percentile
 * method is the shared one from the duration series.
 */
export interface DebugSpeedSummary {
  count: number;
  medianUnitsPerMs: number | null;
  p95UnitsPerMs: number | null;
  maxUnitsPerMs: number | null;
}

export interface DebugTimelineSample {
  /** Milliseconds since the round started. */
  tMs: number;
  frameMs: number | null;
  inferenceMs: number | null;
  inputAgeMs: number | null;
  trackingState: TrackingState | null;
  pointerX: number | null;
  pointerY: number | null;
  activeFruitCount: number;
  /** Derived tracking quality for this sample. Null when unmeasured. */
  confidence: number | null;
  /** MediaPipe index-tip visibility. Null when unmeasured. */
  tipVisibility: number | null;
  /** Wrist to middle-MCP span in metres. Null when unmeasured. */
  handScaleM: number | null;
}

export interface DebugClientEnvironment {
  userAgent: string;
  platform: string;
  browser: string;
  browserVersion: string;
  os: string;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
}

/** Tunables a recorded round ran under. Copied defensively into the report. */
export interface DebugRecordedConfig {
  activeRange: { top: number; right: number; bottom: number; left: number };
  enterConfidence: number;
  remainConfidence: number;
  minConfidence: number;
  temporaryLossMs: number;
  maxContinuousGapMs: number;
  mirrorX: boolean;
}

/**
 * One vertical band's tracking loss, aggregated as the round ran.
 *
 * `sampleCount` counts every recorded sample whose pointer `y` fell in this
 * band, including rows the timeline ring buffer has already discarded.
 * `untrackedCount` is the subset whose tracking state was not `tracked`, and
 * `untrackedRatio` divides the two. A ratio of `0` and a count of `0` are
 * different claims: `0` means "sampled and tracked", `null` means "no sample
 * ever landed here".
 */
export interface DebugLossBandAggregate {
  sampleCount: number;
  untrackedCount: number;
  untrackedRatio: number | null;
}

export interface DebugSessionReport {
  schema: 'camera-slice.debug-session.v1';
  legend: {
    coordinates: string;
    spawnApexY: string;
    inputAgeMs: string;
    frameMs: string;
    slashSpeed: string;
    lossByBand: string;
  };
  device: DebugClientEnvironment;
  viewport: { width: number; height: number; devicePixelRatio: number };
  /** Actual capture size the browser granted. Null when it is not reachable. */
  capture: { width: number | null; height: number | null };
  /** Settings this round ran under, so the report describes itself. */
  config: DebugRecordedConfig;
  graphicsBackend: string;
  inputMode: DebugInputMode;
  roundDurationMs: number;
  recordedDurationMs: number;
  timingCoversFullRound: boolean;
  frameTime: DebugDurationSummary;
  inferenceTime: DebugDurationSummary;
  inputAge: DebugDurationSummary;
  /**
   * Distribution of `slashSpeed` over every `fruit-sliced` event this round.
   *
   * This is instrumentation only. Nothing consumes it yet, and the values in a
   * captured file are the only evidence an intensity-scaling constant could be
   * set from.
   */
  slashSpeed: DebugSpeedSummary;
  framesSubmitted: number;
  framesSkipped: number;
  maxInFlightFrames: number;
  trackingTimeMs: Record<TrackingState, number>;
  trackingTransitionCount: number;
  discontinuityCount: number;
  fruitsSpawned: number;
  fruitsSliced: number;
  fruitsMissed: number;
  missRate: number | null;
  score: number;
  duplicateHitAttemptsPrevented: number;
  slashSegmentsConsidered: number;
  slashSegmentsRejected: SlashRejectCounts;
  gameplayVerticalCenterY: number;
  spawnApexCount: number;
  spawnApexesOmitted: number;
  /** Spawns in the retained list whose apex stayed below the center (`apexY` greater than 0.5). */
  fruitsNeverReachedCenter: number;
  spawnApexes: { fruitId: string; apexY: number }[];
  /**
   * Whole-round toss counts from `spawnApexAggregates()`.
   * They stay after `spawnApexes()` drops older rows.
   */
  spawnApexAggregates: SpawnApexAggregates;
  /**
   * Per-band tracking loss over every sample of the round.
   *
   * Aggregated in `noteGameplay`, where every sample passes, rather than from
   * `timeline`, which is a ring buffer holding only the latest
   * `timelineCapacity` rows. After a wrap the timeline is a suffix of the
   * round, so a band figure computed from it is a windowed number that is not
   * comparable with a whole-round figure from a shorter round.
   */
  lossByBand: DebugLossBandAggregate[];
  /** Samples that recorded no finite `pointerY` and so reached no band. */
  samplesWithoutPosition: number;
  timelineCapacity: number;
  timelineSamplesDropped: number;
  timeline: DebugTimelineSample[];
}

export interface DebugNavigator {
  userAgent: string;
  platform: string;
  hardwareConcurrency?: number;
  deviceMemory?: number;
}

export interface DebugGameplayNote {
  nowMs: number;
  pointer: PointerState | null;
  activeFruitCount: number;
  inputMode: DebugInputMode;
  /** Derived tracking quality. Absent until the provider forwards it. */
  confidence?: number;
  tipVisibility?: number;
  handScaleM?: number;
}

export interface DebugVisionNote {
  framesSubmitted: number;
  framesSkipped: number;
  maxInFlight: number;
  inFlight: boolean;
  inferenceMs: number | null;
}

export interface DebugSessionBuildInput {
  nowMs: number;
  roundStartedAtMs: number;
  environment: DebugClientEnvironment;
  viewport: { width: number; height: number; devicePixelRatio: number };
  graphicsBackend: string;
  counters: GameDebugCounters;
  score: number;
  spawnApexes: readonly SpawnApexRecord[];
  /** Whole-round counts. They cover spawns whose rows have left `spawnApexes`. */
  spawnApexAggregates: SpawnApexAggregates;
  /** Actual capture size the browser granted. Verifies an ideal constraint took effect. */
  capture?: { width: number | null; height: number | null };
  /** Settings this round ran under, so the report describes itself. */
  config?: DebugRecordedConfig;
}

export interface DebugSessionRecorderOptions {
  timelineCapacity?: number;
  exactSampleLimit?: number;
  spawnApexLimit?: number;
}

export interface DebugSessionRecorder {
  recording(): boolean;
  begin(nowMs: number, roundStartedAtMs: number): void;
  noteGameplay(sample: DebugGameplayNote): void;
  noteRenderMs(frameMs: number): void;
  noteVision(sample: DebugVisionNote): void;
  /**
   * Fold this frame's `fruit-sliced` events into the slash-speed summary.
   * Call once per frame, with the same `events` the frame carries. Other event
   * types are ignored. A fruit that appears twice counts once.
   */
  noteSliceEvents(events: readonly GameEvent[]): void;
  /** Snapshot the recording and stop. A second call returns null. */
  build(input: DebugSessionBuildInput): DebugSessionReport | null;
}

export interface DebugDownloadEnv {
  createObjectUrl(json: string): string;
  revokeObjectUrl(url: string): void;
  click(href: string, download: string): void;
}

interface DurationSeries {
  record(value: number): void;
  summary(): DebugDurationSummary;
}

/**
 * The one bounded aggregation used by every series in this file.
 *
 * `keys` names the summary fields, so the shared `count` / median / p95 / max
 * shape and the shared percentile method stay identical across the duration and
 * rate summaries instead of being written twice. `binWidth` is the histogram
 * resolution for values past the exact sample limit.
 */
interface SampleSeries<T> {
  record(value: number): void;
  summary(): T;
}

/** Field names for the three measured percentiles of a summary. */
interface SummaryKeys {
  median: string;
  p95: string;
  max: string;
}

interface OpenSample {
  row: DebugTimelineSample;
}

/**
 * Fixed-size per-band loss counters for one round.
 *
 * Five bands, two counters each, for the life of the round. Nothing here grows
 * with the sample count, so a long round costs the same memory as a short one.
 */
interface BandLossCounters {
  sampleCounts: number[];
  untrackedCounts: number[];
  withoutPosition: number;
}

/**
 * Fold one sample into the aggregate.
 *
 * A sample with no finite `pointerY` reaches no band. Counting it as untracked
 * would invent a loss figure for a band the pointer was never measured in, and
 * counting it as tracked would hide the exclusion, so it is counted on its own
 * and the reader is told how many rows that was.
 */
function recordBandLoss(
  counters: BandLossCounters,
  pointerY: number | null,
  trackingState: TrackingState | null,
): void {
  if (pointerY === null) {
    counters.withoutPosition += 1;
    return;
  }
  const index = lossBandIndex(pointerY);
  if (index < 0) {
    counters.withoutPosition += 1;
    return;
  }
  counters.sampleCounts[index] = (counters.sampleCounts[index] ?? 0) + 1;
  if (trackingState !== 'tracked') {
    counters.untrackedCounts[index] = (counters.untrackedCounts[index] ?? 0) + 1;
  }
}

/**
 * Index of the band owning `y`, or `-1` when it falls outside every band.
 *
 * A finite `y` outside [0, 1] cannot be attributed to a band, so it is
 * reported as an unpositioned sample rather than silently clamped into an edge
 * band that was never observed.
 */
function lossBandIndex(y: number): number {
  for (let index = 0; index < debugLossBands.length; index += 1) {
    const band = debugLossBands[index];
    const last = index === debugLossBands.length - 1;
    if (band === undefined || y < band.top || y > band.bottom) {
      continue;
    }
    // The last band is closed at 1.0; every other band is closed at its bottom,
    // so a shared edge belongs to the higher band and no row lands in two.
    if (!last && y >= band.bottom) {
      continue;
    }
    return index;
  }
  return -1;
}

function emptyBandLossCounters(): BandLossCounters {
  return {
    sampleCounts: new Array<number>(debugLossBands.length).fill(0),
    untrackedCounts: new Array<number>(debugLossBands.length).fill(0),
    withoutPosition: 0,
  };
}

function clearBandLossCounters(counters: BandLossCounters): void {
  for (let index = 0; index < debugLossBands.length; index += 1) {
    counters.sampleCounts[index] = 0;
    counters.untrackedCounts[index] = 0;
  }
  counters.withoutPosition = 0;
}

/** Copy the counters out, so a later round cannot mutate a built report. */
function copyBandLoss(counters: BandLossCounters): DebugLossBandAggregate[] {
  return debugLossBands.map((_band, index) => {
    const sampleCount = finiteCount(counters.sampleCounts[index] ?? 0);
    const untrackedCount = finiteCount(counters.untrackedCounts[index] ?? 0);
    return {
      sampleCount,
      untrackedCount,
      untrackedRatio: sampleCount > 0 ? untrackedCount / sampleCount : null,
    };
  });
}

/**
 * Bounded round recorder. Aggregates cover every sample taken while Debug is
 * on. The timeline keeps the latest rows. Nothing here uploads.
 */
export function createDebugSessionRecorder(options?: DebugSessionRecorderOptions): DebugSessionRecorder {
  const timelineCapacity = positiveInteger(options?.timelineCapacity, debugTimelineCapacity);
  const exactSampleLimit = positiveInteger(options?.exactSampleLimit, debugExactSampleLimit);
  const spawnApexLimit = positiveInteger(options?.spawnApexLimit, debugSpawnApexLimit);

  let active = false;
  let recordingStartedAtMs = 0;
  let roundStartedAtMs = 0;
  let timingCoversFullRound = false;
  let inputMode: DebugInputMode = 'mouse';
  let frameTime: DurationSeries = emptySeries();
  let inferenceTime: DurationSeries = emptySeries();
  let inputAge: DurationSeries = emptySeries();
  let slashSpeed: SampleSeries<DebugSpeedSummary> = createSlashSpeedSeries(exactSampleLimit);
  /**
   * Fruit ids already folded into `slashSpeed`.
   *
   * game-core emits at most one `fruit-sliced` per fruit, so a repeated id can
   * only be the same slice arriving twice. Deduping here is what keeps a
   * replayed frame from double-counting one speed, which would quietly inflate
   * both `count` and the percentiles of the distribution this summary exists to
   * measure. The recorder is local and per-round, so the set is bounded by the
   * fruit a round spawns.
   */
  const countedSlices = new Set<string>();
  let slots: Array<DebugTimelineSample | undefined> = [];
  let write = 0;
  let filled = 0;
  let dropped = 0;
  let open: OpenSample | null = null;
  let lastTickMs: number | null = null;
  let lastState: TrackingState = 'searching';
  let seenState = false;
  let transitions = 0;
  const trackingTimeMs = emptyTrackingTime();
  const bandLoss = emptyBandLossCounters();
  let lastSourceTimestampMs = Number.NaN;
  let submittedBaseline: number | null = null;
  let skippedBaseline = 0;
  let latestSubmitted = 0;
  let latestSkipped = 0;
  let maxInFlight = 0;
  let pendingInferences = 0;

  function reset(nowMs: number, roundStartMs: number): void {
    active = true;
    recordingStartedAtMs = nowMs;
    roundStartedAtMs = roundStartMs;
    timingCoversFullRound = nowMs - roundStartMs <= 50;
    inputMode = 'mouse';
    frameTime = createDurationSeries(exactSampleLimit);
    inferenceTime = createDurationSeries(exactSampleLimit);
    inputAge = createDurationSeries(exactSampleLimit);
    slashSpeed = createSlashSpeedSeries(exactSampleLimit);
    countedSlices.clear();
    slots = new Array<DebugTimelineSample | undefined>(timelineCapacity);
    write = 0;
    filled = 0;
    dropped = 0;
    open = null;
    lastTickMs = null;
    lastState = 'searching';
    seenState = false;
    transitions = 0;
    clearTrackingTime(trackingTimeMs);
    clearBandLossCounters(bandLoss);
    lastSourceTimestampMs = Number.NaN;
    submittedBaseline = null;
    skippedBaseline = 0;
    latestSubmitted = 0;
    latestSkipped = 0;
    maxInFlight = 0;
    pendingInferences = 0;
  }

  function commit(row: DebugTimelineSample): void {
    const slot = write;
    if (filled === timelineCapacity) {
      dropped += 1;
    }
    slots[slot] = row;
    write = (write + 1) % timelineCapacity;
    if (filled < timelineCapacity) {
      filled += 1;
    }
  }

  function advanceTracking(nowMs: number, state: TrackingState): void {
    if (!seenState) {
      seenState = true;
      if (state !== 'searching') {
        transitions += 1;
      }
      lastState = state;
      lastTickMs = nowMs;
      return;
    }
    if (lastTickMs !== null && nowMs >= lastTickMs) {
      trackingTimeMs[lastState] += nowMs - lastTickMs;
    }
    if (state !== lastState) {
      transitions += 1;
      lastState = state;
    }
    lastTickMs = nowMs;
  }

  return {
    recording(): boolean {
      return active;
    },
    begin(nowMs: number, roundStartMs: number): void {
      if (!Number.isFinite(nowMs) || !Number.isFinite(roundStartMs)) {
        return;
      }
      reset(nowMs, roundStartMs);
    },
    noteGameplay(sample: DebugGameplayNote): void {
      if (!active || !Number.isFinite(sample.nowMs)) {
        return;
      }
      inputMode = sample.inputMode;
      const state = sample.pointer?.trackingState ?? 'searching';
      advanceTracking(sample.nowMs, state);
      const pointerY = finiteOrNull(sample.pointer?.position.y);
      // Aggregated here, where every sample of the round passes. Doing this in
      // `build` would only ever see the rows the timeline ring buffer retained,
      // which after a wrap is the tail of the round rather than the round.
      recordBandLoss(bandLoss, pointerY, sample.pointer ? state : null);
      const age = inputAgeMs(sample.pointer);
      if (sample.pointer && age !== null && sample.pointer.sourceTimestampMs !== lastSourceTimestampMs) {
        inputAge.record(age);
        lastSourceTimestampMs = sample.pointer.sourceTimestampMs;
      }
      if (open) {
        commit(open.row);
      }
      open = {
        row: {
          tMs: Math.max(0, sample.nowMs - roundStartedAtMs),
          frameMs: null,
          inferenceMs: null,
          inputAgeMs: age,
          trackingState: sample.pointer ? state : null,
          pointerX: finiteOrNull(sample.pointer?.position.x),
          pointerY,
          activeFruitCount: finiteCount(sample.activeFruitCount),
          confidence: finiteOrNull(sample.confidence),
          tipVisibility: finiteOrNull(sample.tipVisibility),
          handScaleM: finiteOrNull(sample.handScaleM),
        },
      };
    },
    noteRenderMs(frameMs: number): void {
      if (!active || !Number.isFinite(frameMs) || frameMs < 0) {
        return;
      }
      frameTime.record(frameMs);
      if (!open) {
        return;
      }
      open.row.frameMs = frameMs;
      commit(open.row);
      open = null;
    },
    noteVision(sample: DebugVisionNote): void {
      if (!active) {
        return;
      }
      const submitted = finiteCount(sample.framesSubmitted);
      const skipped = finiteCount(sample.framesSkipped);
      if (submittedBaseline === null) {
        submittedBaseline = submitted;
        skippedBaseline = skipped;
        latestSubmitted = submitted;
        latestSkipped = skipped;
      }
      const arrived = submitted - latestSubmitted;
      if (arrived > 0) {
        pendingInferences += arrived;
        latestSubmitted = submitted;
      }
      if (skipped > latestSkipped) {
        latestSkipped = skipped;
      }
      if (sample.inFlight || arrived > 0) {
        const seen = Number.isFinite(sample.maxInFlight) && sample.maxInFlight > 0 ? sample.maxInFlight : 1;
        maxInFlight = Math.max(maxInFlight, seen);
      }
      const inference = sample.inferenceMs;
      if (
        pendingInferences > 0 &&
        !sample.inFlight &&
        inference !== null &&
        Number.isFinite(inference) &&
        inference >= 0
      ) {
        for (let index = 0; index < pendingInferences; index += 1) {
          inferenceTime.record(inference);
        }
        pendingInferences = 0;
        if (open) {
          open.row.inferenceMs = inference;
        }
      }
    },
    noteSliceEvents(events: readonly GameEvent[]): void {
      if (!active) {
        return;
      }
      for (const event of events) {
        if (event.type !== 'fruit-sliced') {
          continue;
        }
        const fruitId = event.payload.fruitId;
        if (countedSlices.has(fruitId)) {
          continue;
        }
        countedSlices.add(fruitId);
        // A non-finite or negative speed is dropped by the series rather than
        // stored as 0, so an unusable event cannot pull the distribution down.
        slashSpeed.record(event.payload.slashSpeed);
      }
    },
    build(input: DebugSessionBuildInput): DebugSessionReport | null {
      if (!active || !Number.isFinite(input.nowMs)) {
        return null;
      }
      if (seenState && lastTickMs !== null && input.nowMs >= lastTickMs) {
        trackingTimeMs[lastState] += input.nowMs - lastTickMs;
        lastTickMs = input.nowMs;
      }
      if (open) {
        commit(open.row);
        open = null;
      }
      const timeline = chronological(slots, write, filled, timelineCapacity);
      const apex = copyApexes(input.spawnApexes, spawnApexLimit);
      const spawned = input.counters.fruitsSpawned;
      const missed = input.counters.fruitsMissed;
      const report: DebugSessionReport = {
        schema: 'camera-slice.debug-session.v1',
        legend: {
          coordinates: 'Gameplay space, origin top-left, +y down. Vertical center is y = 0.5.',
          spawnApexY:
            'Retained apex rows, +y down. spawnApexAggregates.apexesAtOrBelowCenter counts every spawn whose apex stayed at or below y = 0.5, including rows the list has dropped.',
          inputAgeMs: 'processedTimestampMs minus sourceTimestampMs for one pointer sample.',
          frameMs: 'Milliseconds from the PlayCanvas update callback through frameend.',
          slashSpeed:
            'fruit-sliced slashSpeed, in normalized gameplay units per millisecond. Same unit as PointerState.speed and SlashConfig.minSpeed. count covers every slice this round; a null percentile means no slice was recorded, never a speed of zero.',
          lossByBand:
            'lossByBand covers the whole round: each band counts every recorded sample with a finite pointerY in that vertical band, including samples the timeline has already discarded. It is not derived from the timeline rows, so it stays comparable between a short round and one long enough to wrap the ring buffer. The timeline is the opposite: once timelineSamplesDropped is above zero it is a suffix of the round, not the whole round, and per-band figures read from it are windowed. A band owns top <= y < bottom and the last band also owns y = 1.00, so a row on a shared edge counts once, in the higher band. samplesWithoutPosition counts samples that recorded no finite pointerY and reached no band at all; they are never folded into one, so the aggregate covers fewer samples than the round held whenever that count is above zero. A null untrackedRatio means no sample landed in that band, which is not the same as a ratio of zero.',
        },
        device: input.environment,
        viewport: input.viewport,
        capture: {
          width: input.capture ? input.capture.width : null,
          height: input.capture ? input.capture.height : null,
        },
        config: copyRecordedConfig(input.config),
        graphicsBackend: input.graphicsBackend,
        inputMode,
        roundDurationMs: nonNegative(input.nowMs - input.roundStartedAtMs),
        recordedDurationMs: nonNegative(input.nowMs - recordingStartedAtMs),
        timingCoversFullRound,
        frameTime: frameTime.summary(),
        inferenceTime: inferenceTime.summary(),
        inputAge: inputAge.summary(),
        slashSpeed: slashSpeed.summary(),
        framesSubmitted: submittedBaseline === null ? 0 : Math.max(0, latestSubmitted - submittedBaseline),
        framesSkipped: submittedBaseline === null ? 0 : Math.max(0, latestSkipped - skippedBaseline),
        maxInFlightFrames: maxInFlight,
        trackingTimeMs: { ...trackingTimeMs },
        trackingTransitionCount: transitions,
        discontinuityCount: input.counters.discontinuities,
        fruitsSpawned: spawned,
        fruitsSliced: input.counters.fruitsSliced,
        fruitsMissed: missed,
        missRate: spawned > 0 ? missed / spawned : null,
        score: Number.isFinite(input.score) ? input.score : 0,
        duplicateHitAttemptsPrevented: input.counters.duplicateHitAttemptsPrevented,
        slashSegmentsConsidered: input.counters.slashSegmentsConsidered,
        slashSegmentsRejected: copyRejects(input.counters.slashSegmentsRejected),
        gameplayVerticalCenterY,
        spawnApexCount: apex.count,
        spawnApexesOmitted: apex.omitted,
        fruitsNeverReachedCenter: apex.neverReachedCenter,
        spawnApexes: apex.rows,
        spawnApexAggregates: copyApexAggregates(input.spawnApexAggregates),
        lossByBand: copyBandLoss(bandLoss),
        samplesWithoutPosition: bandLoss.withoutPosition,
        timelineCapacity,
        timelineSamplesDropped: dropped,
        timeline,
      };
      active = false;
      slots = [];
      return report;
    },
  };
}

export function readDebugClientEnvironment(nav: DebugNavigator): DebugClientEnvironment {
  const browser = parseBrowser(nav.userAgent);
  const cores = nav.hardwareConcurrency;
  const memory = nav.deviceMemory;
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    browser: browser.browser,
    browserVersion: browser.browserVersion,
    os: parseOs(nav.userAgent, nav.platform),
    hardwareConcurrency: typeof cores === 'number' && Number.isFinite(cores) ? cores : null,
    deviceMemoryGb: typeof memory === 'number' && Number.isFinite(memory) ? memory : null,
  };
}

/** Local download. The env writes a file and does not upload it. */
export function downloadDebugSessionReport(report: DebugSessionReport, env: DebugDownloadEnv): void {
  const json = JSON.stringify(report);
  const url = env.createObjectUrl(json);
  env.click(url, 'camera-slice-debug-session.json');
  env.revokeObjectUrl(url);
}

export function browserDebugDownloadEnv(): DebugDownloadEnv {
  return {
    createObjectUrl(json: string): string {
      const blob = new Blob([json], { type: 'application/json' });
      return URL.createObjectURL(blob);
    },
    revokeObjectUrl(url: string): void {
      URL.revokeObjectURL(url);
    },
    click(href: string, download: string): void {
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = download;
      anchor.rel = 'noopener';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    },
  };
}

/**
 * Bounded series shared by every duration and rate summary.
 *
 * A non-finite or negative value is dropped rather than stored as `0`, so a
 * missing measurement never looks like a real one. Below the exact limit the
 * percentiles come from the sorted samples; above it they come from the fixed
 * histogram, whose `binWidth` sets the approximation's resolution.
 */
function createSampleSeries<T extends { count: number }>(
  exactLimit: number,
  binWidth: number,
  keys: SummaryKeys,
  empty: T,
): SampleSeries<T> {
  const exact: number[] = [];
  const bins = new Array<number>(histogramBinCount).fill(0);
  let count = 0;
  let max = 0;

  return {
    record(value: number): void {
      if (!Number.isFinite(value) || value < 0) {
        return;
      }
      count += 1;
      if (value > max) {
        max = value;
      }
      if (exact.length < exactLimit) {
        exact.push(value);
      }
      const index = Math.min(histogramBinCount - 1, Math.floor(value / binWidth));
      bins[index] = (bins[index] ?? 0) + 1;
    },
    summary(): T {
      if (count === 0) {
        return empty;
      }
      let median: number;
      let p95: number;
      if (count <= exactLimit) {
        const sorted = [...exact].sort((left, right) => left - right);
        median = medianOfSorted(sorted);
        p95 = nearestRank(sorted, 0.95);
      } else {
        median = histogramPercentile(bins, count, 0.5, binWidth);
        p95 = histogramPercentile(bins, count, 0.95, binWidth);
      }
      return {
        count,
        [keys.median]: median,
        [keys.p95]: p95,
        [keys.max]: max,
      } as T;
    },
  };
}

function createDurationSeries(exactLimit: number): DurationSeries {
  return createSampleSeries<DebugDurationSummary>(
    exactLimit,
    histogramBinMs,
    { median: 'medianMs', p95: 'p95Ms', max: 'maxMs' },
    emptyDurationSummary(),
  );
}

function createSlashSpeedSeries(exactLimit: number): SampleSeries<DebugSpeedSummary> {
  return createSampleSeries<DebugSpeedSummary>(
    exactLimit,
    histogramBinUnitsPerMs,
    { median: 'medianUnitsPerMs', p95: 'p95UnitsPerMs', max: 'maxUnitsPerMs' },
    emptySpeedSummary(),
  );
}

function emptyDurationSummary(): DebugDurationSummary {
  return { count: 0, medianMs: null, p95Ms: null, maxMs: null };
}

function emptySpeedSummary(): DebugSpeedSummary {
  return { count: 0, medianUnitsPerMs: null, p95UnitsPerMs: null, maxUnitsPerMs: null };
}

function emptySeries(): DurationSeries {
  return {
    record(): void {},
    summary(): DebugDurationSummary {
      return emptyDurationSummary();
    },
  };
}

function histogramPercentile(
  bins: readonly number[],
  count: number,
  p: number,
  binWidth: number,
): number {
  const rank = Math.ceil(p * count);
  let seen = 0;
  for (let index = 0; index < bins.length; index += 1) {
    seen += bins[index] ?? 0;
    if (seen >= rank) {
      return index * binWidth;
    }
  }
  return (bins.length - 1) * binWidth;
}

function medianOfSorted(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return at(sorted, mid);
  }
  return (at(sorted, mid - 1) + at(sorted, mid)) / 2;
}

function nearestRank(sorted: readonly number[], p: number): number {
  const rank = Math.ceil(p * sorted.length);
  const index = Math.min(sorted.length, Math.max(1, rank)) - 1;
  return at(sorted, index);
}

function at(sorted: readonly number[], index: number): number {
  const value = sorted[index];
  if (value === undefined) {
    throw new Error('Debug summary index is outside the sample list.');
  }
  return value;
}

function chronological(
  slots: readonly (DebugTimelineSample | undefined)[],
  writeIndex: number,
  filled: number,
  capacity: number,
): DebugTimelineSample[] {
  const rows: DebugTimelineSample[] = [];
  const start = filled < capacity ? 0 : writeIndex;
  for (let index = 0; index < filled; index += 1) {
    const row = slots[(start + index) % capacity];
    if (row) {
      rows.push(row);
    }
  }
  return rows;
}

/**
 * Copy so a later mutation of the live config cannot change what a downloaded
 * file means. An absent config records `NaN`, which `JSON.stringify` writes as
 * `null`. That keeps "not recorded" distinct from a real threshold of `0`.
 */
function copyRecordedConfig(config: DebugRecordedConfig | undefined): DebugRecordedConfig {
  if (!config) {
    return {
      activeRange: {
        top: Number.NaN,
        right: Number.NaN,
        bottom: Number.NaN,
        left: Number.NaN,
      },
      enterConfidence: Number.NaN,
      remainConfidence: Number.NaN,
      minConfidence: Number.NaN,
      temporaryLossMs: Number.NaN,
      maxContinuousGapMs: Number.NaN,
      mirrorX: false,
    };
  }
  return {
    activeRange: {
      top: config.activeRange.top,
      right: config.activeRange.right,
      bottom: config.activeRange.bottom,
      left: config.activeRange.left,
    },
    enterConfidence: config.enterConfidence,
    remainConfidence: config.remainConfidence,
    minConfidence: config.minConfidence,
    temporaryLossMs: config.temporaryLossMs,
    maxContinuousGapMs: config.maxContinuousGapMs,
    mirrorX: config.mirrorX,
  };
}

function copyApexAggregates(aggregates: SpawnApexAggregates): SpawnApexAggregates {
  return {
    fruitsSpawned: finiteCount(aggregates.fruitsSpawned),
    apexesCrossedCenter: finiteCount(aggregates.apexesCrossedCenter),
    apexesAtOrBelowCenter: finiteCount(aggregates.apexesAtOrBelowCenter),
  };
}

function copyApexes(
  records: readonly SpawnApexRecord[],
  limit: number,
): { count: number; omitted: number; neverReachedCenter: number; rows: { fruitId: string; apexY: number }[] } {
  let neverReachedCenter = 0;
  const finite: { fruitId: string; apexY: number }[] = [];
  for (const record of records) {
    if (!Number.isFinite(record.apexY)) {
      continue;
    }
    if (record.apexY > gameplayVerticalCenterY) {
      neverReachedCenter += 1;
    }
    finite.push({ fruitId: record.fruitId, apexY: record.apexY });
  }
  const omitted = Math.max(0, finite.length - limit);
  const rows = omitted > 0 ? finite.slice(finite.length - limit) : finite;
  return { count: records.length, omitted, neverReachedCenter, rows };
}

function copyRejects(counts: SlashRejectCounts): SlashRejectCounts {
  return {
    'non-finite': counts['non-finite'],
    discontinuous: counts.discontinuous,
    'tracking-not-tracked': counts['tracking-not-tracked'],
    'slash-inactive': counts['slash-inactive'],
    'below-min-speed': counts['below-min-speed'],
    'segment-too-long': counts['segment-too-long'],
  };
}

function emptyTrackingTime(): Record<TrackingState, number> {
  return { searching: 0, tracked: 0, 'temporarily-lost': 0, lost: 0 };
}

function clearTrackingTime(time: Record<TrackingState, number>): void {
  for (const state of trackingStates) {
    time[state] = 0;
  }
}

function inputAgeMs(pointer: PointerState | null): number | null {
  if (!pointer) {
    return null;
  }
  if (!Number.isFinite(pointer.processedTimestampMs) || !Number.isFinite(pointer.sourceTimestampMs)) {
    return null;
  }
  const age = pointer.processedTimestampMs - pointer.sourceTimestampMs;
  if (!Number.isFinite(age) || age < 0) {
    return null;
  }
  return age;
}

function finiteOrNull(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function finiteCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

function nonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('Debug buffer capacity must be a positive integer.');
  }
  return value;
}

function parseBrowser(userAgent: string): { browser: string; browserVersion: string } {
  const headless = /HeadlessChrome\/([0-9.]+)/.exec(userAgent);
  if (headless?.[1]) {
    return { browser: 'Chromium (HeadlessChrome)', browserVersion: headless[1] };
  }
  const edge = /Edg\/([0-9.]+)/.exec(userAgent);
  if (edge?.[1]) {
    return { browser: 'Edge', browserVersion: edge[1] };
  }
  const chrome = /Chrome\/([0-9.]+)/.exec(userAgent);
  if (chrome?.[1]) {
    return { browser: 'Chrome', browserVersion: chrome[1] };
  }
  const firefox = /Firefox\/([0-9.]+)/.exec(userAgent);
  if (firefox?.[1]) {
    return { browser: 'Firefox', browserVersion: firefox[1] };
  }
  const safari = /Version\/([0-9.]+).*Safari\//.exec(userAgent);
  if (safari?.[1]) {
    return { browser: 'Safari', browserVersion: safari[1] };
  }
  return { browser: 'unknown', browserVersion: '' };
}

function parseOs(userAgent: string, platform: string): string {
  if (/Windows NT/.test(userAgent)) {
    return 'Windows';
  }
  if (/Android/.test(userAgent)) {
    return 'Android';
  }
  if (/iPhone|iPad/.test(userAgent)) {
    return 'iOS';
  }
  if (/Mac OS X/.test(userAgent)) {
    return 'macOS';
  }
  if (/CrOS/.test(userAgent)) {
    return 'ChromeOS';
  }
  if (/Linux/.test(userAgent) || /Linux/.test(platform)) {
    return 'Linux';
  }
  return platform === '' ? 'unknown' : platform;
}
