# ADR-015: Do Not Use YOLO or General Object Detection in MVP

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The MVP needs one semantic hand point. General object detection solves a different problem and consumes additional compute/bundle/operational complexity.

## Decision

Do not include YOLO or another general object detector in MVP.

Keep future vision architecture replaceable so object/scene detection can be added later if a concrete gameplay feature requires it.

## Consequences

- Lower compute budget.
- Fewer licensing/deployment decisions.
- Cleaner product scope.

## Revisit when

A validated feature requires real-world object recognition, such as room-aware obstacles, object avoidance, or environment-based gameplay.
