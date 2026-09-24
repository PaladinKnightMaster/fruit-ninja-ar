# Project Charter

## Working name

**Camera Slice**

The name is intentionally temporary. Product naming is outside MVP scope.

## Vision

Create a browser-native action game in which a player's real hand becomes an immediate, satisfying virtual slicing controller without requiring a physical controller, touch screen, headset, or native installation.

## Mission

Prove that browser camera hand tracking can feel as responsive and trustworthy as direct touch for a Fruit Ninja-style slicing mechanic.

## MVP product hypothesis

If a player can move one index fingertip in front of a camera and reliably slice virtual targets with low perceived latency, then the same input foundation can support a larger camera-native game with polished 3D visuals, live-camera AR, avatars, additional gestures, and packaged desktop/mobile releases.

## North-star hypothesis

For the MVP, the most important behavior is not retention or monetization. It is **successful intentional interaction**.

Primary validation question:

> When the player believes they sliced a target, does the system register the slice quickly and consistently?

Initial north-star engineering metric:

**Intentional Slice Success Rate (ISSR)**  
Percentage of deliberate test slices through valid targets that are registered exactly once.

This is a prototype metric, not a final business KPI.

## Product principles

1. **Interaction first.** Visual fidelity cannot compensate for unreliable slicing.
2. **Camera is an input device.** The game should consume a generic pointer contract, not MediaPipe-specific data.
3. **Latency beats smoothness.** Filtering must reduce jitter without making the pointer feel detached.
4. **Deterministic where possible.** Game simulation and collision should be reproducible.
5. **Fail safely.** Lost tracking must never generate phantom slices.
6. **Progressive enhancement.** WebGL2 is the compatibility baseline; newer GPU capabilities improve the experience when available.
7. **No speculative complexity.** Do not add pose, YOLO, physics, XR, wrappers, or backend services before a measured need exists.
8. **Replay everything important.** Camera/landmark recordings should make input bugs reproducible.
9. **Tune with evidence.** Thresholds are configuration values, not architecture.
10. **Keep future modes additive.** Camera AR and avatar modes should reuse the same game/input contracts.

## MVP success criteria

The MVP is successful when:

- One hand can reliably control one on-screen pointer.
- The pointer follows index-fingertip motion in the visually expected direction.
- Stationary jitter is controlled without obvious lag.
- Fast motion creates a continuous swept slash path.
- A slash crossing a fruit registers exactly once.
- Tracking loss and reacquisition do not create connecting phantom slashes.
- Mouse/touch can drive the same game input interface for debugging and fallback.
- Core interaction remains smooth on the agreed baseline hardware/browser matrix.
- Recorded inputs can reproduce collision behavior deterministically.

## MVP exit decision

After the interaction MVP, choose one of three outcomes:

- **Proceed:** interaction quality is strong enough for full game polish.
- **Iterate:** core concept works but tracking/filter/collision requires another focused cycle.
- **Stop/pivot:** camera-as-pointer cannot meet the agreed reliability/latency thresholds on target devices.

Do not start avatar or AR-camera work before this decision.
