# Performance Budget

These are **engineering targets for validation**, not claims that every device will meet them. Record actual hardware/browser with every benchmark.

## Baseline experience

Target a modern desktop/laptop browser with WebGL2 and a typical integrated or discrete GPU. Add mobile baselines only after browser interaction is proven.

## Render

| Metric | Target |
|---|---:|
| Gameplay/render rate | 60 FPS target |
| Frame budget at 60 FPS | 16.67 ms |
| Sustained p95 render+simulation | Prefer < 16.67 ms |
| Long tasks during active play | Avoid; investigate > 50 ms |

Do not consume the entire 16.67 ms budget; vision/browser/compositing also need headroom.

## Vision

Initial targets to measure:

| Metric | Initial target |
|---|---:|
| Useful vision results | ~20–30 Hz if hardware permits |
| Frame backlog | 0 unbounded queue |
| Input age | minimize; track median/p95 |
| Model warm-up | visible loading state; no silent freeze |

The game must remain renderable when vision runs below the target rate.

## Simulation

Use a fixed timestep or a deterministic bounded-step strategy.

Collision processing should scale with active fruit count and remain trivial at MVP counts.

## Camera

Do not request maximum camera resolution by default.

Start with a moderate capture configuration and downscale/select a smaller inference input if needed. Measure tracking quality before increasing resolution.

## GPU

WebGL2 is baseline.

Potential expensive features after MVP:
- high device-pixel-ratio rendering
- multiple dynamic shadows
- heavy post-processing
- large transparent particle counts
- high-resolution camera textures
- WebGPU ML and rendering competing for GPU time

## Memory

Requirements:
- object/entity pools or bounded lifecycle for repeated fruit/effects
- dispose released GPU resources
- no growth in pointer sample history beyond configured ring buffers
- no accumulating video frames
- no unbounded event log in production

## Performance test scenarios

1. Idle tracking with no fruit.
2. One active fruit.
3. Maximum expected MVP active fruit count.
4. Rapid slicing/effect burst.
5. Hand leaves/re-enters repeatedly.
6. 10-minute soak.
7. Browser tab background/foreground recovery.
8. Low-confidence lighting scenario.

## Measurement rule

Every optimization PR should state:
- device
- OS
- browser/version
- resolution
- graphics backend
- before measurement
- after measurement
- scenario used

Avoid "feels faster" as evidence.
