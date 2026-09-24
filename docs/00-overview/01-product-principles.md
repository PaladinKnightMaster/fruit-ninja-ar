# Product and Engineering Principles

## 1. The player should understand the control model immediately

For MVP:

> Move your index fingertip. Move quickly through fruit to slice it.

No gesture vocabulary should be required to begin.

## 2. Perceived causality is sacred

A visible hand motion must lead to a visible pointer motion and game response with minimal delay. A slightly noisy but immediate pointer is preferable to an elegant pointer that trails behind the hand.

## 3. Never invent motion during uncertainty

If tracking confidence is unacceptable or tracking is lost, suspend slash generation. On reacquisition, begin a new path from the new point.

## 4. Render state is not gameplay truth

Particles, slash trails, fruit halves, hit flashes, and sound respond to a collision event. They do not decide whether a collision occurred.

## 5. Input sources are interchangeable

Camera, mouse, touch, recorded replay, and future controller sources must normalize into the same `PointerState` contract.

## 6. Frame rates are independent

Camera capture rate, vision inference rate, simulation rate, and render rate must not be assumed equal.

## 7. Game rules are deterministic

Given the same initial seed, simulation steps, and normalized pointer samples, collision outcomes should match.

## 8. Configuration is explicit

Smoothing constants, confidence thresholds, slash-speed thresholds, collider radii, spawn rates, and quality parameters live in typed configuration. Avoid hidden magic numbers.

## 9. Measure before optimizing

Instrument frame time, inference time, input age, pointer jitter, tracking loss, collision counts, and dropped/late frames before making performance claims.

## 10. Keep the MVP visually humble

Use simple fruit/target assets until control quality is proven. AAA-feeling polish belongs after the interaction is trustworthy.
