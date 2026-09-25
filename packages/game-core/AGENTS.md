# game-core

Pure TypeScript. Node tests must run this package with no DOM, WebGL, camera, or PlayCanvas.

- Depend only on `@camera-slice/contracts`.
- Do not import MediaPipe, PlayCanvas, `@camera-slice/input-*`, `@camera-slice/vision-*`, or `@camera-slice/renderer-*`.
- Inject `GameClock` and `RandomSource`. Tests use a deterministic clock and a seeded random source.
- Write collision and lifecycle tests before implementation.
- Time fields use milliseconds and the `Ms` suffix. Velocity uses elapsed timestamps.
- Keep tunable slash and collision values in config, not as unexplained literals in the hot loop.

Authority: `docs/02-architecture/01-system-architecture.md`, `docs/02-architecture/03-domain-model-and-interfaces.md`, `docs/04-engineering/02-testing-strategy.md`.
