# Future Design Note — Avatar Mode

## Goal

Replace or augment the invisible real player with a virtual representation while keeping the same slicing mechanic.

## Architecture principle

Avatar rendering subscribes to a richer body/hand pose model, but the game still receives a normalized `PointerState`.

```text
Camera
  ├─→ Hand pointer pipeline ─→ Game
  └─→ Pose/avatar pipeline  ─→ Avatar Renderer
```

The two pipelines may share source frames but should not make gameplay dependent on avatar rendering.

## Possible later inputs

- pose landmarks
- hand orientation
- gesture state
- segmentation
- face direction only if product design requires it

## Non-goal

Do not require a full-body model merely because an avatar exists. A stylized avatar can use partial/inferred animation if that provides better performance.
