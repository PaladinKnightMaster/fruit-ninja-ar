# ADR-001: Use TypeScript + Vite as the Web-First Development Baseline

- **Status:** Accepted
- **Date:** 2026-09-24

## Context

The MVP is a browser-native real-time game with future PWA, desktop, and mobile packaging goals. The codebase needs strong interface contracts without introducing a heavyweight application framework into the hot path.

## Decision

Use **TypeScript** for application/game code and **Vite** for development/build tooling.

Do not introduce a UI framework as a requirement for the game loop. DOM UI can be implemented with lightweight modules or a framework later if non-game UI complexity justifies it.

## Decision drivers

- Strong contracts between camera, vision, pointer, game, and renderer layers.
- Fast browser development and native ES module workflow.
- Straightforward worker bundling.
- Compatibility with PlayCanvas npm/ES modules.
- Easy reuse inside future native webview wrappers.

## Consequences

### Positive

- Compile-time checking for important contracts.
- Fast local iteration.
- Low framework lock-in.
- Simple future packaging.

### Tradeoffs

- TypeScript does not replace runtime validation for external/browser/worker messages.
- Build configuration still requires explicit asset/model handling.

## Guardrails

- No framework state manager may own per-frame game state.
- Hot loops must not depend on reactive UI reconciliation.
- Shared interfaces belong in dependency-light modules.

## Revisit when

- A future platform requires a materially different build pipeline.
- WebGPU shader/build tooling creates a specific unmet requirement.
