import { describe, expect, it } from 'vitest';
import type { GameEvent, PointerState } from '@camera-slice/contracts';
import {
  comboFanfareProfile,
  countdownTickProfile,
  createSliceAudio,
  missSoundProfile,
  roundEndSoundProfile,
  roundStartSoundProfile,
  sliceSoundProfile,
  tossSoundProfile,
  whooshSoundProfile,
} from './slice-audio';

function slicedEvent(fruitId: string, slashSpeed = 0.002): GameEvent {
  return {
    type: 'fruit-sliced',
    payload: {
      fruitId,
      timestampMs: 100,
      hitPoint: { x: 0.5, y: 0.5 },
      slashDirection: { x: 1, y: 0 },
      slashSpeed,
    },
  };
}

describe('sliceSoundProfile', () => {
  it('produces distinct acoustic profiles across all five fruit species', () => {
    // 'd' (100 % 5 = 0: apple), 'e' (101 % 5 = 1: citrus), 'f' (102 % 5 = 2: melon),
    // 'g' (103 % 5 = 3: mango), 'h' (104 % 5 = 4: plum)
    const apple = sliceSoundProfile('d', 0.00173, 0);
    const citrus = sliceSoundProfile('e', 0.00173, 0);
    const melon = sliceSoundProfile('f', 0.00173, 0);
    const mango = sliceSoundProfile('g', 0.00173, 0);
    const plum = sliceSoundProfile('h', 0.00173, 0);

    expect(apple.kind).toBe(0);
    expect(citrus.kind).toBe(1);
    expect(melon.kind).toBe(2);
    expect(mango.kind).toBe(3);
    expect(plum.kind).toBe(4);

    // Apple is the crispest/highest body pitch; melon is the deepest/longest squish.
    expect(apple.bodyStartHz).toBeGreaterThan(plum.bodyStartHz);
    expect(plum.bodyStartHz).toBeGreaterThan(citrus.bodyStartHz);
    expect(citrus.bodyStartHz).toBeGreaterThan(mango.bodyStartHz);
    expect(mango.bodyStartHz).toBeGreaterThan(melon.bodyStartHz);
    expect(melon.durationSeconds).toBeGreaterThan(apple.durationSeconds);
  });

  it('increases brightness and peak gain for faster slashes and steps up combo chimes', () => {
    const soft = sliceSoundProfile('d', 0.001, 0);
    const hard = sliceSoundProfile('d', 0.005, 0);
    expect(hard.splashCutoffStartHz).toBeGreaterThan(soft.splashCutoffStartHz);
    expect(hard.peakGain).toBeGreaterThan(soft.peakGain);

    const step0 = sliceSoundProfile('d', 0.002, 0);
    const step1 = sliceSoundProfile('d', 0.002, 1);
    const step3 = sliceSoundProfile('d', 0.002, 3);
    expect(step1.chimeHz).toBeGreaterThan(step0.chimeHz);
    expect(step3.chimeHz).toBeGreaterThan(step1.chimeHz);

    const bossStage1 = sliceSoundProfile('boss-stage-1-1', 0.003, 0);
    const bossStage5 = sliceSoundProfile('boss-stage-5-5', 0.003, 0);
    expect(bossStage1.kind).toBe(8);
    expect(bossStage5.chimeHz).toBeGreaterThan(bossStage1.chimeHz);
    expect(bossStage5.durationSeconds).toBeGreaterThan(bossStage1.durationSeconds);
  });
});

describe('createSliceAudio', () => {
  it('layers body, splash filter, and combo chime oscillators within maxVoices', () => {
    const startedFrequencies: number[] = [];
    const endedCallbacks: (() => void)[] = [];
    let currentTime = 1.0;

    const fakeCtx = {
      state: 'running',
      sampleRate: 44100,
      get currentTime() {
        return currentTime;
      },
      destination: {},
      createBuffer: (_channels: number, length: number) => ({
        getChannelData: () => new Float32Array(length),
      }),
      createBufferSource: () => ({
        buffer: null,
        connect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
        disconnect: () => undefined,
      }),
      createBiquadFilter: () => ({
        type: 'bandpass',
        Q: { setValueAtTime: () => undefined },
        frequency: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
      }),
      createOscillator: () => {
        const osc = {
          type: 'triangle',
          frequency: {
            setValueAtTime: (freq: number) => {
              startedFrequencies.push(freq);
            },
            exponentialRampToValueAtTime: () => undefined,
          },
          onended: null as (() => void) | null,
          connect: () => undefined,
          start: () => undefined,
          stop: () => {
            if (osc.onended) {
              endedCallbacks.push(osc.onended);
            }
          },
          disconnect: () => undefined,
        };
        return osc;
      },
      resume: () => Promise.resolve(),
      close: () => Promise.resolve(),
    } as unknown as AudioContext;

    const audio = createSliceAudio(() => fakeCtx);
    audio.playEvents([
      { type: 'fruit-missed', fruitId: 'm-1' },
      slicedEvent('c', 0.002),
      slicedEvent('a', 0.003),
    ]);

    // First slice starts 1 oscillator (body); second slice within combo window starts 2 (body + combo chime).
    expect(startedFrequencies).toHaveLength(3);
    expect(endedCallbacks).toHaveLength(2);

    // Release voices and advance past combo window.
    for (const cb of endedCallbacks) {
      cb();
    }
    currentTime = 5.0;
    audio.playEvents([slicedEvent('b', 0.002)]);
    expect(startedFrequencies).toHaveLength(4);
    audio.dispose();
  });

  it('triggers blade air-whoosh on rising slashActive edge, upward toss pop, and descending miss thud with cooldowns', () => {
    const startedFrequencies: number[] = [];
    const endedCallbacks: (() => void)[] = [];
    const currentTime = 1.0;

    const fakeCtx = {
      state: 'running',
      sampleRate: 44100,
      get currentTime() {
        return currentTime;
      },
      destination: {},
      createBuffer: (_channels: number, length: number) => ({
        getChannelData: () => new Float32Array(length),
      }),
      createBufferSource: () => ({
        buffer: null,
        connect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
        disconnect: () => undefined,
      }),
      createBiquadFilter: () => ({
        type: 'bandpass',
        Q: { setValueAtTime: () => undefined },
        frequency: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
      }),
      createOscillator: () => {
        const osc = {
          type: 'sine',
          frequency: {
            setValueAtTime: (freq: number) => {
              startedFrequencies.push(freq);
            },
            exponentialRampToValueAtTime: () => undefined,
          },
          onended: null as (() => void) | null,
          connect: () => undefined,
          start: () => undefined,
          stop: () => {
            if (osc.onended) {
              endedCallbacks.push(osc.onended);
            }
          },
          disconnect: () => undefined,
        };
        return osc;
      },
      resume: () => Promise.resolve(),
      close: () => Promise.resolve(),
    } as unknown as AudioContext;

    const audio = createSliceAudio(() => fakeCtx);
    const activePointer: PointerState = {
      sourceTimestampMs: 100,
      processedTimestampMs: 100,
      position: { x: 0.5, y: 0.5 },
      previousPosition: { x: 0.3, y: 0.5 },
      velocity: { x: 0.003, y: 0 },
      speed: 0.003,
      confidence: 0.95,
      trackingState: 'tracked',
      tipVisibility: null,
      handScaleM: null,
      continuous: true,
      slashActive: true,
    };

    // Rising edge triggers 1 whoosh; holding slashActive on the next frame does not retrigger.
    audio.playWhoosh(activePointer);
    audio.playWhoosh(activePointer);
    expect(startedFrequencies).toHaveLength(1);

    // Toss and miss cues respect their cooldowns.
    audio.playToss(3);
    audio.playToss(2);
    expect(startedFrequencies).toHaveLength(2);

    audio.playMiss();
    audio.playMiss();
    expect(startedFrequencies).toHaveLength(3);

    // Acoustic profiles scale as expected across speeds and Dojo blade styles.
    expect(whooshSoundProfile(0.004).filterPeakHz).toBeGreaterThan(
      whooshSoundProfile(0.001).filterPeakHz,
    );
    expect(whooshSoundProfile(0.003, 'frost').filterPeakHz).toBeGreaterThan(
      whooshSoundProfile(0.003, 'steel').filterPeakHz,
    );
    expect(whooshSoundProfile(0.003, 'dragon').toneStartHz).toBeLessThan(
      whooshSoundProfile(0.003, 'bamboo').toneStartHz,
    );
    expect(tossSoundProfile(3).endHz).toBeGreaterThan(tossSoundProfile(1).startHz);
    expect(missSoundProfile().startHz).toBeGreaterThan(missSoundProfile().endHz);

    // Round start, combo fanfare, countdown tick, and round end profiles scale and trigger cleanly.
    expect(roundStartSoundProfile().secondNoteHz).toBeGreaterThan(
      roundStartSoundProfile().firstNoteHz,
    );
    expect(comboFanfareProfile(4).rootHz).toBeGreaterThan(comboFanfareProfile(2).rootHz);
    expect(countdownTickProfile(1).pitchHz).toBeGreaterThan(countdownTickProfile(10).pitchHz);
    expect(roundEndSoundProfile('time-up', true).notesHz).toHaveLength(4);
    expect(roundEndSoundProfile('strikes', false).notesHz[0]).toBeGreaterThan(
      roundEndSoundProfile('strikes', false).notesHz[2]!,
    );

    audio.playRoundStart();
    audio.playComboFanfare(3);
    audio.playCountdownTick(5);
    audio.playRoundEnd('time-up', true);
    expect(startedFrequencies.length).toBeGreaterThanOrEqual(6);

    // Muting silences all subsequent audio cues until unmuted.
    const countBeforeMute = startedFrequencies.length;
    audio.setMuted(true);
    expect(audio.muted()).toBe(true);
    audio.playRoundStart();
    audio.playEvents([slicedEvent('d', 0.003)]);
    expect(startedFrequencies).toHaveLength(countBeforeMute);

    audio.setMuted(false);
    expect(audio.muted()).toBe(false);
    audio.dispose();
  });
});
