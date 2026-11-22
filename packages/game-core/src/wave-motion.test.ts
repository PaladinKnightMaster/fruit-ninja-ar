import { describe, expect, it } from 'vitest';
import { defaultSimulationConfig } from './config';
import { integrateFruitMotion } from './kinematics';
import { SeededRandomSource } from './random';
import {
  buildWaveMotionGraph,
  solveLaunchVelocityForApex,
  wavePacingForElapsedMs,
} from './wave-motion';
import type { WavePatternKind } from './wave-motion';

describe('wave motion graph', () => {
  it('solves launch velocity so discrete Euler integration peaks at targetApex', () => {
    const spawn = { x: 0.24, y: 1.1 };
    const targetApex = { x: 0.62, y: 0.19 };
    const velocity = solveLaunchVelocityForApex(
      spawn,
      targetApex,
      defaultSimulationConfig.gravity,
      defaultSimulationConfig.fixedStepMs,
    );

    const state = {
      id: 'probe',
      type: 'target',
      lifecycle: 'active' as const,
      position: { ...spawn },
      velocity: { ...velocity },
      rotation: 0,
      angularVelocity: 0,
      colliderRadius: 0.08,
    };

    let minY = state.position.y;
    let xAtApex = state.position.x;
    for (let step = 0; step < 200; step += 1) {
      integrateFruitMotion(
        state,
        defaultSimulationConfig.fixedStepMs,
        defaultSimulationConfig.gravity,
      );
      if (state.position.y < minY) {
        minY = state.position.y;
        xAtApex = state.position.x;
      }
    }

    expect(minY).toBeCloseTo(targetApex.y, 2);
    expect(xAtApex).toBeCloseTo(targetApex.x, 1);
  });

  it('gives multi-fruit waves staggered starter Y, distinct max heights, and varied wave patterns', () => {
    const random = new SeededRandomSource(19);
    const patternsSeen = new Set<WavePatternKind>();
    let multiWavesChecked = 0;

    for (let index = 0; index < 30; index += 1) {
      const wave = buildWaveMotionGraph(
        defaultSimulationConfig.fruit,
        defaultSimulationConfig.gravity,
        defaultSimulationConfig.fixedStepMs,
        3,
        random,
      );
      if (wave.length < 2) {
        continue;
      }
      multiWavesChecked += 1;
      const first = wave[0];
      if (first) {
        patternsSeen.add(first.pattern);
      }

      // Starter Y positions are staggered so fruits do not enter on a flat horizontal line.
      const starterYs = wave.map((spec) => spec.position.y);
      for (let slot = 1; slot < starterYs.length; slot += 1) {
        const currentY = starterYs[slot] ?? 0;
        const previousY = starterYs[slot - 1] ?? 0;
        expect(currentY).toBeGreaterThan(previousY + 0.035);
      }

      // Target max heights (apex Y) are stratified into distinct tiers.
      const apexYs = wave.map((spec) => spec.targetApex.y);
      for (let a = 0; a < apexYs.length; a += 1) {
        const apexA = apexYs[a] ?? 0.5;
        expect(apexA).toBeLessThan(0.48);
        expect(apexA).toBeGreaterThan(0.14);
        for (let b = a + 1; b < apexYs.length; b += 1) {
          const apexB = apexYs[b] ?? 0.5;
          expect(Math.abs(apexA - apexB)).toBeGreaterThan(0.06);
        }
      }
    }

    expect(multiWavesChecked).toBeGreaterThan(10);
    expect(patternsSeen.size).toBe(3);
  });

  it('escalates wave cadence and multi-fruit probability across opening, mid, and blitz phases', () => {
    const opening = wavePacingForElapsedMs(0);
    const mid = wavePacingForElapsedMs(20_000);
    const blitz = wavePacingForElapsedMs(45_000);

    expect(opening.phase).toBe('opening');
    expect(mid.phase).toBe('mid');
    expect(blitz.phase).toBe('blitz');

    expect(mid.intervalScale).toBeLessThan(opening.intervalScale);
    expect(blitz.intervalScale).toBeLessThan(mid.intervalScale);

    expect(mid.singleThreshold).toBeLessThan(opening.singleThreshold);
    expect(blitz.singleThreshold).toBeLessThan(mid.singleThreshold);
  });
});
