# @camera-slice/renderer-playcanvas

PlayCanvas standalone renderer. Presentation only.

The Phase 0 scene is a full-screen WebGL2 view with one pooled target, a pointer marker, and a sliced pair of primitives. Those four entities are the whole pool (`pooledVisualSlots`); spawning or slicing does not allocate another. Visuals follow game-core fruit state and `fruit-sliced` events. This package does not decide hits and does not import MediaPipe, vision, or the camera adapter.

Collider rings and the swept-segment stroke are a development visual in the web shell. They stay off unless that control is on, and they are not drawn here.
