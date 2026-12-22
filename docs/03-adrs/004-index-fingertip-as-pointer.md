# ADR-004: Use the Index Fingertip as the MVP Virtual Pointer

- **Status:** Accepted
- **Date:** 2026-09-24
- **Superseded by:** Partially superseded by ADR-020 (Opt-In Beta Dual-Blade Two-Hand Camera Mode; single index fingertip remains default)

## Context

The user needs a simple control model comparable to moving a finger on a touchscreen. Averaging the hand or using a bounding box center would be less intuitive.

## Decision

Use the **index fingertip** as the sole camera-derived pointer point in MVP.

The current processed point is the only hand representation that needs to be rendered.

## Decision drivers

- Immediate mental model.
- Precise enough for target crossing.
- Direct MediaPipe landmark.
- Minimal processing.
- Easy to compare against mouse/touch behavior.

## Consequences

- Some hand poses may hide the fingertip.
- Pointer control depends on the player keeping the index tip visible.
- Future gesture activation can be added without changing the pointer contract.

## Guardrails

- Do not average multiple landmarks unless testing proves it improves the agreed metrics.
- Do not render full hand skeleton in production MVP.
- Debug visualization may show landmarks behind a feature flag.

## Revisit when

Controlled testing shows another point or derived hand ray materially improves reliability.
