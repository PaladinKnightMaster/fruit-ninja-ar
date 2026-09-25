---
name: replay-fixture
description: Adds a timestamped pointer replay fixture and the test that asserts its collision result. Use when creating slash, miss, or discontinuity fixtures.
---

# Replay fixture

1. Read `docs/03-adrs/014-record-replay-input.md` and the fixture list in `docs/05-delivery/05-first-development-sprint.md`.
2. Add the sequence under `packages/test-fixtures`. Samples are timestamped pointer states, not raw video.
3. Include `sourceTimestampMs`, position, `continuous`, and `slashActive` on each sample once those contract fields exist.
4. Add a test under `tests/replay` that feeds the fixture through game-core and asserts sliced fruit ids, or the absence of a slice.
5. A discontinuity fixture must assert that no hit is produced across the gap.
6. Run `pnpm test:replay`.
