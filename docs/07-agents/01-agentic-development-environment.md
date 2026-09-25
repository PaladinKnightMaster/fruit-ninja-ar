# Agentic Development Environment

The repository is set up for a coordinator agent in Cursor Projects. The coordinator reads `AGENTS.md` and delegates to the specialist subagents below. Every rule traces to a document in this package.

## Decision order

Accepted ADRs, then product requirements, then architecture contracts, then engineering guidance, then roadmap notes. A behavior change that contradicts an accepted ADR needs a new or superseding ADR in the same change.

## Always-on guidance

- `AGENTS.md` at the repository root: non-goals, package table, critical invariants, verification commands, and the doc routing table.
- Nested `AGENTS.md` files in `packages/game-core`, `packages/input-core`, `packages/input-camera`, `packages/vision-mediapipe`, and `packages/renderer-playcanvas`.

## Rules

Project rules live in `.cursor/rules/*.mdc`.

| Rule | When it applies |
|---|---|
| `00-decision-hierarchy.mdc` | Every session |
| `10-typescript-standards.mdc` | `**/*.ts` |
| `20-package-boundaries.mdc` | `packages/**` and `apps/**` |
| `30-testing-invariants.mdc` | Tests |
| `40-adr-authoring.mdc` | `docs/03-adrs/**` |
| `50-performance-evidence.mdc` | Performance claims and hot-path work |

## Subagents

Project subagents live in `.cursor/agents/`. Invoke one with `/name` or by asking the coordinator to use it.

| Subagent | Role | Writes code |
|---|---|---|
| `contracts-guardian` | Audits a diff against contracts and import boundaries | No |
| `game-core-dev` | Deterministic simulation and swept collision, tests first | Yes |
| `vision-input-dev` | Camera, MediaPipe adapter, pointer processor, tracking state | Yes |
| `renderer-dev` | PlayCanvas bootstrap, pooling, visuals from events | Yes |
| `replay-fixture-author` | Timestamped pointer fixtures and their tests | Yes |
| `perf-auditor` | Checks the performance budget and rejects unmeasured claims | No |
| `dod-verifier` | Walks the Definition of Done and runs the verification commands | No |

## Skills

| Skill | Use |
|---|---|
| `new-adr` | Next ADR from `docs/03-adrs/000-adr-template.md`, plus index and changelog |
| `dod-check` | Applicable Definition of Done checklist |
| `phase-gate` | Roadmap exit criteria before advancing a phase |
| `replay-fixture` | Fixture format and the test that consumes it |

## Hook gates

`.cursor/hooks.json` runs two Node scripts:

- After an edit under `packages/` or `apps/`, ESLint reports boundary violations back to the agent.
- Before a package install, commands that add React, a physics engine, Three.js, Turborepo, Nx, or a YOLO runtime ask for confirmation and name the ADR that forbids them.

`pnpm boundaries` is the same import gate, runnable without the hook.

## What this environment does not do

It does not implement gameplay. Phase 0 still needs the contracts, deterministic clock and random source, swept collision tests, and mouse/replay providers described in `docs/05-delivery/01-development-roadmap.md`.
