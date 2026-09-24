# ADR-014: Make Input Record/Replay a First-Class Engineering Capability

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

Camera/input bugs are difficult to reproduce manually. Developers should not need to repeat physical hand motions to validate every fix.

## Decision

Support normalized pointer fixture recording/replay early.

A fixture contains timestamped pointer states or observations plus metadata needed to reproduce transforms/configuration.

## Minimal fixture concept

```json
{
  "version": 1,
  "coordinateSpace": "normalized-game",
  "samples": [
    {
      "t": 0,
      "x": 0.2,
      "y": 0.5,
      "confidence": 0.98,
      "continuous": false
    }
  ]
}
```

The exact schema should be versioned.

## Consequences

- Easier regression testing.
- Easier filter/collision tuning.
- Enables CI tests without a camera.
- Creates an explicit privacy boundary: production does not record by default.

## Guardrails

- Record normalized pointer/landmark data, not video, unless a developer explicitly creates a local diagnostic fixture.
- Fixtures used in the repository must contain no personal imagery.
- Version the schema.

## Validation

CI replays fixtures and verifies expected slice events and invariants.
