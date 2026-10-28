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
reachable area is smaller than the mapping suggests.

The player reported **both** failure directions, and they compound:

1. Sitting back, the hand becomes small in frame and the fingertip stops being
   tracked reliably. The player cannot play at a comfortable distance.
2. Reaching down, the hand enters the dead bottom band and tracking collapses.

These are not the same defect. Failure 1 is a resolution and hand-scale limit;
failure 2 is a frame-region limit. Measuring only the pointer position cannot
separate them, so the fix must address both, and the quality signal must be able
to observe both.

Loss at low y is not merely a reach problem. Restricting to rows with the tip in
the horizontal center band (x 0.40–0.60) removes any left/right reach factor:

| Subset | Rows | Not tracked | Loss rate |
|---|---:|---:|---:|
| Center x, all y | 1126 | 256 | 22.7% |
| Center x, y ≥ 0.95 | 220 | 86 | **39.1%** |

Loss rises from 22.7% to 39.1% at low y even with x held central, so the bottom
band is genuinely worse rather than merely harder to reach.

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
2. A comfortable seated hand position can also be *tracked* — the player is not
   forced to lean in to keep the hand large enough for the model.
3. Tracking state does not flap during ordinary play.
4. The confidence gate measures something meaningful about tracking quality.
5. Before/after measurement is captured on one named machine.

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

Five changes, split across two pull requests. PR A is measurement; PR B is
behaviour. The split exists because the thresholds in PR B cannot be set
defensibly until PR A has produced the distributions they depend on.

### 0. Instrument the confidence signal (PR A)

The live debug overlay prints `confidence`, but the recorded session does not
capture it. `DebugTimelineSample` carries `trackingState`, `pointerX`, and
`pointerY`, and nothing that the confidence thresholds depend on. The report
also does not record the config it ran under, so a capture is not self-describing.

Thresholds in changes 3 and 4 cannot be set from a prior. `minConfidence 0.5`,
`enterConfidence 0.55`, `remainConfidence 0.35`, and the `[0.04, 0.16]` hand-scale
band are all currently estimates. Add the missing instrumentation, capture, and
derive the thresholds from the observed distribution:

- `enterConfidence` sits above the band where tracking demonstrably held.
- `remainConfidence` sits near the 10th percentile of confidence while tracked,
  low enough to absorb per-frame jitter, high enough to still exclude the
  measured dead band.

Fields to add to the recorded session:

| Field | Purpose |
|---|---|
| `confidence` per timeline row | The distribution the gate is tuned against |
| `tipVisibility` | Check whether it discriminates; a near-constant field is decoration and gets removed |
| `handScaleM` | Wrist-to-middle-MCP span in metres, so the scale band is measured rather than assumed |
| `captureWidth`, `captureHeight` | Confirm the resolution change actually took effect |
| `config` snapshot | Active range insets and both thresholds, so the file describes the run |

The config snapshot matters more than it first appears. A capture that records
outcomes but not settings cannot support a later before-and-after claim, which
`docs/04-engineering/01-performance-budget.md` requires.

Recording stays local and bounded. These are additional fields on rows already in
a fixed-capacity ring buffer, plus one small immutable config object per report.
No new series, no unbounded growth, nothing uploaded.

### 1. Raise inference resolution (PR A)

The far-hand failure is a resolution problem. Capture is requested at 640×480:

```ts
// packages/input-camera/src/camera-capture.ts
const IDEAL_FRAME_WIDTH = 640;
const IDEAL_FRAME_HEIGHT = 480;
```

A hand at a comfortable seated distance occupies a small fraction of that frame,
so the fingertip is only a few pixels across and per-landmark visibility drops.
No downstream filter recovers detail the capture never contained.

Raise the requested capture size to 1280×720 and keep the 4:3-versus-play-area
aspect note as a known follow-up. Inference cost rises, so this must be measured,
not assumed. The performance budget already warns against requesting maximum
resolution by default and says to measure tracking quality before increasing it;
this is that measurement-driven increase, and 1280×720 is a moderate step rather
than maximum.

If p95 inference exceeds the budget or the effective vision rate falls below
20 Hz, fall back to 960×540. The resolution becomes a named config constant so
the fallback is one edit, not a code change.

### 2. Active-range mapping in the input transform (PR B)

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
the region where loss is 1.4–19.5% rather than 62.8%. **Provisional:** the bottom
value is the one most likely to move once PR A shows how the dead band responds
to higher capture resolution, which may shrink it.

This keeps the whole existing signature and adds no new package edge. It is a
completable item, not a reversal: `mirror.ts` already documents that "aspect crop
is not applied in this spike."

Aspect handling is deliberately deferred. Capture is requested at 640×480 (4:3)
and the play area is typically wider, so the physical sweep stays mildly
anisotropic. Correcting it means letterbox-cropping the frame to the play-area
aspect before mapping. That is correct, but it is a second change with its own
visual consequence, and it is not required by the measured dead zone. It becomes
a follow-up if post-change measurement still shows x is the harder axis.

### 3. Derived tracking quality (PR B)

Replace the handedness score with a quality score derived from data the adapter
does have, computed inside the vision worker where the landmarks live.

`quality = min(handednessScore, edgeProximity, tipVisibility, scalePlausibility)`

- `handednessScore` — kept, still the only model-emitted class probability
  available.
- `edgeProximity` — `1` when the index tip is inside the frame's central
  tolerance band, falling linearly to `0` at the image border. The band is a
  constant owned by `vision-mediapipe`, with an asymmetric lower edge placed
  above the measured dead zone.
- `tipVisibility` — the `visibility` field MediaPipe reports per landmark. This
  is a **per-landmark quality signal that the adapter does surface**, and it is
  the direct observable for the "sat back and the hand got small" case. A small
  hand yields low per-landmark visibility, so `min(visibility of landmarks 0..8)`
  gives a cheap, model-derived far-hand penalty. The fingertip's own
  `visibility` is the primary term.
- `scalePlausibility` — from `worldLandmarks`, the wrist-to-middle-finger-MCP
  span in metres is roughly 0.08–0.10 for an adult hand. Values far outside
  `[0.04, 0.16]` scale toward `0`, penalising a hand crowding the frame. This
  covers the opposite extreme, the player leaning in too close. **Provisional:**
  the band is an assumption about human hand size, and PR A's `handScaleM` field
  measures what this machine actually produces before the band is fixed.

Non-finite input on any component yields `0`, which routes to the existing
invalid-observation path in `derivePointerState`.

This changes the meaning of `VisionObservation.confidence` and requires an ADR.

### Boundary placement

The score is computed in `vision-mediapipe`, not `input-core`. `input-core` must
not import MediaPipe, and `worldLandmarks` and `visibility` are only readable
inside the worker where the landmarker result exists. The active rectangle from
change 2 is `TrackingConfig` owned by `input-core`, so `edgeProximity`
deliberately does not reference it; it uses a local constant instead. The two
stay independent: `input-core` maps the surviving samples, `vision-mediapipe`
scores them. The constant is duplicated deliberately so no config field crosses
the worker boundary.

### 4. Confidence hysteresis (PR B)

Different thresholds to enter and to remain `tracked`, to stop the 2.83
transitions-per-second flapping observed in the baseline.

- Add `enterConfidence` and `remainConfidence` to `TrackingConfig`, with
  `remainConfidence <= enterConfidence`.
- `createTrackingStateMachine` takes both. Remaining `tracked` requires
  `remainConfidence`; acquiring requires `enterConfidence`.
- Defaults: `enterConfidence 0.55`, `remainConfidence 0.35`. The gap absorbs
  per-frame score jitter without widening the tracking window. **Provisional:**
  both are placeholders until PR A reports the observed confidence distribution;
  they are replaced by the 10th-percentile rule in change 0, not defended.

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
  implausible hand scale, `0` for low tip visibility, equals handedness when the
  hand is central, well-scaled, and fully visible; non-finite components yield
  `0`.
- `tracking-machine.test.ts` — hysteresis: a score between `remainConfidence` and
  `enterConfidence` keeps a `tracked` machine `tracked` but cannot acquire a
  `searching` one.
- `debug-session.test.ts` — the new fields appear on every timeline row and in
  the config snapshot; a null confidence or absent hand scale records as null
  rather than `0`, so "no measurement" is distinguishable from "measured zero";
  the config snapshot round-trips the values the round ran under.
- The per-band loss analysis used in this document is scripted against the
  recorded JSON, not run by hand, so the before-and-after comparison is
  reproducible.
- Replay fixtures must produce byte-identical collision output for the same seed
  and config, satisfying invariant 6. Adding config fields must not perturb
  seeded simulation.

## Measurement plan

Baseline is the existing capture. Machine: Windows 11, Chrome 148.0.7778.280
(inside Cursor Electron shell), Intel UHD 770, WebGL2, 1595×1276 at DPR 1.

| Metric | Before | Target after |
|---|---:|---|
| Loss rate, y > 1.0 | 62.8% | below 15% |
| Loss rate, center x, y ≥ 0.95 | 39.1% | below 15% |
| Loss rate, y < 0.25 | 1.4% | no regression |
| Tracking transitions/sec | 2.83 | below 1.0 |
| Untracked time share | 20.2% | below 8% |
| Effective vision rate | 26.3 Hz | at least 20 Hz |
| Inference time p95 | 43.6 ms | at most 55 ms |
| Frame time p95 | 0.6 ms | no regression |
| Input age p95 | 46.9 ms | no regression |

The two low-y rows are separate: the first covers reach, the second covers
genuine bottom-band tracking quality at central x.

`pnpm boundaries`, `pnpm typecheck`, `lint`, `test`, and `build` all pass. One
after-capture on the same machine, same scenario, at 1280×720.

## Known limitations

- Quality scoring is a heuristic, not a calibrated probability. Thresholds are
  starting values from one machine and one lighting setup, not a validated set.
- The active rectangle is asymmetric by measurement, not by user research. If
  players report the top is now hard to reach, the insets are one-line config.
- Miss rate is untouched by this work and remains a tuning question.
- The baseline machine is a strong one: 28 hardware threads, 32 GB, integrated
  Intel UHD 770. Inference cost at 1280×720 on a laptop or phone is unmeasured,
  so the "comfortable distance" result is confirmed on desktop only.
- The dead `below-min-speed` reject counter in `simulation.ts` is a separate
  finding, out of scope here, and should be fixed or removed before it misleads
  a later analysis.

## Risks

- Raising capture resolution may push inference past the budget on weaker
  hardware. Mitigation: 1280×720 is a named constant with a 960×540 fallback,
  and p95 inference plus effective vision rate are in the measurement table. The
  baseline machine has 28 cores and 32 GB, so it will not reveal a weak-device
  regression; that gap is stated in Known limitations.
- The derived score could gate out good tracking if the edge penalty is too
  aggressive. Mitigation: penalty is linear and the defaults are conservative.
- `tipVisibility` may be near-constant in practice, making it inert. Mitigation:
  the after-capture reports confidence distribution; if the term does not
  discriminate, it is dropped rather than left in as decoration.
- Hysteresis could mask genuine loss. Mitigation: `remainConfidence` is well
  below `enterConfidence`, and `temporaryLossMs` still applies.
- Changing confidence semantics could invalidate the baseline comparison. The
  after-capture uses the same machine and scenario, so the comparison holds.

## Ordering

**PR A — measurement, then resolution.**

1. Change 0, instrumentation. Without it the rest is guesswork.
2. Capture a baseline at the current 640×480 with the new fields.
3. Change 1, raise to 1280×720. Capture again, same scenario.

Those two captures answer two questions at once: what the confidence
distribution actually looks like, and whether higher resolution alone fixes the
far-hand case. Both are needed before any threshold is committed.

**PR B — behaviour, with measured thresholds.**

4. Set the hysteresis thresholds from the observed distribution, not the
   placeholders.
5. Change 2, active-range mapping, re-sizing the bottom inset if the dead band
   shrank at higher resolution.
6. Change 3, derived quality, keeping only the components that discriminate in
   the PR A data, and change 4, hysteresis, with thresholds read from the same
   distribution.
7. Capture and compare against the PR A baseline.

Resolution is measured before the quality signal is built, because it is the
only change that can fix far-hand loss directly and its cost is unknown until
measured. If 1280×720 alone restores comfortable-distance tracking, the
`tipVisibility` and `scalePlausibility` terms may prove unnecessary and the
quality signal can stay small. If it does not, those terms carry that case.
