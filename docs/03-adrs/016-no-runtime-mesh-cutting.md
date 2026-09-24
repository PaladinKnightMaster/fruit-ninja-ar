# ADR-016: Use Authored Slice States Instead of Runtime Mesh Cutting

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

Runtime CSG/mesh cutting adds geometry cost and edge cases but does not improve validation of the core camera interaction.

## Decision

For polished fruit later, author whole-fruit and sliced-half assets/states. On slice, swap/activate those states and drive visual impulses/effects.

MVP may simply hide/change the fruit primitive.

## Consequences

- Predictable visuals and performance.
- Artists control cut interiors.
- Slash plane does not literally modify arbitrary mesh geometry.

## Revisit when

Dynamic arbitrary cutting becomes a core product feature rather than visual polish.
