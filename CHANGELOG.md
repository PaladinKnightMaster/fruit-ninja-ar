# Documentation Changelog

## 2026-12-22 — Opt-In Beta Dual-Blade Two-Hand Camera Mode (ADR-020)

Added ADR-020 partially superseding ADR-003 and ADR-004 when the player opts into Beta Dual-Blade Mode (`numHands: 2`), enabling simultaneous left- and right-hand index-fingertip slicing with nearest-neighbor hand association while keeping `numHands: 1` as the default.

## 2026-11-29 — Apparent-span distance auto-zoom & opt-in player framing PiP (ADR-019)

Added ADR-019: `VisionObservation.apparentSpan` drives continuous camera-distance Comfort-Zone auto-zoom (`1.00×..1.85×`, locked during slashes), and the player-facing Hand Radar HUD gains an opt-in mirrored `Cam PiP` framing check while keeping privacy wireframe mode on by default.

## 2026-09-25 — Start choices and local debug report

The start screen offers camera and mouse before a round. A development Debug session can download one local JSON report. Production does not record, and the file is not uploaded.

## 2026-09-24 — Initial baseline

Created the initial development package for the Camera Slice MVP.

Accepted baseline decisions:
- TypeScript + Vite
- PlayCanvas standalone renderer
- MediaPipe Hand Landmarker
- index fingertip pointer
- generic pointer-provider abstraction
- vision isolation/worker architecture
- video-frame-driven inference scheduling
- screen-space swept slicing
- no general physics engine in MVP
- WebGL2 baseline / WebGPU enhancement
- hidden camera feed in core MVP
- no reactive UI framework in the real-time loop
- browser/PWA first
- input record/replay
- no YOLO in MVP
- no runtime mesh cutting

## 2026-09-24 — Agentic development environment

Flattened this package to the repository root and added the local agent environment: `AGENTS.md`, scoped Cursor rules, specialist subagents, skills, and hook gates for package boundaries and excluded dependencies. The monorepo skeleton matches `docs/02-architecture/04-repository-layout.md`. Gameplay is not implemented yet.
