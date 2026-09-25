# @camera-slice/test-fixtures

Hand-authored pointer sequences and other explicit local test assets. Fixtures stay out of production packages. The first sprint fixtures live in `src/sprint-fixtures.ts`: slow move no slice, fast crossing hit, fast near miss, discontinuity across fruit no hit, and two fruit crossed by one slash. Phase 2 recorded paths live in `src/phase-2-fixtures.ts`: a slow move that does not slice, a fast slash of one fruit, and a tracking-loss gap that must not connect across the fruit. `tests/replay` feeds them through game-core.
