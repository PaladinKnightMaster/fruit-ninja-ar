# @camera-slice/input-replay

Replay `PointerProvider` (`createReplayPointerProvider`, `loadReplayFixture`). Loads timestamped normalized-game samples and steps them deterministically, with playback rate for clock-driven tests. Must not import game-core, MediaPipe, or the renderer.
