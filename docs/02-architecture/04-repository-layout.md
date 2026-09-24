# Repository Layout

Recommended monorepo shape:

```text
camera-slice/
  apps/
    web/
      src/
      public/
      index.html

  packages/
    contracts/
    game-core/
    input-core/
    input-camera/
    input-mouse/
    input-touch/
    input-replay/
    vision-mediapipe/
    renderer-playcanvas/
    telemetry/
    test-fixtures/

  tests/
    integration/
    replay/
    performance/

  docs/
    ...

  package.json
  tsconfig.base.json
  vite.config.ts
```

A workspace tool is optional. npm/pnpm workspaces are sufficient; do not add Turborepo/Nx unless build complexity justifies it.

## `packages/contracts`

Small dependency-light types shared across packages:
- `Vec2`
- pointer state
- events
- configuration types

Avoid turning this into a dumping ground.

## `packages/game-core`

Pure or near-pure TypeScript:
- simulation
- fruit lifecycle
- collision
- score
- event production
- seeded random behavior

Should be runnable in Node-based tests without DOM/WebGL/camera.

## `packages/input-core`

- coordinate transform
- tracking state machine
- pointer filtering
- velocity calculation
- continuity rules

No MediaPipe import.

## `packages/vision-mediapipe`

- model loading
- worker entry point
- conversion from MediaPipe result to `VisionObservation`
- model/runtime configuration

## `packages/input-camera`

- `getUserMedia`
- `<video>` lifecycle
- frame scheduling with `requestVideoFrameCallback`
- frame delivery/backpressure
- camera error mapping

## `packages/renderer-playcanvas`

- graphics device/app bootstrap
- fruit entity pool
- pointer visual
- basic trail/effects
- visual interpolation
- camera/lighting

## `packages/input-replay`

- load normalized pointer fixtures
- deterministic playback
- speed/step controls for tests

## `packages/telemetry`

- local diagnostics
- timing histograms
- counters
- debug snapshot export

No remote analytics is required in MVP.

## `apps/web`

Composition root:
- chooses concrete adapters
- initializes lifecycle
- wires DOM controls
- loads config
- owns feature flags
- handles route/page shell

## Dependency direction

```text
contracts
   ↑
input-core     game-core
   ↑              ↑
vision/camera     │
       \          │
        \         │
         apps/web ├── renderer-playcanvas
                  └── telemetry
```

Keep browser/platform code out of `game-core`.
