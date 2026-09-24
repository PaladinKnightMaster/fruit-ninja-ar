# ADR-012: Keep Reactive UI Frameworks Out of the Real-Time Game Loop

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

Per-frame fruit positions, pointer state, trails, and effects update at real-time rates. Routing these through React or another reconciliation/state system adds unnecessary overhead and timing complexity.

## Decision

Run real-time simulation and rendering imperatively in TypeScript/PlayCanvas.

A UI framework may be introduced later for menus/account/settings if justified, but it must not own per-frame gameplay state.

## Consequences

- Predictable hot path.
- Fewer allocations/reconciliations.
- UI and game lifecycle need an explicit bridge.

## Guardrails

Do not trigger framework component state updates for every pointer/vision/render frame.
