# ADR-009: Do Not Use a General Physics Engine in MVP

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

MVP fruit only needs launch, gravity, rotation, bounds, and slice state. A rigid-body engine adds dependency weight and additional nondeterministic/complex states without proving the core interaction.

## Decision

Use explicit deterministic kinematic equations for fruit movement and custom swept collision for slicing.

Do not add Rapier, Havok, Ammo, Cannon, or another general physics engine to MVP.

## Consequences

- Very small and testable simulation.
- Limited collision/environment realism.
- A future physics engine remains possible behind a later architecture decision.

## Revisit when

A validated gameplay requirement needs:
- fruit/environment contact
- complex rigid-body interactions
- stacks/bounces
- physical constraints
- large numbers of interacting fragments
