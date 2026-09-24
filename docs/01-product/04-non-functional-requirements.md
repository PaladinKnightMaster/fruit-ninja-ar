# Non-Functional Requirements

## Performance

- Gameplay/render target: 60 FPS on baseline supported hardware.
- Vision inference must not block the render loop for sustained periods.
- Game rendering must remain independent of vision update rate.
- Avoid per-frame allocations in hot gameplay/render paths where practical.
- No unbounded entity, trail, particle, or event growth.
- The camera stream should not be copied at full resolution unless required.

See `docs/04-engineering/01-performance-budget.md`.

## Reliability

- Tracking loss must not generate phantom slices.
- A fruit slice event must be idempotent.
- Camera failure must be recoverable without page reload where browser APIs permit.
- Invalid/NaN coordinates must be rejected before gameplay.
- Provider resets must explicitly reset continuity.

## Testability

- Game logic must run without camera access.
- Collision must be unit-testable with fixed coordinates.
- Recorded pointer sequences must be replayable.
- Random gameplay behavior must support deterministic seeded execution for tests.

## Privacy

- Camera frames remain on device for MVP.
- No camera/video frame upload.
- No recording by default.
- Developer recordings require explicit local debug action and must be visibly indicated.
- Telemetry must not contain raw frames or biometric templates.

## Accessibility/fallback

- Camera is the primary experience, but mouse/touch should permit functional demo/testing.
- Permission/error states must be readable without relying solely on color.
- UI controls must remain standard DOM controls where practical.

## Maintainability

- Game core must not import MediaPipe.
- Game core must not import Tauri/Capacitor.
- Vision provider must not import game entities.
- Renderer must not determine game collision truth.
- Configuration values must be centralized and typed.

## Portability

- Browser is the primary runtime.
- The architecture must not require a native wrapper.
- Future native packaging must wrap the built web app rather than fork gameplay logic.
