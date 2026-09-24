# Camera Slice MVP — Project Design Package

**Status:** Development baseline  
**Research snapshot:** 2026-09-24  
**Primary target:** Modern desktop/mobile browser  
**MVP concept:** A camera-tracked index fingertip acts like a virtual touchscreen pointer. Fast swept pointer motion slices virtual fruit.

This package turns the current product and technical decisions into an implementation-ready baseline. It intentionally keeps the MVP narrow: no body tracking, no avatar, no visible camera feed, no YOLO, no rigid-body physics, and no native wrapper.

## Start here

1. Read `docs/00-overview/00-project-charter.md`.
2. Read `docs/01-product/01-mvp-product-requirements.md`.
3. Implement the contracts in `docs/02-architecture/03-domain-model-and-interfaces.md`.
4. Follow `docs/05-delivery/05-first-development-sprint.md`.
5. Treat all accepted ADRs in `docs/03-adrs/` as the current architectural baseline.

## Package map

```text
docs/
  00-overview/     Vision, principles, glossary
  01-product/      MVP requirements, gameplay behavior, flows, metrics
  02-architecture/ Runtime design, contracts, repository layout, state machines
  03-adrs/         Architecture Decision Records
  04-engineering/  Performance, testing, observability, privacy, support, standards
  05-delivery/     Roadmap, acceptance criteria, risks, DoD, first sprint
  06-future/       Post-MVP AR, avatar, packaging evolution
  references.md    Primary technical references
```

## Decision hierarchy

When documents conflict, use this order:

1. Accepted ADRs
2. Product requirements
3. Architecture/interface contracts
4. Engineering guidance
5. Roadmap and sprint documents

If a decision changes, add or supersede an ADR rather than silently editing history.

## MVP in one sentence

> Track one index fingertip from the camera, convert it into a stable normalized pointer, and detect fast swept intersections with fruit at responsive frame rates.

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

## Development philosophy

The project favors deterministic behavior, explicit state machines, measurable budgets, replaceable adapters, recorded-input replay, and a small number of strong contracts over framework-heavy abstraction.
