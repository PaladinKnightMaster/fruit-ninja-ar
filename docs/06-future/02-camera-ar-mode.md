# Future Design Note — Live Camera AR Mode

## Goal

Render virtual fruit/effects over the player's live camera feed while preserving the existing pointer and game behavior.

## Required changes

Presentation layer:
- visible `<video>` background or camera texture
- transparent PlayCanvas canvas or explicit video-texture composition
- aspect/crop alignment shared with pointer transform
- optional camera color treatment

No change should be required to:
- fruit collision
- pointer provider contract
- tracking state machine
- score/game rules

## Primary technical risk

Coordinate alignment.

The displayed camera may be:
- mirrored
- cropped
- letterboxed
- rotated
- scaled

The pointer transform and rendered camera must share one authoritative layout transform.

## Later enhancements

- person segmentation for occlusion
- selective post-processing
- lighting estimation
- depth/scene understanding

Do not add these together. Each requires its own measurable value proposition.
