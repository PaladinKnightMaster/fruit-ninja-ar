# System Architecture

## Context

The MVP is a browser-native game. MediaPipe converts camera frames to hand landmarks. A pointer processor converts one index fingertip into a normalized 2D pointer. Game core consumes that pointer and performs deterministic fruit simulation and swept collision. PlayCanvas renders the visual result.

## High-level architecture

```text
┌─────────────────────────────────────────────────────┐
│ Browser UI / HUD                                    │
│ start, permission state, score, debug overlay       │
└──────────────────────────┬──────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────┐
│ Game Application                                    │
│ lifecycle, clock, configuration, event bus          │
└───────────────┬──────────────────┬──────────────────┘
                │                  │
                ▼                  ▼
┌──────────────────────┐   ┌──────────────────────────┐
│ Game Core            │   │ PlayCanvas Renderer      │
│ fruit simulation     │   │ entities, cursor, FX     │
│ slice collision      │   │ visual interpolation     │
│ scoring/events       │   │                          │
└──────────▲───────────┘   └──────────▲───────────────┘
           │                          │
           │ PointerState             │ game events/state
           │                          │
┌──────────┴───────────┐              │
│ Pointer Processor    │              │
│ transform/filter     │              │
│ continuity/velocity  │              │
└──────────▲───────────┘              │
           │ raw landmark             │
┌──────────┴──────────────────────────┐
│ Vision Adapter                      │
│ MediaPipe Hand Landmarker           │
│ dedicated worker when practical     │
└──────────▲──────────────────────────┘
           │ selected camera frames
┌──────────┴──────────────────────────┐
│ Camera Adapter                      │
│ getUserMedia + video element        │
└─────────────────────────────────────┘
```

## Architectural boundaries

### Camera Adapter

Owns browser media APIs and emits frame/timing information.

Must not:
- know fruit/game rules
- render game objects
- decide hand tracking confidence

### Vision Adapter

Owns MediaPipe model lifecycle and converts selected frames into vision observations.

Must not:
- decide slices
- know fruit positions
- render the pointer

### Pointer Processor

Owns:
- landmark selection
- coordinate normalization
- mirror/orientation transform
- filtering
- continuity
- velocity/speed

This is the only place where raw vision observations become gameplay input.

### Game Core

Owns:
- fruit state
- deterministic kinematics
- slash eligibility evaluation using pointer state
- swept collision
- score/game events

Must not import MediaPipe or browser media APIs.

### Renderer

Owns:
- PlayCanvas entities
- fruit visuals
- pointer visual
- trails/effects
- camera/lighting/post-processing later

Renderer consumes game state/events. It does not authoritatively decide collisions.

### UI

DOM-based controls and overlays are preferred for MVP.

## Frame domains

These rates are independent:

```text
camera frames      ~ device dependent
vision inference   adaptive / capped
game simulation    fixed step preferred
render             display dependent, target 60+
```

Never assume one camera frame maps to one render frame.

## Threading model

Initial preferred design:

- main thread: DOM, PlayCanvas, game simulation
- dedicated worker: vision inference
- message passing: compact timestamped landmark/result data

If browser/library constraints make full worker inference impractical, preserve the same adapter API and measure main-thread impact. Do not let a temporary implementation leak MediaPipe into game core.

## Data ownership

- Camera frames: transient
- Raw landmarks: transient
- Pointer states: small ring buffer for processing/debugging
- Game state: authoritative in game core
- Render entities: presentation copies/references
- Replay fixtures: explicit local test assets
