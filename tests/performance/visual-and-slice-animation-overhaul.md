# Eight-fruit slice-burst frame time after 3D lighting, smooth meshes, and slice animation

These are observations from `pnpm measure:visual` (`packages/renderer-playcanvas/scripts/measure-slice-burst.mjs`), not a CI wall-clock assertion.

Recorded 2026-10-28 on `visual-and-slice-animation-overhaul` comparing the `main` baseline (`be0155e`) against the visual and slice-animation overhaul:
- 17-ring × 28-segment trigonometric whole-fruit lathe meshes (`apple`, `citrus`, `melon`) and recessed 18-segment half-skin + 20-segment half-flesh meshes (`packages/renderer-playcanvas/src/fruit-art.ts`).
- PlayCanvas `LightComponentSystem` with key and fill directional lights and glossy shaded `StandardMaterial`s (`packages/renderer-playcanvas/src/scene.ts`).
- 3D tumbling active fruit rotation (`ActiveFruitVisual.rotation`) and ballistic separating/counter-rotating sliced halves (`sliceHalfPose` in `packages/renderer-playcanvas/src/effects.ts`).
- Oriented slash-streak flashes (`flashPlaneZ = 0.02`), tapering sparks (`sparkScaleFactor`), and continuous stretched blade trail segments (`trailSegmentPose` in `packages/renderer-playcanvas/src/slash-trail.ts`).

## Environment

| Field | Value |
|---|---|
| Device | Intel(R) Core(TM) i7-14700 x28, 64 GiB RAM |
| OS | win32 10.0.26200 x64 |
| Browser | Chromium 156.0.8078.73 (HeadlessChrome) |
| Viewport | 1280×720, device pixel ratio 1 |
| Scene canvas | 1280×720 CSS and drawing buffer |
| Graphics backend | WebGL2 (`WebGL 2.0 (OpenGL ES 3.0 Chromium)`) |
| Renderer | ANGLE (Intel, Intel(R) UHD Graphics 770 (0x0000A780) Direct3D11 vs_5_0 ps_5_0, D3D11) |
| Vendor | Google Inc. (Intel) |

## Scenario

Current scene pool (`fruitPoolSize = 8`, `hitFeedbackPoolSize = 8`, `trailPoolSize = 12`, `flashPoolSize = 8`, `sparkPoolSize = 16`). Eight active fruit, then eight prepared `fruit-sliced` events and their split pairs, alternating across 240 measured frames (120 whole-fruit frames, 120 split-pair frames) with the debug canvas on. The camera `<video>` element stays hidden (`display: none;` per ADR-018) across both halves.

## PlayCanvas update and frame times

| Metric | Samples | Before p50 | Before p95 | Before max | After p50 | After p95 | After max |
|---|---:|---:|---:|---:|---:|---:|---:|
| `playCanvasUpdate` (all 240 frames) | 240 | 0.600 ms | 0.900 ms | 1.200 ms | 0.700 ms | 1.100 ms | 1.400 ms |
| `playCanvasFrame` (all 240 frames) | 240 | 1.100 ms | 1.600 ms | 2.000 ms | 1.300 ms | 2.000 ms | 2.500 ms |
| `playCanvasFrameByPresentation.whole` | 120 | 1.000 ms | 1.300 ms | 1.500 ms | 1.100 ms | 1.400 ms | 1.800 ms |
| `playCanvasFrameByPresentation.sliced` | 120 | 1.200 ms | 1.600 ms | 2.000 ms | 1.600 ms | 2.100 ms | 2.500 ms |
| `debugCanvas` (2D overlay) | 240 | 0.300 ms | 0.500 ms | 1.000 ms | 0.400 ms | 0.500 ms | 0.900 ms |

Both whole-fruit and eight-fruit split-burst presentations remain well inside the 16.67 ms 60 FPS frame budget (`p95 = 2.000 ms`, `max = 2.500 ms`). Pools remain fixed and no gameplay or collision authority moved into the renderer.
