# Success Metrics and Telemetry

## MVP purpose

Metrics exist to answer whether camera-as-pointer slicing is good enough to justify further investment.

## Primary metric

### Intentional Slice Success Rate (ISSR)

During controlled test sessions:

```text
ISSR =
  intentional valid slices registered exactly once
  ------------------------------------------------
  intentional valid slices attempted
```

A valid attempt is a deliberate hand path that crosses the known target collider in the reference recording/manual annotation.

This metric is primarily for prototype testing, not anonymous production telemetry.

## Supporting interaction metrics

### False/phantom slice rate

Slices registered when no intentional valid slash crossed a target.

### Duplicate slice rate

Targets producing more than one slice event.

### Tracking availability

Percentage of active gameplay time in `tracked` state.

### Tracking recovery time

Time from hand becoming visible again to valid pointer availability.

### Pointer jitter

Movement magnitude while the physical hand is intended to remain stationary. Measure with controlled test recordings.

### Input age

```text
processedPointerAvailableTime - sourceFrameTimestamp
```

Track median, p95, and worst observed values.

## Performance metrics

- render frame time median/p95
- simulation update duration
- vision inference duration median/p95
- effective vision result rate
- camera frame rate
- dropped/ignored vision frames
- asset load time
- memory trend during a fixed-duration run

## Gameplay diagnostics

- fruit spawned
- fruit sliced
- fruit missed
- valid slash segments
- rejected slash segments by reason
- tracking discontinuities
- camera errors
- provider resets

## Privacy rule

Do not collect:
- camera frames
- recorded video
- biometric templates
- raw full hand landmark history
- personally identifying image data

For local debug replay, recordings remain developer-controlled test fixtures unless a separate consented data process is designed later.
