# Testing Strategy

## Testing pyramid

### 1. Pure unit tests

Highest priority:
- coordinate transforms
- mirror transform
- segment-circle distance/collision
- swept-capsule collision
- velocity calculation with timestamps
- tracking state transitions
- discontinuity rules
- fruit lifecycle/idempotence
- deterministic kinematics

### 2. Replay tests

Feed recorded/generated pointer sequences into game core.

Verify:
- expected fruit IDs sliced
- no duplicate events
- no collision across tracking loss
- speed threshold behavior
- deterministic result under same seed/config

### 3. Browser integration tests

Use Playwright or equivalent for:
- app startup
- permission-denied UI via mocked browser APIs where feasible
- mouse provider
- visibility/background lifecycle
- WebGL2 initialization
- debug HUD

Real camera permission flows still require manual/device testing.

### 4. Visual smoke tests

Verify:
- pointer visual follows normalized state
- fruit spawns/despawns
- sliced state/effect responds to events
- resize/aspect changes remain aligned

### 5. Manual camera matrix

Required before MVP exit:
- target browsers
- multiple cameras/laptops
- moderate lighting
- hand near camera / farther away
- fast lateral and diagonal slices
- partial occlusion
- enter/leave frame
- mirrored UX verification

## Critical invariants

1. No `FruitSlicedEvent` when `continuous=false`.
2. One fruit emits at most one slice event.
3. Lost tracking disables slash immediately.
4. Non-finite pointer coordinates never enter game collision.
5. Velocity uses elapsed timestamps.
6. Same replay seed/config produces same game collision output.
7. Renderer failure/effect failure cannot create extra gameplay hits.

## Collision test examples

- endpoints outside, segment crosses center → hit
- segment stops before radius → no hit
- tangent within tolerance → defined consistently
- zero-length segment inside target → only hit if slash activation semantics permit; default no slash when speed is zero
- giant segment caused by reacquisition → no hit
- multiple fruit intersect same valid slash → each may hit once if gameplay allows multi-hit

## Property-based testing candidates

Generate random:
- fruit centers/radii
- pointer segments
- timestamp gaps

Check symmetry/invariants and compare optimized collision against a simple reference implementation.

## Performance regression tests

Do not fail CI solely on noisy wall-clock microbenchmarks initially. Capture trends and add stable thresholds only after the test environment is controlled.
