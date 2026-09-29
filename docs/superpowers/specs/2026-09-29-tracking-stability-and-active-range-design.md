# Tracking Stability and Active-Range Pointer Design

- **Status:** Draft for review
- **Date:** 2026-09-29
- **Author:** coordinator
- **Supersedes:** nothing
- **Superseded by:** nothing
- **Related:** ADR-003, ADR-004, ADR-005, ADR-007, `docs/02-architecture/05-tracking-state-machine.md`, `docs/04-engineering/01-performance-budget.md`

## Problem

Phase 6 product validation is blocked by an input-quality defect. A Phase 6 session
on a 59-second camera round reported two coupled symptoms: the hand has to be held
close to the camera, and tracking focus is lost during play.

The measured cause is a dead region at the bottom of the camera frame. Tracking
loss by vertical band, from `camera-slice-debug-session.json`:

| Pointer y band | Timeline rows | Not tracked | Loss rate |
|---|---:|---:|---:|
| 0.00–0.25 | 215 | 3 | 1.4% |
| 0.25–0.50 | 1023 | 153 | 15.0% |
| 0.50–0.75 | 839 | 164 | 19.5% |
| 0.75–1.00 | 501 | 64 | 12.8% |
| 1.00–1.20 | 333 | 209 | **62.8%** |

333 of 3000 timeline rows have `pointerY > 1.0`. Below the play area the model
loses the hand in roughly 3 of 5 frames. The top of the frame loses 1.4%.

The current transform maps the whole camera frame onto the whole play area, so
reaching the bottom of the screen requires driving the hand to the bottom edge of
the field of view. That is the region where tracking is worst, so the effective
reachable area is smaller than the mapping suggests. Leaning closer to compensate
degrades the landmark model further, which is the reported "lose focus" symptom.

A second, independent defect: `VisionObservation.confidence` is populated from the
handedness category score.

```ts
// packages/vision-mediapipe/src/observation.ts
const score = handednessScore(result);
return { sourceTimestampMs, handPresent: true, confidence: score ?? 1, indexTip };
```

Handedness confidence describes left-versus-right classification. It is not a
tracking-quality signal, and `TrackingConfig.minConfidence` gates pointer
eligibility on it. MediaPipe applies `minTrackingConfidence` and
`minHandPresenceConfidence` internally and does not surface either value, so no
such signal can be read directly from `HandLandmarkerResult`, which carries only
`landmarks`, `worldLandmarks`, `handedness`, and the deprecated `handednesses`.

## Goals

1. A comfortable seated hand position can reach the whole play area.
2. Tracking state does not flap during ordinary play.
3. The confidence gate measures something meaningful about tracking quality.
4. Before/after measurement is captured on one named machine.

## Non-goals

- Pointer gain or speed amplification. Measurement shows the pointer already
  sweeps x p05–p95 = 0.188–0.778 and y p05–p95 = 0.133–1.003. The reachable area
  is not small; its lower edge is unreliable.
- Body, pose, or second-hand tracking.
- Live camera compositing, avatar, runtime mesh cutting, YOLO, depth.
- Visual asset, mesh, and animation polish. That is Phase 5 follow-up work, to be
  scheduled after validation is unblocked, not before.
- Changing fruit kinematics, spawn density, or scoring. The 57% miss rate is a
  tuning question, not a defect; `apexesAtOrBelowCenter = 0` confirms the earlier
  launch-band work is healthy.

## Approach

Three changes, each independently testable, ordered by confidence in the evidence.

### 1. Active-range mapping in the input transform

Map a comfortable sub-rectangle of the normalized camera frame onto the full
play area, with an asymmetric bottom margin sized from the measured dead zone.

- Add `activeRange` to `TrackingConfig` in `packages/contracts/src/config.ts`:
  an inset rectangle in normalized image space, `{ top, right, bottom, left }`,
  each in `[0, 1)`.
- `imageLandmarkToNormalizedGameplay` in `packages/input-core/src/mirror.ts` maps
  the active rectangle onto `[0,1]²`, then applies `mirrorX`. Points outside the
  rectangle clamp to the nearest edge; they are not rejected.
- Default: `top 0.06`, `bottom 0.22`, `left 0.08`, `right 0.08`. The bottom inset
is sized above the measured `pointerY > 1.0` band, so the play area is served by
the region where loss is 1.4–19.5% rather than 62.8%.

This keeps the whole existing signature and adds no new package edge. It is a
completable item, not a reversal: `mirror.ts` already documents that "aspect crop
is not applied in this spike."

Aspect handling is deliberately deferred. Capture is requested at 640×480 (4:3)
and the play area is typically wider, so the physical sweep stays mildly
anisotropic. Correcting it means letterbox-cropping the frame to the play-area
aspect before mapping. That is correct, but it is a second change with its own
visual consequence, and it is not required by the measured dead zone. It becomes
a follow-up if post-change measurement still shows x is the harder axis.

### 2. Derived tracking quality

Replace the handedness score with a quality score derived from data the adapter
does have, computed inside the vision worker where the landmarks live.

`quality = min(handednessScore, edgeProximity, scalePlausibility)`

- `handednessScore` — kept, still the only model-emitted probability available.
- `edgeProximity` — `1` when the index tip is inside the frame's central
  tolerance band, falling linearly to `0` at the image border. The tolerance
  band is a constant owned by `vision-mediapipe`, sized so its lower edge sits
  above the measured dead zone.
- `scalePlausibility` — from `worldLandmarks`, the wrist-to-middle-finger-MCP
  span in metres is roughly 0.08–0.10 for an adult hand. Values far outside
  `[0.04, 0.16]` scale toward `0`, which penalises a hand crowding the frame,
  the reported "had to play closer" case.

Non-finite input on any component yields `0`, which routes to the existing
invalid-observation path in `derivePointerState`.

This changes the meaning of `VisionObservation.confidence` and requires an ADR.

### Boundary placement

The score is computed in `vision-mediapipe`, not `input-core`. `input-core` must
not import MediaPipe, and `worldLandmarks` is only readable inside the worker
where the landmarker result exists. The active rectangle from change 1 is
`TrackingConfig` owned by `input-core`, so `edgeProximity` deliberately does not
reference it; it uses a local constant instead. The two stay independent:
`input-core` maps the surviving samples, `vision-mediapipe` scores them. The
constant is duplicated deliberately so no config field crosses the worker
boundary.

### 3. Confidence hysteresis

Different thresholds to enter and to remain `tracked`, to stop the 2.83
transitions-per-second flapping observed in the baseline.

- Add `enterConfidence` and `remainConfidence` to `TrackingConfig`, with
  `remainConfidence <= enterConfidence`.
- `createTrackingStateMachine` takes both. Remaining `tracked` requires
  `remainConfidence`; acquiring requires `enterConfidence`.
- Defaults: `enterConfidence 0.55`, `remainConfidence 0.35`. The gap absorbs
  per-frame score jitter without widening the tracking window.

`docs/02-architecture/05-tracking-state-machine.md` already authorises this:
hysteresis is "a tuning strategy, not a required implementation." This change
makes the doc's threshold language match the code.

## Contracts impact

`VisionObservation.confidence` changes meaning. Its doc comment currently reads
"Detection confidence in [0, 1]". It becomes "Derived tracking quality in
[0, 1]". `TrackingConfig` gains `activeRange`, `enterConfidence`, and
`remainConfidence`. Both are additive or comment-level, so existing replay
fixtures and mouse/replay providers are unaffected: they set
`minConfidence` and never populate the new fields, and the defaults keep them
valid.

`packages/input-core` must not import MediaPipe. The quality formula takes plain
numbers and the landmark span in metres, so it lives in `vision-mediapipe` and
only the resulting scalar crosses the boundary.

## Data flow

```text
camera frame ──▶ worker: detectForVideo
                  │
                  ├─▶ landmarks, worldLandmarks, handedness
                  │
                  └─▶ observationFromHandResult
                        └─▶ quality = min(handedness, edge, scale)
                             └─▶ { sourceTimestampMs, handPresent, confidence, indexTip }
                                    │
                                    ▼  (worker boundary, unchanged shape)
                          input-core tracking machine
                            ├─ enterConfidence to acquire
                            └─ remainConfidence to stay
                                   │
                                   ▼
                          activeRange map + mirrorX ──▶ PointerState ──▶ game-core
```

## Testing

- `mirror.test.ts` — active rectangle maps its corners to `[0,1]²`; points outside
  clamp; mirror still inverts x after mapping; degenerate rect does not divide by
  zero.
- `observation.test.ts` — quality is `0` for a hand at the frame edge, `0` for an
  implausible hand scale, equals handedness when the hand is central and
  well-scaled; non-finite components yield `0`.
- `tracking-machine.test.ts` — hysteresis: a score between `remainConfidence` and
  `enterConfidence` keeps a `tracked` machine `tracked` but cannot acquire a
  `searching` one.
- `debug-session.test.ts` — the new per-band loss metric is exported and stable.
- Replay fixtures must produce byte-identical collision output for the same seed
  and config, satisfying invariant 6. Adding config fields must not perturb
  seeded simulation.

## Measurement plan

Baseline is the existing capture. Machine: Windows 11, Chrome 148.0.7778.280
(inside Cursor Electron shell), Intel UHD 770, WebGL2, 1595×1276 at DPR 1.

| Metric | Before | Target after |
|---|---:|---|
| Loss rate, y > 1.0 | 62.8% | below 15% |
| Loss rate, y < 0.25 | 1.4% | no regression |
| Tracking transitions/sec | 2.83 | below 1.0 |
| Untracked time share | 20.2% | below 8% |
| Effective vision rate | 26.3 Hz | at least 20 Hz |
| Frame time p95 | 0.6 ms | no regression |
| Input age p95 | 46.9 ms | no regression |

`pnpm boundaries`, `pnpm typecheck`, `lint`, `test`, and `build` all pass. One
after-capture on the same machine, same scenario.

## Known limitations

- Quality scoring is a heuristic, not a calibrated probability. Thresholds are
  starting values from one machine and one lighting setup, not a validated set.
- The active rectangle is asymmetric by measurement, not by user research. If
  players report the top is now hard to reach, the insets are one-line config.
- Miss rate is untouched by this work and remains a tuning question.
- The dead `below-min-speed` reject counter in `simulation.ts` is a separate
  finding, out of scope here, and should be fixed or removed before it misleads
  a later analysis.

## Risks

- The derived score could gate out good tracking if the edge penalty is too
  aggressive. Mitigation: penalty is linear and the defaults are conservative.
- Hysteresis could mask genuine loss. Mitigation: `remainConfidence` is well
  below `enterConfidence`, and `temporaryLossMs` still applies.
- Changing confidence semantics could invalidate the baseline comparison. The
  after-capture uses the same machine and scenario, so the comparison holds.
