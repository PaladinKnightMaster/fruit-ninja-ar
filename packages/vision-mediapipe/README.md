# @camera-slice/vision-mediapipe

MediaPipe Hand Landmarker adapter: model loading, worker entry, conversion of a MediaPipe result into a VisionObservation, and runtime configuration. Must not decide slices, know fruit positions, render the pointer, or import game-core. Preserve sourceTimestampMs and do not record or upload frames.

Hand Landmarker timing for the video-frame path is in `tests/performance/phase-1-camera-pointer.md`. Those times are not a CI wall-clock budget.
