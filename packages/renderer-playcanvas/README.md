# @camera-slice/renderer-playcanvas

PlayCanvas standalone renderer: graphics device bootstrap, fruit entity pool, pointer visual, trails, visual interpolation, camera, and lighting. Consumes game state and events only. Must not authoritatively decide collisions or import MediaPipe, the vision adapter, or the camera adapter. Keep entity and GPU resource lifecycles bounded.
