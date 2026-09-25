# Fruit-scene frame time after the raised launch band

These are observations, not a CI wall-clock budget. The measure script does not fail on a time threshold, and `pnpm test` does not run it.

Recorded 2026-09-25 from `node packages/vision-mediapipe/scripts/measure-phase4.mjs --only=fruit --sample-ms=20000` on commit `ec3d049`. Worker path. The first 1 second is dropped. Percentiles are frames that draw active fruit or hit feedback while one vision analyze is in flight.

Median is the middle sample, or the mean of the two central samples when the count is even. p95 is the nearest rank `ceil(0.95 * n)`. On the fruit scene, render-plus-simulation time is the PlayCanvas `update` callback through `frameend`, after the WebGL2 draw. That callback calls `session.update` and does not await inference.

The before row is the Phase 4 fruit-scene record in `tests/performance/phase-4-vision-worker.md`. The Phase 5 row is the same scenario after authored fruit, the slash trail, the hit flash, and sparks, from `tests/performance/phase-5-fruit-scene.md`. The last row is that scene after the live launch band was raised (`launchSpeedMin` 0.001823, `launchSpeedMax` 0.00202). This host is Chromium via Playwright with SwiftShader.

## Environment

| Field | Value |
|---|---|
| Device | Intel(R) Xeon(R) Processor x4, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Browser | Chromium 153.0.8010.12 (HeadlessChrome) |
| Viewport | 1280×720, device pixel ratio 1 |
| Scene canvas | 1280×720 CSS and drawing buffer |
| Capture | 640×480 (ideal and actual) |
| Graphics backend | WebGL2 |
| Graphics version | WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Renderer | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |
| Vendor | Google Inc. (Google) |
| Delegate | CPU, one hand |

`WEBGL_debug_renderer_info` reports SwiftShader. This host does not report an integrated or discrete GPU.

## Scenario

Hidden camera element, Chromium fake camera, no physical camera. Debug preview stays off. The video is not a game texture. The vision worker runs `detectForVideo` off the page thread, one analyze in flight, no frame queue. The PlayCanvas scene fills the viewport. The playable session auto-spawns fruit. A measurement slash crosses the left of the playfield so some fruit stay active while others show hit-feedback splits. The slash is input to the existing session. It does not change collision.

Whole fruit and sliced halves are authored meshes. A bounded slash trail, hit flash, and sparks are drawn from the same `fruit-sliced` splits. Pools are fixed. The raised launch band changes how high each toss travels. It does not change the meshes.

## Render + simulation

| | Samples | p50 | p95 | Min | Max |
|---|---:|---:|---:|---:|---:|
| Before (Phase 4 spheres) | 920 | 0.300 ms | 0.800 ms | 0.100 ms | 4.400 ms |
| After art (Phase 5) | 1091 | 0.200 ms | 1.100 ms | 0.100 ms | 8.200 ms |
| After art and raised launch band | 1040 | 0.300 ms | 1.100 ms | 0.100 ms | 4.900 ms |

1208 scene frames were drawn. 1041 showed at least one active fruit (max 2). 217 showed hit feedback (max 1 split pair). 138 showed active fruit and a split pair together. 1134 frames ran while a vision analyze was in flight. The 1040 percentile samples are the steady frames that drew fruit or hit feedback during that in-flight window. 381 frames were submitted and 19 were skipped. Max overlap was 1. In flight at the end, after the camera stopped, was 0.

Scene callback-gap p50 was 16.600 ms and p95 was 21.300 ms (min 8.000 ms, max 41.600 ms), with 0 gaps over 50 ms. That gap is the time between scene callbacks. The scene stayed on the display cadence. The visual number is the render-plus-simulation row. Its p95, 1.100 ms, and its max, 4.900 ms, are inside the 16.67 ms frame budget on this host.

No other browser, OS, GPU, or physical camera was run for this record.
