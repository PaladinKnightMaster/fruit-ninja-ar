# Observability and Debugging

## Debug overlay

Toggle with a development-only control/key.

Display:
- render FPS / frame time
- simulation duration
- camera dimensions/FPS if available
- vision result Hz
- last inference duration
- input age
- tracking state
- confidence
- pointer x/y
- pointer speed
- slash active yes/no
- active fruit count
- backend: WebGL2/WebGPU

## Local counters

Track:
- camera starts/failures
- vision frames submitted
- vision frames skipped
- valid observations
- invalid observations
- tracking state transitions
- discontinuities
- slash segments considered
- slash segments rejected by reason
- fruits sliced/missed
- duplicate-hit attempts prevented

## Timeline debug

Maintain a small bounded ring buffer of recent diagnostic events, e.g. last 5–10 seconds, for local inspection.

Do not keep unbounded logs.

## Debug visualization flags

Development only:
- raw pointer point
- filtered pointer point
- current swept segment
- fruit gameplay collider
- target bounding circles
- raw MediaPipe landmarks
- camera preview
- tracking confidence

These should be independent toggles.

## Error taxonomy

Create typed errors/categories:
- camera permission denied
- camera unavailable
- camera stream ended
- model load failed
- worker initialization failed
- malformed vision result
- graphics initialization failed
- asset load failed

UI should map technical categories to concise user-facing recovery actions.

## Diagnostic snapshot

Provide a developer command that exports non-sensitive state:
- app version/commit
- browser/OS user agent info
- feature capability flags
- config values
- recent timing aggregates
- recent state transitions

Do not include camera frames.

## Local session report

With the development Debug control on, the shell records the round in bounded buffers and downloads one JSON file when the player finishes or turns Debug off. The on-screen overlay stays a live view. Aggregates cover the recorded span. The timeline keeps the latest few thousand samples, so a late pointer, a toss that stayed below center, a tracking loss, or a frame-time spike is visible without a screen recording. Production builds do not mount Debug and do not record. The file is not uploaded.
