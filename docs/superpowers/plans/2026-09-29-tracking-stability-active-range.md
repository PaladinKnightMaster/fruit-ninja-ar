# Tracking Stability and Active-Range Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Instrument the confidence signal, raise capture resolution, and add active-range mapping, derived tracking quality, and confidence hysteresis so a player can sit at a comfortable distance and reach the whole play area without losing tracking.

**Architecture:** Two pull requests. PR A is measurement: extend the debug session recorder to capture the fields the thresholds depend on, then raise requested capture resolution and capture again. PR B is behaviour: derive tracking quality inside the vision worker, map an active sub-rectangle of the camera frame onto the play area in `input-core`, and add enter/remain confidence hysteresis to the tracking state machine. Thresholds in PR B are read from the PR A capture, not chosen in advance.

**Tech Stack:** TypeScript (strict), Vitest, Vite, PlayCanvas, `@mediapipe/tasks-vision@1.0.1`, pnpm workspace with enforced package boundaries.

**Spec:** `docs/superpowers/specs/2026-09-29-tracking-stability-and-active-range-design.md`
**ADR:** `docs/03-adrs/017-derived-tracking-quality-signal.md`

## Global Constraints

- `input-core` must never import MediaPipe, PlayCanvas, game-core, vision, or renderer. The quality formula lives in `vision-mediapipe`; only a scalar crosses the boundary.
- `vision-mediapipe` must not import game-core or the renderer, and must not decide slices or read fruit positions.
- Preserve `sourceTimestampMs` from the frame. Never invent a timestamp at conversion time.
- No unbounded frame queue, no accumulating video frames, no recording or upload of camera frames.
- A missing measurement records as `null`, never `0`. Null and zero are different claims.
- Confidence is a derived quality score in `[0, 1]`. It is not a probability and must not be described as one.
- Time fields use milliseconds and the `Ms` suffix. Durations in config use `Ms`; per-epoch timestamps do not.
- Tunable values live in config with named constants, never as unexplained literals in a hot loop.
- Run `pnpm boundaries` after any import change. Full gate: `pnpm typecheck`, `pnpm lint`, `pnpm boundaries`, `pnpm test`, `pnpm build`.

## Review Focus

Five failure modes the spec implies that no stated requirement fully covers. Each has a test in the task that owns the code.

1. **`tipVisibility` is constant.** If MediaPipe reports near-1.0 visibility for every landmark regardless of distance, the far-hand term is inert and silently provides no protection while looking like it works. Expect it to be dropped rather than shipped as decoration.
2. **Hand scale collapses when landmarks are partially out of frame.** `worldLandmarks` span is computed from two indices; if either is missing or non-finite the span is `NaN`, and a `NaN` that leaks through `Math.min` propagates into `confidence` and silently zeroes every frame. Expect quality `0` and no crash.
3. **`activeRange` insets sum to 1 or more.** A rectangle with `top + bottom >= 1` divides by zero, producing `Infinity` or `NaN` pointer positions, which must never reach collision. Expect clamped finite output.
4. **Config snapshot leaks a mutable reference.** The report embeds the live config object; a later mutation would retroactively change an already-downloaded measurement's meaning. Expect a defensive copy.
5. **A 1280×720 capture that the browser silently ignores.** `getUserMedia` treats the constraint as `ideal`, so the browser may return 640×480 anyway and the resolution "fix" does nothing while looking applied. Expect the actual `videoWidth`/`videoHeight` recorded so the failure is visible in the file.

---

## PR A — Measurement

### Task A1: Add quality diagnostics to the vision observation contract

**Files:**
- Modify: `packages/contracts/src/vision.ts`
- Modify: `packages/vision-mediapipe/src/worker-messages.ts` (`readObservation`)
- Modify: `packages/vision-mediapipe/src/worker-host.ts` (`stamped`)
- Test: `packages/vision-mediapipe/src/observation.test.ts`, `packages/vision-mediapipe/src/worker-client.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `VisionObservation.tipVisibility?: number` and `VisionObservation.handScaleM?: number`, both optional, both `null`-free (absent means unmeasured). `observationFromHandResult(result, sourceTimestampMs)` populates both when the payload carries them. Later tasks read these fields in `debug-session.ts` and the quality formula in Task B2.

MediaPipe reports `visibility` per landmark and `worldLandmarks` in metres. Both are optional in the contract because a synthetic test payload or an older result may omit them, and the recorder must be able to say "unmeasured" rather than "zero".

The worker rebuilds observations field-by-field in two places, so both must learn the new fields or they will be silently dropped at the boundary. This is the most likely place for a field to vanish without an error.

- [ ] **Step 1: Write the failing tests**

Append to `packages/vision-mediapipe/src/observation.test.ts`:

```ts
  it('reads tip visibility and hand scale from the landmarker payload', () => {
    const landmarks = Array.from({ length: 21 }, () => ({
      x: 0.5,
      y: 0.5,
      z: 0,
      visibility: 0.9,
    }));
    const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));
    world[0] = { x: 0, y: 0, z: 0, visibility: 0.9 };
    world[9] = { x: 0, y: 0.09, z: 0, visibility: 0.9 };

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        worldLandmarks: [world],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      7,
    );

    expect(observation.tipVisibility).toBe(0.9);
    expect(observation.handScaleM).toBeCloseTo(0.09, 5);
  });

  it('omits diagnostics when the payload carries no world landmarks', () => {
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.8 }));

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      8,
    );

    expect(observation.tipVisibility).toBe(0.8);
    expect(observation.handScaleM).toBeUndefined();
  });

  it('records a non-finite hand scale as absent rather than NaN', () => {
    const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.7 }));
    const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: Number.NaN, visibility: 0.7 }));

    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        worldLandmarks: [world],
        handedness: [[{ score: 0.9, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      9,
    );

    expect(Number.isNaN(observation.handScaleM ?? Number.NaN)).toBe(false);
    expect(observation.handScaleM === undefined || Number.isFinite(observation.handScaleM)).toBe(true);
  });
```

Add to `packages/vision-mediapipe/src/worker-client.test.ts` a case asserting the new fields survive the worker round trip:

```ts
  it('keeps tip visibility and hand scale across the worker boundary', async () => {
    const client = createIndexTipWorkerClient();
    // Reuse the file's existing fake-worker harness to post an observation
    // carrying both fields, then assert the resolved observation keeps them.
    const observation = await /* existing harness round trip */;
    expect(observation?.tipVisibility).toBe(0.66);
    expect(observation?.handScaleM).toBeCloseTo(0.08, 5);
  });
```

If the existing harness in that file is shaped differently, reuse its helper verbatim rather than inventing a second one. The assertion that matters is that both fields survive `stamped()` and `readObservation()`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run packages/vision-mediapipe/src/observation.test.ts`
Expected: FAIL — `tipVisibility` and `handScaleM` are not on the type or the returned object.

- [ ] **Step 3: Add the optional fields to the contract**

In `packages/contracts/src/vision.ts`, replace the interface with:

```ts
export interface VisionObservation {
  sourceTimestampMs: number;
  handPresent: boolean;
  /**
   * Derived tracking quality in [0, 1]. This is a heuristic score, not a
   * probability, and not a detection confidence. See ADR-017.
   */
  confidence: number;
  /** Index fingertip in normalized image coordinates. Absent when no tip is usable. */
  indexTip?: NormalizedImageVec2;
  /**
   * MediaPipe per-landmark visibility for the index tip, in [0, 1].
   * Absent when the payload omits it. Absent means unmeasured, not zero.
   */
  tipVisibility?: number;
  /**
   * Wrist to middle-finger MCP span in metres, from `worldLandmarks`.
   * Absent when world landmarks are missing or the span is not finite.
   */
  handScaleM?: number;
}
```

- [ ] **Step 4: Populate both fields in the observation converter**

In `packages/vision-mediapipe/src/observation.ts`, add the landmark index constants and the two readers, then extend the returned object:

```ts
/** MediaPipe hand landmark 0, the wrist. */
const WRIST_LANDMARK = 0;

/** MediaPipe hand landmark 9, the middle finger MCP joint. */
const MIDDLE_FINGER_MCP_LANDMARK = 9;

function tipVisibility(hand: unknown[]): number | undefined {
  const tip = hand[INDEX_FINGER_TIP_LANDMARK];
  if (typeof tip !== 'object' || tip === null || !('visibility' in tip)) {
    return undefined;
  }
  const value = tip.visibility;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  return value;
}

/** Wrist to middle-finger MCP span in metres. Absent when it cannot be measured. */
function handScaleM(result: unknown, handLength: number): number | undefined {
  if (handLength < 21) {
    return undefined;
  }
  const world = readWorldLandmarks(result);
  if (!world) {
    return undefined;
  }
  const hand = world[0];
  if (!Array.isArray(hand)) {
    return undefined;
  }
  const wrist = hand[WRIST_LANDMARK];
  const mcp = hand[MIDDLE_FINGER_MCP_LANDMARK];
  if (
    typeof wrist !== 'object' || wrist === null || !('x' in wrist) || !('y' in wrist) || !('z' in wrist) ||
    typeof mcp !== 'object' || mcp === null || !('x' in mcp) || !('y' in mcp) || !('z' in mcp)
  ) {
    return undefined;
  }
  const span = Math.hypot(
    Number(mcp.x) - Number(wrist.x),
    Number(mcp.y) - Number(wrist.y),
    Number(mcp.z) - Number(wrist.z),
  );
  return Number.isFinite(span) ? span : undefined;
}

function readWorldLandmarks(result: unknown): unknown[] | null {
  if (typeof result !== 'object' || result === null || !('worldLandmarks' in result)) {
    return null;
  }
  const world = result.worldLandmarks;
  return Array.isArray(world) ? world : null;
}
```

Then in `observationFromHandResult`, after `const indexTip = finiteTip(hand[INDEX_FINGER_TIP_LANDMARK]);` and its null guard, build the observation as:

```ts
  const score = handednessScore(result);
  const observation: VisionObservation = {
    sourceTimestampMs,
    handPresent: true,
    confidence: score ?? 1,
    indexTip,
  };
  const visibility = tipVisibility(hand);
  if (visibility !== undefined) {
    observation.tipVisibility = visibility;
  }
  const scale = handScaleM(result, hand.length);
  if (scale !== undefined) {
    observation.handScaleM = scale;
  }
  return observation;
```

Return the object directly instead of the current inline literal, and change the function's return type to `VisionObservation`.

- [ ] **Step 5: Carry both fields through the worker message and host**

In `packages/vision-mediapipe/src/worker-messages.ts`, inside `readObservation`, after the `indexTip` block, add:

```ts
  if (
    'tipVisibility' in value &&
    typeof value.tipVisibility === 'number' &&
    Number.isFinite(value.tipVisibility)
  ) {
    observation.tipVisibility = value.tipVisibility;
  }
  if ('handScaleM' in value && typeof value.handScaleM === 'number' && Number.isFinite(value.handScaleM)) {
    observation.handScaleM = value.handScaleM;
  }
```

In `packages/vision-mediapipe/src/worker-host.ts`, replace the body of `stamped` with:

```ts
function stamped(observation: VisionObservation, sourceTimestampMs: number): VisionObservation {
  const next: VisionObservation = {
    sourceTimestampMs,
    handPresent: observation.handPresent,
    confidence: observation.confidence,
  };
  if (observation.indexTip) {
    next.indexTip = { x: observation.indexTip.x, y: observation.indexTip.y };
  }
  if (observation.tipVisibility !== undefined) {
    next.tipVisibility = observation.tipVisibility;
  }
  if (observation.handScaleM !== undefined) {
    next.handScaleM = observation.handScaleM;
  }
  return next;
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run packages/vision-mediapipe`
Expected: PASS.

- [ ] **Step 7: Run the boundary and type gates**

Run: `pnpm typecheck && pnpm boundaries`
Expected: both clean. `contracts` gained optional fields and no new imports.

- [ ] **Step 8: Commit**

```bash
git add packages/contracts packages/vision-mediapipe
git commit -m "Add tip visibility and hand scale to the vision observation

The confidence gate is tuned against a distribution that the recorded
session cannot currently see. MediaPipe reports visibility per landmark
and worldLandmarks in metres; neither was captured.

Both fields are optional. Absent means unmeasured, which is a different
claim from zero, and the recorder depends on that distinction.

The worker rebuilds observations field-by-field in stamped() and
readObservation(), so both must learn the new fields or they are dropped
at the boundary without an error.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task A2: Make the diagnostics observable end to end, and record them

**Files:**
- Modify: `packages/contracts/src/pointer.ts` (`PointerState`)
- Modify: `packages/input-core/src/derive-pointer.ts` (carry diagnostics through)
- Modify: `packages/input-core/src/vision-pointer.ts` (forward from the observation)
- Modify: `apps/web/src/debug-session.ts` (`DebugTimelineSample`, `DebugGameplayNote`, `DebugSessionBuildInput`, `DebugSessionReport`, `createDebugSessionRecorder`, `build`)
- Modify: `apps/web/src/main.ts` (the `recorder.noteGameplay` call and the `recorder.build` call)
- Test: `packages/input-core/src/derive-pointer.test.ts`, `apps/web/src/debug-session.test.ts`

**Interfaces:**
- Consumes: `VisionObservation.tipVisibility` and `.handScaleM` from Task A1.
- Produces: `PointerState.tipVisibility: number | null` and `PointerState.handScaleM: number | null`; `DebugTimelineSample.confidence: number | null`, `.tipVisibility: number | null`, `.handScaleM: number | null`; `DebugSessionReport.capture: { width: number | null; height: number | null }` and `.config: DebugRecordedConfig`.

The pointer passthrough is in PR A, not PR B. It has to be here: Task A4 sets the hand-scale band from the measured `handScaleM` distribution, and the recorder cannot observe that field unless the pointer carries it. Deferring the passthrough to PR B would leave the scale band unmeasured, which is the exact guesswork this whole plan exists to remove.

`confidence` is already on `PointerState`, so the confidence distribution is measurable as soon as the recorder stores it.

- [ ] **Step 1: Write the failing tests**

Append to `apps/web/src/debug-session.test.ts`:

```ts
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
    expect(row?.tipVisibility).not.toBe(0);
  });

  it('embeds a defensive copy of the recorded config', () => {
    const activeRange = { top: 0.06, right: 0.08, bottom: 0.22, left: 0.08 };
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const report = recorder.build({ ...baseInput(16), config: { activeRange, enterConfidence: 0.55, remainConfidence: 0.35 } });

    activeRange.bottom = 0.9;
    expect(report?.config.activeRange.bottom).toBe(0.22);
  });

  it('records the capture size the browser actually granted', () => {
    const recorder = createDebugSessionRecorder();
    recorder.begin(0, 0);
    const report = recorder.build({ ...baseInput(16), capture: { width: 1280, height: 720 } });

    expect(report?.capture).toEqual({ width: 1280, height: 720 });
  });
```

`baseInput` must return a valid `DebugSessionBuildInput` with the existing required fields; construct it once at the top of the file and reuse it in all four cases.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run apps/web/src/debug-session.test.ts`
Expected: FAIL — the fields do not exist on the sample or the report.

- [ ] **Step 3: Add the row fields and the note inputs**

In `apps/web/src/debug-session.ts`, extend `DebugTimelineSample`:

```ts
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
```

Extend `DebugGameplayNote` with three optional fields:

```ts
  /** Derived tracking quality. Absent until the provider forwards it. */
  confidence?: number;
  tipVisibility?: number;
  handScaleM?: number;
```

Extend `DebugSessionBuildInput`:

```ts
  /** Actual capture size the browser granted. Verifies an ideal constraint took effect. */
  capture?: { width: number | null; height: number | null };
  /** Settings this round ran under, so the report describes itself. */
  config?: DebugRecordedConfig;
```

Add the config type above `DebugSessionReport`:

```ts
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
```

- [ ] **Step 4: Populate the rows and the report**

In `createDebugSessionRecorder`'s `noteGameplay`, extend the `open = { row: { ... } }` literal:

```ts
          confidence: finiteOrNull(sample.confidence),
          tipVisibility: finiteOrNull(sample.tipVisibility),
          handScaleM: finiteOrNull(sample.handScaleM),
```

In `build`, add to the report object:

```ts
        capture: {
          width: input.capture ? input.capture.width : null,
          height: input.capture ? input.capture.height : null,
        },
        config: copyRecordedConfig(input.config),
```

and add the copier:

```ts
function copyRecordedConfig(config: DebugRecordedConfig | undefined): DebugRecordedConfig {
  if (!config) {
    return {
      activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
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
```

`JSON.stringify` turns `NaN` into `null`, so the absent case serialises as null rather than as a fake zero.

- [ ] **Step 5: Wire the shell**

In `apps/web/src/main.ts`, inside the `recorder.noteGameplay` call, add the three fields sourced from the camera provider's latest observation, and pass capture size and config into `recorder.build`. Read the live capture size from the video element the camera provider owns; if it is not reachable, pass `{ width: null, height: null }` and note the gap in the PR description rather than inventing a value.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run apps/web/src`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web
git commit -m "Record confidence, capture size, and config in the debug session

The live overlay prints confidence but the downloaded session does not,
and the report omits the config the round ran under. A capture that
records outcomes without settings cannot support a before-and-after
claim.

Absent diagnostics record as null, never 0, so 'unmeasured' stays
distinguishable from 'measured zero'. The config snapshot is copied
defensively so a later mutation cannot change what a downloaded file
means.

Capture size is recorded because getUserMedia treats the resolution
constraint as ideal, so the browser may ignore it silently.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task A3: Raise requested capture resolution to 1280×720

**Files:**
- Modify: `packages/input-camera/src/camera-capture.ts` (`IDEAL_FRAME_WIDTH`, `IDEAL_FRAME_HEIGHT`, `getUserMedia` call)
- Test: `packages/input-camera/src/camera-capture.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: exported `idealCaptureSize` so the shell can report what was requested, and the recorded `capture` field in Task A2 reveals what was granted.

- [ ] **Step 1: Write the failing test**

Add to `packages/input-camera/src/camera-capture.test.ts`:

```ts
  it('requests 1280x720 for inference quality at a seated distance', () => {
    const constraints = captureVideoConstraints();
    expect(constraints).toEqual({ width: { ideal: 1280 }, height: { ideal: 720 } });
  });
```

Extract the constraints into a small exported pure function so the assertion does not need a fake `getUserMedia`:

```ts
/** Requested capture size. `ideal` lets the browser choose a nearby mode. */
export function captureVideoConstraints(): MediaTrackConstraints {
  return {
    width: { ideal: IDEAL_FRAME_WIDTH },
    height: { ideal: IDEAL_FRAME_HEIGHT },
  };
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run packages/input-camera/src/camera-capture.test.ts`
Expected: FAIL — the function does not exist and the size is still 640×480.

- [ ] **Step 3: Raise the constants and use the helper**

Replace the two constants:

```ts
/**
 * Requested capture size. A hand at a comfortable seated distance is small in
 * frame, so 640x480 left the fingertip only a few pixels across and per-landmark
 * visibility low. 1280x720 is a measured step, not a maximum; 960x540 is the
 * documented fallback if inference cost is unacceptable.
 */
const IDEAL_FRAME_WIDTH = 1280;
const IDEAL_FRAME_HEIGHT = 720;
```

and change the `getUserMedia` call to use `...captureVideoConstraints()` in place of the inline `width`/`height` entries, keeping `facingMode: { ideal: 'user' }` and `audio: false`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run packages/input-camera`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/input-camera
git commit -m "Request 1280x720 capture so a seated hand stays trackable

Far-hand loss is a resolution limit: at 640x480 the hand is a small
fraction of the frame and the fingertip spans few pixels, so no
downstream filter can recover detail the capture never contained.

The constraint stays ideal, so the browser may still grant less. Task A2
records the granted size so a silent downgrade is visible in the file
rather than looking applied.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task A4: Capture the PR A baseline and set the thresholds

**Files:**
- Create: `docs/05-delivery/07-tracking-measurements.md`

**Interfaces:**
- Consumes: everything from Tasks A1–A3.
- Produces: the threshold values that Task B1, B2, and B4 hard-code as defaults.

This is the measurement task. It is not optional and not automatable, because it needs a human at a camera.

- [ ] **Step 1: Build and start the dev server**

Run: `pnpm build && pnpm dev`
Expected: the shell serves with no console errors.

- [ ] **Step 2: Record the 640×480 baseline from the existing behaviour**

Start a camera round with Debug on, play for at least 60 seconds moving through the whole play area including the lower band, then toggle Debug off to download the session.

- [ ] **Step 3: Record the 1280×720 capture**

Restart the round so the new capture size applies, then repeat the same scenario and duration.

- [ ] **Step 4: Compare the two captures and derive the thresholds**

For each file, compute per-y-band loss rate, tracking transitions per second, untracked time share, effective vision rate, and p95 inference time. Then read the `confidence` distribution restricted to rows whose `trackingState` is `tracked`, and set:

- `remainConfidence` to approximately the 10th percentile of that distribution.
- `enterConfidence` to a value above the band where tracking demonstrably held.
- The `scalePlausibility` band from the observed `handScaleM` range, widened to roughly 2× the observed spread rather than assumed from human anatomy.
- The `activeRange` bottom inset from where loss stays below 15% at the new resolution.

Write the before and after numbers, the device, the browser version, and the chosen values into `docs/05-delivery/07-tracking-measurements.md`. If `tipVisibility` shows no spread across the recording, record that finding and plan to drop it in Task B2 rather than shipping it inert.

- [ ] **Step 5: Commit**

```bash
git add docs/05-delivery/07-tracking-measurements.md
git commit -m "Record 640x480 and 1280x720 captures and derive thresholds

Every confidence threshold in the design was an estimate until this
capture. Values now come from the observed distribution: remainConfidence
at the 10th percentile while tracked, the scale band from measured hand
span, the active-range inset from where loss stays acceptable.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## PR B — Behaviour

### Task B1: Add confidence hysteresis

**Files:**
- Modify: `packages/contracts/src/config.ts` (`TrackingConfig`)
- Modify: `packages/game-core/src/config.ts` (`defaultGameConfig`)
- Modify: `packages/input-core/src/tracking-machine.ts` (`createTrackingStateMachine`)
- Modify: `packages/input-core/src/vision-pointer.ts` (pass the new config)
- Modify: `packages/input-mouse/src/index.ts` and replay provider if they construct `TrackingConfig`
- Test: `packages/input-core/src/tracking-machine.test.ts`

**Interfaces:**
- Consumes: threshold values from Task A4. `PointerState.tipVisibility` and `.handScaleM` already exist from Task A2.
- Produces: `TrackingConfig.enterConfidence: number` and `TrackingConfig.remainConfidence: number` with `remainConfidence <= enterConfidence`. Task B2's quality formula reads both indirectly through the gate.

Adding required fields to `TrackingConfig` breaks every construction site, including the mouse and replay providers. Find them with `Grep` for `mirrorX:` and update each.

- [ ] **Step 1: Write the failing hysteresis tests**

Add to `packages/input-core/src/tracking-machine.test.ts`:

```ts
const hysteresisConfig = {
  minConfidence: 0.5,
  enterConfidence: 0.55,
  remainConfidence: 0.35,
  temporaryLossMs: 150,
};

  it('keeps a tracked hand tracked between the two thresholds', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);
    machine.push(sample({ sourceTimestampMs: 0, confidence: 0.9 }));

    expect(machine.push(sample({ sourceTimestampMs: 16, confidence: 0.4 }))).toEqual({
      trackingState: 'tracked',
      reacquired: false,
    });
  });

  it('cannot acquire tracking between the two thresholds', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);

    expect(machine.push(sample({ sourceTimestampMs: 0, confidence: 0.4 })).trackingState).toBe('searching');
  });

  it('drops below the remain threshold', () => {
    const machine = createTrackingStateMachine(hysteresisConfig);
    machine.push(sample({ sourceTimestampMs: 0, confidence: 0.9 }));

    expect(
      machine.push(sample({ sourceTimestampMs: 16, confidence: 0.2 })).trackingState,
    ).toBe('temporarily-lost');
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run packages/input-core/src/tracking-machine.test.ts`
Expected: FAIL — the machine has one threshold and ignores the mid-band score.

- [ ] **Step 3: Add the config fields**

In `packages/contracts/src/config.ts`, add to `TrackingConfig`:

```ts
  /**
   * Confidence required to acquire `tracked`. Must be at or above
   * `remainConfidence`. Higher than the remain threshold to avoid flapping.
   */
  enterConfidence: number;
  /**
   * Confidence required to stay `tracked` once acquired. Lower than
   * `enterConfidence` so per-frame jitter does not drop a good hand.
   */
  remainConfidence: number;
```

In `packages/game-core/src/config.ts`, set the values derived in Task A4:

```ts
  tracking: {
    minConfidence: 0.5,
    enterConfidence: <value from Task A4>,
    remainConfidence: <value from Task A4>,
    temporaryLossMs: 150,
    maxContinuousGapMs: 100,
    mirrorX: true,
  },
```

Use the real numbers from `docs/05-delivery/07-tracking-measurements.md`. Do not leave the angle-bracket placeholders.

- [ ] **Step 4: Implement the two-threshold gate**

In `packages/input-core/src/tracking-machine.ts`, extend `TrackingMachineConfig`:

```ts
export interface TrackingMachineConfig {
  minConfidence: number;
  enterConfidence: number;
  remainConfidence: number;
  temporaryLossMs: number;
}
```

and replace the `usable` computation inside `push`:

```ts
    push(sample: TrackingSample): TrackingDecision {
      const gate = state === 'tracked' ? config.remainConfidence : config.enterConfidence;
      const floor = Number.isFinite(gate) ? gate : config.minConfidence;
      const usable =
        sample.handPresent &&
        sample.tipFinite &&
        Number.isFinite(sample.confidence) &&
        Number.isFinite(floor) &&
        sample.confidence >= floor &&
        Number.isFinite(sample.sourceTimestampMs);
      if (!usable) {
        return invalid(sample);
      }
      return tracked(state);
    },
```

`minConfidence` stays as the fallback when either new value is non-finite, so a partially-filled config degrades to the old single-threshold behaviour instead of gating everything out.

- [ ] **Step 5: Fix every construction site**

Run: `pnpm typecheck`
Expected: errors listing each place that builds a `TrackingConfig`.

Add the two thresholds at each site. Task A2 already added the two nullable `PointerState` fields, so only `TrackingConfig` sites remain. Grep for `mirrorX:` to find them; the mouse and replay providers construct one too.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run packages/input-core packages/input-mouse packages/input-replay && pnpm typecheck`
Expected: PASS.

- [ ] **Step 7: Verify replay determinism**

Run: `pnpm test:replay`
Expected: PASS. Invariant 6 requires identical collision output for the same seed and config. If any replay snapshot changed, a seeded simulation is reading the new config fields, which is a bug — find and fix it before continuing.

- [ ] **Step 8: Commit**

```bash
git add packages
git commit -m "Add confidence hysteresis and forward quality diagnostics

Baseline flapped at 2.83 tracking transitions per second with 20.2% of
recorded time untracked. A single threshold cannot separate 'this frame
is noisy' from 'this hand is gone', so acquiring and remaining use
different floors, read from the PR A measurement rather than guessed.

minConfidence remains the fallback when either new value is non-finite,
so a partially filled config degrades to the previous single-threshold
behaviour instead of gating out all tracking.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task B2: Derive tracking quality from landmarks

**Files:**
- Modify: `packages/vision-mediapipe/src/observation.ts` (`observationFromHandResult` and the new component functions)
- Test: `packages/vision-mediapipe/src/observation.test.ts`

**Interfaces:**
- Consumes: `handScaleM` and `tipVisibility` from Task A1; the scale band from Task A4.
- Produces: `observationFromHandResult` sets `confidence` to `min(handedness, edgeProximity, tipVisibility, scalePlausibility)` clamped to `[0, 1]`. Task B4's measurement and the recorder read the resulting value.

- [ ] **Step 1: Write the failing tests**

Add to `packages/vision-mediapipe/src/observation.test.ts`:

```ts
  it('scores a central, well-scaled, visible hand at its handedness value', () => {
    const landmarks = centralHand(0.42, 0.5, 0.99);
    const observation = observationFromHandResult(handResult(landmarks, 0.09, 0.9), 1);

    expect(observation.confidence).toBeCloseTo(0.9, 5);
  });

  it('scores a hand at the frame edge toward zero', () => {
    const landmarks = centralHand(0.5, 0.995, 0.99);
    const observation = observationFromHandResult(handResult(landmarks, 0.09, 0.9), 2);

    expect(observation.confidence).toBeLessThan(0.1);
  });

  it('scores a low-visibility far hand toward zero', () => {
    const landmarks = centralHand(0.5, 0.5, 0.12);
    const observation = observationFromHandResult(handResult(landmarks, 0.09, 0.9), 3);

    expect(observation.confidence).toBeLessThan(0.2);
  });

  it('scores an implausible hand scale toward zero', () => {
    const landmarks = centralHand(0.5, 0.5, 0.99);
    const observation = observationFromHandResult(handResult(landmarks, 0.5, 0.9), 4);

    expect(observation.confidence).toBe(0);
  });

  it('returns zero rather than NaN when world landmarks are unusable', () => {
    const landmarks = centralHand(0.5, 0.5, 0.99);
    const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: Number.NaN, visibility: 0.9 }));
    const observation = observationFromHandResult(
      {
        landmarks: [landmarks],
        worldLandmarks: [world],
        handedness: [[{ score: 0.95, index: 0, categoryName: 'Right', displayName: 'Right' }]],
      },
      5,
    );

    expect(Number.isFinite(observation.confidence)).toBe(true);
    expect(observation.confidence).toBe(0);
  });

  it('ignores an implausibly small hand only when it is far below the measured band', () => {
    const landmarks = centralHand(0.5, 0.5, 0.99);
    const observation = observationFromHandResult(handResult(landmarks, 0.0005, 0.9), 6);

    expect(observation.confidence).toBe(0);
  });
```

Add local helpers at the top of the test file:

```ts
function centralHand(tipX: number, tipY: number, visibility: number) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility }));
  landmarks[8] = { x: tipX, y: tipY, z: 0, visibility };
  return landmarks;
}

function handResult(landmarks: unknown[], scaleMetres: number, handednessScore: number) {
  const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));
  world[0] = { x: 0, y: 0, z: 0, visibility: 0.9 };
  world[9] = { x: 0, y: scaleMetres, z: 0, visibility: 0.9 };
  return {
    landmarks: [landmarks],
    worldLandmarks: [world],
    handedness: [[{ score: handednessScore, index: 0, categoryName: 'Right', displayName: 'Right' }]],
  };
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run packages/vision-mediapipe/src/observation.test.ts`
Expected: FAIL — `confidence` is still the raw handedness score.

- [ ] **Step 3: Implement the four components**

In `packages/vision-mediapipe/src/observation.ts`, add:

```ts
/**
 * Central tolerance band for the index tip, in normalized image coordinates.
 * The lower edge sits above the measured dead band at the frame bottom. Owned
 * here rather than in `TrackingConfig` so no config field crosses the worker
 * boundary; tune together with `activeRange` in `input-core`.
 */
const EDGE_BAND = { top: 0.06, right: 0.08, bottom: 0.16, left: 0.08 };

/** Plausible wrist-to-middle-MCP span in metres. Replaced by the Task A4 measurement. */
const SCALE_MIN_M = 0.04;
const SCALE_MAX_M = 0.16;

/** 1 inside the band, falling linearly to 0 at the image border. */
export function edgeProximity(tip: NormalizedImageVec2): number {
  const horizontal = bandAxis(tip.x, EDGE_BAND.left, EDGE_BAND.right);
  const vertical = bandAxis(tip.y, EDGE_BAND.top, EDGE_BAND.bottom);
  return Math.min(horizontal, vertical);
}

function bandAxis(value: number, low: number, high: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value >= low && value <= 1 - high) {
    return 1;
  }
  if (value < low) {
    return low > 0 ? value / low : 1;
  }
  return high > 0 ? (1 - value) / high : 1;
}

/** 1 for a hand inside the measured span, falling to 0 outside it. */
export function scalePlausibility(scaleM: number | undefined): number {
  if (scaleM === undefined || !Number.isFinite(scaleM)) {
    return 0;
  }
  if (scaleM >= SCALE_MIN_M && scaleM <= SCALE_MAX_M) {
    return 1;
  }
  if (scaleM < SCALE_MIN_M) {
    return SCALE_MIN_M > 0 ? Math.max(0, scaleM / SCALE_MIN_M) : 0;
  }
  return SCALE_MAX_M > 0 ? Math.max(0, 1 - (scaleM - SCALE_MAX_M) / SCALE_MAX_M) : 0;
}
```

`scalePlausibility` returns `0` for an unmeasurable span rather than `1`. A missing measurement must not read as a perfect one, because that would silently disable the far-hand protection exactly when the payload is malformed.

- [ ] **Step 4: Combine the components**

In `observationFromHandResult`, replace the `confidence` assignment:

```ts
  const score = handednessScore(result) ?? 1;
  const scale = handScaleM(result, hand.length);
  const visibility = tipVisibility(hand);
  const quality = Math.min(
    score,
    edgeProximity(indexTip),
    visibility === undefined ? 1 : visibility,
    scalePlausibility(scale),
  );
```

then set `confidence: clamp01(quality)` and keep the optional diagnostic fields as written in Task A1.

```ts
function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm vitest run packages/vision-mediapipe`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/vision-mediapipe
git commit -m "Derive tracking quality from landmarks instead of handedness

confidence gated pointer eligibility on the left/right classification
score, which says nothing about whether the fingertip is tracked and
degrades exactly when the hand crowds or leaves the frame. Baseline loss
reached 62.8% below the play area.

MediaPipe surfaces no aggregate confidence, so the score is derived from
what the result does carry: handedness, index-tip visibility, distance
from the frame edge, and metric hand scale. An unmeasurable span scores
0 rather than 1, so a malformed payload cannot read as a good frame.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task B3: Map an active range of the camera frame onto the play area

**Files:**
- Modify: `packages/contracts/src/config.ts` (`TrackingConfig`)
- Modify: `packages/game-core/src/config.ts` (`defaultGameConfig`)
- Modify: `packages/input-core/src/mirror.ts` (`ImageToGameplayOptions`, `imageLandmarkToNormalizedGameplay`)
- Modify: `packages/input-core/src/vision-pointer.ts` (pass the insets)
- Test: `packages/input-core/src/mirror.test.ts`

**Interfaces:**
- Consumes: the bottom inset from Task A4.
- Produces: `TrackingConfig.activeRange: { top: number; right: number; bottom: number; left: number }` and a transform that clamps outside points. Task A2's config snapshot already reads this field.

- [ ] **Step 1: Write the failing tests**

Add to `packages/input-core/src/mirror.test.ts`:

```ts
  it('maps the active rectangle corners onto the full play area', () => {
    const options = { mirrorX: false, activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 } };

    expect(imageLandmarkToNormalizedGameplay({ x: 0.1, y: 0.1 }, options)).toEqual({ x: 0, y: 0 });
    expect(imageLandmarkToNormalizedGameplay({ x: 0.9, y: 0.1 }, options)).toEqual({ x: 1, y: 0 });
    expect(imageLandmarkToNormalizedGameplay({ x: 0.1, y: 0.8 }, options)).toEqual({ x: 0, y: 1 });
    expect(imageLandmarkToNormalizedGameplay({ x: 0.9, y: 0.8 }, options)).toEqual({ x: 1, y: 1 });
  });

  it('clamps a point below the active rectangle instead of rejecting it', () => {
    const options = { mirrorX: false, activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 } };

    expect(imageLandmarkToNormalizedGameplay({ x: 0.5, y: 1.4 }, options)).toEqual({ x: 0.5, y: 1 });
  });

  it('mirrors after mapping so the active rectangle stays symmetric', () => {
    const options = { mirrorX: true, activeRange: { top: 0.1, right: 0.1, bottom: 0.2, left: 0.1 } };

    expect(imageLandmarkToNormalizedGameplay({ x: 0.1, y: 0.45 }, options)).toEqual({ x: 1, y: 0.5 });
  });

  it('keeps a degenerate rectangle finite', () => {
    const options = { mirrorX: false, activeRange: { top: 0.5, right: 0.1, bottom: 0.5, left: 0.1 } };

    const mapped = imageLandmarkToNormalizedGameplay({ x: 0.5, y: 0.5 }, options);
    expect(mapped).not.toBeNull();
    expect(Number.isFinite(mapped?.x ?? Number.NaN)).toBe(true);
    expect(Number.isFinite(mapped?.y ?? Number.NaN)).toBe(true);
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run packages/input-core/src/mirror.test.ts`
Expected: FAIL — the options object has no `activeRange` and no inset mapping exists.

- [ ] **Step 3: Add the config field and default**

In `packages/contracts/src/config.ts`, add to `TrackingConfig`:

```ts
  /**
   * Inset rectangle of the normalized camera frame that maps onto the play
   * area, in `[0, 1)` per edge. A larger bottom inset keeps the pointer off the
   * frame region where tracking loss was measured highest. Points outside are
   * clamped, never rejected.
   */
  activeRange: { top: number; right: number; bottom: number; left: number };
```

Set the measured values in `packages/game-core/src/config.ts`.

- [ ] **Step 4: Implement the inset mapping**

Replace `packages/input-core/src/mirror.ts` with:

```ts
import type { NormalizedGameplayVec2, NormalizedImageVec2 } from '@camera-slice/contracts';

/** Inset of the camera frame that maps onto the play area. Per edge, in [0, 1). */
export interface ActiveRange {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ImageToGameplayOptions {
  /**
   * Reflect image x into gameplay x. A front camera's unmirrored frame moves
   * opposite the player's hand. Mirroring makes the pointer follow the hand
   * the way a mirror does. Y already points down in both spaces.
   */
  mirrorX: boolean;
  activeRange?: ActiveRange;
}

/**
 * Map one upright image landmark into normalized gameplay coordinates.
 *
 * The active rectangle expands to the full play area, so the player does not
 * have to reach the frame edge. Points outside it clamp to the nearest edge so
 * an overshoot is a held position rather than an invalid observation.
 * Non-finite coordinates return null so they never become a pointer position.
 */
export function imageLandmarkToNormalizedGameplay(
  landmark: NormalizedImageVec2,
  options: ImageToGameplayOptions,
): NormalizedGameplayVec2 | null {
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) {
    return null;
  }
  const range = options.activeRange;
  let x = landmark.x;
  let y = landmark.y;
  if (range) {
    const width = 1 - range.left - range.right;
    const height = 1 - range.top - range.bottom;
    if (width > 0 && height > 0) {
      x = clamp01((landmark.x - range.left) / width);
      y = clamp01((landmark.y - range.top) / height);
    }
  }
  if (options.mirrorX) {
    x = 1 - x;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  return { x, y };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}
```

A degenerate rectangle where `width` or `height` is zero or negative leaves `x` and `y` at the raw landmark values rather than dividing by zero, so the result stays finite.

- [ ] **Step 5: Pass the insets from the pointer processor**

In `packages/input-core/src/vision-pointer.ts`, extend the options object with `activeRange` and pass it into the `imageLandmarkToNormalizedGameplay` call inside `push`. Read it from `options.tracking.activeRange`.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run packages/input-core && pnpm typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages
git commit -m "Map an active range of the camera frame onto the play area

Reaching the bottom of the screen required driving the hand to the frame
edge, where baseline loss was 62.8% against 1.4% at the top. A
comfortable sub-rectangle now expands to the full play area with a larger
bottom inset, so the dead region is never needed.

Points outside clamp to the nearest edge rather than being rejected, so
an overshoot holds position instead of becoming an invalid observation
and a phantom discontinuity. A degenerate rectangle stays finite.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

### Task B4: Verify against the PR A baseline

**Files:**
- Modify: `docs/05-delivery/07-tracking-measurements.md`

**Interfaces:**
- Consumes: everything from PR A and PR B.
- Produces: the before-and-after table that closes the DoD performance-evidence requirement.

- [ ] **Step 1: Run the full gate**

Run: `pnpm typecheck && pnpm lint && pnpm boundaries && pnpm test && pnpm build`
Expected: all clean. If `pnpm boundaries` fails, an import crossed a package edge.

- [ ] **Step 2: Capture the after state**

Play a round of at least 60 seconds with Debug on, moving through the whole play area and sitting at a comfortable distance, then download the session.

- [ ] **Step 3: Compare against the baseline**

Check each row of the spec's measurement table. The targets are: loss below `y = 1.0` under 15%, center-x loss at `y >= 0.95` under 15%, no regression at `y < 0.25`, transitions per second under 1.0, untracked share under 8%, vision rate at least 20 Hz, inference p95 at most 55 ms, and no frame-time or input-age regression.

- [ ] **Step 4: Record the outcome honestly**

Append the after numbers, the device, and the browser version to `docs/05-delivery/07-tracking-measurements.md`. If a target is not met, record the real number rather than restating the target. Note explicitly that the machine has 28 threads and 32 GB, so a weak-device result is still unmeasured.

- [ ] **Step 5: Commit**

```bash
git add docs/05-delivery/07-tracking-measurements.md
git commit -m "Record the after measurement against the PR A baseline

Closes the before-and-after evidence the performance budget requires.
Records the real numbers, including any target not met.

Co-Authored-By: Claude Opus 4.8 (noreply@anthropic.com)"
```

---

## Out of Scope

Carried forward deliberately, not forgotten:

- The dead `below-min-speed` reject counter in `packages/game-core/src/simulation.ts`. It reads as a meaningful zero in a debug JSON but is unreachable, because `slashActive` already requires `speed >= minSpeed`. Worth folding into a PR A follow-up.
- Aspect correction. Capture is 4:3 and the play area is typically wider, so the physical sweep stays mildly anisotropic. Deferred because it was not what the measurement implicated.
- The 57% miss rate, which is a spawn-density and timing question rather than a tracking defect.
- Visual polish: graphics, animation, assets, meshes. Queued after validation is unblocked.
- Weak-device and mobile baselines.
