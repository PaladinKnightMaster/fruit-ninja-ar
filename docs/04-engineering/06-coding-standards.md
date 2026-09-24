# Coding Standards

## Language

TypeScript with strict type checking.

Recommended:
- `strict: true`
- no implicit `any`
- explicit public boundary types
- runtime validation for worker/external payloads where needed

## Hot-path rules

In per-frame/per-sample code:
- avoid unnecessary object churn
- reuse vectors/arrays where measurement justifies it
- avoid JSON serialization of large frame data
- avoid promises/await inside render/simulation hot loops
- avoid logging every frame
- bound all buffers

Do not prematurely micro-optimize cold code.

## Time

Use milliseconds consistently in external contracts and name fields with `Ms`.

Use actual elapsed time for velocity/simulation.

## Coordinates

Every coordinate-bearing type/function must make coordinate space clear.

Never pass ambiguous `{x,y}` across subsystem boundaries without a documented type/contract.

## State machines

Represent meaningful lifecycle states explicitly rather than with multiple loosely related booleans.

## Events

Use typed discriminated unions or typed callbacks.

Avoid stringly-typed global event names.

## Errors

Translate low-level browser/library errors into project error categories at adapter boundaries.

## Configuration

Centralize tunable values.

Do not commit unexplained constants inside collision/filter/tracking loops.

## Dependencies

Add a dependency only when:
- it replaces meaningful custom complexity
- bundle/runtime cost is understood
- license is acceptable
- capability is needed now or imminently

## Comments

Comment **why**, invariants, units, and coordinate assumptions. Do not narrate obvious syntax.

## ADR discipline

A PR changing an accepted architecture decision must update/supersede the relevant ADR.
