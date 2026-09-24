# Definition of Done

A feature is not done because it works on the author's machine.

## Every gameplay/input feature

- [ ] Behavior is documented or linked to an existing requirement.
- [ ] Relevant typed contracts updated.
- [ ] Unit/replay tests cover normal and failure paths.
- [ ] No hidden magic constants added.
- [ ] Tracking discontinuity behavior considered.
- [ ] Performance impact checked if on hot path.
- [ ] Debug counters/visibility added when failure would otherwise be opaque.
- [ ] Error handling does not crash the game loop.
- [ ] No new architecture dependency violates package boundaries.

## Every architectural change

- [ ] Existing ADR followed, or
- [ ] new/superseding ADR added.

## Every visual feature

- [ ] Does not authoritatively decide gameplay state.
- [ ] Has bounded lifecycle/resources.
- [ ] Tested with debug visual disabled.
- [ ] Performance checked during slice bursts.

## Every camera/vision change

- [ ] Permission/failure path tested.
- [ ] source timestamps preserved.
- [ ] no unbounded frame queue.
- [ ] no accidental recording/upload.
- [ ] reacquisition continuity verified.

## Release candidate

- [ ] Acceptance criteria for milestone complete.
- [ ] Chrome/Safari/Firefox baseline smoke test completed as applicable.
- [ ] 10-minute soak completed.
- [ ] production debug flags default off.
- [ ] HTTPS camera flow verified.
- [ ] known limitations documented.
