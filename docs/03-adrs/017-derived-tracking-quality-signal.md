# ADR-017: Derive Tracking Quality From Landmarks Instead of Handedness

- **Status:** Accepted
- **Date:** 2026-09-29
- **Decision owners:** Project team
- **Supersedes:** None
- **Superseded by:** None

## Context

`VisionObservation.confidence` is the value `TrackingConfig.minConfidence` gates
pointer eligibility on. It has been populated from the MediaPipe handedness
category score.

Handedness confidence describes left-versus-right hand classification. It is not
a measure of whether the fingertip is well tracked, and it is not stable in the
conditions where tracking is hardest. A hand that fills the frame, is cropped at
the border, or is lit poorly can still be confidently classified as left or
right while its landmarks are unreliable.

A 59-second camera round on Windows 11 / Chrome 148 / Intel UHD 770 measured
tracking loss by vertical band of the play area:

| Pointer y band | Rows | Not tracked | Loss rate |
|---|---:|---:|---:|
| 0.00–0.25 | 215 | 3 | 1.4% |
| 0.50–0.75 | 839 | 164 | 19.5% |
| 1.00–1.20 | 333 | 209 | 62.8% |

Loss is concentrated in one region and is not uniform, so a single global
probability threshold cannot express it. The tracker also flapped at 2.83 state
transitions per second, with 20.2% of recorded time untracked.

A real tracking-quality signal would be preferable. MediaPipe does not expose one
as a single field. `HandLandmarkerResult` carries only `landmarks`,
`worldLandmarks`, `handedness`, and the deprecated `handednesses`.
`minTrackingConfidence`, `minHandPresenceConfidence`, and
`minHandDetectionConfidence` are applied internally by the detector and never
surfaced, so no aggregate confidence can be read out of the result.

Two usable signals do exist inside the result and are not currently used:
`visibility`, reported per landmark as the likelihood that landmark is visible in
the image, and `worldLandmarks`, which give metric hand scale.

The player also reported that tracking degrades when sitting back, not only when
reaching down. A distant hand is small in frame, so per-landmark visibility drops
and the fingertip spans few pixels. That is a resolution limit: no downstream
filter can recover detail the capture never contained.

A decision is required because the meaning of a contract field is currently
misleading, and because the fix changes `contracts`.

## Decision

Define `VisionObservation.confidence` as a **derived tracking-quality score** in
`[0, 1]`, computed at the vision boundary from data the adapter does have:

```text
quality = min(handednessScore, edgeProximity, tipVisibility, scalePlausibility)
```

- `handednessScore` — the existing model-emitted probability, retained because
  it is the only class probability available. It is one factor, not the whole
  signal.
- `edgeProximity` — `1` when the index tip is inside a central tolerance band,
  falling linearly to `0` at the image border. Penalises the measured failure
  region, with an asymmetric lower edge above the dead zone.
- `tipVisibility` — the per-landmark `visibility` the adapter does surface.
  This is the direct observable for the far-hand case, where the hand is small
  in frame and landmark visibility falls.
- `scalePlausibility` — from `worldLandmarks`, the wrist-to-middle-finger-MCP
  span in metres is roughly 0.08–0.10 for an adult hand. Values far outside
  `[0.04, 0.16]` scale toward `0`, penalising a hand crowding the frame.

The score is computed in `packages/vision-mediapipe`, inside the worker where
the landmarker result exists. Only the resulting scalar crosses the worker
boundary, so the `input-core` ban on importing MediaPipe still holds.

Apply confidence hysteresis in the tracking state machine: a higher threshold to
acquire `tracked`, a lower threshold to remain `tracked`. This is the strategy
`docs/02-architecture/05-tracking-state-machine.md` already authorises as a
tuning choice.

Map a comfortable sub-rectangle of the camera frame onto the full play area via
an `activeRange` inset on `TrackingConfig`, with a larger bottom inset sized from
the measured dead zone, so reaching the bottom of the screen does not require
driving the hand to the frame edge.

Raise requested capture resolution from 640×480 to 1280×720, because the
far-hand failure is a resolution limit rather than a filtering limit. Treat this
as the first change to measure, since it is the only one that can restore
tracking at a comfortable distance and its cost is unknown until measured.

### Threshold values are not decided by this ADR

The numeric thresholds referenced here — the active-range insets, the two
hysteresis thresholds, and the hand-scale plausibility band — are **not fixed by
this record and must not be treated as decided.** They are starting estimates
from one machine and one lighting setup, and the recorded debug session does not
yet capture the confidence distribution they depend on.

Instrumentation lands first: the recorded session gains per-row confidence,
per-landmark tip visibility, measured hand scale, actual capture size, and a
snapshot of the config the round ran under. Thresholds are then derived from
that observed distribution, using the 10th percentile of confidence while
tracked for the hysteresis floor.

This ordering is deliberate. The confidence gate, the hysteresis pair, and the
scale band all decide whether a frame is usable, so a value chosen without the
distribution is a guess that silently determines playability.

## Decision drivers

- The confidence gate must reflect tracking quality, not hand identity.
- The measured loss distribution is spatially concentrated; the gate and the
  mapping must both account for it.
- Flapping must fall without widening the tracking window into unreliable
  regions.
- The `input-core` and `vision-mediapipe` package boundaries must hold.

## Considered options

### Option A — Keep handedness as confidence, only add hysteresis

Smallest change. No contract semantics change, so no ADR needed.

Costs: the gate still measures the wrong quantity, so it still degrades exactly
when the hand crowds the frame, which is the reported "play closer" symptom.
Hysteresis would damp the symptom without correcting the signal.

### Option B — Read a real tracking confidence from MediaPipe

The ideal outcome if the value exists.

Costs: not possible. Verified against `@mediapipe/tasks-vision@1.0.1`;
`HandLandmarkerResult` exposes no such field. The thresholds are applied
internally and discarded.

### Option C — Derived quality score from available landmarks

Costs: the score is a heuristic, not a calibrated probability. Thresholds come
from one machine and one lighting setup. The scale term depends on
`worldLandmarks`, which assumes a physically plausible adult hand.

## Consequences

### Positive

- The confidence field means something defensible.
- A single signal covers all three reported failure modes: edge loss,
  hand-crowding loss, and far-hand loss.
- Hysteresis reduces transitions without loosening the gate.
- The bottom of the play area becomes reachable from a comfortable position.
- Higher capture resolution improves far-hand tracking for every consumer of the
  frame, not only the quality score.

### Negative / tradeoffs

- Heuristic thresholds need re-tuning per device and lighting.
- `worldLandmarks` assumes an adult hand scale; it is not a general
  anthropometric model.
- Two edge-of-frame notions exist — the `activeRange` inset in `input-core` and
  the `edgeProximity` band in `vision-mediapipe`. They are deliberately
  independent so no config field crosses the worker boundary, but they must be
  tuned as a pair.

## Guardrails

- Do not reintroduce handedness as the sole confidence signal.
- Do not move quality computation into `input-core`; that would require
  importing MediaPipe types there.- Do not widen `temporaryLossMs` to hide flapping. Fix the gate instead.
- Do not treat the derived score as a probability in telemetry or docs.
- Do not let `activeRange` reject points outside the rectangle. Clamp instead,
  so an overshoot never becomes an invalid observation.
- Do not request maximum camera resolution. 1280×720 is a measured step with a
  960×540 fallback, per the performance budget's guidance to increase
  resolution only after measuring tracking quality.
- Do not commit threshold values before the instrumentation capture exists. An
  unmeasured threshold is a guess that decides playability.
- Do not record a missing measurement as `0`. Null and zero are different
  claims, and conflating them corrupts the distribution the thresholds are
  derived from.

## Validation

Unit tests cover: central well-scaled fully-visible hand scores equal to
handedness; a frame-edge tip scores `0`; an implausible hand scale scores `0`;
low tip visibility scores `0`; non-finite components score `0`; hysteresis keeps
a tracked machine tracked at a score between the two thresholds but cannot
acquire a searching one; the active rectangle maps its corners to `[0,1]²` and
clamps outside points.

Measured on the baseline machine, before and after, same scenario:

| Metric | Before | Target |
|---|---:|---:|
| Loss rate, y > 1.0 | 62.8% | below 15% |
| Loss rate, center x, y ≥ 0.95 | 39.1% | below 15% |
| Tracking transitions/sec | 2.83 | below 1.0 |
| Untracked time share | 20.2% | below 8% |
| Effective vision rate | 26.3 Hz | at least 20 Hz |
| Inference time p95 | 43.6 ms | at most 55 ms |

## Revisit when

- MediaPipe surfaces a real aggregate tracking or presence confidence in a future
  version, which would make `tipVisibility` and `scalePlausibility` unnecessary.
- After-capture shows `tipVisibility` is near-constant and carries no
  discriminating information, in which case it should be removed rather than kept
  as decoration.
- Controlled testing on more than one device shows the derived thresholds do not
  transfer, or shows 1280×720 is too costly on weaker hardware.
- A user study shows the asymmetric `activeRange` insets are wrong for the
  target player population.

## References

- `docs/03-adrs/003-mediapipe-hand-landmarker.md`
- `docs/02-architecture/05-tracking-state-machine.md`
- `docs/04-engineering/01-performance-budget.md`
- `docs/superpowers/specs/2026-09-29-tracking-stability-and-active-range-design.md`
