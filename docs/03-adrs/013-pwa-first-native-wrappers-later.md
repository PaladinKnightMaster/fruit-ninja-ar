# ADR-013: Ship Browser/PWA First; Add Native Wrappers Only After Product Validation

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The core technology is browser-native. Native packaging adds permission, store, webview, signing, and platform QA work without improving the core interaction hypothesis.

## Decision

Build and validate the browser version first. Add installable PWA behavior when useful.

If native packaging becomes valuable:
- prefer **Capacitor** for iOS/Android
- prefer **Tauri v2** for desktop
- keep final choice subject to platform camera/performance testing at that time

## Consequences

- Fastest route to users and test data.
- Native packaging cannot become an excuse to fork the game.
- Wrapper-specific capabilities live behind platform adapters.

## Guardrails

- No Tauri/Capacitor imports in game core.
- Do not maintain separate gameplay implementations per platform.

## References

- https://capacitorjs.com/docs
- https://v2.tauri.app/concept/architecture/
