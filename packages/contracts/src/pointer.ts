import type { NormalizedGameplayVec2 } from './coordinates';
import type { TrackingState } from './tracking';

/**
 * Processed gameplay pointer. Producers compute this; game-core consumes it.
 *
 * `position` and `previousPosition` are normalized gameplay coordinates.
 * `velocity` is their difference divided by the elapsed milliseconds between
 * the samples that produced them — not an assumed frame interval. `speed` is
 * the magnitude of `velocity`, in normalized gameplay units per millisecond.
 * `SlashConfig.minSpeed` uses that same unit.
 *
 * `sourceTimestampMs` is the input sample time (frame or pointer event).
 * `processedTimestampMs` is when this state was emitted. Input age is
 * `processedTimestampMs - sourceTimestampMs`.
 *
 * `continuous` is true only when `previousPosition` → `position` is a valid
 * motion segment. Collision must not connect the samples when it is false,
 * and must not emit `FruitSlicedEvent` for that segment.
 *
 * `slashActive` is true only when this sample may slice. It is false as soon
 * as tracking leaves `tracked`.
 *
 * `tipVisibility` and `handScaleM` are measured tracking diagnostics. They are
 * `null` when the producer never measured them, which is a different claim from
 * a measured `0`. Mouse and replay pointers are always `null` here because
 * neither source reports hand diagnostics.
 */
export interface PointerState {
  sourceTimestampMs: number;
  processedTimestampMs: number;

  position: NormalizedGameplayVec2;
  previousPosition: NormalizedGameplayVec2;

  velocity: NormalizedGameplayVec2;
  speed: number;

  confidence: number;
  trackingState: TrackingState;

  /** MediaPipe index-tip visibility for this sample. Null when unmeasured. */
  tipVisibility: number | null;
  /** Wrist to middle-MCP span in metres for this sample. Null when unmeasured. */
  handScaleM: number | null;

  continuous: boolean;
  slashActive: boolean;
}

/**
 * Gameplay input seam. Camera, mouse, touch, and replay all normalize to this
 * shape (ADR-005). Implementations live in input packages.
 *
 * The contract carries gameplay pointer data only. It does not include
 * MediaPipe landmarks or DOM events.
 */
export interface PointerProvider {
  readonly kind: 'camera' | 'mouse' | 'touch' | 'replay';

  start(): Promise<void>;
  stop(): Promise<void>;

  getLatest(): PointerState | null;

  onStateChange?(listener: (state: TrackingState) => void): () => void;
}
