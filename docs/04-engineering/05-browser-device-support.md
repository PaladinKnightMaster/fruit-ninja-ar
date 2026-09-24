# Browser and Device Support Strategy

## MVP support philosophy

Support a deliberate baseline instead of claiming "all browsers."

Initial development priority:
1. Current Chromium desktop
2. Current Safari desktop
3. Current Firefox desktop
4. Mobile browser evaluation after desktop interaction quality is established

Final MVP browser matrix must be based on actual camera + MediaPipe + PlayCanvas tests.

## Required capabilities

- secure context/HTTPS for camera access in production
- `navigator.mediaDevices.getUserMedia`
- ES2020-class JavaScript expected by current PlayCanvas Engine v2
- WebGL2
- Web Worker support
- camera/video element APIs

Preferred:
- `requestVideoFrameCallback`
- WebGPU for enhancement only

## Capability detection

Detect features directly.

Do not infer critical capabilities only from user-agent strings.

## Graphics fallback

PlayCanvas Engine v2 expects WebGL2 and can use WebGPU on supported environments.

If graphics initialization fails:
- show a clear unsupported-device/browser message
- do not proceed into a broken game loop

## Camera fallback

If camera unavailable/denied:
- keep mouse/touch demo path available
- offer retry after explicit user action

## Mobile

Before claiming mobile support, test:
- camera orientation
- front-camera mirroring
- rotation/resizing
- thermal throttling
- background/foreground behavior
- touch coexistence
- model load memory
- Safari iOS and Chrome/Android webview differences
