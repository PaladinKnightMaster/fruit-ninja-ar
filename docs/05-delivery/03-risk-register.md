# Risk Register

| Risk | Probability | Impact | Mitigation / test |
|---|---|---|---|
| Hand tracking latency feels detached | Medium | Critical | Measure input age; tune resolution/rate/filter; skip stale frames |
| Stationary pointer jitters | High | High | Adaptive filtering; confidence handling; controlled jitter tests |
| Filtering adds too much lag | Medium | High | Compare raw vs filters on recorded fixtures; optimize for fast motion |
| Fast slash tunnels through fruit | High if point-only | Critical | Swept segment/capsule collision |
| Tracking loss causes phantom slash | High if naive | Critical | Explicit continuity/state machine; reset on reacquisition |
| Mirror/orientation mismatch | Medium | High | Central transform; test front camera + resize/rotation |
| Vision blocks rendering | Medium | High | Worker architecture; backpressure; independent cadence |
| Low-light/occlusion reduces tracking | High | Medium/High | UX guidance; confidence states; baseline conditions; fallback |
| Device variability | High | High | Explicit support matrix; adaptive inference/quality later |
| WebGPU incompatibility | Medium | Low for MVP | WebGL2 baseline |
| Scope expands into AR/avatar early | High | High | Non-goals + ADRs + MVP exit gate |
| Renderer gets coupled to game truth | Medium | High | Pure game-core tests; renderer consumes events |
| Memory grows from trails/frames/entities | Medium | High | Bounded buffers, pooling, soak tests |
| Camera privacy concerns | Medium | High | Local-only processing; explicit permission; no recording/upload |
| Native wrapper introduces platform bugs | Future | Medium | Browser-first; wrapper adapter boundary |
| Asset polish damages performance | Medium | Medium | Performance gate after each visual feature |
| Custom model/YOLO added without need | Low/Medium | Medium | ADR-015; require concrete feature + benchmark + license review |

## Highest-priority risks

The first four risks to attack are:
1. perceived input latency
2. pointer jitter
3. discontinuity/phantom slicing
4. device/browser variability

Everything else is secondary until those are measured.
