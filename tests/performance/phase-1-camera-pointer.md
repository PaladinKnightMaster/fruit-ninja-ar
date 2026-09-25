# Phase 1 camera pointer measurements

Recorded 2026-09-25 from `pnpm measure:video-frame` and `pnpm measure:visual` at commit `086f187`. These are observations, not a CI wall-clock budget. Neither script fails on a time threshold.

Phase 0 `pnpm measure:hot-path` is a Node simulation. It does not call `requestVideoFrameCallback` or Hand Landmarker, so those numbers are not a before sample for the video-frame path.

## Environment

| Field | Value |
|---|---|
| Device | Intel(R) Xeon(R) Processor x4, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Browser | Chromium 153.0.8010.12 (HeadlessChrome) |
| Viewport | 1280×720, device pixel ratio 1 |
| Graphics | WebGL2, WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Renderer | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |
| Vendor | Google Inc. (Google) |

## Video-frame path

Scenario: hidden camera element, Chromium fake camera, no physical camera. Each new frame is scheduled with `requestVideoFrameCallback`, delivered by the camera capture, and analyzed by the main-thread Hand Landmarker (`detectForVideo`, CPU delegate, one hand). Capture size 640×480. Debug preview stays off. The video is not a game texture. 24 submitted frames. Source timestamps were finite (first 847.3 ms, last 2096.5 ms). The first sample is warmup. Steady state drops it. `input-core` filtering is outside this timed path.

| Segment | Samples | Median | p95 | Min | Max |
|---|---:|---:|---:|---:|---:|
| Warmup path / detect | 1 | 163.700 ms | | | |
| Path, all samples | 24 | 30.650 ms | 41.800 ms | 29.000 ms | 163.700 ms |
| `detectForVideo`, all samples | 24 | 30.650 ms | 41.800 ms | 29.000 ms | 163.700 ms |
| Path, steady | 23 | 30.500 ms | 37.100 ms | 29.000 ms | 41.800 ms |
| `detectForVideo`, steady | 23 | 30.500 ms | 37.100 ms | 29.000 ms | 41.800 ms |

The path time and the `detectForVideo` time matched on this run. Scheduling and the in-flight handoff were below the clock step next to a ~30 ms detect. Steady detect is about 33 Hz. That is the vision path, not the PlayCanvas frame time below.

## Slice burst with the preview element

Scenario: one pooled target. Repeated slice presentation (whole target, then the two slice halves), debug canvas on. The preview `<video>` is hidden for the first 120 measured frames and shown at 160×120 for the next 120. The flag defaults off (`previewDefaultHidden: true`). The element is a DOM video (`previewIsGameCanvas: false`), not a PlayCanvas texture. 240 frames, 120 whole and 120 sliced, pointer on every frame.

| PlayCanvas frame time | Samples | Median | p95 | Min | Max |
|---|---:|---:|---:|---:|---:|
| Preview hidden | 120 | 0.500 ms | 0.900 ms | 0.400 ms | 3.500 ms |
| Preview shown | 120 | 0.500 ms | 0.600 ms | 0.300 ms | 1.400 ms |
| All measured frames | 240 | 0.500 ms | 0.700 ms | 0.300 ms | 3.500 ms |

Debug-canvas draw median was 0.200 ms (p95 0.300 ms) across the 240 frames. Showing the preview did not raise the PlayCanvas frame-time median on this machine.
