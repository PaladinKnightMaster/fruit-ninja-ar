# @camera-slice/game-core

Pure TypeScript simulation: fruit lifecycle, deterministic kinematics, swept collision, scoring, and event production. Must run in Node tests without DOM, WebGL, or a camera. Must not import MediaPipe, PlayCanvas, vision, camera, input providers, or the renderer. Inject GameClock and RandomSource; do not read wall-clock time or Math.random directly.

## Playable session

`createPlayableSession({ clock, random, config?, simulation? })` is the round the renderer and replay fixtures call. `config` defaults to `defaultGameConfig`. Omit `simulation` to spawn on `defaultSimulationConfig.spawnIntervalMs` (`autoSpawn: true`). Pass `simulation` to keep that config, including `autoSpawn: false` when a fixture places known targets with `spawnFruit`.

```ts
const events = session.update(pointer); // null when there is no new sample
session.activeFruits(); // spawned or active; missed and sliced fruit are absent
session.fruits(); // still in the world, including sliced and missed until despawn
session.score(); // pointsPerSlice added once per fruit-sliced event
```

Draw active fruit from `activeFruits`. Drop missed fruit; they are already out of that set, and `fruit-missed` is the transition. After `despawnAfterMs`, a missed fruit also leaves `fruits()`. Hit feedback and the score both come from `fruit-sliced` in `events`. `score()` is that total. Do not add points a second time, and do not decide a hit in the renderer. One continuous slash may include several `fruit-sliced` events. Each fruit id appears in at most one.

## Debug counters

`GameSimulation.debugCounters()` returns a copy of the local diagnostics. Changing the copy does not change the simulation, and the counts do not change collision results. A rejected slash still returns no `fruit-sliced` event.

```ts
interface GameDebugCounters {
  slashSegmentsConsidered: number;
  slashSegmentsRejected: Record<SlashRejectReason, number>;
  discontinuities: number;
  fruitsSpawned: number;
  fruitsSliced: number;
  fruitsMissed: number;
  duplicateHitAttemptsPrevented: number;
}

type SlashRejectReason =
  | 'non-finite'
  | 'discontinuous'
  | 'tracking-not-tracked'
  | 'slash-inactive'
  | 'below-min-speed'
  | 'segment-too-long';
```

Each non-null pointer sample that reaches collision counts as one considered segment. A rejected segment increments exactly one reason, in this order: non-finite, discontinuous, tracking not tracked, slash inactive, below `SlashConfig.minSpeed`, then longer than `maxSegmentLength`. `discontinuities` also increments when `continuous === false`, including when the recorded reason is `non-finite`. A null sample is not a segment.

`duplicateHitAttemptsPrevented` increments when a segment that passed those checks would hit a fruit that is already `sliced`. That fruit does not emit another slice event.

`fruitsSpawned` increments once for each accepted manual or automatic spawn. A rejected spawn, including a duplicate id, does not increment it. `PlayableSession.spawnApexes()` returns the last `spawnApexSampleCap` (4096) `{ fruitId, apexY }` rows, oldest retained first. Older rows drop. `apexY` is the lowest gameplay y reached while that fruit was simulated. Gameplay +y is down, so a smaller value is higher on screen. The row is a copy; changing it does not change the session.

`PlayableSession.spawnApexAggregates()` is the whole round, including spawns whose rows were dropped. `fruitsSpawned` matches the debug counter. `apexesCrossedCenter` counts apex y above center (apex y < 0.5). `apexesAtOrBelowCenter` counts apexes that have stayed at or below center. A toss that later rises above center moves from the second count to the first, including after its row has been dropped. The two apex counts add up to `fruitsSpawned`.

## Hot-path measurement

Baseline only. Nothing in this package was changed to chase a lower time, so there is no before/after pair. `pnpm test` does not assert these wall-clock numbers. `maxStepsPerAdvance` is still 5 (`defaultSimulationConfig`), and `kinematics.test.ts` still asserts that cap. Each measured `update` advances the clock by one 16 ms step, which is under the cap.

The timed path is `Simulation.update` and `sweptSegmentCircle` in Node. The renderer, browser, resolution, and graphics backend are not in the measurement.

| | |
|---|---|
| Device | Intel Xeon, 4 cores, about 16 GB RAM |
| OS | Ubuntu 24.04.4 LTS, linux 6.12.94+ x64 |
| Runtime | Node v22.14.0 |
| Browser / resolution / graphics | Not used |
| Date | 2026-09-25 |
| Command | `pnpm measure:hot-path` |

Scenario A — one active fruit. Gravity and auto-spawn are off so the fruit stays active. Slash settings, the 16 ms step, and the step cap are the defaults. After 100 warmup updates, 30 batches of 400 updates advance the clock 16 ms and test a valid slash that misses the fruit. Median and p95 are of those per-update batch means.

Scenario B — short slice burst. Eight active fruit on the slash line, same config. Forty warmup bursts are discarded. Each recorded burst is one `update` that takes one 16 ms step and slices all eight fruit. Median and p95 are of 200 single updates.

Scenario C — collision only. Thirty batches of 2000 `sweptSegmentCircle` calls: one miss, and eight hits matching the burst.

| Scenario | Median | p95 |
|---|---:|---:|
| A. One active fruit, one step + miss | 0.340 µs | 4.20 µs |
| B. Eight-fruit slice burst | 6.10 µs | 8.26 µs |
| C. `sweptSegmentCircle`, one miss | 0.0654 µs | 0.114 µs |
| C. `sweptSegmentCircle`, eight hits | 0.445 µs | 1.21 µs |

The same host, including this run, produced one-fruit medians from 0.340 µs to 0.715 µs and burst medians from 5.78 µs to 7.09 µs. The 16.67 ms frame budget in `docs/04-engineering/01-performance-budget.md` is a validation target for render plus simulation. This table is only the simulation side on this machine. The eight-fruit burst median, 6.10 µs, is the slice-burst check.
