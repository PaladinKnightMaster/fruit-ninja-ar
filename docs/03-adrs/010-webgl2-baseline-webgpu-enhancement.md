# ADR-010: Use WebGL2 as Compatibility Baseline and WebGPU as Enhancement

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The game should work broadly in modern browsers while preserving a path to newer GPU capabilities.

## Decision

The product must remain functional on PlayCanvas's WebGL2 path.

WebGPU may be enabled through capability detection/engine fallback and used for enhanced rendering only after equivalent gameplay correctness is verified.

## Consequences

- Compatibility does not depend on WebGPU availability.
- Shader/effect choices must have a WebGL2-compatible MVP path.
- Higher-end visual modes can evolve separately.

## Guardrails

- No MVP gameplay rule may depend on WebGPU.
- Feature detection, not user-agent guessing.
- Measure GPU contention if future ML inference also uses WebGPU.

## References

- https://developer.playcanvas.com/user-manual/graphics/
- https://developer.playcanvas.com/user-manual/engine/supported-browsers/
