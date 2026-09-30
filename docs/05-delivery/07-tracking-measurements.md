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

### 2. `handScaleM` is real, and the assumed band is wrong

The unit concern is resolved: median `0.0963 m` matches an adult hand, so
`worldLandmarks` are in metres and the ADR-017 figures were right.

The band was not. Observed p25–p75 is `0.0922–0.0995`, with **100 of 2598 rows
below the assumed `0.04 m` floor** and none above `0.16 m`. That floor would have
scored real tracking as `0`.

Revised band from measurement: `0.070` to `0.160`. The 100 low rows are the
interesting ones — a small or partly-occluded hand, which is plausibly the
far-hand case the player reported. They must be scored, not discarded.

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

## Known limitations

- One machine, one browser, one lighting setup, one player. These are starting
  values, not a validated set.
- The machine is strong (28 threads, 32 GB, integrated UHD 770). Inference cost at
  1280×720 on a laptop or phone is unmeasured. The 960×540 fallback stays.
- The two captures are 70 s and 58 s. Long enough to be indicative, short enough
  that per-band counts in the sparse bands are small — the `y 1.00–1.25` band has
  142 rows after, so its 72.5% carries real uncertainty.
- No far-hand scenario was captured. The player was asked to sit back; whether
  that happened is unverified from the data.
- `handScaleM` being below 0.04 m on 100 rows is unexplained. It may be the
  far-hand case, or partial occlusion. It needs a labelled capture to distinguish.
