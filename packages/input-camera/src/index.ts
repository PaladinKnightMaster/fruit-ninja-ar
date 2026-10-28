/** Package identity for the input-camera boundary. */
export const packageId = '@camera-slice/input-camera' as const;

export { DEBUG_HIDDEN_STYLE, captureVideoConstraints, createCameraCapture } from './camera-capture';
export type {
  CameraCapture,
  CameraFrame,
  CameraFrameCounts,
  CameraFramePathTiming,
  CameraCaptureOptions,
} from './camera-capture';
export { createCameraPointerProvider } from './camera-provider';
export type { CameraPointerProvider, CameraPointerProviderOptions } from './camera-provider';
export { CameraAdapterError, cameraErrorFromUnknown, cameraErrorMessage } from './errors';
export type { CameraErrorCode } from './errors';
