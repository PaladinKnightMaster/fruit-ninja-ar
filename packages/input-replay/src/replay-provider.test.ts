import { describe, expect, it } from 'vitest';
import { loadReplayFixture } from './fixture';
import type { ReplayFixture } from './fixture';
import { packageId, createReplayPointerProvider } from './index';

const slashFixture: ReplayFixture = {
  version: 1,
  coordinateSpace: 'normalized-game',
  samples: [
    { t: 0, x: 0.1, y: 0.5, confidence: 0.98, continuous: false },
    { t: 20, x: 0.9, y: 0.5, confidence: 0.99 },
    { t: 40, x: 1, y: 0.5 },
  ],
};

describe('@camera-slice/input-replay', () => {
  it('names the package', () => {
    expect(packageId).toBe('@camera-slice/input-replay');
  });

  it('loads a versioned normalized-game fixture', () => {
    const fixture = loadReplayFixture(JSON.parse(JSON.stringify(slashFixture)));

    expect(fixture.coordinateSpace).toBe('normalized-game');
    expect(fixture.samples).toHaveLength(3);
    expect(fixture.samples[1]).toEqual({ t: 20, x: 0.9, y: 0.5, confidence: 0.99 });
  });

  it.each([
    [{ version: 2, coordinateSpace: 'normalized-game', samples: [] }, /version/],
    [{ version: 1, coordinateSpace: 'pixels', samples: [] }, /coordinateSpace/],
    [{ version: 1, coordinateSpace: 'normalized-game', samples: [{ t: 1, x: 0, y: Number.NaN }] }, /y/],
    [
      {
        version: 1,
        coordinateSpace: 'normalized-game',
        samples: [
          { t: 2, x: 0, y: 0 },
          { t: 1, x: 1, y: 0 },
        ],
      },
      /backward/,
    ],
    [
      {
        version: 1,
        coordinateSpace: 'normalized-game',
        samples: [{ t: 0, x: 0, y: 0, confidence: 1.2 }],
      },
      /confidence/,
    ],
  ] as const)('rejects an invalid fixture', (payload, message) => {
    expect(() => loadReplayFixture(payload)).toThrow(message);
  });

  it('steps timestamped samples into pointer state', async () => {
    const replay = createReplayPointerProvider({
      maxContinuousGapMs: 100,
      minSpeed: 0.001,
    });
    const states: string[] = [];
    replay.onStateChange?.((state) => {
      states.push(state);
    });

    expect(replay.step()).toBeNull();
    replay.load(slashFixture);
    await replay.start();

    const first = replay.step();
    const second = replay.step();
    expect(first).toMatchObject({
      sourceTimestampMs: 0,
      position: { x: 0.1, y: 0.5 },
      continuous: false,
      slashActive: false,
      trackingState: 'tracked',
      confidence: 0.98,
    });
    expect(second).toMatchObject({
      sourceTimestampMs: 20,
      previousPosition: { x: 0.1, y: 0.5 },
      position: { x: 0.9, y: 0.5 },
      velocity: { x: 0.04, y: 0 },
      speed: 0.04,
      continuous: true,
      slashActive: true,
      confidence: 0.99,
    });
    expect(replay.getLatest()).toEqual(second);
    expect(states).toEqual(['tracked']);

    expect(replay.step()?.sourceTimestampMs).toBe(40);
    expect(replay.step()).toBeNull();
  });

  it('does not let a fixture force continuity across a gap or a tracking loss', async () => {
    const replay = createReplayPointerProvider({ maxContinuousGapMs: 100, minSpeed: 0.001 });
    replay.load([
      { t: 0, x: 0, y: 0.5, continuous: true },
      { t: 500, x: 1, y: 0.5, continuous: true },
      { t: 516, x: 1, y: 0.5, trackingState: 'lost' },
      { t: 532, x: 0.2, y: 0.5, confidence: 0.1 },
    ]);
    await replay.start();

    expect(replay.step()).toMatchObject({ continuous: false, slashActive: false });
    expect(replay.step()).toMatchObject({
      continuous: false,
      slashActive: false,
      velocity: { x: 0, y: 0 },
    });
    expect(replay.step()).toMatchObject({ trackingState: 'lost', slashActive: false, continuous: false });
    expect(replay.step()).toMatchObject({ trackingState: 'lost', slashActive: false, continuous: false });
  });

  it('clears slash eligibility on stop and repeats the same samples after start', async () => {
    const replay = createReplayPointerProvider({ fixture: slashFixture, minSpeed: 0.001 });
    await replay.start();
    replay.step();
    const slash = replay.step();
    expect(slash?.slashActive).toBe(true);

    await replay.stop();
    expect(replay.getLatest()).toMatchObject({
      trackingState: 'lost',
      slashActive: false,
      continuous: false,
    });
    expect(replay.step()).toBeNull();

    await replay.start();
    const again = replay.step();
    expect(again).toEqual({
      sourceTimestampMs: 0,
      processedTimestampMs: 0,
      position: { x: 0.1, y: 0.5 },
      previousPosition: { x: 0.1, y: 0.5 },
      velocity: { x: 0, y: 0 },
      speed: 0,
      confidence: 0.98,
      trackingState: 'tracked',
      // Replay has no vision source, so the hand diagnostics are unmeasured.
      tipVisibility: null,
      handScaleM: null,
      continuous: false,
      slashActive: false,
    });
  });

  it('advances by fixture time and scales that time with playbackRate', async () => {
    let now = 0;
    const replay = createReplayPointerProvider({
      fixture: slashFixture,
      nowMs: () => now,
      playbackRate: 2,
      minSpeed: 0.001,
    });
    await replay.start();

    expect(replay.poll()?.sourceTimestampMs).toBe(0);
    now = 10;
    expect(replay.poll()?.sourceTimestampMs).toBe(20);
    expect(replay.step()?.sourceTimestampMs).toBe(40);
    expect(replay.poll()?.sourceTimestampMs).toBe(40);

    replay.setPlaybackRate(1);
    expect(() => replay.setPlaybackRate(0)).toThrow(/playbackRate/);
  });

  it('loads a bare sample array', async () => {
    const replay = createReplayPointerProvider();
    replay.load([{ t: 5, x: 0.25, y: 0.75 }]);
    await replay.start();

    expect(replay.step()).toMatchObject({
      sourceTimestampMs: 5,
      position: { x: 0.25, y: 0.75 },
      confidence: 1,
      trackingState: 'tracked',
    });
  });
});
