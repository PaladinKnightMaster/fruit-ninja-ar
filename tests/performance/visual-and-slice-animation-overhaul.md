# Eight-fruit slice-burst frame time after 3D lighting, procedural fruit textures, and juice splatters

These are observations from `pnpm measure:visual` (`packages/renderer-playcanvas/scripts/measure-slice-burst.mjs`), not a CI wall-clock assertion.

Recorded 2026-11-21 on `fruit-textures-and-juice-splatters` comparing the `main` baseline (`e82e7f9`) against the procedural fruit texture and juice splatter upgrade:
- UV-mapped 17-ring × 28-segment whole-fruit lathe meshes (`apple` with dimpled crown/base, `citrus`, `melon`) and recessed 18-segment half-skin + 20-segment half-flesh meshes (`packages/renderer-playcanvas/src/fruit-art.ts`).
- Deterministic procedural `128×128` RGBA textures for each fruit kind's outer skin, cross-section cut interior (apple skin rim/core/seeds, citrus pith/radial wedges, watermelon striped rind/white pith/ruby flesh/seed arcs), and organic alpha-blended background juice splatters (`packages/renderer-playcanvas/src/fruit-textures.ts`, `packages/renderer-playcanvas/src/fruit-meshes.ts`).
- Pooled background juice splatter decals (`splatterPoolSize = 8`, `splatterPlaneZ = -0.05`) and 6 per-fruit colored juice droplets per slice (`sparksPerHit = 6`, `fruitJuiceColors`) in `packages/renderer-playcanvas/src/scene.ts`.

## Environment

| Field | Value |
|---|---|
| Device | Intel(R) Core(TM) i7-14700 x28, 64 GiB RAM |
| OS | win32 10.0.26300 x64 |
| Browser | Chromium 157.0.8103.79 (HeadlessChrome) |
| Viewport | 1280×720, device pixel ratio 1 |
| Scene canvas | 1280×720 CSS and drawing buffer |
| Graphics backend | WebGL2 (`WebGL 2.0 (OpenGL ES 3.0 Chromium)`) |
| Renderer | ANGLE (Intel, Intel(R) UHD Graphics 770 (0x0000A780) Direct3D11 vs_5_0 ps_5_0, D3D11) |
| Vendor | Google Inc. (Intel) |

## Scenario

Current scene pool (`fruitPoolSize = 8`, `hitFeedbackPoolSize = 8`, `trailPoolSize = 12`, `flashPoolSize = 8`, `splatterPoolSize = 8`, `sparkPoolSize = 48`). Eight active fruit, then eight prepared `fruit-sliced` events and their split pairs, alternating across 240 measured frames (120 whole-fruit frames, 120 split-pair frames) with the debug canvas on. The camera `<video>` element stays hidden (`display: none;` per ADR-018) across both halves.

## PlayCanvas update and frame times

| Metric | Samples | Before p50 | Before p95 | Before max | After p50 | After p95 | After max |
|---|---:|---:|---:|---:|---:|---:|---:|
| `playCanvasUpdate` (all 240 frames) | 240 | 0.700 ms | 1.100 ms | 1.400 ms | 0.950 ms | 1.500 ms | 2.000 ms |
| `playCanvasFrame` (all 240 frames) | 240 | 1.300 ms | 2.000 ms | 2.500 ms | 1.500 ms | 2.800 ms | 3.200 ms |
| `playCanvasFrameByPresentation.whole` | 120 | 1.100 ms | 1.400 ms | 1.800 ms | 1.300 ms | 2.000 ms | 2.600 ms |
| `playCanvasFrameByPresentation.sliced` | 120 | 1.600 ms | 2.100 ms | 2.500 ms | 2.100 ms | 2.900 ms | 3.200 ms |
| `debugCanvas` (2D overlay) | 240 | 0.400 ms | 0.500 ms | 0.900 ms | 0.400 ms | 0.700 ms | 0.900 ms |

Both whole-fruit and eight-fruit split-burst presentations remain well inside the 16.67 ms 60 FPS frame budget (`p95 = 2.800 ms`, `max = 3.200 ms`). Pools remain fixed and no gameplay or collision authority moved into the renderer.
