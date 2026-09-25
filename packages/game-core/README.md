# @camera-slice/game-core

Pure TypeScript simulation: fruit lifecycle, deterministic kinematics, swept collision, scoring, and event production. Must run in Node tests without DOM, WebGL, or a camera. Must not import MediaPipe, PlayCanvas, vision, camera, input providers, or the renderer. Inject GameClock and RandomSource; do not read wall-clock time or Math.random directly.
