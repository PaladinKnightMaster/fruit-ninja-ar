# Future Design Note — Native Packaging

## Principle

Native packaging is a deployment concern, not a gameplay architecture.

## Mobile

Current preferred evaluation candidate: **Capacitor**.

Why:
- designed to be added to an existing modern web app
- iOS/Android native container
- native plugin escape hatch when browser APIs are insufficient

Before adoption, validate:
- camera permissions
- MediaPipe runtime/model loading
- WebGL2/WebGPU behavior
- orientation
- performance/thermal behavior
- background/foreground lifecycle

## Desktop

Current preferred evaluation candidate: **Tauri v2**.

Why:
- webview-based frontend
- small native shell
- Rust/native extension path
- existing web frontend can be reused

Before adoption, validate:
- camera permissions across WebView implementations
- graphics backend behavior
- packaging/signing/updater needs
- performance relative to normal browser

## Hard rule

Do not fork game core for a wrapper.

Platform-specific code belongs in adapters:
- permissions
- storage
- window/fullscreen
- file export
- native analytics/SDK bridges
