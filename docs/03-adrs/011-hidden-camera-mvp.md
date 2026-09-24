# ADR-011: Do Not Show the Live Camera Feed in the Core MVP

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The MVP question is whether camera hand motion can act as a satisfying game pointer. Showing/compositing the camera introduces presentation concerns that can distract from interaction validation.

## Decision

Use the camera as an input source but keep the live video hidden in the normal MVP game view.

A small debug preview may be available behind a developer flag.

## Consequences

- Cleaner performance baseline.
- Easier visual design.
- Less accidental coupling between camera texture rendering and tracking.
- AR camera mode remains a later feature.

## Revisit when

The core interaction passes MVP exit criteria and the team starts the camera-AR milestone.
