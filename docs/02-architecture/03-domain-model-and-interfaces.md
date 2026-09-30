# Domain Model and Interfaces

These contracts are a baseline. Exact module/file names may change, but dependency direction should remain.

## Core math

```ts
export interface Vec2 {
  x: number;
  y: number;
}
```

## Tracking

```ts
export type TrackingState =
  | 'searching'
  | 'tracked'
  | 'temporarily-lost'
  | 'lost';

export interface VisionObservation {
  sourceTimestampMs: number;
  handPresent: boolean;
  confidence: number;
  indexTip?: Vec2;
}
```

`VisionObservation.indexTip` is still in the vision adapter's documented coordinate convention. It is not gameplay input.

## Pointer

```ts
export interface PointerState {
  sourceTimestampMs: number;
  processedTimestampMs: number;

  position: Vec2;
  previousPosition: Vec2;

  velocity: Vec2;
  speed: number;

  confidence: number;
  trackingState: TrackingState;

  // True only when previousPosition → position is a valid continuous motion segment.
  continuous: boolean;

  // True when current motion is eligible to slice under the activation rule.
  slashActive: boolean;
}
```

## Input provider

```ts
export interface PointerProvider {
  readonly kind: 'camera' | 'mouse' | 'touch' | 'replay';

  start(): Promise<void>;
  stop(): Promise<void>;

  getLatest(): PointerState | null;

  onStateChange?(
    listener: (state: TrackingState) => void
  ): () => void;
}
```

The game depends on `PointerProvider`, not MediaPipe.

## Fruit

```ts
export type FruitLifecycle =
  | 'spawned'
  | 'active'
  | 'sliced'
  | 'missed'
  | 'despawned';

export interface FruitState {
  id: string;
  type: string;
  lifecycle: FruitLifecycle;

  position: Vec2;
  velocity: Vec2;
  rotation: number;
  angularVelocity: number;

  colliderRadius: number;
}
```

The MVP can use 2D normalized gameplay coordinates while rendering fruit in 3D.

## Slice event

```ts
export interface FruitSlicedEvent {
  fruitId: string;
  timestampMs: number;
  hitPoint: Vec2;
  slashDirection: Vec2;
  slashSpeed: number;
}
```

## Game clock

```ts
export interface GameClock {
  nowMs(): number;
}
```

Tests should inject a deterministic clock.

## Random source

```ts
export interface RandomSource {
  next(): number; // [0,1)
}
```

Use a seeded implementation in replay/tests.

## Configuration

```ts
export interface TrackingConfig {
  minConfidence: number;
  enterConfidence: number;
  remainConfidence: number;
  temporaryLossMs: number;
  maxContinuousGapMs: number;
  mirrorX: boolean;
  activeRange: { top: number; right: number; bottom: number; left: number };
}

export interface PointerFilterConfig {
  // Algorithm-specific settings live here.
}

export interface SlashConfig {
  minSpeed: number;
  pointerRadius: number;
}

export interface GameConfig {
  tracking: TrackingConfig;
  pointerFilter: PointerFilterConfig;
  slash: SlashConfig;
}
```

## Events

Prefer typed events such as:

```ts
type GameEvent =
  | { type: 'fruit-spawned'; fruitId: string }
  | { type: 'fruit-sliced'; payload: FruitSlicedEvent }
  | { type: 'fruit-missed'; fruitId: string }
  | { type: 'tracking-state-changed'; state: TrackingState };
```

Avoid a global untyped event bus.

## Dependency rule

Allowed:

```text
game-core ← pointer contracts
renderer  ← game-core state/events
vision    → vision observations
camera    → frame source
```

Forbidden:

```text
game-core → MediaPipe
game-core → PlayCanvas
vision → fruit state
renderer → authoritative collision
```
