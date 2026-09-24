# Tracking State Machine

## States

### `searching`

Camera/tracker are active but no valid hand has yet been acquired.

### `tracked`

A valid hand observation meets confidence requirements and can produce pointer input.

### `temporarily-lost`

A previously tracked hand has disappeared or fallen below acceptable confidence for less than the configured grace period.

Slash generation is disabled immediately.

### `lost`

No usable hand is available beyond the grace period, or the camera/provider has failed.

## State diagram

```text
            valid observation
SEARCHING ─────────────────────► TRACKED
   ▲                               │
   │                               │ invalid/missing
   │                               ▼
   │                        TEMPORARILY_LOST
   │                          │            │
   │          valid returns   │            │ grace expires
   │                          ▼            ▼
   └────────────────────── TRACKED       LOST
                              ▲            │
                              └────────────┘
                               valid returns
```

Camera/provider fatal failures may transition any state to `lost`.

## Continuity rules

### Entering `tracked` from `searching`, `temporarily-lost`, or `lost`

For the first valid pointer sample:

```text
previousPosition = position
continuous = false
```

The following valid sample may become continuous.

### Leaving `tracked`

Immediately:
- `slashActive=false`
- clear pending slash trail used for collision
- retain optional visual cursor state only if UX chooses a fade

## Confidence hysteresis

It may be useful to use different thresholds to enter and remain tracked to avoid rapid state flapping. This is a tuning strategy, not a required implementation.

## Invalid input

NaN, infinite, impossible timestamps, or malformed observations behave as invalid/missing observations and are counted in diagnostics.

## Why this exists

Tracking quality is not binary. Explicit state prevents:
- phantom reconnect lines
- stale-pointer collisions
- confusing cursor jumps
- ad hoc timeouts distributed across code
