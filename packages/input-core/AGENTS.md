# input-core

Owns landmark selection, coordinate normalization, mirror and orientation transforms, filtering, continuity, and timestamp-based velocity. This is the only place raw vision observations become gameplay input.

- Depend only on `@camera-slice/contracts`.
- Do not import MediaPipe, PlayCanvas, game-core, vision, or the renderer.
- Name the coordinate space on every coordinate-bearing type and function. Never pass an ambiguous `{ x, y }` across a package boundary.
- Represent tracking lifecycle as the `TrackingState` union, not as loosely related booleans.
- A discontinuity resets continuity. Lost tracking clears slash eligibility immediately.

Authority: `docs/02-architecture/05-tracking-state-machine.md`, `docs/03-adrs/004-index-fingertip-as-pointer.md`, `docs/03-adrs/005-pointer-abstraction.md`.
