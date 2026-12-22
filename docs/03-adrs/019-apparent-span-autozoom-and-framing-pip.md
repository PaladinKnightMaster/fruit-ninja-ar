# ADR-019: Apparent Image-Space Hand Span Auto-Zoom and Opt-In Mirrored Player Framing PiP

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decision owners:** Project team
- **Supersedes:** Partially supersedes ADR-011 and ADR-018 for opt-in player framing preview and 2D apparent-span input scaling
- **Superseded by:** None

## Context

Live playtesting (`133.6s`, `3,788` inference frames, `7,897` render frames) surfaced two critical ergonomics findings:

1. **Distance-based auto-zoom requires 2D image-space apparent span, not `handScaleM`.** MediaPipe `worldLandmarks` normalizes 3D metric palm size (`handScaleM` stayed between `0.091 m` and `0.103 m` at `p10..p90` regardless of camera distance). By contrast, the 2D Euclidean span in normalized image coordinates between the wrist (`landmark 0`) and middle-finger MCP (`landmark 9`), `apparentSpan`, varies inversely with camera distance (`~0.22` when seated close vs `~0.07` when standing/leaning back). Without apparent-span scaling, `15.3%` (`460 / 3,000`) of samples clamped against the bottom Y boundary (`pointerY >= 0.98`).
2. **Player framing and lighting checks benefit from an opt-in mirrored PiP inside the compact Hand Radar HUD.** ADR-018's `"Revisit when"` clause explicitly anticipated this: *"A player-facing calibration or onboarding view needs the player's own hand shown, which is a different audience and a different privacy decision."* Meanwhile, the developer debug preview (`preview-canvas.ts`) must remain strictly wireframe-only (no `<video>` imagery in developer debug panels) and must mirror `x` when `mirrorX` is active so the wireframe matches the player's mirrored hand motion.

## Decision

1. `VisionObservation` adds an optional scalar `apparentSpan?: number` (2D normalized image distance from wrist `0` to middle-MCP `9`), which `input-core`'s `ComfortZoneTracker` consumes in `'auto'` mode to smoothly scale zoom between `1.00×` (close hand, `span >= 0.21`) and `1.85×` (distant hand, `span <= 0.065`) while locking scale and anchor during fast slashes (`step >= slashLockStep`).
2. The compact player-facing **Hand Radar HUD** (`#hand-radar-hud`) defaults to **Privacy Wireframe Mode** (camera imagery off) and provides an explicit opt-in **`Cam PiP`** toggle that paints a small mirrored (`164×92`) preview behind the Comfort-Zone viewport box so players can check framing and lighting. Camera imagery remains off by default, never enters the 3D PlayCanvas scene (no live AR background compositing), never appears in the developer debug preview (`#camera-preview-annotation`), and is never recorded or uploaded.

## Decision drivers

- Eliminate bottom-edge clamping (`15.3%` in live capture) and arm fatigue across varied desk/standing distances (`40 cm` to `110 cm`).
- Preserve privacy-by-default (wireframe-first, zero video frames recorded or shown in developer debug panels) while giving players an explicit framing check when needed.
- Fix un-mirrored landmark rendering in `preview-canvas.ts` and eliminate the bottom-right layout collision between `#hand-radar-hud` and `#camera-preview-wrapper`.

## Considered options

### Option A — Keep fixed manual zoom presets (`1.0×` / `1.35×` / `1.65×`) and no framing PiP

Costs: Players sitting close over-clamp at `1.35×`, players standing back under-reach, and players cannot see why lighting or framing caused tracking loss.

### Option B — Full-screen live camera AR background

Costs: Violates MVP non-goals (no live camera compositing in the PlayCanvas game scene) and degrades visual contrast and privacy-by-default.

### Option C — `apparentSpan` Distance Auto-Zoom + Privacy-First Radar with Opt-In Mirrored `Cam PiP`

Chosen. Adapts zoom continuously to real camera distance, locks during slashes, keeps the 3D scene camera-free, and keeps privacy-first wireframe as the default.

## Consequences

### Positive

- Moving closer to the webcam automatically widens the viewport (`~1.0×`); leaning or standing back automatically zooms into the hand (`up to 1.85×`) with upward dead-band clearance.
- Developer debug sessions (`Debug` open) still end cleanly at `0:00` / 3 strikes and auto-export their telemetry JSON unless an explicit soak toggle is enabled.
- Players can verify webcam framing and lighting in one click (`Cam PiP`) and turn it back off immediately.

### Negative / tradeoffs

- `VisionObservation` carries one additional optional scalar (`apparentSpan?: number`).
- Edge-on hand rotation foreshortens 2D `wrist -> middleMcp` slightly; mitigated by clamping `apparentSpan`, using slow exponential smoothing (`alpha = 0.035`), and locking zoom whenever finger speed enters a slash.

## Guardrails

- Never composite camera video into the PlayCanvas 3D scene (`#game`).
- Never enable `Cam PiP` by default, and never draw video into the developer `#camera-preview-annotation` panel.
- Never persist video frames or landmark arrays in debug session JSON files.
- Always lock both Comfort-Zone zoom scale and anchor position while `step >= slashLockStep` so coordinate mapping cannot shift mid-slash.

## Validation

- Unit tests in `packages/vision-mediapipe/src/observation.test.ts` verifying `apparentSpan` extraction.
- Unit tests in `packages/input-core/src/comfort-zone.test.ts` verifying `'auto'` distance zoom-out (`span = 0.22 -> ~1.0x`) vs zoom-in (`span = 0.07 -> ~1.8x`) and slash-lock stability.
- Unit tests in `apps/web/src/round-rules.test.ts` and `apps/web/src/hand-radar.test.ts`.

## Revisit when

- Post-MVP full-screen AR camera mode is scheduled.
- A multi-keypoint palm hull metric replaces `wrist -> middleMcp` span.

## References

- `docs/03-adrs/011-hidden-camera-mvp.md`
- `docs/03-adrs/018-debug-preview-landmark-wireframe.md`
- `docs/05-delivery/07-tracking-measurements.md`
