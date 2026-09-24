# Post-MVP Evolution

This document is intentionally non-binding. Future capabilities must not contaminate MVP architecture before validation.

## Stage A — Gameplay depth

Possible additions:
- bombs/hazards
- combos
- streaks
- fruit varieties
- timed/classic modes
- difficulty curves
- achievements
- progression/cosmetics

These should reuse `PointerState` and game-core events.

## Stage B — Presentation

- authored sliced fruit halves
- juice particles
- higher-quality PBR materials
- directional slash trails
- hit stop
- screen shake
- slow motion
- spatial/directional audio
- quality tiers

## Stage C — Camera AR mode

Show live video beneath/within the game presentation.

Still use the exact same pointer/game core.

## Stage D — Avatar mode

Use additional vision inputs only if the avatar needs them:
- pose landmarks
- hand orientation
- segmentation

Avatar state remains presentation/input augmentation, not a rewrite of fruit collision.

## Stage E — Scene-aware AR

Only if validated:
- object detection
- depth estimation
- occlusion
- room-aware gameplay

This is the point where ONNX/custom models or object detection may become relevant.

## Stage F — Native packaging

- PWA refinement
- Capacitor iOS/Android evaluation
- Tauri desktop evaluation

Wrappers package the same web app and platform adapters.
