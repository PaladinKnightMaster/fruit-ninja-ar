/** Package identity for the input-core boundary. */
export const packageId = '@camera-slice/input-core' as const;

export {
  comfortZoomScales,
  computeZoomedActiveRange,
  createComfortZoneTracker,
  defaultAnchorAlpha,
  defaultAutoZoomAlpha,
  defaultSlashLockStep,
  maxAutoZoomScale,
  minAutoZoomScale,
  referenceApparentSpan,
  targetZoomForApparentSpan,
} from './comfort-zone';
export type {
  ComfortZoneOptions,
  ComfortZoneTracker,
  ComfortZoomPreset,
} from './comfort-zone';
export {
  copyPointerState,
  defaultPointerDeriveConfig,
  derivePointerState,
} from './derive-pointer';
export type { NormalizedPointerObservation, PointerDeriveConfig } from './derive-pointer';
export {
  adaptiveAlpha,
  createExponentialPositionFilter,
  defaultExponentialFilterConfig,
  liveAdaptiveFilterConfig,
} from './exponential-filter';
export type { ExponentialFilterConfig, NormalizedGameplayFilter } from './exponential-filter';
export { createInputQualityTracker, inputAgeSampleCapacity } from './input-quality';
export type { InputQualitySnapshot, InputQualityTracker } from './input-quality';
export { MIN_RANGE_EXTENT, imageLandmarkToNormalizedGameplay } from './mirror';
export type { ActiveRange, ImageToGameplayOptions } from './mirror';
export { createTrackingStateMachine } from './tracking-machine';
export type {
  TrackingDecision,
  TrackingMachineConfig,
  TrackingSample,
  TrackingStateMachine,
} from './tracking-machine';
export { createVisionPointerProcessor } from './vision-pointer';
export type { VisionPointerProcessor, VisionPointerProcessorOptions } from './vision-pointer';
