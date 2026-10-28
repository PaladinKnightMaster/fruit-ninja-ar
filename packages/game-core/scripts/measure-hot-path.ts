/**
 * Baseline timing for the simulation hot path.
 * Prints measurements and always exits 0. Do not assert these times in CI.
 *
 *   pnpm exec vite-node packages/game-core/scripts/measure-hot-path.ts
 */
import { arch, cpus, platform, release } from 'node:os';
import type { PointerState } from '@camera-slice/contracts';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
  defaultGameConfig,
  defaultSimulationConfig,
  sweptSegmentCircle,
} from '@camera-slice/game-core';
import type { GameSimulation } from '@camera-slice/game-core';

const stepMs = defaultSimulationConfig.fixedStepMs;
const fruitRadius = defaultSimulationConfig.fruit.colliderRadius;

/** Gravity stays off so the measured fruit remains the one active target. */
const simulation = {
  ...defaultSimulationConfig,
  gravity: 0,
  autoSpawn: false,
};

const missPointer: PointerState = {
  sourceTimestampMs: 0,
  processedTimestampMs: 0,
  previousPosition: { x: 0, y: 0.2 },
  position: { x: 1, y: 0.2 },
  velocity: { x: 0.002, y: 0 },
  speed: 0.002,
  confidence: 1,
  tipVisibility: null,
  handScaleM: null,
  trackingState: 'tracked',
  continuous: true,
  slashActive: true,
};

const slashPointer: PointerState = {
  ...missPointer,
  previousPosition: { x: 0, y: 0.5 },
  position: { x: 1, y: 0.5 },
};

function makeSimulation(): { clock: DeterministicClock; sim: GameSimulation } {
  const clock = new DeterministicClock(0);
  const sim = createGameSimulation({
    clock,
    random: new SeededRandomSource(1),
    config: defaultGameConfig,
    simulation,
  });
  return { clock, sim };
}

function spawnActive(sim: GameSimulation, clock: DeterministicClock, id: string, x: number): void {
  sim.spawnFruit({
    id,
    position: { x, y: 0.5 },
    velocity: { x: 0, y: 0 },
    colliderRadius: fruitRadius,
  });
  clock.advance(stepMs);
  sim.update(null);
}

function percentile(sorted: readonly number[], p: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function summarize(samplesMs: readonly number[]): { medianMs: number; p95Ms: number } {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return { medianMs, p95Ms: percentile(sorted, 0.95) };
}

function timeCalls(run: () => void, calls: number): number {
  const start = process.hrtime.bigint();
  for (let i = 0; i < calls; i += 1) {
    run();
  }
  return Number(process.hrtime.bigint() - start) / calls / 1e6;
}

function oneActiveFruit(): { medianMs: number; p95Ms: number; updates: number } {
  const { clock, sim } = makeSimulation();
  spawnActive(sim, clock, 'only', 0.5);
  for (let i = 0; i < 100; i += 1) {
    clock.advance(stepMs);
    sim.update(missPointer);
  }

  const updatesPerBatch = 400;
  const samples: number[] = [];
  for (let batch = 0; batch < 30; batch += 1) {
    samples.push(
      timeCalls(() => {
        clock.advance(stepMs);
        sim.update(missPointer);
      }, updatesPerBatch),
    );
  }
  return { ...summarize(samples), updates: updatesPerBatch * samples.length };
}

function sliceBurst(): { medianMs: number; p95Ms: number; bursts: number; fruitPerBurst: number } {
  const fruitPerBurst = 8;
  const prepared: GameSimulation[] = [];
  for (let i = 0; i < 240; i += 1) {
    const { clock, sim } = makeSimulation();
    for (let fruit = 0; fruit < fruitPerBurst; fruit += 1) {
      sim.spawnFruit({
        id: `fruit-${fruit}`,
        position: { x: 0.12 + fruit * 0.1, y: 0.5 },
        velocity: { x: 0, y: 0 },
        colliderRadius: fruitRadius,
      });
    }
    clock.advance(stepMs);
    sim.update(null);
    clock.advance(stepMs);
    prepared.push(sim);
  }

  for (let i = 0; i < 40; i += 1) {
    const warmup = prepared[i];
    if (!warmup) {
      throw new Error('missing warmup simulation');
    }
    warmup.update(slashPointer);
  }

  const samples: number[] = [];
  for (let i = 40; i < prepared.length; i += 1) {
    const sim = prepared[i];
    if (!sim) {
      throw new Error('missing burst simulation');
    }
    const start = process.hrtime.bigint();
    const events = sim.update(slashPointer);
    samples.push(Number(process.hrtime.bigint() - start) / 1e6);
    if (events.filter((event) => event.type === 'fruit-sliced').length !== fruitPerBurst) {
      throw new Error('slice burst did not slice every fruit');
    }
  }
  return { ...summarize(samples), bursts: samples.length, fruitPerBurst };
}

function collisionOnly(): {
  oneMissMedianMs: number;
  oneMissP95Ms: number;
  eightHitsMedianMs: number;
  eightHitsP95Ms: number;
} {
  const center = { x: 0.5, y: 0.5 };
  const radius = fruitRadius + defaultGameConfig.slash.pointerRadius;
  const tolerance = defaultSimulationConfig.tangentTolerance;
  const calls = 2000;
  const batches = 30;
  const oneMiss: number[] = [];
  const eightHits: number[] = [];
  for (let batch = 0; batch < batches; batch += 1) {
    oneMiss.push(
      timeCalls(() => {
        sweptSegmentCircle({ x: 0, y: 0.2 }, { x: 1, y: 0.2 }, center, radius, tolerance);
      }, calls),
    );
    eightHits.push(
      timeCalls(() => {
        for (let fruit = 0; fruit < 8; fruit += 1) {
          sweptSegmentCircle(
            { x: 0, y: 0.5 },
            { x: 1, y: 0.5 },
            { x: 0.12 + fruit * 0.1, y: 0.5 },
            radius,
            tolerance,
          );
        }
      }, calls),
    );
  }
  const miss = summarize(oneMiss);
  const hits = summarize(eightHits);
  return {
    oneMissMedianMs: miss.medianMs,
    oneMissP95Ms: miss.p95Ms,
    eightHitsMedianMs: hits.medianMs,
    eightHitsP95Ms: hits.p95Ms,
  };
}

const cpu = cpus()[0];
const report = {
  device: `${cpu?.model ?? 'unknown'} x${cpus().length}`,
  os: `${platform()} ${release()} ${arch()}`,
  runtime: `Node ${process.version}`,
  browser: 'not used — Node simulation; the renderer is outside the timed path',
  resolution: 'not used',
  graphicsBackend: 'not used',
  stepCap: defaultSimulationConfig.maxStepsPerAdvance,
  fixedStepMs: stepMs,
  oneActiveFruit: oneActiveFruit(),
  sliceBurst: sliceBurst(),
  collision: collisionOnly(),
};

console.log(JSON.stringify(report, null, 2));
