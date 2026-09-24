# ADR-002: Use PlayCanvas Engine Standalone for 3D Rendering

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The project needs browser-first 3D rendering with a path to polished fruit materials, lighting, particles, effects, audio, asset loading, and future AR-style presentation. Three.js offers excellent rendering primitives but would require more custom game infrastructure. Babylon.js is feature-rich but broader than needed for the MVP.

## Decision

Use the **PlayCanvas Engine standalone npm package**, not a hosted-editor-dependent architecture, as the initial renderer/game presentation engine.

Game rules and collision remain outside PlayCanvas-specific code.

## Decision drivers

- Browser-first engine.
- WebGL2 and WebGPU support.
- Standalone npm/ES module usage.
- Component/entity model and asset handlers.
- Mature path for PBR, particles, audio, GLB assets, and later WebXR if ever needed.
- Automatic WebGPU to WebGL2 fallback capability.

## Consequences

### Positive

- Less custom rendering/game-presentation infrastructure than raw Three.js.
- Strong web deployment fit.
- Renderer can grow in fidelity without changing game/input architecture.

### Tradeoffs

- Engine API is a dependency that must be isolated.
- WebGPU support remains newer than WebGL2 and must be treated as enhancement.
- Team must learn PlayCanvas-specific rendering patterns.

## Guardrails

- `game-core` must not import PlayCanvas.
- PlayCanvas collision is not authoritative for fruit slicing in MVP.
- Do not place MediaPipe logic inside PlayCanvas scripts.
- Use standalone engine initialization so bundle contents remain explicit.

## Validation

Build a minimal scene that renders:
- pointer marker
- one fruit asset/primitive
- spawn/despawn loop
- slice visual event

Verify stable WebGL2 operation before enabling optional WebGPU.

## Revisit when

- Required visual features cannot be implemented efficiently.
- Measured bundle/runtime cost becomes unacceptable.
- A different renderer demonstrates a clearly better measured result without breaking contracts.

## References

- https://developer.playcanvas.com/user-manual/engine/standalone/
- https://developer.playcanvas.com/user-manual/engine/supported-browsers/
- https://developer.playcanvas.com/user-manual/graphics/
