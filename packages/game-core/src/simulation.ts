import type {
  FruitState,
  GameClock,
  GameConfig,
  GameEvent,
  NormalizedGameplayVec2,
  PointerState,
  RandomSource,
  SlashConfig,
} from '@camera-slice/contracts';
import { sweptSegmentCircle } from './collision';
import type { SegmentCircleResult } from './collision';
import type { SimulationConfig } from './config';
import { copyDebugCounters, createDebugCounters } from './debug-counters';
import type { GameDebugCounters, SlashRejectReason } from './debug-counters';
import { integrateFruitMotion } from './kinematics';
import {
  assignWaveSpecialTypes,
  bombSliceScorePenalty,
  bossFinisherBonusPoints,
  bossMaxStageHits,
  bossRehitGraceMs,
  buildBossPomegranateLaunchSpec,
  buildBossReboundSpec,
  buildFrenzyBurstSpecs,
  freezeRealDurationMs,
  freezeTimeScale,
  frenzyRealDurationMs,
  frenzySpawnIntervalScale,
  isBombType,
  isBossType,
  isFreezeType,
  isFrenzyType,
  parseBossStageFromId,
} from './special-targets';
import type { SpecialEffectState } from './special-targets';
import { copyVec, isFiniteVec } from './vec';
import { buildWaveMotionGraph, wavePacingForElapsedMs } from './wave-motion';

/**
 * Recent spawn-apex rows kept by `spawnApexes`. Older rows drop.
 * Round aggregates are not capped.
 */
export const spawnApexSampleCap = 4096;

/** Gameplay vertical center. +y is down, so an apex below this value is above center. */
const gameplayCenterY = 0.5;

/**
 * Lowest gameplay y one spawn reached while it was simulated.
 * +y is down, so a smaller `apexY` is higher on screen. The value is the
 * running minimum until the fruit falls, then it stays at that peak.
 */
export interface SpawnApexRecord {
  fruitId: string;
  apexY: number;
}

/**
 * Whole-round toss counts. They stay after `spawnApexes` drops older rows.
 * A fruit still at or below center moves to `apexesCrossedCenter` if its apex
 * later rises above center, including after its row has been dropped.
 */
export interface SpawnApexAggregates {
  fruitsSpawned: number;
  /** Apex y went above center (`apexY` < 0.5). */
  apexesCrossedCenter: number;
  /** Apex has stayed at or below center (`apexY` >= 0.5). */
  apexesAtOrBelowCenter: number;
}

/** Fields for one fruit. Omitted motion fields use the simulation config. */
export interface SpawnFruitSpec {
  id?: string;
  type?: string;
  position: NormalizedGameplayVec2;
  velocity: NormalizedGameplayVec2;
  rotation?: number;
  angularVelocity?: number;
  colliderRadius?: number;
}

/**
 * Authoritative simulation. Call `update` once per pointer sample.
 * Pass null when the input stream has no new sample.
 */
export interface GameSimulation {
  update(pointer: PointerState | null): readonly GameEvent[];
  spawnFruit(spec: SpawnFruitSpec): FruitState;
  /** Launches the Final-Second Boss Pomegranate once per round. Returns null if already triggered. */
  triggerBossFinale(): FruitState | null;
  fruits(): readonly FruitState[];
  score(): number;
  /** Snapshot of local diagnostics. Mutating it does not change the simulation. */
  debugCounters(): GameDebugCounters;
  /**
   * The last `spawnApexSampleCap` accepted spawns, oldest retained first.
   * Mutating the copy does not change the simulation.
   */
  spawnApexes(): readonly SpawnApexRecord[];
  /** Round totals. Mutating the copy does not change the simulation. */
  spawnApexAggregates(): SpawnApexAggregates;
  /** Active special power-up timers (`freeze` slow-mo and `frenzy` rapid burst). */
  specialEffectState(): SpecialEffectState;
}

interface LiveFruit {
  state: FruitState;
  phaseEnteredAtMs: number;
  promoteAfterMs: number;
  apex: SpawnApexRecord;
  /** False once this spawn's apex has gone above center. The move happens once. */
  apexAtOrBelowCenter: boolean;
}

interface SimulationDeps {
  clock: GameClock;
  random: RandomSource;
  config: GameConfig;
  simulation: SimulationConfig;
}

/**
 * Fixed-step fruit motion and swept slicing.
 * The clock is sampled at construction and on each update. Elapsed time is the
 * gap between successive finite, non-decreasing reads. A backward or non-finite
 * read is ignored, so it cannot integrate or slice.
 */
export function createGameSimulation(deps: SimulationDeps): GameSimulation {
  return new Simulation(deps);
}

class Simulation implements GameSimulation {
  readonly #clock: GameClock;
  readonly #random: RandomSource;
  readonly #slash: SlashConfig;
  readonly #simulation: SimulationConfig;
  #fruits: LiveFruit[] = [];
  #pending: GameEvent[] = [];
  #score = 0;
  #nextId = 1;
  #lastClockMs: number;
  #startClockMs: number;
  #simulatedMs: number;
  #accumulatorMs = 0;
  #spawnCreditMs = 0;
  #counters: GameDebugCounters = createDebugCounters();
  #spawnApexes: SpawnApexRecord[] = [];
  #apexesCrossedCenter = 0;
  #apexesAtOrBelowCenter = 0;
  #freezeRemainingMs = 0;
  #frenzyRemainingMs = 0;
  #bossFinaleTriggered = false;
  #bossHits = 0;
  #bossDefeated = false;

  constructor(deps: SimulationDeps) {
    const startMs = deps.clock.nowMs();
    if (!Number.isFinite(startMs)) {
      throw new Error('GameClock.nowMs() must be finite when the simulation is created');
    }
    this.#clock = deps.clock;
    this.#random = deps.random;
    this.#slash = {
      minSpeed: deps.config.slash.minSpeed,
      pointerRadius: deps.config.slash.pointerRadius,
    };
    this.#simulation = {
      ...deps.simulation,
      fruit: { ...deps.simulation.fruit },
    };
    assertSimulation(this.#simulation, this.#slash);
    this.#lastClockMs = startMs;
    this.#startClockMs = startMs;
    this.#simulatedMs = startMs;
  }

  update(pointer: PointerState | null): readonly GameEvent[] {
    const nowMs = this.#clock.nowMs();
    if (!Number.isFinite(nowMs) || nowMs < this.#lastClockMs) {
      return [];
    }

    const elapsedMs = nowMs - this.#lastClockMs;
    this.#lastClockMs = nowMs;

    const events: GameEvent[] = this.#pending.splice(0, this.#pending.length);
    const stepMs = this.#simulation.fixedStepMs;
    const budgetMs = stepMs * this.#simulation.maxStepsPerAdvance;
    this.#accumulatorMs += Math.min(elapsedMs, budgetMs);

    let steps = 0;
    while (this.#accumulatorMs >= stepMs && steps < this.#simulation.maxStepsPerAdvance) {
      this.#fixedStep(stepMs);
      this.#accumulatorMs -= stepMs;
      steps += 1;
    }
    events.push(...this.#pending.splice(0, this.#pending.length));

    this.#promote(this.#simulatedMs);
    if (pointer) {
      events.push(...this.#collide(pointer));
    }
    events.push(...this.#miss());
    return events;
  }

  spawnFruit(spec: SpawnFruitSpec): FruitState {
    const id = spec.id ?? `fruit-${this.#nextId}`;
    return this.#addFruit(id, spec);
  }

  triggerBossFinale(): FruitState | null {
    if (this.#bossFinaleTriggered) {
      return null;
    }
    this.#bossFinaleTriggered = true;
    const launch = buildBossPomegranateLaunchSpec(
      this.#simulation.fruit,
      this.#simulation.gravity,
      this.#simulation.fixedStepMs,
    );
    const id = `boss-stage-1-${this.#nextId}`;
    return this.#addFruit(id, launch);
  }

  fruits(): readonly FruitState[] {
    return this.#fruits.map((fruit) => copyFruit(fruit.state));
  }

  score(): number {
    return this.#score;
  }

  debugCounters(): GameDebugCounters {
    return copyDebugCounters(this.#counters);
  }

  spawnApexes(): readonly SpawnApexRecord[] {
    return this.#spawnApexes.map((record) => ({ fruitId: record.fruitId, apexY: record.apexY }));
  }

  spawnApexAggregates(): SpawnApexAggregates {
    return {
      fruitsSpawned: this.#counters.fruitsSpawned,
      apexesCrossedCenter: this.#apexesCrossedCenter,
      apexesAtOrBelowCenter: this.#apexesAtOrBelowCenter,
    };
  }

  specialEffectState(): SpecialEffectState {
    const freezeActive = this.#freezeRemainingMs > 0;
    const frenzyActive = this.#frenzyRemainingMs > 0;
    const bossActive = this.#fruits.some(
      (item) =>
        isBossType(item.state.type) &&
        (item.state.lifecycle === 'spawned' || item.state.lifecycle === 'active'),
    );
    return {
      freezeRemainingMs: this.#freezeRemainingMs,
      frenzyRemainingMs: this.#frenzyRemainingMs,
      freezeActive,
      frenzyActive,
      timeScale: freezeActive ? freezeTimeScale : 1,
      bossActive,
      bossHits: this.#bossHits,
      bossMaxHits: bossMaxStageHits,
      bossDefeated: this.#bossDefeated,
    };
  }

  #fixedStep(stepMs: number): void {
    this.#simulatedMs += stepMs;
    const freezeWasActive = this.#freezeRemainingMs > 0;
    if (this.#freezeRemainingMs > 0) {
      this.#freezeRemainingMs = Math.max(0, this.#freezeRemainingMs - stepMs);
    }
    if (this.#frenzyRemainingMs > 0) {
      this.#frenzyRemainingMs = Math.max(0, this.#frenzyRemainingMs - stepMs);
    }
    const motionStepMs = freezeWasActive ? stepMs * freezeTimeScale : stepMs;

    this.#promote(this.#simulatedMs);
    for (const fruit of this.#fruits) {
      const lifecycle = fruit.state.lifecycle;
      if (
        lifecycle === 'active' ||
        lifecycle === 'sliced' ||
        lifecycle === 'missed' ||
        (lifecycle === 'spawned' && isBossType(fruit.state.type))
      ) {
        integrateFruitMotion(fruit.state, motionStepMs, this.#simulation.gravity);
        this.#noteApex(fruit);
      }
    }
    this.#reap();
    this.#autoSpawn(motionStepMs);
  }

  /** Lowest y so far. Crossing center moves the round count once, even if the row was dropped. */
  #noteApex(fruit: LiveFruit): void {
    const y = fruit.state.position.y;
    if (!(y < fruit.apex.apexY)) {
      return;
    }
    fruit.apex.apexY = y;
    if (fruit.apexAtOrBelowCenter && y < gameplayCenterY) {
      fruit.apexAtOrBelowCenter = false;
      this.#apexesAtOrBelowCenter -= 1;
      this.#apexesCrossedCenter += 1;
    }
  }

  #promote(nowMs: number): void {
    for (const fruit of this.#fruits) {
      if (fruit.state.lifecycle === 'spawned' && nowMs >= fruit.promoteAfterMs) {
        fruit.state.lifecycle = 'active';
        fruit.phaseEnteredAtMs = nowMs;
      }
    }
  }

  /** Queues `fruit-spawned` on the pending list. The caller drains that list once. */
  #autoSpawn(stepMs: number): void {
    if (!this.#simulation.autoSpawn) {
      return;
    }
    this.#spawnCreditMs += stepMs;
    const motion = this.#simulation.fruit;
    const rawMaxWave = this.#simulation.maxSpawnWaveSize;
    const maxWave =
      rawMaxWave !== undefined && Number.isFinite(rawMaxWave) && rawMaxWave > 1
        ? Math.min(4, Math.trunc(rawMaxWave))
        : 1;
    const elapsedRoundMs = Math.max(0, this.#simulatedMs - this.#startClockMs);
    const frenzyFactor = this.#frenzyRemainingMs > 0 ? frenzySpawnIntervalScale : 1;
    const effectiveIntervalMs =
      (maxWave > 1
        ? this.#simulation.spawnIntervalMs *
          wavePacingForElapsedMs(elapsedRoundMs).intervalScale
        : this.#simulation.spawnIntervalMs) * frenzyFactor;
    while (this.#spawnCreditMs >= effectiveIntervalMs) {
      this.#spawnCreditMs -= effectiveIntervalMs;
      if (maxWave === 1) {
        const id = `fruit-${this.#nextId}`;
        this.#addFruit(id, {
          position: {
            x: lerp(motion.spawnXMin, motion.spawnXMax, this.#random.next()),
            y: motion.spawnY,
          },
          velocity: {
            x: lerp(motion.launchVelocityXMin, motion.launchVelocityXMax, this.#random.next()),
            y: -lerp(motion.launchSpeedMin, motion.launchSpeedMax, this.#random.next()),
          },
          angularVelocity: lerp(
            motion.angularVelocityMin,
            motion.angularVelocityMax,
            this.#random.next(),
          ),
        });
        continue;
      }

      const wave = buildWaveMotionGraph(
        motion,
        this.#simulation.gravity,
        this.#simulation.fixedStepMs,
        maxWave,
        this.#random,
        elapsedRoundMs,
      );
      const assignedTypes = this.#simulation.specialTargets
        ? assignWaveSpecialTypes(wave.length, this.#random, elapsedRoundMs, {
            freezeActive: this.#freezeRemainingMs > 0,
            frenzyActive: this.#frenzyRemainingMs > 0,
          })
        : null;
      for (let index = 0; index < wave.length; index += 1) {
        const spec = wave[index];
        if (!spec) {
          continue;
        }
        const assignedType = assignedTypes?.[index];
        const prefix =
          assignedType && assignedType !== 'target' ? `${assignedType}-` : 'fruit-';
        const id = `${prefix}${this.#nextId}`;
        this.#addFruit(id, {
          ...(assignedType ? { type: assignedType } : {}),
          position: spec.position,
          velocity: spec.velocity,
          angularVelocity: spec.angularVelocity,
        });
      }
    }
  }

  #collide(pointer: PointerState): GameEvent[] {
    this.#counters.slashSegmentsConsidered += 1;
    // A gap is a discontinuity even when non-finite data is the rejection we record.
    if (pointer.continuous === false) {
      this.#counters.discontinuities += 1;
    }
    const reason = rejectReason(pointer, this.#slash, this.#simulation.maxSegmentLength);
    if (reason) {
      this.#counters.slashSegmentsRejected[reason] += 1;
      return [];
    }

    const events: GameEvent[] = [];
    let frenzyTriggered = false;
    const pendingBossRebounds: { position: { x: number; y: number }; nextStage: number }[] = [];
    for (const fruit of this.#fruits) {
      const lifecycle = fruit.state.lifecycle;
      if (lifecycle !== 'active' && lifecycle !== 'sliced') {
        continue;
      }
      const swept = sweepFruit(pointer, fruit.state, this.#slash, this.#simulation.tangentTolerance);
      if (!swept) {
        continue;
      }
      if (lifecycle === 'sliced') {
        this.#counters.duplicateHitAttemptsPrevented += 1;
        continue;
      }
      fruit.state.lifecycle = 'sliced';
      fruit.phaseEnteredAtMs = this.#simulatedMs;

      if (isBombType(fruit.state.type)) {
        this.#score = Math.max(0, this.#score - bombSliceScorePenalty);
      } else {
        this.#score += this.#simulation.pointsPerSlice;
        this.#counters.fruitsSliced += 1;
        if (isFreezeType(fruit.state.type)) {
          this.#freezeRemainingMs = freezeRealDurationMs;
        } else if (isFrenzyType(fruit.state.type)) {
          this.#frenzyRemainingMs = frenzyRealDurationMs;
          frenzyTriggered = true;
        } else if (isBossType(fruit.state.type)) {
          this.#bossHits += 1;
          const currentStage = parseBossStageFromId(fruit.state.id);
          if (currentStage < bossMaxStageHits) {
            pendingBossRebounds.push({
              position: copyVec(fruit.state.position),
              nextStage: currentStage + 1,
            });
          } else {
            this.#bossDefeated = true;
            this.#score += bossFinisherBonusPoints;
            frenzyTriggered = true;
          }
        }
      }

      events.push({
        type: 'fruit-sliced',
        payload: {
          fruitId: fruit.state.id,
          timestampMs: pointer.sourceTimestampMs,
          hitPoint: swept.closestPoint,
          slashDirection: slashDirection(pointer),
          slashSpeed: pointer.speed,
        },
      });
    }

    for (const rebound of pendingBossRebounds) {
      const spec = buildBossReboundSpec(
        rebound.position,
        rebound.nextStage,
        this.#simulation.gravity,
      );
      const id = `boss-stage-${rebound.nextStage}-${this.#nextId}`;
      this.#addFruit(id, spec, this.#simulatedMs + bossRehitGraceMs);
      events.push(...this.#pending.splice(0, this.#pending.length));
    }

    if (frenzyTriggered) {
      const burst = buildFrenzyBurstSpecs(
        this.#simulation.fruit,
        this.#simulation.gravity,
        this.#simulation.fixedStepMs,
        this.#random,
      );
      for (const spec of burst) {
        const id = `fruit-${this.#nextId}`;
        this.#addFruit(id, {
          position: spec.position,
          velocity: spec.velocity,
          angularVelocity: spec.angularVelocity,
        });
      }
      this.#promote(this.#simulatedMs);
      events.push(...this.#pending.splice(0, this.#pending.length));
    }

    return events;
  }

  #miss(): GameEvent[] {
    const events: GameEvent[] = [];
    for (const fruit of this.#fruits) {
      if (fruit.state.lifecycle !== 'active') {
        continue;
      }
      if (!Number.isFinite(fruit.state.position.y)) {
        continue;
      }
      if (fruit.state.position.y > this.#simulation.missBelowY) {
        fruit.state.lifecycle = 'missed';
        fruit.phaseEnteredAtMs = this.#simulatedMs;
        // Letting a bomb or bonus Boss Pomegranate fall off-screen never emits `fruit-missed`.
        if (!isBombType(fruit.state.type) && !isBossType(fruit.state.type)) {
          this.#counters.fruitsMissed += 1;
          events.push({ type: 'fruit-missed', fruitId: fruit.state.id });
        }
      }
    }
    return events;
  }

  #reap(): void {
    const keep: LiveFruit[] = [];
    for (const fruit of this.#fruits) {
      const lifecycle = fruit.state.lifecycle;
      const aged =
        (lifecycle === 'sliced' || lifecycle === 'missed') &&
        this.#simulatedMs - fruit.phaseEnteredAtMs >= this.#simulation.despawnAfterMs;
      if (aged) {
        continue;
      }
      keep.push(fruit);
    }
    this.#fruits = keep;
  }

  #addFruit(id: string, spec: SpawnFruitSpec, promoteAfterMs = this.#simulatedMs): FruitState {
    if (id.length === 0) {
      throw new Error('Fruit id must not be empty');
    }
    if (this.#fruits.some((fruit) => fruit.state.id === id)) {
      throw new Error(`Fruit id already exists: ${id}`);
    }

    const state: FruitState = {
      id,
      type: spec.type ?? this.#simulation.fruit.type,
      lifecycle: 'spawned',
      position: copyVec(spec.position),
      velocity: copyVec(spec.velocity),
      rotation: spec.rotation ?? 0,
      angularVelocity: spec.angularVelocity ?? 0,
      colliderRadius: spec.colliderRadius ?? this.#simulation.fruit.colliderRadius,
    };
    if (
      !isFiniteVec(state.position) ||
      !isFiniteVec(state.velocity) ||
      !Number.isFinite(state.rotation) ||
      !Number.isFinite(state.angularVelocity) ||
      !Number.isFinite(state.colliderRadius) ||
      state.colliderRadius < 0
    ) {
      throw new Error('Fruit spawn requires finite motion and a non-negative collider radius');
    }

    const apex: SpawnApexRecord = { fruitId: id, apexY: state.position.y };
    const apexAtOrBelowCenter = !(apex.apexY < gameplayCenterY);
    if (apexAtOrBelowCenter) {
      this.#apexesAtOrBelowCenter += 1;
    } else {
      this.#apexesCrossedCenter += 1;
    }
    this.#nextId += 1;
    this.#counters.fruitsSpawned += 1;
    this.#spawnApexes.push(apex);
    if (this.#spawnApexes.length > spawnApexSampleCap) {
      this.#spawnApexes.shift();
    }
    this.#fruits.push({
      state,
      phaseEnteredAtMs: this.#simulatedMs,
      promoteAfterMs,
      apex,
      apexAtOrBelowCenter,
    });
    this.#pending.push({ type: 'fruit-spawned', fruitId: id });
    return copyFruit(state);
  }
}

/**
 * One reason per segment. Non-finite samples are first so they never look like
 * a slow or oversized slash, and they still do not reach the swept test.
 */
function rejectReason(
  pointer: PointerState,
  slash: SlashConfig,
  maxSegmentLength: number,
): SlashRejectReason | null {
  if (
    !Number.isFinite(pointer.speed) ||
    !Number.isFinite(pointer.sourceTimestampMs) ||
    !Number.isFinite(pointer.processedTimestampMs) ||
    !isFiniteVec(pointer.position) ||
    !isFiniteVec(pointer.previousPosition) ||
    !isFiniteVec(pointer.velocity)
  ) {
    return 'non-finite';
  }
  if (!pointer.continuous) {
    return 'discontinuous';
  }
  if (pointer.trackingState !== 'tracked') {
    return 'tracking-not-tracked';
  }
  if (!pointer.slashActive) {
    return 'slash-inactive';
  }
  if (pointer.speed < slash.minSpeed) {
    return 'below-min-speed';
  }
  const length = Math.hypot(
    pointer.position.x - pointer.previousPosition.x,
    pointer.position.y - pointer.previousPosition.y,
  );
  if (!Number.isFinite(length) || length > maxSegmentLength) {
    return 'segment-too-long';
  }
  return null;
}

function sweepFruit(
  pointer: PointerState,
  fruit: FruitState,
  slash: SlashConfig,
  tangentTolerance: number,
): SegmentCircleResult | null {
  if (!isFiniteVec(fruit.position) || !Number.isFinite(fruit.colliderRadius) || fruit.colliderRadius < 0) {
    return null;
  }
  const swept = sweptSegmentCircle(
    pointer.previousPosition,
    pointer.position,
    fruit.position,
    fruit.colliderRadius + slash.pointerRadius,
    tangentTolerance,
  );
  if (!swept.intersects) {
    return null;
  }
  return swept;
}

function slashDirection(pointer: PointerState): NormalizedGameplayVec2 {
  return (
    unit(pointer.position.x - pointer.previousPosition.x, pointer.position.y - pointer.previousPosition.y) ??
    unit(pointer.velocity.x, pointer.velocity.y) ?? { x: 0, y: 0 }
  );
}

function unit(x: number, y: number): NormalizedGameplayVec2 | null {
  const length = Math.hypot(x, y);
  if (!(length > 0)) {
    return null;
  }
  return { x: x / length, y: y / length };
}

function lerp(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}

function copyFruit(state: FruitState): FruitState {
  return {
    ...state,
    position: copyVec(state.position),
    velocity: copyVec(state.velocity),
  };
}

function assertSimulation(simulation: SimulationConfig, slash: SlashConfig): void {
  assertPositive('fixedStepMs', simulation.fixedStepMs);
  if (!Number.isInteger(simulation.maxStepsPerAdvance) || simulation.maxStepsPerAdvance < 1) {
    throw new Error('maxStepsPerAdvance must be an integer >= 1');
  }
  assertFiniteNumber('gravity', simulation.gravity);
  assertFiniteNumber('missBelowY', simulation.missBelowY);
  if (!Number.isFinite(simulation.despawnAfterMs) || simulation.despawnAfterMs < 0) {
    throw new Error('despawnAfterMs must be a finite number >= 0');
  }
  assertPositive('spawnIntervalMs', simulation.spawnIntervalMs);
  assertFiniteNumber('pointsPerSlice', simulation.pointsPerSlice);
  assertFiniteNumber('tangentTolerance', simulation.tangentTolerance);
  if (!Number.isFinite(simulation.maxSegmentLength) || simulation.maxSegmentLength < 0) {
    throw new Error('maxSegmentLength must be a finite number >= 0');
  }
  if (!Number.isFinite(simulation.fruit.colliderRadius) || simulation.fruit.colliderRadius < 0) {
    throw new Error('fruit.colliderRadius must be a finite number >= 0');
  }
  assertFiniteNumber('slash.minSpeed', slash.minSpeed);
  if (!Number.isFinite(slash.pointerRadius) || slash.pointerRadius < 0) {
    throw new Error('slash.pointerRadius must be a finite number >= 0');
  }
}

function assertFiniteNumber(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be finite`);
  }
}

function assertPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a finite number > 0`);
  }
}
