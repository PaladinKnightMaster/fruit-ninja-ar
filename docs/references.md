# Technical References

Research snapshot: 2026-09-24.

These links are primary references for the current architecture. Re-check versions/compatibility when dependencies are upgraded.

## PlayCanvas

- Standalone engine setup: https://developer.playcanvas.com/user-manual/engine/standalone/
- Supported browsers: https://developer.playcanvas.com/user-manual/engine/supported-browsers/
- Graphics/WebGL2/WebGPU: https://developer.playcanvas.com/user-manual/graphics/
- Engine API: https://api.playcanvas.com/engine/
- Engine product/license overview: https://playcanvas.com/products/engine

Key architectural facts checked during research:
- PlayCanvas Engine v2 targets WebGL2/WebGPU.
- Standalone setup can request WebGPU and fall back to WebGL2.
- Standalone `AppBase`/`AppOptions` allows explicit component/resource registration.

## MediaPipe

- Hand landmark definitions: https://ai.google.dev/edge/api/mediapipe/python/mp/tasks/vision/drawing_styles/hand_landmarker/HandLandmark
- Hand Landmarker options: https://ai.google.dev/edge/api/mediapipe/python/mp/tasks/vision/HandLandmarkerOptions
- Google AI Edge / MediaPipe documentation root: https://ai.google.dev/edge/mediapipe/solutions/guide

Key architectural facts checked during research:
- Hand model exposes 21 landmarks.
- Index fingertip is landmark 8.
- Hand Landmarker supports configurable hand count/confidence parameters.

For actual web implementation, confirm the current JavaScript API surface of `@mediapipe/tasks-vision` at implementation time.

## Browser camera/video

- `requestVideoFrameCallback`: https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback
- MediaDevices/getUserMedia: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- Web Workers: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API

## Future packaging

- Capacitor documentation: https://capacitorjs.com/docs
- Tauri architecture: https://v2.tauri.app/concept/architecture/

## Research policy

For architecture changes involving browser support, model/runtime APIs, WebGPU, PlayCanvas major versions, or native wrappers, verify the current first-party documentation rather than relying on this snapshot alone.
