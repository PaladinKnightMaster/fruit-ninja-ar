# ADR-020: Opt-In Beta Dual-Blade Two-Hand Camera Mode

- **Status:** Accepted
- **Date:** 2026-12-22
- **Decision owners:** Project team
- **Supersedes:** Partially supersedes ADR-003 (`numHands: 1` ceiling) and ADR-004 (single index-fingertip pointer) when the player explicitly opts into Dual-Blade Beta mode
- **Superseded by:** None

## Context

The Camera Slice MVP (ADR-003, ADR-004) tracks a single hand (`numHands: 1`) and converts one index fingertip (landmark `8`) into a single `PointerState`. Now that all M0–M5 MVP milestones are complete, we want to explore multi-hand webcam interaction for future computer-vision projects by allowing players to slice with **both left and right index fingertips simultaneously** (**Dual-Blade Mode**), while keeping single-hand (`numHands: 1`) as the default production configuration so baseline inference latency and single-hand reliability are never compromised.

## Decision

Introduce an **opt-in Beta Dual-Blade Two-Hand Camera Mode** (default **Off**, persisted in `localStorage` under `camera-slice.dual-blade-beta.v1` and toggleable in the Dojo menu):

1. **Vision (`@camera-slice/vision-mediapipe` & `@camera-slice/contracts`)**:
   - `HandDetectorOptions` and `VisionWorkerRequest` (`init`) accept an optional `numHands?: 1 | 2` parameter (default `1`).
   - When `numHands === 2` and MediaPipe detects a second hand (`landmarks[1]`) with a finite index fingertip (`hand[8]`), `observationFromHandResult` populates `VisionObservation.secondaryHand` (`SecondaryHandObservation`) containing that second hand's `indexTip`, `confidence`, `tipVisibility`, `handScaleM`, `apparentSpan`, and `landmarks`.
2. **Input (`@camera-slice/input-camera`)**:
   - `createCameraPointerProvider` maintains a second independent `VisionPointerProcessor` (`secondaryProcessor`) sharing the active Comfort-Zone range and uses nearest-neighbor fingertip association when two hands are present so MediaPipe array-order swaps between `landmarks[0]` and `landmarks[1]` never create cross-screen jump slashes.
   - Exposes `getSecondaryLatest(): PointerState | null` and `latestSecondaryLandmarks(): readonly NormalizedImageVec2[] | null`.
3. **Simulation & Presentation (`@camera-slice/renderer-playcanvas` & `apps/web`)**:
   - `advancePlayableFrame` submits the primary `PointerState` and, when present, the secondary `PointerState` at the same timestamp (`elapsedMs === 0` on the second call so kinematics advance once while swept collision evaluates both blades).
   - `SceneFrame` accepts an optional `secondaryPointer?: PointerState | null`, rendering a second pointer sphere and splitting the pooled 12-segment slash trail (`6` segments per blade) without allocating additional trail entities.
   - `HandRadarHud` renders both hand wireframes and index-tip dots when Dual-Blade Beta mode is active.

## Decision drivers

- Hands-on experimentation with multi-hand MediaPipe tracking (`numHands: 2`), inter-frame hand identity association, and dual swept-segment collision for future vision projects.
- Zero regression to the default single-hand (`numHands: 1`) path.
- Strict preservation of all 7 critical invariants (including Invariant #2: one fruit emits at most one slice event even if both hands cross the same fruit on the same frame, and Invariant #3: lost tracking on either hand disables that hand's slash immediately).

## Considered options

### Option A: Always run `numHands: 2` by default

- **Benefits:** No mode toggle needed.
- **Costs:** Increases MediaPipe palm-detection / landmark-refinement compute cost for players who only use one hand.

### Option B: Opt-In Beta Dual-Blade Mode (`numHands: 2` when enabled, `numHands: 1` default) (Chosen)

- **Benefits:** Keeps the proven `numHands: 1` MVP baseline as the default while enabling full two-hand dual-katana slicing and telemetry when toggled on.
- **Costs:** Requires passing `numHands` during vision worker initialization (or restarting the vision worker when toggled).

## Consequences

### Positive

- Players can wield two katanas simultaneously with left and right index fingers.
- Nearest-neighbor fingertip association prevents MediaPipe `landmarks[0]` / `landmarks[1]` index swaps from creating false cross-screen slashes.
- Single-hand (`numHands: 1`) remains the default and is unaffected when Dual-Blade Beta is off.

### Negative / tradeoffs

- Enabling `numHands: 2` roughly doubles landmark refinement work per analyzed camera frame on the vision worker thread.

## Guardrails

- Default `numHands` MUST remain `1` (`Dual-Blade Beta: OFF` by default).
- Each hand must run its own independent `TrackingStateMachine` and `ExponentialPositionFilter`; never average or blend two hands into one pointer.
- If a hand disappears, its processor must immediately transition through `occluded` / `lost` with `slashActive = false` and `continuous = false`.
- One fruit still emits at most one `fruit-sliced` event even if both hands sweep across it in the same frame.

## Validation

- Unit tests in `packages/vision-mediapipe/src/observation.test.ts` verifying `numHands: 1` (ignores second hand) vs `numHands: 2` (extracts `secondaryHand`).
- Unit tests in `packages/input-camera/src/camera-provider.test.ts` verifying independent primary + secondary `PointerState` tracking, nearest-neighbor slot stability when MediaPipe swaps hand order, and immediate slash deactivation when the second hand is lost.
- Unit tests in `apps/web/src/playable-frame.test.ts` verifying simultaneous dual-pointer slicing without double-stepping simulation kinematics.

## Revisit when

- MediaPipe Tasks Vision introduces stable per-hand tracking IDs across frames in VIDEO mode.
- Dual-Blade mode is promoted from Beta to a standard mode after cross-device profiling.

## References

- `docs/03-adrs/003-mediapipe-hand-landmarker.md`
- `docs/03-adrs/004-index-fingertip-as-pointer.md`
- `packages/vision-mediapipe/src/observation.ts`
- `packages/input-camera/src/camera-provider.ts`
