# @camera-slice/renderer-playcanvas

PlayCanvas standalone renderer. Presentation only.

The Phase 0 scene is a full-screen WebGL2 view with one pooled target, a pointer marker, and a sliced pair of primitives. Those four entities are the whole pool (`pooledVisualSlots`); spawning or slicing does not allocate another. Visuals follow game-core fruit state and `fruit-sliced` events. This package does not decide hits and does not import MediaPipe, vision, or the camera adapter.

Collider rings and the swept-segment stroke are a development visual in the web shell. They stay off unless that control is on, and they are not drawn here.

## Slice-burst frame time

Baseline only. The scene was not changed to chase a lower time, so there is no before/after pair. `pnpm test` does not run this measurement and does not assert these wall-clock numbers.

The Node simulation baseline stays in `packages/game-core/README.md`. That path does not draw. This table is the browser visual path.

This phase draws one pooled target. `presentTarget` places the first fruit into that slot. The burst is repeated slice presentation of that target plus the debug canvas, not eight meshes. Each measured cycle is two frames: the pooled target, then the two slice halves. The pointer marker is shown on both. The debug control starts off. The harness turns it on, and the canvas then draws the swept segment and the collider. The renderer does not decide the slice. The page feeds a prepared `fruit-sliced` event and does not run collision.

Times are main-thread `performance.now()` spans. They are not a GPU timer query and they are not the wait between animation frames. On this Chromium the clock stepped by about 0.1 ms. The PlayCanvas `update` span is the `app.on('update')` callback in `src/scene.ts`: the prepared frame, the debug-panel paint the shell runs inside that step (the same place as `apps/web/src/main.ts`), and entity placement. The frame span runs from the start of that callback through PlayCanvas `frameend`, after the WebGL2 draw is submitted. The debug-canvas span is `paintVisual` in `apps/web/src/debug-panel.ts`. The update span already includes the canvas span.

| | |
|---|---|
| Device | Intel Xeon, 4 cores, 16 GiB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Browser | Chromium 153.0.8010.12, Playwright headless |
| Resolution | 1280×720 CSS pixels, canvas backing store 1280×720, device pixel ratio 1 |
| Graphics backend | WebGL2. ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver). WebGL 2.0 (OpenGL ES 3.0 Chromium) |
| Date | 2026-09-25 |
| Command | `pnpm measure:visual` |

The harness discards WebGL warmup and the visibility hold. It then times 240 frames: 120 whole-target frames and 120 sliced-half frames. Median and p95 are of those per-frame samples. A game-canvas screenshot showed the red pooled target (18343 red pixels) and, on the sliced frames, the two gold halves (36680 gold pixels). The debug canvas had stroke and collider coverage (135 ink samples on an 8-pixel grid).

| Metric | Median | p95 |
|---|---:|---:|
| PlayCanvas `update` callback | 0.200 ms | 0.300 ms |
| PlayCanvas frame (`update` through `frameend`) | 0.500 ms | 0.800 ms |
| Debug canvas | 0.200 ms | 0.300 ms |

A second run on the same host the same day: update median 0.300 ms and p95 0.400 ms, frame median 0.500 ms and p95 0.900 ms, debug canvas median 0.200 ms and p95 0.300 ms.

The 16.67 ms frame budget in `docs/04-engineering/01-performance-budget.md` is a validation target for render plus simulation. These spans are the visual side on this machine. The slice-burst check for these visuals is the frame span. Its p95 was 0.800 ms on the recorded run and 0.900 ms on the repeat.
