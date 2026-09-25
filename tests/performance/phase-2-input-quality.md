# Phase 2 input quality measurements

Recorded 2026-09-25 on this machine from the deterministic pointer scenarios below. These are observations of the existing exponential filter and of `processedTimestampMs - sourceTimestampMs`. They are not a CI wall-clock budget. No test asserts `performance.now()`.

The filter is the Phase 1 exponential position filter, `alpha` 0.8. This record does not replace it.

## Environment

| Field | Value |
|---|---|
| Device | Intel(R) Xeon(R) Processor x4, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Runtime | Node.js v22.14.0 |
| Resolution | not used |
| Graphics | none — Node pointer processor, no WebGL |

## Stationary jitter

Scenario: 32 tracked samples, 16 ms apart, fingertip held at normalized gameplay `(0.5, 0.5)`. Image x alternates `+0.02` and `-0.02`. `mirrorX` is false. Raw is the same processor with `alpha` 1, so each sample is published unchanged. Filtered uses `defaultExponentialFilterConfig` (`alpha` 0.8). Jitter is the root-mean-square distance from `(0.5, 0.5)` over all 32 samples.

| Path | Samples | RMS distance |
|---|---:|---:|
| Raw (`alpha` 1) | 32 | 0.020000 |
| Filtered (`alpha` 0.8) | 32 | 0.013559 |

Filtered RMS is 0.678 of the raw RMS. The stationary error drops.

## Fast slash

Scenario: four tracked samples at 0, 16, 32, and 48 ms. Image positions `(0.10, 0.5)`, `(0.35, 0.5)`, `(0.60, 0.5)`, `(0.85, 0.5)`. One fruit rests at `(0.5, 0.5)` with collider radius 0.08. Pointer radius is 0.01. Gravity is 0. Slash minimum speed is 0.001 normalized gameplay units per millisecond. The filtered crossing sample is at x 0.54, behind the raw sample at x 0.60, and `slashActive` is true. Both paths emit one `fruit-sliced` for `apple`. The filter lag does not miss the slash.

## Input age

Scenario: 20 finite delays, each `processedTimestampMs - sourceTimestampMs`. Median of an even count is the mean of the two central samples. p95 is the nearest rank `ceil(0.95 * n)`.

Delays, milliseconds: 8, 10, 11, 12, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 60, 90.

| Metric | Samples | Value |
|---|---:|---:|
| Input age median | 20 | 19 ms |
| Input age p95 | 20 | 60 ms |

The dev debug overlay prints these as `input age median` and `input age p95`. A separate enter/leave script counts 4 tracking transitions: `searching` to `tracked`, `tracked` to `temporarily-lost`, `temporarily-lost` to `lost`, and `lost` back to `tracked`. The overlay prints that count as `tracking transitions`.
