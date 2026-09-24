# ADR-005: Treat Camera Tracking as a Generic Pointer Provider

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The game must remain testable and portable. Tying fruit logic directly to camera/MediaPipe would make debugging, touch fallback, automated tests, and future input methods unnecessarily difficult.

## Decision

All input methods normalize to a common `PointerProvider` / `PointerState` contract.

Implement at least:
- camera/MediaPipe provider
- mouse provider
- touch provider
- replay provider

## Consequences

### Positive

- Game logic is camera-agnostic.
- Automated replay is possible.
- Browser fallback is easy.
- Future avatar/camera modes reuse gameplay unchanged.

### Tradeoffs

- Requires explicit coordinate and timestamp semantics.
- Some source-specific capabilities may need optional extensions later.

## Guardrails

The core contract contains only gameplay-relevant input data. Do not leak MediaPipe landmark arrays or DOM events through it.

## Validation

The same deterministic fruit test must pass when driven by equivalent:
- replay samples
- generated mouse-like samples
- camera-derived samples
