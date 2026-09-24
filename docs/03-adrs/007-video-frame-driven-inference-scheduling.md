# ADR-007: Schedule Camera Analysis from Actual Video Frames

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

Using the render loop to decide when to analyze a video can repeatedly process the same frame or create unnecessary timing mismatch.

## Decision

Use `HTMLVideoElement.requestVideoFrameCallback()` when available to observe actual new video frames and decide whether to submit them for inference.

Provide a capability fallback for older/unsupported environments if those remain in the support matrix.

## Consequences

- Vision work follows camera freshness rather than display refresh.
- Rendering remains independent.
- The scheduler can skip frames intentionally when inference is busy.

## Guardrails

`requestVideoFrameCallback()` is a scheduling signal, not a guarantee that every camera frame must be inferred.

## References

- https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback
