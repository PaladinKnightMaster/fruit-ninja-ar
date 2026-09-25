# @camera-slice/contracts

Small dependency-light types shared across packages: normalized gameplay vectors, pointer state, fruit state, events, and configuration types. This package must stay a contract surface and must not become a dumping ground or depend on any other workspace package.

Phase 0 exports types only. Clock and seeded-random implementations, input providers, and rendering do not live here.

`NormalizedGameplayVec2` is the domain-model `Vec2` with the coordinate space in the type name: canonical normalized gameplay coordinates, origin top-left, +x right, +y down, default range `[0, 1] × [0, 1]`.
