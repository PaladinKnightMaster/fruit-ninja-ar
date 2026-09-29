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

A real tracking-quality signal would be preferable. MediaPipe does not expose
one. `HandLandmarkerResult` carries only `landmarks`, `worldLandmarks`,
`handedness`, and the deprecated `handednesses`. `minTrackingConfidence`,
`minHandPresenceConfidence`, and `minHandDetectionConfidence` are applied
internally by the detector and never surfaced, so no confidence can be read out
of the result.

A decision is required because the meaning of a contract field is currently
misleading, and because the fix changes `contracts`.

## Decision

Define `VisionObservation.confidence` as a **derived tracking-quality score** in
`[0, 1]`, computed at the vision boundary from data the adapter does have:

```text
quality = min(handednessScore, edgeProximity, scalePlausibility)
```

- `handednessScore` — the existing model-emitted probability, retained because
  it is the only real probability available. It is one factor, not the whole
  signal.
- `edgeProximity` — `1` when the index tip is inside a central tolerance band,
  falling linearly to `0` at the image border. Penalises the measured failure
  region.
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
- A single signal covers both reported symptoms: edge loss and hand-crowding
  loss.
- Hysteresis reduces transitions without loosening the gate.
- The bottom of the play area becomes reachable from a comfortable position.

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
  importing MediaPipe types there.
- Do not widen `temporaryLossMs` to hide flapping. Fix the gate instead.
- Do not treat the derived score as a probability in telemetry or docs.
- Do not let `activeRange` reject points outside the rectangle. Clamp instead,
  so an overshoot never becomes an invalid observation.

## Validation

Unit tests cover: central well-scaled hand scores equal to handedness; a
frame-edge tip scores `0`; an implausible hand scale scores `0`; non-finite
components score `0`; hysteresis keeps a tracked machine tracked at a score
between the two thresholds but cannot acquire a searching one; the active
rectangle maps its corners to `[0,1]²` and clamps outside points.

Measured on the baseline machine, before and after, same scenario:

| Metric | Before | Target |
|---|---:|---:|
| Loss rate, y > 1.0 | 62.8% | below 15% |
| Tracking transitions/sec | 2.83 | below 1.0 |
| Untracked time share | 20.2% | below 8% |
| Effective vision rate | 26.3 Hz | at least 20 Hz |

## Revisit when

- MediaPipe surfaces a real tracking or presence confidence in a future version.
- Controlled testing on more than one device shows the derived thresholds do not
  transfer.
- A user study shows the asymmetric `activeRange` insets are wrong for the
  target player population.

## References

- `docs/03-adrs/003-mediapipe-hand-landmarker.md`
- `docs/02-architecture/05-tracking-state-machine.md`
- `docs/04-engineering/01-performance-budget.md`
- `docs/superpowers/specs/2026-09-29-tracking-stability-and-active-range-design.md`
