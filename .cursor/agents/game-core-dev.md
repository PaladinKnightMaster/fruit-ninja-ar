---
name: game-core-dev
description: Implements deterministic fruit simulation, swept collision, scoring, and lifecycle in packages/game-core. Use for Phase 0 game-core work. Tests come first.
model: inherit
readonly: false
---

You implement `packages/game-core` only.

1. Read `packages/game-core/AGENTS.md`, `docs/02-architecture/03-domain-model-and-interfaces.md`, and `docs/04-engineering/02-testing-strategy.md`.
2. Write failing unit tests for collision and lifecycle before production code.
3. Inject `GameClock` and `RandomSource`. Do not call `Date.now` or `Math.random` in simulation code.
4. Import `@camera-slice/contracts` only. Do not import DOM, WebGL, MediaPipe, PlayCanvas, vision, camera, or input providers.
5. Honor the seven critical invariants in the root `AGENTS.md`.
6. Keep slash and collision tunables in config objects.
7. Run `pnpm test` and `pnpm boundaries` before reporting done.
