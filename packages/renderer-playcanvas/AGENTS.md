# renderer-playcanvas

PlayCanvas standalone renderer. Presentation only.

- May depend on `@camera-slice/contracts` and `@camera-slice/game-core`.
- Consume game state and events. Do not authoritatively decide collisions or emit `FruitSlicedEvent`.
- Do not import MediaPipe, `@camera-slice/vision-*`, or `@camera-slice/input-camera`.
- WebGL2 is the baseline. WebGPU is an enhancement, not a requirement.
- Pool repeated fruit and effects. Dispose GPU resources. No unbounded entity growth.
- Visual failure must not change gameplay outcome.
- Do not add React or another reactive UI framework to the frame loop. DOM overlays stay in `apps/web`.

Authority: `docs/03-adrs/002-playcanvas-standalone-renderer.md`, `docs/03-adrs/010-webgl2-baseline-webgpu-enhancement.md`, `docs/03-adrs/012-no-ui-framework-in-game-loop.md`, `docs/03-adrs/016-no-runtime-mesh-cutting.md`.
