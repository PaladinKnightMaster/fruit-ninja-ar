# Documentation Index

Generated baseline: 2026-09-24

## root

- [Documentation Changelog](../CHANGELOG.md)
- [Camera Slice MVP — Project Design Package](../README.md)
- [Technical References](references.md)

## 00-overview

- [Project Charter](00-overview/00-project-charter.md)
- [Product and Engineering Principles](00-overview/01-product-principles.md)
- [Glossary](00-overview/02-glossary.md)

## 01-product

- [MVP Product Requirements](01-product/01-mvp-product-requirements.md)
- [Gameplay Interaction Specification](01-product/02-gameplay-interaction-spec.md)
- [MVP User Flows](01-product/03-user-flows.md)
- [Non-Functional Requirements](01-product/04-non-functional-requirements.md)
- [Success Metrics and Telemetry](01-product/05-success-metrics-and-telemetry.md)

## 02-architecture

- [System Architecture](02-architecture/01-system-architecture.md)
- [Runtime Data Flow](02-architecture/02-runtime-data-flow.md)
- [Domain Model and Interfaces](02-architecture/03-domain-model-and-interfaces.md)
- [Repository Layout](02-architecture/04-repository-layout.md)
- [Tracking State Machine](02-architecture/05-tracking-state-machine.md)

## 03-adrs

- [ADR-000: Architecture Decision Record Template](03-adrs/000-adr-template.md)
- [ADR-001: Use TypeScript + Vite as the Web-First Development Baseline](03-adrs/001-typescript-vite-web-first.md)
- [ADR-002: Use PlayCanvas Engine Standalone for 3D Rendering](03-adrs/002-playcanvas-standalone-renderer.md)
- [ADR-003: Use MediaPipe Hand Landmarker for MVP Camera Tracking](03-adrs/003-mediapipe-hand-landmarker.md)
- [ADR-004: Use the Index Fingertip as the MVP Virtual Pointer](03-adrs/004-index-fingertip-as-pointer.md)
- [ADR-005: Treat Camera Tracking as a Generic Pointer Provider](03-adrs/005-pointer-abstraction.md)
- [ADR-006: Isolate Vision Inference from the Real-Time Game Loop](03-adrs/006-dedicated-vision-worker.md)
- [ADR-007: Schedule Camera Analysis from Actual Video Frames](03-adrs/007-video-frame-driven-inference-scheduling.md)
- [ADR-008: Use Screen-Space Swept Collision for Slicing](03-adrs/008-swept-screen-space-slicing.md)
- [ADR-009: Do Not Use a General Physics Engine in MVP](03-adrs/009-no-general-physics-engine-mvp.md)
- [ADR-010: Use WebGL2 as Compatibility Baseline and WebGPU as Enhancement](03-adrs/010-webgl2-baseline-webgpu-enhancement.md)
- [ADR-011: Do Not Show the Live Camera Feed in the Core MVP](03-adrs/011-hidden-camera-mvp.md)
- [ADR-012: Keep Reactive UI Frameworks Out of the Real-Time Game Loop](03-adrs/012-no-ui-framework-in-game-loop.md)
- [ADR-013: Ship Browser/PWA First; Add Native Wrappers Only After Product Validation](03-adrs/013-pwa-first-native-wrappers-later.md)
- [ADR-014: Make Input Record/Replay a First-Class Engineering Capability](03-adrs/014-record-replay-input.md)
- [ADR-015: Do Not Use YOLO or General Object Detection in MVP](03-adrs/015-no-yolo-mvp.md)
- [ADR-016: Use Authored Slice States Instead of Runtime Mesh Cutting](03-adrs/016-no-runtime-mesh-cutting.md)
- [ADR-017: Derive Tracking Quality From Landmarks Instead of Handedness](03-adrs/017-derived-tracking-quality-signal.md)
- [ADR-018: Show a Landmark Wireframe in the Debug Preview Instead of Camera Video](03-adrs/018-debug-preview-landmark-wireframe.md)
- [ADR-019: Apparent Image-Space Hand Span Auto-Zoom and Opt-In Mirrored Player Framing PiP](03-adrs/019-apparent-span-autozoom-and-framing-pip.md)
- [ADR-020: Opt-In Beta Dual-Blade Two-Hand Camera Mode](03-adrs/020-dual-blade-two-hand-camera-mode.md)

## 04-engineering

- [Performance Budget](04-engineering/01-performance-budget.md)
- [Testing Strategy](04-engineering/02-testing-strategy.md)
- [Observability and Debugging](04-engineering/03-observability-and-debugging.md)
- [Security and Privacy Baseline](04-engineering/04-security-and-privacy.md)
- [Browser and Device Support Strategy](04-engineering/05-browser-device-support.md)
- [Coding Standards](04-engineering/06-coding-standards.md)

## 05-delivery

- [Development Roadmap](05-delivery/01-development-roadmap.md)
- [Milestone Acceptance Criteria](05-delivery/02-milestone-acceptance-criteria.md)
- [Risk Register](05-delivery/03-risk-register.md)
- [Definition of Done](05-delivery/04-definition-of-done.md)
- [First Development Sprint — Vertical Slice Plan](05-delivery/05-first-development-sprint.md)
- [Implementation Checklist](05-delivery/06-implementation-checklist.md)

## 06-future

- [Post-MVP Evolution](06-future/01-post-mvp-evolution.md)
- [Future Design Note — Live Camera AR Mode](06-future/02-camera-ar-mode.md)
- [Future Design Note — Avatar Mode](06-future/03-avatar-mode.md)
- [Future Design Note — Native Packaging](06-future/04-native-packaging.md)

## 07-agents

- [Agentic Development Environment](07-agents/01-agentic-development-environment.md)
