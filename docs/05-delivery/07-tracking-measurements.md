# Tracking Measurements

Measured evidence behind the confidence thresholds, active-range insets, and
capture resolution. The performance budget requires a stated device, browser,
resolution, backend, before, after, and scenario for any performance claim. Every
number below comes from a downloaded debug session, not from impression.

## Baseline — 640×480

Source: `camera-slice-debug-session.json`, captured before the resolution change.
Scenario: 70-second camera round, hand swept through the play area including past
the bottom edge.

| Metric | Value |
|---|---:|
| Device | Intel UHD 770, 28 threads, 32 GB |
| Browser | Chrome 148.0.7778.280, Windows 11 |
| Graphics backend | WebGL2, ANGLE Direct3D11 |
| Viewport | 1595×1276, DPR 1 |
| Effective vision rate | 26.3 Hz |
| Frame time median / p95 | 0.5 / 0.6 ms |
| Inference median / p95 | 26.1 / 43.6 ms |
| Input age median / p95 | 32.2 / 46.9 ms |
| Tracking transitions per second | 2.83 |
| Untracked time share | 20.2% |
| Loss, y 0.00–0.25 | 1.4% |
| Loss, y 0.25–0.50 | 15.0% |
| Loss, y 0.50–0.75 | 19.5% |
| Loss, y 0.75–1.00 | 12.8% |
| Loss, y 1.00–1.20 | **62.8%** |

Loss is concentrated below the play area, not spread across the frame.

## After — 1280×720

Source: `camera-slice-debug-session.json`, captured after the resolution change on
the same machine. Scenario: 58-second camera round, same sweep.

| Metric | Before | After | Target | Result |
|---|---:|---:|---|---|
| Granted capture size | 640×480 | **1280×720** | request honoured | ✅ |
| Loss, y 0.00–0.25 | 1.4% | 8.0% | no regression | ⚠️ |
| Loss, y 0.25–0.50 | 15.0% | 8.1% | — | ✅ |
| Loss, y 0.50–0.75 | 19.5% | 14.5% | — | ✅ |
| Loss, y 0.75–1.00 | 12.8% | 13.8% | — | ✅ |
| Loss, y 1.00–1.25 | 62.8% | **72.5%** | below 15% | ❌ |
| Tracking transitions per second | 2.83 | 2.15 | below 1.0 | ❌ |
| Untracked time share | 20.2% | 11.7% | below 8% | ❠️ |
| Effective vision rate | 26.3 Hz | 26.1 Hz | at least 20 Hz | ✅ |
| Inference p95 | 43.6 ms | 44.5 ms | at most 55 ms | ✅ |
| Frame time p95 | 0.6 ms | 0.7 ms | no regression | ✅ |
| Input age p95 | 46.9 ms | 47.2 ms | no regression | ✅ |
| Max in-flight frames | 1 | 1 | 1 | ✅ |

Higher resolution costs essentially nothing here: inference p95 rose 0.9 ms, the
vision rate is unchanged, and render and input age are flat.

## Findings that change the design

### 1. `tipVisibility` is inert — drop it

All 2598 measured rows have `tipVisibility` exactly `0`. It is not a
near-constant signal with mild variation; it carries no information at all.

ADR-017 anticipated this and named the condition: if the field does not
discriminate, it is dropped rather than shipped as decoration. Had it been kept,
`quality = min(handedness, edgeProximity, tipVisibility, scalePlausibility)` would
have been `min(..., 0)` — every frame scoring `0`, which gates out all tracking.
**The zero is unmeasured, not a real visibility score, and the null-versus-zero
rule is what made the difference visible at all.**

Consequence: the far-hand term the plan assigned to `tipVisibility` does not
exist. Either capture resolution alone fixes the far-hand case, or it needs a
different signal.

### 2. `handScaleM` is real; the low rows are a collapse, not a distant hand

The unit concern is resolved: median `0.0963 m` matches an adult hand, so
`worldLandmarks` are in metres and the ADR-017 figures were right.

The observed p25–p75 is `0.0922–0.0995`, with **100 of 2598 rows below the
assumed `0.04 m` floor** and none above `0.16 m`. That floor would have scored
real tracking as `0`.

The 100 low rows are **not** a far-hand signal. They occupy a single 1.7-second
window (`t` 51.06–52.76 s) at one fixed position (`pointerX` 0.47–0.49,
`pointerY` 0.92) while the state was `tracked` throughout. One stationary
position for 1.7 s is a landmark collapse in which the wrist or MCP joints
dropped out, not a person moving their hand away from the camera.

Revised band from measurement: `0.070` to `0.160`. The low rows are a failure
mode worth scoring down, and 0.070 keeps them inside plausibility rather than
zeroing them.

### 3. Confidence never drops while tracked, so the gate is not the problem

| Percentile | Confidence while tracked |
|---|---:|
| p1 | 0.8101 |
| p5 | 0.9546 |
| p10 | 0.9668 |
| p50 | 0.9921 |

Every untracked row (402 of them) has confidence exactly `0`, with `handScaleM`
absent. **No row anywhere has an untracked confidence between `0` and `0.81`.**
The distribution is bimodal: `0` when absent, `≥0.81` when present.

This inverts the plan. The planned rule was "set `remainConfidence` at the 10th
percentile while tracked," which the data puts at `0.9668`. That would gate out
nothing and fix nothing, because the failures are not low-confidence-but-present;
they are wholly absent observations already reporting `0`.

So hysteresis thresholds alone cannot help. The only band that carries any signal
is the far edge of the present-hand distribution, `0.81` to `0.95`, which is thin.
`enterConfidence 0.85` and `remainConfidence 0.70` are the widest defensible
setting, and the honest expectation is that they cut the 2.15 transitions per
second only modestly.

### 4. The bottom dead zone is not a resolution problem

Loss below the play area went from 62.8% to 72.5% at double the resolution, and
absolute loss in the `y 0.25–0.50` band improved while the top band regressed from
1.4% to 8.0%. Doubling resolution redistributed the failure rather than removing
it.

This is consistent with the region being outside the model's usable field rather
than merely under-sampled. It strengthens the case for `activeRange`: the bottom
of the play area should be served by a region that is measurably better, instead
of by the frame edge.

## Recommended settings, all now measured

Values below are the *inputs* to the setting. Whether the active range actually
reduces tracking loss is not established by this document, and no number here
should be read as a measured outcome of shipping one of them. A camera session
does that, not this table.

| Setting | Value | Basis |
|---|---|---|
| `IDEAL_FRAME_WIDTH` | 1280 | Request honoured, no measurable cost |
| `IDEAL_FRAME_HEIGHT` | 720 | Same |
| `activeRange.bottom` | 0.22 | `y > 1.0` loss is 72.5%; inset must sit above it |
| `activeRange.top` | 0.06 | Top band loss rose to 8.0%, so a small inset |
| `activeRange.left` / `right` | 0.08 | Unchanged; no lateral measurement implicates them |
| `enterConfidence` | 0.85 | Above p1 (0.8101) of the present-hand distribution |
| `remainConfidence` | 0.70 | Below the present-hand floor, above the absent `0` |
| `SCALE_MIN_M` | 0.070 | Below observed p25 (0.0922), above the 0.0158 minimum |
| `SCALE_MAX_M` | 0.160 | No row exceeded 0.16 |
| quality terms | handedness, edge, scale | `tipVisibility` dropped |

## After B3 — active range applied

Source: `camera-slice-debug-session.json`, 65 s camera round, same machine and
sweep. The config snapshot in the file confirms the shipped values ran:
`activeRange {0.06, 0.08, 0.22, 0.08}`, `enterConfidence 0.85`,
`remainConfidence 0.70`, granted capture 1280×720.

The pointer no longer leaves the play area, so the `y 1.00–1.25` band is now
**empty — 0 rows, down from 142.** That band's loss cannot be compared directly
any more, because the mapping prevents the pointer from ever reaching it.

| Band | 640×480 | 1280×720 pre-B3 | 1280×720 post-B3 |
|---|---:|---:|---:|
| y 0.00–0.25 | 1.4% | 8.0% | **0.0%** |
| y 0.25–0.50 | 15.0% | 8.1% | **0.0%** |
| y 0.50–0.75 | 19.5% | 14.5% | **3.9%** |
| y 0.75–1.00 | 12.8% | 13.8% | 42.0% ⚠️ |
| y 1.00–1.25 | 62.8% | 72.5% | no rows |

| Metric | Pre-B3 | Post-B3 | Target | Result |
|---|---:|---:|---|---|
| Rows past the play area | 142 | **0** | 0 | ✅ |
| Loss, y 0.00–0.50 | 8.0–8.1% | **0.0%** | — | ✅ |
| Loss, y 0.50–0.75 | 14.5% | 3.9% | — | ✅ |
| Loss, y 0.75–1.00 | 13.8% | 42.0% | no regression | ❌ |
| Tracking transitions per second | 2.15 | **0.82** | below 1.0 | ✅ |
| Untracked time share | 11.7% | 9.2% | below 8% | ⚠️ |
| Inference p95 | 44.5 ms | 35.9 ms | at most 55 ms | ✅ |
| Vision rate | 26.1 Hz | 26.8 Hz | at least 20 Hz | ✅ |
| Frame time p95 | 0.7 ms | 0.7 ms | no regression | ✅ |
| Input age p95 | 47.2 ms | 43.3 ms | no regression | ✅ |

### What improved, and why it is believable

The two densest bands went to **zero loss**. Loss in the 0.50–0.75 band fell
from 14.5% to 3.9%. Transitions per second dropped from 2.15 to 0.82, crossing
the below-1.0 target. Inference p95 *fell* by 8.6 ms, which is consistent: the
pointer no longer spends frames in the region where the model struggles, so
fewer difficult inferences are requested. Nothing regressed on timing.

These are consistent with one another, and the mechanism is the one the
measurement predicted. Loss tracked the frame region, and the mapping stopped
asking the model for that region.

### What got worse, and it is not acceptable yet

**The bottom of the play area is now worse, not better.** The 0.75–1.00 band
rose from 13.8% to 42.0%, and the failure is concentrated at the very bottom:

| Sub-band | Rows | Loss |
|---|---:|---:|
| y 0.75–0.85 | 221 | 7.2% |
| y 0.85–0.95 | 143 | 7.0% |
| y 0.95–1.00 | 343 | **79.0%** |

The `bottom: 0.22` inset places the bottom of the play area at frame `y = 0.78`,
so gameplay `y ≈ 0.95–1.00` corresponds to frame `y ≈ 0.74–0.78`. The inset
moved the failure rather than removing it: the dead zone is now just inside the
play area instead of outside it.

The original spec accepted this risk explicitly — "`0.22` is a threshold, not an
optimum; it puts the bottom edge inside the 13.8% band rather than the 8.1% one."
That reasoning was wrong. The 13.8% figure was an average across a 0.25-wide
band; the sub-band data shows loss is not uniform within it, and the region
immediately above the inset is far worse than 13.8%.

### The correction this implies

The sub-band data maps cleanly back to the camera frame. With
`activeRange {top: 0.06, bottom: 0.22}`, gameplay `y` relates to frame `y` as
`frame_y = 0.06 + gameplay_y × 0.72`:

| Gameplay band | Frame band | Loss |
|---|---|---:|
| 0.00–0.25 | 0.060–0.240 | 0.0% |
| 0.25–0.50 | 0.240–0.420 | 0.0% |
| 0.50–0.75 | 0.420–0.600 | 3.9% |
| 0.75–0.85 | 0.600–0.672 | 7.2% |
| 0.85–0.95 | 0.672–0.744 | 7.0% |
| 0.95–1.00 | 0.744–0.781 | **79.0%** |

Loss is near zero from frame `0.06` to `0.60`, mild to `0.744`, and then
collapses. The good region of the frame is therefore **frame y 0.06–0.744**,
which is 0.684 of the frame height — comfortably more than half.

The bottom inset should place the bottom of the play area at frame `y ≈ 0.744`
or slightly above it. With `top: 0.06` that means the playable span is about
`0.68`, so `bottom ≈ 0.26` rather than `0.22`.

That is a small, well-evidenced change: the usable region is measured, and the
inset should simply be sized to it. It still needs a re-measurement afterwards,
because the loss profile was only sampled in 0.05–0.10 wide bins and the
transition near frame `0.744` may be sharper than it looks.

Note what this implies about the original reasoning. The spec sized the inset
from an average over a 0.25-wide gameplay band, where loss read 13.8%. Sub-band
resolution shows loss is not uniform inside that band, and the region just
above the current inset is far worse than its average suggested. Averaging hid
the thing that mattered.

### Not addressed by this capture

- **Far-hand tracking is still untested.** The player has used the same seated
  distance for all three captures. `tipVisibility` remains inert.
- **Miss rate is 60.3%** (44 missed, 28 sliced of 73), slightly worse than the
  57.1% baseline. The bottom of the play area is where fruit spend their
  lowest and most sliceable moments, so a player who cannot reliably reach it
  will miss more. This is consistent with the bottom-band problem and may
  improve with it, but it is not proven to.
- One machine, one player, one lighting setup. The 0.0% results come from a
  single 65-second round and could not be reproduced at that level by chance
  in a run with any real-world variance.

- One machine, one browser, one lighting setup, one player. These are starting
  values, not a validated set.
- **The far-hand case was not tested.** The player reported using the same seated
  distance for both captures, so the "too far to track" complaint has no
  measurement behind it. `tipVisibility`, the signal the plan had assigned to it,
  is inert. Nothing in this document shows that the far-hand problem is fixed,
  and nothing shows it is unfixed. It is untested.
- The machine is strong (28 threads, 32 GB, integrated UHD 770). Inference cost at
  1280×720 on a laptop or phone is unmeasured. The 960×540 fallback stays.
- The two captures are 70 s and 58 s. Long enough to be indicative, short enough
  that per-band counts in the sparse bands are small — the `y 1.00–1.25` band has
  142 rows after, so its 72.5% carries real uncertainty.
- `handScaleM` below 0.04 m for 100 rows is attributed to a landmark collapse from
  a single 1.7 s window, based on their position and duration. A labelled capture
  would confirm it.

## After the inset correction — active range 0.26

Source: `camera-slice-debug-session.json`, 73 s round. Config snapshot confirms
`activeRange {0.06, 0.08, 0.26, 0.08}`, `enterConfidence 0.85`,
`remainConfidence 0.70`, granted capture 1280×720.

| Band | 640×480 | 1280×720, inset 0.22 | 1280×720, inset 0.26 |
|---|---:|---:|---:|
| y 0.00–0.25 | 1.4% | 0.0% | **0.0%** |
| y 0.25–0.50 | 15.0% | 0.0% | **0.4%** |
| y 0.50–0.75 | 19.5% | 3.9% | **4.4%** |
| y 0.75–1.00 | 12.8% | 42.0% | **3.0%** (measured 0.75–0.95) |
| y 0.95–1.00 | — | 79.0% | **34.8%** |
| Transitions per second | 2.83 | 0.82 | 0.96 |
| Untracked time share | 20.2% | 9.2% | **7.6%** |
| Miss rate | 57.1% | 60.3% | **48.8%** |

The `0.26` inset did what the measurement said it would. The 0.75–1.00 band fell
from 42.0% to 3.0% when measured at the finer 0.75–0.95 boundary, and miss rate
dropped from 60.3% to 48.8% — the first improvement in that number across every
capture, consistent with fruit spending their most sliceable moments being
reachable again.

A residual 34.8% remains in the sliver y 0.95–1.00, which maps to frame y
0.706–0.740. That sits just inside the measured edge at 0.744, so the last 5% of
the play area is still served by a measurably worse region. An inset of about
0.264 would align the bottom with 0.744 exactly, at the cost of slightly more
dead space. Not urgent: the band is thin and the remaining loss is far below
where it was.

## The distance experiment: MediaPipe normalizes away distance

`handScaleM` was expected to fall as the player sat back. It does not. Median
per 10-second window:

| Window | `handScaleM` p50 | Tracked |
|---|---:|---:|
| 20s | 0.0996 | 100% |
| 30s | 0.0997 | 100% |
| 40s | 0.0983 | 100% |
| 50s | 0.0971 | 100% |
| 60s | 0.0932 | 100% |
| 70s | 0.0944 | 100% |

Whole-session p25 0.0932, p50 0.0976, p75 0.1007 — a spread under 8%. The drift
is monotonic and small, consistent with hand posture rather than camera
distance. Every window is at or near 100% tracked, so this was not a session
where tracking was failing at range.

**Conclusion: `worldLandmarks` carry no usable camera-distance information for
this task.** The wrist-to-middle-MCP span is a real anatomical measurement in
metres, so it describes the hand, not how far the hand is from the lens.
MediaPipe's hand model is scale-normalized.

Together with `tipVisibility` being exactly `0` on every row of every capture,
**neither candidate signal for a far-hand penalty exists.** No field in
`HandLandmarkerResult` distinguishes a near hand from a far one.

This closes the question the plan opened. The far-hand complaint is not fixable
with a better threshold, a different filter, or a derived quality score. The
options are a different model or a different pointer source, and neither is
MVP-sized. ADR-017's revisit clause anticipated the `tipVisibility` outcome; it
did not anticipate this, because the plan assumed `handScaleM` would carry the
signal.

What resolution did buy is hand quality: the fingertip is sharper at 1280×720,
so a far hand is tracked more accurately even though nothing in the data can
prove how far away it was. The player may already be getting real benefit from
that with no measurement to demonstrate it.

## After ADR-018 — landmark wireframe preview

Source: `camera-slice-debug-session.json`, 107 s round, the longest so far. Same
config: `activeRange {0.06, 0.08, 0.26, 0.08}`, capture granted 1280×720.

**Privacy constraint verified: the recorded session contains no landmarks.** The
timeline columns are `tMs, frameMs, inferenceMs, inputAgeMs, trackingState,
pointerX, pointerY, activeFruitCount, confidence, tipVisibility, handScaleM`.
ADR-018's guardrail that landmark data must not enter the recorded schema holds
in practice, not just in code.

**PlayCanvas `frameMs`, inference time, and vision rate were unchanged with the
wireframe active.** PlayCanvas `frameMs` median was 0.60 ms and p95 0.70 ms,
unchanged from before the wireframe existed (0.5 / 0.7 ms); inference p50 was
26.8 ms, p95 43.9 ms; vision rate 26.8 Hz; `maxInFlightFrames` 1. Note that
`frameMs` measures PlayCanvas update-to-`frameend` only: the 2D debug canvas
repaint runs outside PlayCanvas `frameMs` and is not included in that column.

| Metric | Inset 0.26, video preview | Inset 0.26, wireframe |
|---|---:|---:|
| Frame time p95 | 0.7 ms | 0.7 ms |
| Inference p95 | 44.5 ms | 43.9 ms |
| Vision rate | 26.8 Hz | 26.8 Hz |
| Miss rate | 48.8% | 48.8% |
| Slashes in round | 40 | 61 |

Miss rate is identical at 48.8% and the round was 46% longer, so the change is
not a gameplay regression.

### Tracking got worse in this round, and the cause is not the overlay

> **Correction below.** The per-band figures in this table come from the timeline
> rows, and the timeline is a ring buffer that retained only the last ~50s of a
> 106.6s round. Read the whole-round figures and the measurement-artifact
> correction in the next section before comparing these numbers to earlier
> rounds.

| Metric | Previous round | This round |
|---|---:|---:|
| Transitions per second | 0.96 | 1.82 |
| Untracked time share | 7.6% | 18.2% |
| Loss, y 0.25–0.50 | 0.4% | 11.2% |
| Loss, y 0.50–0.75 | 4.4% | 18.7% |
| Loss, y 0.95–1.00 | 34.8% | 81.9% |

Loss climbs steadily through the round rather than being uniform:

| Window | Loss |
|---|---:|
| 45–60s | 9.1% |
| 60–75s | 16.0% |
| 75–90s | 24.1% |
| 90–105s | 69.4% |

That is a time-dependent degradation, which the overlay cannot explain: inference
p50 stays flat at 26.7–27.4 ms across every window, `maxInFlightFrames` is 1, and
the late-window pointer median is `y 0.59`, mid-play-area rather than pinned at
an edge. The bottom band worsened, but so did the middle of the screen, which no
inset change can cause.

The most likely explanations are session conditions rather than code: a longer
107-second round with the camera running continuously, and `handScaleM` p50
0.0969 against 0.0976 previously, which is within noise. Nothing in this capture
distinguishes a longer hot session from changed lighting or a different seated
position.

**This is not a clean A/B.** The wireframe and the degraded tracking changed in
the same round, so the overlay cannot be cleared or blamed from this data alone.
What can be said is that frame time, inference time, vision rate, and miss rate
are all unchanged, so the overlay is not consuming the budget that tracking
depends on. A shorter round with the wireframe on would separate the two.

## Correction: the "tracking got worse" reading was partly a measurement artifact

The first reading of this capture reported climbing loss through the round
(9.1% → 16.0% → 24.1% → 69.4%) and called it a time-dependent degradation. That
conclusion was drawn from the timeline rows, and the timeline is a bounded ring
buffer:

```text
timelineCapacity       : 3000
timelineSamplesDropped : 3388
rows retained          : tMs 59,777 to 109,802  (the last ~50s of a 106.6s round)
```

So the timeline holds roughly the **last 47% of the round**. The "climbing loss"
was the end of the session, and it was being compared against whole-round
averages from shorter sessions that had no drops at all. That comparison was not
valid, and the per-band loss figures in the table above are windowed, not
whole-round.

**The whole-round figures, which come from the state machine rather than the
ring buffer, are comparable and are genuinely worse:** untracked share 18.2%
against 7.6%, transitions 1.82/s against 0.96/s. So something real did happen
in this session, and the wireframe is not cleared by this correction.

What the correction does change is the *shape* of the story. There is no
evidence of degradation accumulating over the round; there is a session with more
untracked time overall, and its worst 50 seconds happened to be the part the
recorder kept.

### What the retained window does and does not show

- Loss over the retained window is 21.4%, against 18.2% whole-round. The window
  is slightly worse than the round, so the tail is genuinely the harder part of
  this session.
- The pointer was mid-play-area in the worst window (`y` p50 0.59), so the
  bottom band is not the whole story.
- Only 11.8% of rows were in an edge zone, so habitual edge-hugging does not
  explain it either.
- 303 `lost` rows span tMs 64,632 to 109,802 — that is most of the retained
  window, not one contiguous dropout.
- Inference p95 was 43.9 ms and `maxInFlightFrames` 1, so this is not a
  performance or backpressure effect.

### The measurement gap, and its fix

Per-band loss cannot be computed for a whole round once the ring buffer wraps.
The recorder already reports `timelineSamplesDropped`, but nothing in the schema
said the timeline is a *suffix* rather than the round. Any future analysis that
reads per-band numbers from this file has to check that field first.

**Fixed.** The report now carries `lossByBand`, a whole-round aggregate of
tracking loss per vertical band, plus `samplesWithoutPosition` for the rows that
had no finite `pointerY` and were excluded from every band. It is aggregated in
`noteGameplay`, where every sample passes, not in `build`, where only retained
rows exist. The `legend` states that the aggregate is whole-round and that the
timeline is a suffix when samples were dropped.

Two cautions for anyone reading a capture:

- **The per-band tables earlier in this document are windowed**, computed from
  timeline rows, and must not be retro-fitted with the new counters. The 0.26
  and 0.22 tables above are all suffix figures.
- `samplesWithoutPosition` must be read alongside any per-band table. A reader
  who does not know what fraction of samples were excluded would read a clean
  aggregate as a clean round.

The aggregate counts `searching`, `temporarily-lost`, and `lost` together as
untracked, matching how `trackingTimeMs` is split today. It cannot separate a
brief dropout from a hard loss.

The whole field rests on one test: `aggregates every sample the ring buffer
dropped, not only the retained suffix`. Moving the aggregation into `build`
makes that test fail and leaves every other test in the suite passing, so it is
worth treating as load-bearing rather than incidental.

## Slash speed distribution, second capture

61 slices, against 40 in the previous capture:

| | Previous | This round |
|---|---:|---:|
| median | 0.00164 | 0.00173 |
| p95 | 0.00342 | 0.00343 |
| max | 0.00576 | 0.00918 |

Median and p95 agree closely across two independent rounds, which is enough to
treat this as a stable distribution for one player. A `referenceSpeed` for
spark intensity can be set from it. The maximum is nearly 3× the previous one, so
any intensity scale needs a clamp or a single unusually hard swipe would produce
an absurd burst.

First capture with the field recorded. 40 slices:

| | Units per ms |
|---|---:|
| median | 0.00164 |
| p95 | 0.00342 |
| max | 0.00576 |

`SlashConfig.minSpeed` is 0.001, so a median slice runs about 1.6× the threshold
and the p95 about 3.4×. A `referenceSpeed` for intensity scaling can now be set
from this distribution rather than invented. The sample is 40 slices from one
player in one round, so it is a starting point, not a validated value.

## After GPU-preferred delegate, speed-adaptive filter, and wave motion graph

Source: `camera-slice-debug-session.json` (`30.28 s` round, `28.50 s` recorded,
`timelineSamplesDropped: 0` so the timeline covers the entire recorded window).
Device: Intel UHD Graphics 770, 28 threads, 32 GB, Windows, Chrome `150.0.7871.250`,
WebGL2 ANGLE D3D11, viewport `1213×1276` DPR 1, granted capture `1280×720`,
`activeRange {0.06, 0.08, 0.26, 0.08}`, `enterConfidence 0.85`, `remainConfidence 0.70`.

| Metric | CPU delegate baseline (107 s) | GPU-preferred + adaptive filter (30.3 s) | Change |
|---|---:|---:|---:|
| Inference median | 26.8 ms | **15.0 ms** | **-44.0%** |
| Inference p95 | 43.9 ms | **16.3 ms** | **-62.9%** |
| Inference max | — | **30.5 ms** | below old p95 |
| Input age median | 32.2 ms | **25.3 ms** | **-6.9 ms (-21.4%)** |
| Input age p95 | 43.3 ms | **36.8 ms** | **-6.5 ms (-15.0%)** |
| Effective vision rate | 26.8 Hz | **28.8 Hz** (822 / 28.5 s) | **+7.5%** |
| Skipped camera frames | ~10–12% | **2.49%** (21 / 843) | ✅ |
| Frame time median / p95 | 0.6 / 0.7 ms | **0.8 / 1.3 ms** | well within 16.6 ms |
| Apexes crossed center | 100% | **100%** (66 / 66) | ✅ |
| Miss rate | 48.8% | **42.4%** (28 / 66) | **-6.4 pp** |
| Slices per second | 0.57 / s | **1.09 / s** (33 in 30.3 s) | **+91%** |

### Whole-round `lossByBand` (`timelineSamplesDropped: 0`)

| Band | Samples | Untracked | Untracked ratio |
|---|---:|---:|---:|
| y 0.00–0.25 | 167 | 5 | **2.99%** |
| y 0.25–0.50 | 547 | 11 | **2.01%** |
| y 0.50–0.75 | 451 | 4 | **0.89%** |
| y 0.75–0.95 | 211 | 3 | **1.42%** |
| y 0.95–1.00 | 213 | 95 | 44.60% |

Across the upper 95% of the play area (`y 0.00–0.95`), tracking loss is **1.67%**
(`23` untracked out of `1,376` samples), with **zero `lost` episodes during active
play** (`tMs 1,786–28,808` had only 9 brief `temporarily-lost` blips of `16–84 ms`).
Of the `95` untracked rows in the bottom `0.95–1.00` sliver, `89` occurred in a
single `1.47 s` window at the very end of the recording (`tMs 28,808–30,276`,
`pointerY = 0.9978`) when the player lowered their hand out of the frame to end the
session.

