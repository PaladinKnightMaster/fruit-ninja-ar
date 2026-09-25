# @camera-slice/renderer-playcanvas

PlayCanvas standalone renderer. Presentation only.

The playable scene is a full-screen WebGL2 view with a fixed fruit pool, a pointer marker, and a fixed pool of slice splits (`pooledVisualSlots`). Spawning, missing, or slicing does not allocate another entity. Active fruit come from the session's active set. A fruit that leaves that set, including a miss, loses its slot. A `fruit-sliced` event shows a short split at the event hit point. The web shell draws `score()` from that same session. This package does not decide hits and does not import MediaPipe, vision, or the camera adapter.

Collider rings and the swept-segment stroke are a development visual in the web shell. They stay off unless that control is on, and they are not drawn here.

## Slice-burst frame time

Baseline only. The scene was not changed to chase a lower time, so there is no before/after pair. `pnpm test` does not run this measurement and does not assert these wall-clock numbers.

The Node eight-fruit burst in `packages/game-core/README.md` times `Simulation.update`. It does not draw. This table is the current PlayCanvas scene: eight fruit slots and eight split pairs, created once.

An earlier recording on this host timed one target slot and one sliced pair. Those times are not this scene and are not listed here.

The burst is repeated slice presentation of that pool, plus the debug canvas. Each measured cycle is two frames: all eight active fruit, then eight split pairs. The pointer marker is shown on both. The debug control starts off. The harness turns it on, and the canvas then draws the swept segment and the eight colliders. The renderer does not decide the slices. The page feeds eight prepared `fruit-sliced` events and does not run collision.

Times are main-thread `performance.now()` spans. They are not a GPU timer query and they are not the wait between animation frames. On this Chromium the clock stepped by about 0.1 ms. The PlayCanvas `update` span is the `app.on('update')` callback in `src/scene.ts`: the prepared frame, the debug-panel paint the shell runs inside that step (the same place as `apps/web/src/main.ts`), entity placement, and a count of enabled fruit and split pairs for the harness. That count is not a hit test, and the game shell does not pass the hook. The frame span runs from the start of that callback through PlayCanvas `frameend`, after the WebGL2 draw is submitted. The debug-canvas span is `paintVisual` in `apps/web/src/debug-panel.ts`. The update span already includes the canvas span.

| | |
|---|---|
| Device | Intel Xeon, 4 cores, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Browser | Chromium 153.0.8010.12, Playwright headless |
| Resolution | 1280×720 CSS pixels, canvas backing store 1280×720, device pixel ratio 1 |
| Graphics backend | WebGL2. ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver). WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Scenario | Eight active fruit, then eight split pairs from prepared `fruit-sliced` events. Debug canvas on. Camera preview hidden for half of the frames, then shown as a 160×120 DOM video, not a game texture |
| Date | 2026-09-25 |
| Command | `pnpm measure:visual` |

The harness discards WebGL warmup and the visibility hold. It then times 240 frames: 120 frames of the eight fruit and 120 frames of the eight split pairs. Median and p95 are of those per-frame samples. A game-canvas screenshot showed the eight red fruit (129097 red pixels) and, on the split frames, the gold halves (251073 gold pixels). The debug canvas had stroke and collider coverage (154 ink samples on an 8-pixel grid).

| Metric | Median | p95 |
|---|---:|---:|
| PlayCanvas `update` callback | 0.300 ms | 0.800 ms |
| PlayCanvas frame (`update` through `frameend`) | 0.500 ms | 2.000 ms |
| Debug canvas | 0.200 ms | 0.300 ms |

A second run on the same host the same day: update median 0.300 ms and p95 0.500 ms, frame median 0.500 ms and p95 1.100 ms, debug canvas median 0.200 ms and p95 0.300 ms.

The 16.67 ms frame budget in `docs/04-engineering/01-performance-budget.md` is a validation target for render plus simulation. These spans are the visual side on this machine. The slice-burst check for this scene is the frame span. Its p95 was 2.000 ms on the recorded run and 1.100 ms on the repeat.
