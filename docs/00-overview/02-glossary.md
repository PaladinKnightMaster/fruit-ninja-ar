# Glossary

**Camera frame** — A frame produced by the browser camera/video stream.

**Vision frame** — A camera frame selected for hand-landmark inference. Not every camera frame must be inferred.

**Raw landmark** — Unfiltered hand landmark coordinates returned by the vision provider.

**Pointer sample** — A normalized, timestamped 2D point derived from the selected hand landmark.

**Pointer state** — The current processed pointer data including current/previous coordinates, velocity, speed, confidence, and tracking state.

**Game coordinates** — Canonical normalized coordinates used by gameplay, independent of camera resolution and screen pixels. Default range is `[0,1] × [0,1]`.

**Screen coordinates** — CSS or render-canvas pixel coordinates after viewport transformation.

**Slash** — A pointer movement segment considered eligible to cause slicing.

**Swept collision** — Collision testing across the full segment traveled between consecutive valid pointer samples rather than testing only the current point.

**Tracking discontinuity** — Any loss/reacquisition, timestamp break, invalid confidence state, or transform reset after which the next point must not connect to the previous point.

**ISSR** — Intentional Slice Success Rate: deliberate valid slices registered exactly once divided by deliberate valid slices attempted.

**Phantom slice** — A slice event produced without an intentional continuous player movement through the target.

**Tracking jitter** — Small pointer movement while the physical fingertip is approximately stationary.

**Input age** — Time between the source video frame timestamp and when the resulting processed pointer state becomes available to gameplay.

**Simulation step** — One deterministic update of gameplay state.

**Render frame** — One visual update drawn by PlayCanvas.

**Quality tier** — A runtime configuration controlling visual cost. MVP may expose only one tier initially but should not hard-code expensive settings.

**Adapter** — A replaceable boundary implementation, e.g. `MediaPipePointerProvider`, `MousePointerProvider`, or future `AvatarRenderer`.

**ADR** — Architecture Decision Record describing one consequential technical choice and its rationale.
