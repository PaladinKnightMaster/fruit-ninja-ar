# Development Roadmap

The roadmap is outcome-based. Do not advance because a date arrived; advance because acceptance criteria are met.

## Phase 0 — Repository and deterministic core

Deliver:
- TypeScript/Vite workspace
- contracts
- deterministic game clock/random source
- normalized pointer provider contract
- basic target/fruit state
- swept collision unit tests
- mouse/replay input
- minimal PlayCanvas scene

Exit:
- synthetic/replay slash reliably hits a target
- no camera required

## Phase 1 — Camera pointer spike

Deliver:
- camera permission/acquisition
- MediaPipe one-hand tracking
- index-tip extraction
- coordinate/mirror transform
- simple pointer rendering
- tracking state machine
- debug camera preview flag
- raw metrics

Exit:
- hand controls pointer in expected direction
- enter/leave frame does not create reconnect line

## Phase 2 — Input quality

Deliver:
- adaptive smoothing candidate(s)
- timestamp-based velocity
- slash-speed activation
- discontinuity rules
- performance instrumentation
- recorded pointer fixtures

Exit:
- pointer feels responsive
- stationary jitter acceptable
- tracking loss safe
- input-age/jitter measurements captured

## Phase 3 — Fruit gameplay MVP

Deliver:
- fruit spawn/kinematics
- swept collision
- scoring
- sliced/missed lifecycle
- minimal visual hit feedback
- multi-fruit test

Exit:
- intentional slices register consistently
- duplicate/phantom hit invariants pass
- controlled ISSR test completed

## Phase 4 — Performance hardening

Deliver:
- vision worker/backpressure path
- inference resolution/rate tuning
- render/vision independent cadence
- 10-minute soak
- baseline browser/device matrix

Exit:
- acceptable performance on agreed baseline
- no unbounded memory/frame queues
- p95 timings documented

## Phase 5 — MVP polish

Deliver:
- real fruit GLB assets or representative art
- slash trail
- slice halves/state
- hit flash/particles
- audio
- basic menu/instructions/results

Exit:
- interaction remains within performance budget after polish
- product is shareable as a browser demo

## Phase 6 — Product validation

Run user sessions focused on:
- discoverability
- perceived latency
- missed slices
- accidental slices
- fatigue/comfort
- desire to replay

Decision:
- proceed
- iterate interaction
- stop/pivot

## Post-MVP

Only after validation:
- visible camera AR mode
- avatar mode
- richer progression/game modes
- installable PWA refinement
- Capacitor/Tauri packaging
