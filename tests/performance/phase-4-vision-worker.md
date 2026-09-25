# Phase 4 vision worker measurements

These are observations, not a CI wall-clock budget. The measure script does not fail on a time threshold, and `pnpm test` does not run it.

The visual record is the playable fruit scene below. The 20-second main-thread versus worker comparison and the 10-minute soak stay the 32×32 clear recorded at commit `2ec8e5a`. That clear's callback gap is the time between animation-callback entries. It is not the fruit scene's render-plus-simulation time.

Median is the middle sample, or the mean of the two central samples when the count is even. p95 is the nearest rank `ceil(0.95 * n)`. On the fruit scene, render-plus-simulation time is the PlayCanvas `update` callback through `frameend`, after the WebGL2 draw. That callback calls `session.update` and does not await inference. Inference time is `detectForVideo` on that runtime. On the worker, the host times that call and sends `inferenceMs`. Input age is `performance.now()` when the observation returns, minus the frame's `sourceTimestampMs`.

No inference resolution or rate change was made. Capture still asks for ideal 640×480. Scheduling is still `requestVideoFrameCallback` with one analyze in flight and no frame queue.

## Visual record — playable fruit scene

Recorded 2026-09-25 from `node packages/vision-mediapipe/scripts/measure-phase4.mjs --only=fruit --sample-ms=20000`. Worker path. The first 1 second is dropped. Percentiles are frames that draw active fruit or hit feedback while one vision analyze is in flight.

| Field | Value |
|---|---|
| Device | Intel(R) Xeon(R) Processor x4, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Browser | Chromium 153.0.8010.12 (HeadlessChrome) |
| Viewport | 1280×720, device pixel ratio 1 |
| Scene canvas | 1280×720 CSS and drawing buffer |
| Capture | 640×480 (ideal and actual) |
| Graphics | WebGL2, WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Renderer | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |
| Vendor | Google Inc. (Google) |
| Delegate | CPU, one hand |

`WEBGL_debug_renderer_info` reports SwiftShader. This host does not report an integrated or discrete GPU.

Scenario: hidden camera element, Chromium fake camera, no physical camera. Debug preview stays off. The video is not a game texture. The vision worker runs `detectForVideo` off the page thread, one analyze in flight, no frame queue. The PlayCanvas scene fills the viewport. The playable session auto-spawns fruit. A measurement slash crosses the left of the playfield so some fruit stay active while others show hit-feedback splits. The slash is input to the existing session. It does not change collision.

| Metric | Samples | p50 | p95 | Min | Max |
|---|---:|---:|---:|---:|---:|
| Render + simulation | 920 | 0.300 ms | 0.800 ms | 0.100 ms | 4.400 ms |

1206 scene frames were drawn. 1076 showed at least one active fruit (max 2). 81 showed hit feedback (max 1 split pair). 28 showed active fruit and a split pair together. 981 frames ran while a vision analyze was in flight. The 920 percentile samples are the steady frames that drew fruit or hit feedback during that in-flight window. 327 frames were submitted and 72 were skipped. Max overlap was 1. In flight at the end, after the camera stopped, was 0. Scene callback-gap p50 was 16.700 ms and p95 was 19.500 ms, with 0 gaps over 50 ms. That gap is the time between scene callbacks. The visual number is the render-plus-simulation row.

## Comparison and soak environment

| Field | Value |
|---|---|
| Device | Intel(R) Xeon(R) Processor x4, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Browser | Chromium 153.0.8010.12 (HeadlessChrome) |
| Viewport | 1280×720, device pixel ratio 1 |
| Capture | 640×480 (ideal and actual, both runs and the soak) |
| Graphics | WebGL2, WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Renderer | ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) |
| Vendor | Google Inc. (Google) |
| Delegate | CPU, one hand |

## Comparison scenario

Hidden camera element, Chromium fake camera, no physical camera. Debug preview stays off. The video is not a game texture. Each new video frame is scheduled with `requestVideoFrameCallback` and dropped while one analyze is in flight. A 32×32 WebGL2 canvas clears from `requestAnimationFrame` while vision runs. The animation interval is the time between callback entries, not the vsync timestamp argument. That callback does not await inference. This draw is the main-thread versus worker comparison and the soak. It is not the fruit-scene visual record above.

The 20-second pair drops the first completed sample as warmup. The soak steady window drops the first 5 seconds.

## Main thread and worker, 20 seconds

| Path | Samples | Input age p50 | Input age p95 | Inference p50 | Inference p95 | Callback gap p50 | Callback gap p95 | Gaps > 50 ms | Max overlap |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Before: main-thread `detectForVideo` | 397 | 43.200 ms | 46.000 ms | 29.600 ms | 32.900 ms | 3.600 ms | 47.300 ms | 15 | 1 |
| After: vision worker | 395 | 43.600 ms | 50.300 ms | 27.800 ms | 34.600 ms | 16.700 ms | 18.600 ms | 0 | 1 |

Frames were 640×480 on both sides. The main-thread run submitted 398 frames and skipped 0. The worker run submitted 396 and skipped 3. Overlap never exceeded one, and nothing was left in flight after the camera stopped.

The main-thread callback-gap median is the short gap after a blocked callback, not a faster frame rate. Its p95 is 47.300 ms and the longest gap is 141.500 ms. The worker callback gap stays near the 16.7 ms vsync (p95 18.600 ms, max 23.800 ms) while `detectForVideo` is still about 28 ms. The draw callback keeps running when vision is slower than the display.

## 10-minute soak

Worker path, 600 seconds, same capture and backpressure. Steady stats exclude the first 5 seconds.

| Metric | Samples | p50 | p95 | Min | Max |
|---|---:|---:|---:|---:|---:|
| Input age, steady | 11872 | 40.800 ms | 47.200 ms | 27.500 ms | 64.800 ms |
| `detectForVideo`, steady | 11872 | 27.800 ms | 32.100 ms | 25.800 ms | 54.900 ms |
| Callback gap | 36005 | 16.700 ms | 19.200 ms | 0.300 ms | 38.300 ms |

11969 frames were submitted and 30 were skipped. That is a skip count, not a queue. Max overlap was 1. The once-per-second queue-depth samples (602 of them) never exceeded 1. The sampler that polls every 5 seconds also saw a depth of at most 1. In flight at the end, after the camera stopped, was 0. Callback gaps over 50 ms: 0. The animation callback drew 36006 times, about 60 Hz, while vision submitted about 20 frames per second.

### Memory

CDP `JSHeapUsedSize` on the page target, every 5 seconds, 119 samples. This is the page heap, not a separate worker-isolate series.

| Window | JS heap |
|---|---:|
| First sample | 2.236 MiB |
| Minutes 1–2 median | 2.606 MiB |
| Last minute median | 3.298 MiB |
| Last sample | 3.548 MiB |
| Min / max | 1.991 MiB / 3.851 MiB |

The last-minute median is 0.693 MiB above the minute 1–2 median. DOM nodes went from 185 to 168 and stayed at 168. JS event listeners went from 19 to 18. The measurement page keeps every input-age, inference, and callback-gap sample so it can report this table. Live play does not. Its input-age window stays at the existing 256-sample cap, and a second `analyze` does not keep another bitmap.

The frame queue did not grow. The page heap did not show an unbounded climb.

## Browser and device matrix actually run

| Browser | Version | OS | Device | Graphics | Capture | Ran |
|---|---|---|---|---|---|---|
| Chromium Headless | 153.0.8010.12 | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 | Intel Xeon x4, 16 GiB RAM | WebGL2, SwiftShader | fake camera, 640×480, viewport 1280×720 | yes |

No other browser, OS, GPU, or physical camera was run for this record.
