# Test suites

- `integration/` — Playwright browser tests: app startup, permission-denied UI, mouse provider, WebGL2 initialization, debug HUD.
- `replay/` — recorded pointer sequences fed into game core. Empty until the replay fixtures from the first sprint exist. `pnpm test:replay` passes with no tests.
- `performance/` — trend captures for render, simulation, and input age. Do not fail CI on noisy wall-clock microbenchmarks until the environment is controlled.

Game-core unit tests live next to the code in `packages/game-core` and run under `pnpm test`.
