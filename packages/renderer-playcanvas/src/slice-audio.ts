import type { GameEvent } from '@camera-slice/contracts';

/**
 * Short slice tone. At most `maxVoices` oscillators exist at once.
 * A failure here is presentation-only and must not change gameplay.
 */
const maxVoices = 4;
const toneSeconds = 0.09;

export interface SliceAudio {
  /** Call from a click or key so the browser allows sound. */
  unlock(): void;
  /** Plays for `fruit-sliced` only. Other events are silent. */
  playEvents(events: readonly GameEvent[]): void;
  dispose(): void;
}

export function createSliceAudio(): SliceAudio {
  let context: AudioContext | null = null;
  let disabled = false;
  let voices = 0;

  function contextOrNull(): AudioContext | null {
    if (disabled) {
      return null;
    }
    if (context) {
      return context;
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
        voices += 1;
        if (!startTone(ctx, () => {
          voices = Math.max(0, voices - 1);
        })) {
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
      if (!ctx) {
        return;
      }
      void ctx.close().catch(() => undefined);
    },
  };
}

function startTone(ctx: AudioContext, onEnded: () => void): boolean {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 640;
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + toneSeconds);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      onEnded();
    };
    osc.start(now);
    osc.stop(now + toneSeconds);
    return true;
  } catch {
    return false;
  }
}
