export type CameraErrorCode =
  | 'permission-denied'
  | 'camera-unavailable'
  | 'stream-ended'
  | 'playback-failed'
  | 'unsupported';

/** Browser media failures, mapped at the camera adapter edge. */
export class CameraAdapterError extends Error {
  readonly code: CameraErrorCode;
  override readonly name = 'CameraAdapterError';

  constructor(code: CameraErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}

export function cameraErrorFromUnknown(error: unknown): CameraAdapterError {
  if (error instanceof CameraAdapterError) {
    return error;
  }
  const name = errorName(error);
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return new CameraAdapterError('permission-denied', 'Camera permission was denied.', {
        cause: error,
      });
    case 'SecurityError':
      return new CameraAdapterError('unsupported', 'Camera access is not available in this context.', {
        cause: error,
      });
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'NotReadableError':
    case 'AbortError':
    case 'TrackStartError':
      return new CameraAdapterError('camera-unavailable', 'No usable camera is available.', {
        cause: error,
      });
    default:
      return new CameraAdapterError('camera-unavailable', 'The camera could not be started.', {
        cause: error,
      });
  }
}

export function cameraErrorMessage(error: unknown): string {
  const code = error instanceof CameraAdapterError ? error.code : cameraErrorFromUnknown(error).code;
  switch (code) {
    case 'permission-denied':
      return 'Camera permission was denied. Allow the camera, then press Start Camera again. Mouse play still works.';
    case 'camera-unavailable':
      return 'No camera is available. You can keep playing with the mouse.';
    case 'stream-ended':
      return 'The camera stream ended. Press Start Camera to try again. Mouse play still works.';
    case 'playback-failed':
      return 'The camera stream could not play. Press Start Camera to try again.';
    case 'unsupported':
      return 'This browser cannot open a camera. You can keep playing with the mouse.';
    default:
      return 'The camera could not be started. You can keep playing with the mouse.';
  }
}

function errorName(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('name' in error)) {
    return '';
  }
  return typeof error.name === 'string' ? error.name : '';
}
