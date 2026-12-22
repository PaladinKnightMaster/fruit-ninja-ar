import type { GameEvent, PointerState } from '@camera-slice/contracts';
import { sparkSpeedScale } from './effects';
import { fruitKindIndex } from './fruit-art';
import { bladeStyles } from './scene-config';
import type { BladeStyleId } from './scene-config';

/**
 * Layered Web Audio synthesis for fruit slices, blade air-whooshes, wave
 * launches, and missed-fruit thuds. At most `maxVoices` play at once.
 * A failure here is presentation-only and must not change gameplay.
 */
const maxVoices = 6;
const comboWindowSeconds = 0.45;
const whooshCooldownSeconds = 0.18;
const tossCooldownSeconds = 0.18;
const missCooldownSeconds = 0.35;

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

export interface WhooshSoundProfile {
  durationSeconds: number;
  toneStartHz: number;
  toneEndHz: number;
  filterStartHz: number;
  filterPeakHz: number;
  filterEndHz: number;
  peakGain: number;
}

export interface TossSoundProfile {
  durationSeconds: number;
  startHz: number;
  endHz: number;
  peakGain: number;
}

export interface MissSoundProfile {
  durationSeconds: number;
  startHz: number;
  endHz: number;
  peakGain: number;
}

export interface RoundStartSoundProfile {
  durationSeconds: number;
  firstNoteHz: number;
  secondNoteHz: number;
  peakGain: number;
}

export interface ComboFanfareProfile {
  comboSize: number;
  durationSeconds: number;
  rootHz: number;
  thirdHz: number;
  fifthHz: number;
  peakGain: number;
}

export interface CountdownTickProfile {
  secondsLeft: number;
  durationSeconds: number;
  pitchHz: number;
  peakGain: number;
}

export interface RoundEndSoundProfile {
  reason: 'manual' | 'strikes' | 'time-up';
  isNewBest: boolean;
  durationSeconds: number;
  notesHz: readonly number[];
  peakGain: number;
}

export interface SliceAudio {
  /** Call from a click or key so the browser allows sound. */
  unlock(): void;
  /** Mute or unmute all synthesized gameplay audio cues. */
  setMuted(muted: boolean): void;
  /** True when synthesized gameplay audio is muted. */
  muted(): boolean;
  /** Plays for `fruit-sliced` events. */
  playEvents(events: readonly GameEvent[]): void;
  /** Plays a speed-pitched blade air-whoosh when a continuous slash activates. */
  playWhoosh(pointer: PointerState | null, bladeStyle?: BladeStyleId): void;
  /** Plays a soft upward launch pop when a fruit wave spawns. */
  playToss(waveSize?: number): void;
  /** Plays a low muted wooden thud when a fruit wave is missed. */
  playMiss(): void;
  /** Plays a crisp dojo start chime when a new round begins. */
  playRoundStart(): void;
  /** Plays a harmonic chord burst when a multi-slice combo is scored. */
  playComboFanfare(comboSize: number): void;
  /** Plays a pitched urgent countdown tick during the final 10 seconds. */
  playCountdownTick(secondsLeft: number): void;
  /** Plays a round-complete or new-best fanfare when a round ends. */
  playRoundEnd(reason: 'manual' | 'strikes' | 'time-up', isNewBest?: boolean): void;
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
  if (kind === 3) {
    // Mango: lush tropical slice.
    return {
      kind,
      durationSeconds: 0.15,
      bodyStartHz: 240 * brightBoost,
      bodyEndHz: 84,
      splashCutoffStartHz: 1680 * brightBoost,
      splashCutoffEndHz: 430,
      peakGain,
      chimeHz,
      comboStep: clampedCombo,
    };
  }
  if (kind === 4) {
    // Plum: crisp stone-fruit pop.
    return {
      kind,
      durationSeconds: 0.138,
      bodyStartHz: 295 * brightBoost,
      bodyEndHz: 104,
      splashCutoffStartHz: 2020 * brightBoost,
      splashCutoffEndHz: 540,
      peakGain,
      chimeHz,
      comboStep: clampedCombo,
    };
  }
  if (kind === 5) {
    // Bomb detonation: deep bass thump + fiery crackle.
    return {
      kind,
      durationSeconds: 0.28,
      bodyStartHz: 118,
      bodyEndHz: 34,
      splashCutoffStartHz: 960,
      splashCutoffEndHz: 180,
      peakGain: 0.088,
      chimeHz: 110,
      comboStep: 0,
    };
  }
  if (kind === 6) {
    // Freeze crystal: high shimmering ice-chime sweep.
    return {
      kind,
      durationSeconds: 0.22,
      bodyStartHz: 620 * brightBoost,
      bodyEndHz: 1180,
      splashCutoffStartHz: 3200,
      splashCutoffEndHz: 1650,
      peakGain: 0.072,
      chimeHz: 1318.5,
      comboStep: Math.max(1, clampedCombo),
    };
  }
  if (kind === 7) {
    // Frenzy star-fruit: bright ascending golden arpeggio burst.
    return {
      kind,
      durationSeconds: 0.21,
      bodyStartHz: 440 * brightBoost,
      bodyEndHz: 880,
      splashCutoffStartHz: 2650,
      splashCutoffEndHz: 1120,
      peakGain: 0.076,
      chimeHz: 1046.5,
      comboStep: Math.max(2, clampedCombo),
    };
  }
  if (kind === 8) {
    // Boss Pomegranate: punchy ruby aril burst + ascending stage harmonic bell.
    const stageMatch = /^boss-stage-(\d+)-/.exec(fruitId);
    const stage = stageMatch?.[1] ? Math.max(1, Math.min(5, Number.parseInt(stageMatch[1], 10))) : 1;
    const stageStep = 1 + (stage - 1) * 0.14;
    return {
      kind,
      durationSeconds: stage === 5 ? 0.28 : 0.19,
      bodyStartHz: 360 * stageStep * brightBoost,
      bodyEndHz: stage === 5 ? 1120 : 680 * stageStep,
      splashCutoffStartHz: 2450 * stageStep,
      splashCutoffEndHz: 940 * stageStep,
      peakGain: stage === 5 ? 0.088 : 0.076,
      chimeHz: 783.99 * stageStep,
      comboStep: Math.max(stage, clampedCombo),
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

/**
 * Pure acoustic profile for an air-slash blade whoosh scaled by pointer speed
 * and the equipped Dojo blade style timbre.
 */
export function whooshSoundProfile(
  slashSpeed: number,
  bladeStyle: BladeStyleId = 'steel',
): WhooshSoundProfile {
  const scale = sparkSpeedScale(slashSpeed);
  const style = bladeStyles[bladeStyle];
  const pitchMul = style.whooshPitchScale;
  const filterMul = style.whooshFilterScale;
  return {
    durationSeconds: 0.095 + 0.018 * (scale - 0.65),
    toneStartHz: 185 * (0.88 + 0.24 * scale) * pitchMul,
    toneEndHz: 92 * pitchMul,
    filterStartHz: 420 * (0.85 + 0.3 * scale) * filterMul,
    filterPeakHz: 1580 * (0.85 + 0.42 * scale) * filterMul,
    filterEndHz: 340 * filterMul,
    peakGain: Math.min(0.042, Math.max(0.018, 0.024 * (0.75 + 0.3 * scale))),
  };
}

/**
 * Pure acoustic profile for a fruit wave launch pop (`1..3` fruits).
 */
export function tossSoundProfile(waveSize = 1): TossSoundProfile {
  const clampedWave = Number.isFinite(waveSize) ? Math.max(1, Math.min(4, Math.trunc(waveSize))) : 1;
  const multiBoost = 1 + (clampedWave - 1) * 0.08;
  return {
    durationSeconds: 0.078,
    startHz: 136 * multiBoost,
    endHz: 278 * multiBoost,
    peakGain: Math.min(0.032, 0.02 * multiBoost),
  };
}

/**
 * Pure acoustic profile for a missed-fruit thud.
 */
export function missSoundProfile(): MissSoundProfile {
  return {
    durationSeconds: 0.14,
    startHz: 142,
    endHz: 56,
    peakGain: 0.038,
  };
}

/**
 * Pure acoustic profile for a round-start dojo bell cue.
 */
export function roundStartSoundProfile(): RoundStartSoundProfile {
  return {
    durationSeconds: 0.22,
    firstNoteHz: 392, // G4
    secondNoteHz: 587.33, // D5
    peakGain: 0.044,
  };
}

/**
 * Pure acoustic profile for a multi-fruit combo fanfare chord (`comboSize >= 2`).
 */
export function comboFanfareProfile(comboSize: number): ComboFanfareProfile {
  const clampedCombo = Number.isFinite(comboSize)
    ? Math.max(2, Math.min(6, Math.trunc(comboSize)))
    : 2;
  const stepIndex = Math.min(comboChimeFrequencies.length - 1, clampedCombo - 1);
  const rootHz = comboChimeFrequencies[stepIndex] ?? 587.33;
  return {
    comboSize: clampedCombo,
    durationSeconds: 0.21,
    rootHz,
    thirdHz: rootHz * 1.25,
    fifthHz: rootHz * 1.5,
    peakGain: Math.min(0.056, 0.034 + (clampedCombo - 2) * 0.005),
  };
}

/**
 * Pure acoustic profile for a final-10s countdown tick (`10..1`).
 */
export function countdownTickProfile(secondsLeft: number): CountdownTickProfile {
  const clampedSeconds = Number.isFinite(secondsLeft)
    ? Math.max(1, Math.min(10, Math.trunc(secondsLeft)))
    : 10;
  const urgency = (10 - clampedSeconds) / 9;
  return {
    secondsLeft: clampedSeconds,
    durationSeconds: 0.055,
    pitchHz: 640 + urgency * 320,
    peakGain: 0.022 + urgency * 0.012,
  };
}

/**
 * Pure acoustic profile for round-end / new-best fanfare.
 */
export function roundEndSoundProfile(
  reason: 'manual' | 'strikes' | 'time-up',
  isNewBest = false,
): RoundEndSoundProfile {
  if (isNewBest) {
    return {
      reason,
      isNewBest: true,
      durationSeconds: 0.36,
      notesHz: [523.25, 659.25, 783.99, 1046.5],
      peakGain: 0.052,
    };
  }
  if (reason === 'strikes') {
    return {
      reason,
      isNewBest: false,
      durationSeconds: 0.28,
      notesHz: [329.63, 246.94, 164.81],
      peakGain: 0.044,
    };
  }
  return {
    reason,
    isNewBest: false,
    durationSeconds: 0.26,
    notesHz: [523.25, 659.25, 783.99],
    peakGain: 0.044,
  };
}

export function createSliceAudio(createContext?: () => AudioContext | null): SliceAudio {
  let context: AudioContext | null = null;
  let splashBuffer: AudioBuffer | null = null;
  let disabled = false;
  let isMuted = false;
  let voices = 0;
  let lastSliceTime = Number.NEGATIVE_INFINITY;
  let lastWhooshTime = Number.NEGATIVE_INFINITY;
  let lastTossTime = Number.NEGATIVE_INFINITY;
  let lastMissTime = Number.NEGATIVE_INFINITY;
  let wasSlashActive = false;
  let comboStep = 0;

  function contextOrNull(): AudioContext | null {
    if (disabled || isMuted) {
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

  function releaseVoice(): void {
    voices = Math.max(0, voices - 1);
  }

  return {
    unlock(): void {
      if (isMuted) {
        return;
      }
      const ctx = contextOrNull();
      if (!ctx || ctx.state !== 'suspended') {
        return;
      }
      void ctx.resume().catch(() => {
        disabled = true;
      });
    },
    setMuted(muted: boolean): void {
      isMuted = Boolean(muted);
    },
    muted(): boolean {
      return isMuted;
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
        if (!startJuicySlice(ctx, profile, noiseBufferOrNull(ctx), releaseVoice)) {
          releaseVoice();
          disabled = true;
          return;
        }
        played += 1;
      }
    },
    playWhoosh(pointer: PointerState | null, bladeStyle: BladeStyleId = 'steel'): void {
      const activeSlash =
        pointer !== null &&
        pointer.trackingState === 'tracked' &&
        pointer.continuous &&
        pointer.slashActive;
      const risingEdge = activeSlash && !wasSlashActive;
      wasSlashActive = activeSlash;
      if (!risingEdge || !pointer) {
        return;
      }
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
      if (now - lastWhooshTime < whooshCooldownSeconds) {
        return;
      }
      lastWhooshTime = now;
      const profile = whooshSoundProfile(pointer.speed, bladeStyle);
      voices += 1;
      if (!startBladeWhoosh(ctx, profile, noiseBufferOrNull(ctx), releaseVoice)) {
        releaseVoice();
        disabled = true;
      }
    },
    playToss(waveSize = 1): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
      if (now - lastTossTime < tossCooldownSeconds) {
        return;
      }
      lastTossTime = now;
      const profile = tossSoundProfile(waveSize);
      voices += 1;
      if (!startSimplePitchCue(ctx, 'sine', profile.startHz, profile.endHz, profile.durationSeconds, profile.peakGain, releaseVoice)) {
        releaseVoice();
        disabled = true;
      }
    },
    playMiss(): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
      if (now - lastMissTime < missCooldownSeconds) {
        return;
      }
      lastMissTime = now;
      const profile = missSoundProfile();
      voices += 1;
      if (!startSimplePitchCue(ctx, 'triangle', profile.startHz, profile.endHz, profile.durationSeconds, profile.peakGain, releaseVoice)) {
        releaseVoice();
        disabled = true;
      }
    },
    playRoundStart(): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const profile = roundStartSoundProfile();
      voices += 1;
      if (
        !startSimplePitchCue(
          ctx,
          'sine',
          profile.firstNoteHz,
          profile.secondNoteHz,
          profile.durationSeconds,
          profile.peakGain,
          releaseVoice,
        )
      ) {
        releaseVoice();
        disabled = true;
      }
    },
    playComboFanfare(comboSize: number): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const profile = comboFanfareProfile(comboSize);
      voices += 1;
      if (
        !startSimplePitchCue(
          ctx,
          'triangle',
          profile.rootHz,
          profile.fifthHz,
          profile.durationSeconds,
          profile.peakGain,
          releaseVoice,
        )
      ) {
        releaseVoice();
        disabled = true;
      }
    },
    playCountdownTick(secondsLeft: number): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const profile = countdownTickProfile(secondsLeft);
      voices += 1;
      if (
        !startSimplePitchCue(
          ctx,
          'sine',
          profile.pitchHz,
          profile.pitchHz * 0.86,
          profile.durationSeconds,
          profile.peakGain,
          releaseVoice,
        )
      ) {
        releaseVoice();
        disabled = true;
      }
    },
    playRoundEnd(reason: 'manual' | 'strikes' | 'time-up', isNewBest = false): void {
      const ctx = contextOrNull();
      if (!ctx || ctx.state === 'suspended' || voices >= maxVoices) {
        return;
      }
      const profile = roundEndSoundProfile(reason, isNewBest);
      const startHz = profile.notesHz[0] ?? 523.25;
      const endHz = profile.notesHz[profile.notesHz.length - 1] ?? 783.99;
      voices += 1;
      if (
        !startSimplePitchCue(
          ctx,
          isNewBest ? 'triangle' : 'sine',
          startHz,
          endHz,
          profile.durationSeconds,
          profile.peakGain,
          releaseVoice,
        )
      ) {
        releaseVoice();
        disabled = true;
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

function startBladeWhoosh(
  ctx: AudioContext,
  profile: WhooshSoundProfile,
  noiseBuffer: AudioBuffer | null,
  onEnded: () => void,
): boolean {
  try {
    const now = ctx.currentTime;
    const toneOsc = ctx.createOscillator();
    const toneGain = ctx.createGain();
    toneOsc.type = 'sine';
    toneOsc.frequency.setValueAtTime(profile.toneStartHz, now);
    if (typeof toneOsc.frequency.exponentialRampToValueAtTime === 'function') {
      toneOsc.frequency.exponentialRampToValueAtTime(
        profile.toneEndHz,
        now + profile.durationSeconds,
      );
    }
    toneGain.gain.setValueAtTime(0.0001, now);
    toneGain.gain.exponentialRampToValueAtTime(profile.peakGain * 0.65, now + 0.02);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.durationSeconds);
    toneOsc.connect(toneGain);
    toneGain.connect(ctx.destination);

    let airSource: AudioBufferSourceNode | null = null;
    let airFilter: BiquadFilterNode | null = null;
    let airGain: GainNode | null = null;
    if (
      noiseBuffer &&
      typeof ctx.createBufferSource === 'function' &&
      typeof ctx.createBiquadFilter === 'function'
    ) {
      try {
        airSource = ctx.createBufferSource();
        airFilter = ctx.createBiquadFilter();
        airGain = ctx.createGain();
        airSource.buffer = noiseBuffer;
        airFilter.type = 'bandpass';
        airFilter.Q.setValueAtTime(1.8, now);
        airFilter.frequency.setValueAtTime(profile.filterStartHz, now);
        airFilter.frequency.exponentialRampToValueAtTime(
          profile.filterPeakHz,
          now + profile.durationSeconds * 0.42,
        );
        airFilter.frequency.exponentialRampToValueAtTime(
          profile.filterEndHz,
          now + profile.durationSeconds,
        );
        airGain.gain.setValueAtTime(0.0001, now);
        airGain.gain.exponentialRampToValueAtTime(profile.peakGain, now + 0.022);
        airGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.durationSeconds);
        airSource.connect(airFilter);
        airFilter.connect(airGain);
        airGain.connect(ctx.destination);
        airSource.start(now);
        airSource.stop(now + profile.durationSeconds);
      } catch {
        airSource = null;
        airFilter = null;
        airGain = null;
      }
    }

    toneOsc.onended = () => {
      toneOsc.disconnect();
      toneGain.disconnect();
      airSource?.disconnect();
      airFilter?.disconnect();
      airGain?.disconnect();
      onEnded();
    };
    toneOsc.start(now);
    toneOsc.stop(now + profile.durationSeconds);
    return true;
  } catch {
    return false;
  }
}

function startSimplePitchCue(
  ctx: AudioContext,
  oscType: OscillatorType,
  startHz: number,
  endHz: number,
  durationSeconds: number,
  peakGain: number,
  onEnded: () => void,
): boolean {
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = oscType;
    osc.frequency.setValueAtTime(startHz, now);
    if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
      osc.frequency.exponentialRampToValueAtTime(endHz, now + durationSeconds);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      onEnded();
    };
    osc.start(now);
    osc.stop(now + durationSeconds);
    return true;
  } catch {
    return false;
  }
}
