# Camera Slice — agent guide

Track one index fingertip from the camera, convert it into a stable normalized pointer, and detect fast swept intersections with fruit at responsive frame rates.

This repository is the Camera Slice MVP. A coordinator agent delegates work to the subagents in `.cursor/agents/`. Read the doc for the task before editing.

## Decision hierarchy

When documents conflict, use this order:

1. Accepted ADRs in `docs/03-adrs/`
2. Product requirements in `docs/01-product/`
3. Architecture and interface contracts in `docs/02-architecture/`
4. Engineering guidance in `docs/04-engineering/`
5. Roadmap and sprint documents in `docs/05-delivery/`

If a decision changes, add or supersede an ADR. Do not silently edit accepted ADR history.

## Non-goals for MVP

- Full body tracking
- Hand mesh rendering
- Avatar rendering
- Live camera compositing
- Background segmentation
- Real-world object detection
- YOLO
- Depth estimation
- WebXR
- Multiplayer
- Accounts or backend services
- Native mobile/desktop packaging
- Runtime mesh cutting
- General rigid-body physics

## Package boundaries

| Package | May depend on | Must not |
|---|---|---|
| `packages/contracts` | nothing in the workspace | grow into a dumping ground |
| `packages/game-core` | `contracts` | MediaPipe, PlayCanvas, DOM, vision, camera, input providers, renderer |
| `packages/input-core` | `contracts` | MediaPipe, PlayCanvas, game-core, vision, renderer |
| `packages/input-camera` | `contracts`, `input-core` | fruit rules, rendering, confidence policy |
| `packages/input-mouse` / `input-touch` / `input-replay` | `contracts`, `input-core` | MediaPipe, renderer |
| `packages/vision-mediapipe` | `contracts` | game-core, renderer, slice decisions |
| `packages/renderer-playcanvas` | `contracts`, `game-core` | MediaPipe, vision, camera, authoritative collision |
| `packages/telemetry` | `contracts` | remote analytics |
| `apps/web` | concrete adapters | React or another UI framework in the game loop |

`pnpm boundaries` enforces the import edges. Nested `AGENTS.md` files restate the local must-not list.

## Critical invariants

1. No `FruitSlicedEvent` when `continuous=false`.
2. One fruit emits at most one slice event.
3. Lost tracking disables slash immediately.
4. Non-finite pointer coordinates never enter game collision.
5. Velocity uses elapsed timestamps.
6. Same replay seed and config produce the same collision output.
7. Renderer or effect failure cannot create extra gameplay hits.

## Verification

```text
pnpm typecheck
pnpm lint
pnpm boundaries
pnpm test
pnpm build
```

`pnpm dev` serves the web shell. `pnpm test:replay` runs fixture tests. `pnpm test:e2e` runs Playwright.

## Read this first

| Task | Doc |
|---|---|
| Product behavior | `docs/01-product/01-mvp-product-requirements.md` |
| Contracts | `docs/02-architecture/03-domain-model-and-interfaces.md` |
| Runtime shape | `docs/02-architecture/01-system-architecture.md` |
| Package layout | `docs/02-architecture/04-repository-layout.md` |
| Tracking states | `docs/02-architecture/05-tracking-state-machine.md` |
| Collision and tests | `docs/04-engineering/02-testing-strategy.md` |
| Performance | `docs/04-engineering/01-performance-budget.md` |
| Coding rules | `docs/04-engineering/06-coding-standards.md` |
| Current sprint | `docs/05-delivery/05-first-development-sprint.md` |
| Done checklist | `docs/05-delivery/04-definition-of-done.md` |
| Phase exit | `docs/05-delivery/01-development-roadmap.md` and `docs/05-delivery/02-milestone-acceptance-criteria.md` |
| Agent roster | `docs/07-agents/01-agentic-development-environment.md` |
