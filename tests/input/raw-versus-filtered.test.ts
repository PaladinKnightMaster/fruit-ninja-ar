import type { PointerState, VisionObservation } from '../../packages/contracts/src/index';
import {
  DeterministicClock,
  SeededRandomSource,
  createGameSimulation,
  defaultGameConfig,
  defaultSimulationConfig,
} from '../../packages/game-core/src/index';
import {
  createVisionPointerProcessor,
  defaultExponentialFilterConfig,
} from '../../packages/input-core/src/index';
import type { ExponentialFilterConfig } from '../../packages/input-core/src/index';
import { describe, expect, it } from 'vitest';

const tracking = {
  minConfidence: 0.5,
  enterConfidence: 0.85,
  remainConfidence: 0.7,
  temporaryLossMs: 150,
  maxContinuousGapMs: 100,
  mirrorX: false,
  // This path does run the image -> gameplay transform, so the inset is
  // load-bearing here: identity keeps the hand-authored image samples landing
  // on the coordinates and RMS figures this file asserts. A real inset would
  // rescale them.
  activeRange: { top: 0, right: 0, bottom: 0, left: 0 },
};

/** Alternating image-x error, in normalized image units, around a stationary fingertip. */
const stationaryJitter = 0.02;
const stationarySamples = 32;

describe('raw versus filtered pointer', () => {
  it('lowers stationary jitter and still slices a fast slash', () => {
    const stationary = Array.from({ length: stationarySamples }, (_, index) => ({
      t: index * 16,
      x: 0.5 + (index % 2 === 0 ? stationaryJitter : -stationaryJitter),
      y: 0.5,
    }));
    const rawStationary = collect({ alpha: 1 }, stationary);
    const filteredStationary = collect(undefined, stationary);
    const rawRms = rmsFromCenter(rawStationary, 0.5, 0.5);
    const filteredRms = rmsFromCenter(filteredStationary, 0.5, 0.5);

    expect(defaultExponentialFilterConfig.alpha).toBe(0.8);
    expect(rawRms).toBeCloseTo(0.02, 12);
    expect(filteredRms).toBeCloseTo(0.0135592834, 8);
    expect(filteredRms).toBeLessThan(rawRms);

    const slash = [
      { t: 0, x: 0.1, y: 0.5 },
      { t: 16, x: 0.35, y: 0.5 },
      { t: 32, x: 0.6, y: 0.5 },
      { t: 48, x: 0.85, y: 0.5 },
    ];
    const rawSlash = collect({ alpha: 1 }, slash);
    const filteredSlash = collect(undefined, slash);
    const rawCrossing = rawSlash[2];
    const filteredCrossing = filteredSlash[2];
    if (!rawCrossing || !filteredCrossing) {
      throw new Error('expected the crossing sample');
    }

    expect(filteredCrossing.position.x).toBeLessThan(rawCrossing.position.x);
    expect(filteredCrossing.position.x).toBeCloseTo(0.54, 10);
    expect(filteredCrossing.slashActive).toBe(true);
    expect(slicedFruitIds(rawSlash)).toEqual(['apple']);
    expect(slicedFruitIds(filteredSlash)).toEqual(['apple']);
  });
});

function collect(
  filter: ExponentialFilterConfig | undefined,
  samples: readonly { t: number; x: number; y: number }[],
): PointerState[] {
  const processor = createVisionPointerProcessor({
    tracking,
    minSpeed: defaultGameConfig.slash.minSpeed,
    ...(filter ? { filter } : {}),
  });
  const states: PointerState[] = [];
  for (const sample of samples) {
    const observation: VisionObservation = {
      sourceTimestampMs: sample.t,
      handPresent: true,
      confidence: 1,
      indexTip: { x: sample.x, y: sample.y },
    };
    const state = processor.push(observation, sample.t);
    if (!state) {
      throw new Error('expected a gameplay pointer');
    }
    states.push(state);
  }
  return states;
}

function rmsFromCenter(states: readonly PointerState[], centerX: number, centerY: number): number {
  let sum = 0;
  for (const state of states) {
    const dx = state.position.x - centerX;
    const dy = state.position.y - centerY;
    sum += dx * dx + dy * dy;
  }
  return Math.sqrt(sum / states.length);
}

function slicedFruitIds(states: readonly PointerState[]): string[] {
  const simulation = createGameSimulation({
    clock: new DeterministicClock(0),
    random: new SeededRandomSource(1),
    config: {
      ...defaultGameConfig,
      tracking: { ...defaultGameConfig.tracking, mirrorX: false },
    },
    simulation: {
      ...defaultSimulationConfig,
      gravity: 0,
      autoSpawn: false,
    },
  });
  simulation.spawnFruit({
    id: 'apple',
    position: { x: 0.5, y: 0.5 },
    velocity: { x: 0, y: 0 },
  });
  const ids: string[] = [];
  for (const state of states) {
    for (const event of simulation.update(state)) {
      if (event.type === 'fruit-sliced') {
        ids.push(event.payload.fruitId);
      }
    }
  }
  return ids;
}
