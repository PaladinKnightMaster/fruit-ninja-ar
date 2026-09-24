# ADR-006: Isolate Vision Inference from the Real-Time Game Loop

- **Status:** Accepted with implementation flexibility
- **Date:** 2026-09-24

## Context

Vision inference is computationally heavier and less predictable than pointer/game simulation. Blocking the main thread can create visible stutter and input latency.

## Decision

Design the vision provider to run inference in a **Dedicated Web Worker** when the selected MediaPipe/browser integration supports the required frame transfer path reliably.

The architecture must preserve worker isolation even if the first spike temporarily runs inference on the main thread for compatibility testing.

## Decision drivers

- Main-thread responsiveness.
- Independent vision/render cadence.
- Clear backpressure boundary.
- Future ability to replace the model/runtime.

## Backpressure policy

Never create an unbounded frame queue.

If inference is busy, stale frames may be skipped. Prefer the freshest useful frame.

## Consequences

- Worker messaging and frame transfer add implementation complexity.
- Browser APIs and transferable objects require compatibility testing.
- Compact result messages are cheap and should be preferred.

## Guardrails

- Main-thread game loop must never await inference.
- No backlog of stale frames.
- Preserve source timestamps.
- Worker failures must become provider state/errors, not uncaught application crashes.

## Revisit when

Measurement shows worker overhead is worse than a safe main-thread integration on all supported targets.
