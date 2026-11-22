import type { GameEvent } from '@camera-slice/contracts';
import { sparkSpeedScale } from './effects';
import { fruitKindIndex } from './fruit-art';

/**
 * Layered Web Audio slice synthesis: blade transient, pitch-swept fruit body
 * thump, band-pass filtered wet juice splash, and ascending combo chime.
 * At most `maxVoices` slices play at once. A failure here is presentation-only
 * and must not change gameplay.
 */
const maxVoices = 4;
const comboWindowSeconds = 0.45;
const comboChimeFrequencies: readonly number[] = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
  1046.5, // C6
];

export interface SliceSoundProfile {
  kind: number;
  durationSeconds: number;
  bodyStartHz: number;
  bodyEndHz: number;
  splashCutoffStartHz: number;
  splashCutoffEndHz: number;
  peakGain: number;
  chimeHz: number;
  comboStep: number;
}

export interface SliceAudio {
  /** Call from a click or key so the browser allows sound. */
  unlock(): void;
  /** Plays for `fruit-sliced` only. Other events are silent. */
  playEvents(events: readonly GameEvent[]): void;
  dispose(): void;
}

/**
 * Pure acoustic parameters for a single fruit slice so unit tests can verify
 * fruit-kind timbre, speed intensity scaling, and combo chime progression.
 */
export function sliceSoundProfile(
  fruitId: string,
  slashSpeed: number,
  comboStep = 0,
): SliceSoundProfile {
  const kind = fruitKindIndex(fruitId);
  const scale = sparkSpeedScale(slashSpeed);
  const brightBoost = 0.85 + 0.22 * scale;
  const clampedCombo = Math.max(
    0,
    Math.min(
      comboChimeFrequencies.length - 1,
      Number.isFinite(comboStep) ? Math.trunc(comboStep) : 0,
    ),
  );
  const chimeHz = comboChimeFrequencies[clampedCombo] ?? 523.25;
  const peakGain = Math.min(0.085, Math.max(0.042, 0.052 * (0.75 + 0.25 * scale)));

  if (kind === 1) {
    // Citrus: bright wet splash.
    return {
      kind,
      durationSeconds: 0.145,
      bodyStartHz: 265 * brightBoost,
      bodyEndHz: 94,
      splashCutoffStartHz: 1850 * brightBoost,
      splashCutoffEndHz: 480,
      peakGain,
      chimeHz,
      comboStep: clampedCombo,
    };
  }
  if (kind === 2) {
    // Watermelon: deep, lush juicy squish.
    return {
      kind,
      durationSeconds: 0.165,
      bodyStartHz: 210 * brightBoost,
      bodyEndHz: 72,
      splashCutoffStartHz: 1450 * brightBoost,
      splashCutoffEndHz: 380,
      peakGain,
      chimeHz,
      comboStep: clampedCombo,
    };
  }
  // Apple: crisp, snappy bite.
  return {
    kind: 0,
    durationSeconds: 0.13,
    bodyStartHz: 320 * brightBoost,
    bodyEndHz: 115,
    splashCutoffStartHz: 2200 * brightBoost,
    splashCutoffEndHz: 620,
    peakGain,
    chimeHz,
    comboStep: clampedCombo,
  };
}

export function createSliceAudio(createContext?: () => AudioContext | null): SliceAudio {
  let context: AudioContext | null = null;
  let splashBuffer: AudioBuffer | null = null;
  let disabled = false;
  let voices = 0;
  let lastSliceTime = Number.NEGATIVE_INFINITY;
  let comboStep = 0;

  function contextOrNull(): AudioContext | null {
    if (disabled) {
      return null;
    }
    if (context) {
      return context;
    }
    if (createContext) {
      try {
        context = createContext();
        if (!context) {
          disabled = true;
        }
        return context;
      } catch {
        disabled = true;
        return null;
      }
    }
    if (typeof AudioContext !== 'function') {
      disabled = true;
      return null;
    }
    try {
      context = new AudioContext();
      return context;
    } catch {
      disabled = true;
      return null;
    }
  }

  function noiseBufferOrNull(ctx: AudioContext): AudioBuffer | null {
    if (splashBuffer) {
      return splashBuffer;
    }
    if (typeof ctx.createBuffer !== 'function') {
      return null;
    }
    try {
      const sampleRate = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
      const length = Math.max(256, Math.floor(sampleRate * 0.2));
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const channel = buffer.getChannelData(0);
      let seed = 0x6d2b79f5;
      let prev = 0;
      for (let i = 0; i < channel.length; i += 1) {
        seed = (Math.imul(seed ^ (seed >>> 15), seed | 1) + 0x9e3779b9) | 0;
        const white = ((seed >>> 0) / 0xffffffff) * 2 - 1;
        prev = prev * 0.62 + white * 0.38;
        channel[i] = prev;
      }
      splashBuffer = buffer;
      return splashBuffer;
    } catch {
      return null;
    }
  }

  return {
    unlock(): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state !== 'suspended') {
        return;
      }
      void ctx.resume().catch(() => {
        disabled = true;
      });
    },
    playEvents(events: readonly GameEvent[]): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended') {
        return;
      }
      let played = 0;
      for (const event of events) {
        if (played >= maxVoices || voices >= maxVoices) {
          break;
        }
        if (event.type !== 'fruit-sliced') {
          continue;
        }
        const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
        if (now - lastSliceTime <= comboWindowSeconds) {
          comboStep = Math.min(comboChimeFrequencies.length - 1, comboStep + 1);
        } else {
          comboStep = 0;
        }
        lastSliceTime = now;
        const profile = sliceSoundProfile(
          event.payload.fruitId,
          event.payload.slashSpeed,
          comboStep,
        );
        voices += 1;
        if (
          !startJuicySlice(ctx, profile, noiseBufferOrNull(ctx), () => {
            voices = Math.max(0, voices - 1);
          })
        ) {
          voices = Math.max(0, voices - 1);
          disabled = true;
          return;
        }
        played += 1;
      }
    },
    dispose(): void {
      const ctx = context;
      context = null;
      splashBuffer = null;
      if (!ctx) {
        return;
      }
      void ctx.close().catch(() => undefined);
    },
  };
}

function startJuicySlice(
  ctx: AudioContext,
  profile: SliceSoundProfile,
  noiseBuffer: AudioBuffer | null,
  onEnded: () => void,
): boolean {
  try {
    const now = ctx.currentTime;
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(profile.bodyStartHz, now);
    if (typeof bodyOsc.frequency.exponentialRampToValueAtTime === 'function') {
      bodyOsc.frequency.exponentialRampToValueAtTime(
        profile.bodyEndHz,
        now + profile.durationSeconds,
      );
    }
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.exponentialRampToValueAtTime(profile.peakGain, now + 0.01);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.durationSeconds);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);

    // Optional wet splash noise burst + combo chime overtone when supported by the AudioContext.
    let chimeOsc: OscillatorNode | null = null;
    let chimeGain: GainNode | null = null;
    if (profile.comboStep > 0) {
      try {
        chimeOsc = ctx.createOscillator();
        chimeGain = ctx.createGain();
        chimeOsc.type = 'sine';
        chimeOsc.frequency.setValueAtTime(profile.chimeHz, now);
        chimeGain.gain.setValueAtTime(0.0001, now);
        chimeGain.gain.exponentialRampToValueAtTime(profile.peakGain * 0.42, now + 0.014);
        chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.durationSeconds);
        chimeOsc.connect(chimeGain);
        chimeGain.connect(ctx.destination);
        chimeOsc.start(now);
        chimeOsc.stop(now + profile.durationSeconds);
      } catch {
        chimeOsc = null;
        chimeGain = null;
      }
    }

    let splashSource: AudioBufferSourceNode | null = null;
    let splashFilter: BiquadFilterNode | null = null;
    let splashGain: GainNode | null = null;
    if (
      noiseBuffer &&
      typeof ctx.createBufferSource === 'function' &&
      typeof ctx.createBiquadFilter === 'function'
    ) {
      try {
        splashSource = ctx.createBufferSource();
        splashFilter = ctx.createBiquadFilter();
        splashGain = ctx.createGain();
        splashSource.buffer = noiseBuffer;
        splashFilter.type = 'bandpass';
        splashFilter.Q.setValueAtTime(2.1, now);
        splashFilter.frequency.setValueAtTime(profile.splashCutoffStartHz, now);
        splashFilter.frequency.exponentialRampToValueAtTime(
          profile.splashCutoffEndHz,
          now + profile.durationSeconds,
        );
        splashGain.gain.setValueAtTime(0.0001, now);
        splashGain.gain.exponentialRampToValueAtTime(profile.peakGain * 0.85, now + 0.008);
        splashGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.durationSeconds);
        splashSource.connect(splashFilter);
        splashFilter.connect(splashGain);
        splashGain.connect(ctx.destination);
        splashSource.start(now);
        splashSource.stop(now + profile.durationSeconds);
      } catch {
        splashSource = null;
        splashFilter = null;
        splashGain = null;
      }
    }

    bodyOsc.onended = () => {
      bodyOsc.disconnect();
      bodyGain.disconnect();
      chimeOsc?.disconnect();
      chimeGain?.disconnect();
      splashSource?.disconnect();
      splashFilter?.disconnect();
      splashGain?.disconnect();
      onEnded();
    };
    bodyOsc.start(now);
    bodyOsc.stop(now + profile.durationSeconds);
    return true;
  } catch {
    return false;
  }
}
