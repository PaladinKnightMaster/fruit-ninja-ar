# ADR-008: Use Screen-Space Swept Collision for Slicing

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

Vision samples arrive at a lower and less stable rate than screen rendering. Point-only collision can miss fast hand motion that crosses a fruit between observations.

## Decision

Perform slicing collision in canonical 2D gameplay/screen space using the entire valid pointer segment from previous point to current point.

Model the slash as a segment or swept capsule by adding pointer radius to the fruit's effective collider radius.

## Decision drivers

- Prevent tunneling.
- Deterministic and inexpensive.
- Matches the MVP's 2.5D interaction.
- Avoids inaccurate monocular depth assumptions.

## Consequences

- Visual 3D fruit must expose/update a gameplay-space collider representation.
- Collision is intentionally not physically exact 3D geometry.
- This is a feature, not a shortcut: it prioritizes player intent.

## Guardrails

- Do not connect across discontinuities.
- Do not use rendered mesh triangles as slice truth.
- Reject anomalous sample gaps.
- Fruit accepts one slice transition only.

## Validation

Unit tests must include:
- segment directly through center
- tangent/near miss
- high-speed crossing with endpoints outside fruit
- discontinuity crossing fruit (must not hit)
- duplicate frames/same point
- large timestamp gap
