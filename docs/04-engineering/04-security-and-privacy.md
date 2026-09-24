# Security and Privacy Baseline

## Camera privacy

The MVP processes camera input locally.

Default rules:
- no video upload
- no frame upload
- no video recording
- no screenshots
- no biometric identity recognition
- no persistent hand-template storage

Camera permission is requested after explicit user action.

## Debug recordings

If a developer-only recording mode is added:
- make recording state obvious
- default to normalized pointer/landmark data
- keep files local
- require deliberate export
- never enable silently in production

## Model/assets

Pin or lock dependency versions through the package manager.

Serve model/assets from controlled origins or verified CDN locations. Prefer integrity/versioned artifacts where practical.

## Worker messages

Validate worker payload shape at the boundary. Do not trust arbitrary message data simply because it originates from another local execution context.

## DOM/XSS

If future leaderboards/usernames/content are added:
- render untrusted text safely
- avoid direct HTML injection
- adopt a Content Security Policy appropriate for worker/model/asset loading

## Native wrappers later

Tauri/Capacitor introduce additional permissions and native bridges. Native capabilities must be explicitly scoped and reviewed in a new ADR/threat model before release.

## Telemetry

No personal camera imagery or biometric data in telemetry. Performance and aggregate gameplay diagnostics should remain content-free.
