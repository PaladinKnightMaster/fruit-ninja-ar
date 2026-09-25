export type VisionErrorCode = 'model-load-failed' | 'worker-init-failed' | 'malformed-result';

/** MediaPipe and worker failures, mapped at the vision boundary. */
export class VisionAdapterError extends Error {
  readonly code: VisionErrorCode;
  override readonly name = 'VisionAdapterError';

  constructor(code: VisionErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}

export function visionErrorMessage(error: unknown): string {
  if (error instanceof VisionAdapterError) {
    switch (error.code) {
      case 'model-load-failed':
        return 'Hand tracking could not load. You can keep playing with the mouse.';
      case 'worker-init-failed':
        return 'Hand tracking could not start. You can keep playing with the mouse.';
      case 'malformed-result':
        return 'Hand tracking returned an unusable result.';
    }
  }
  return 'Hand tracking could not start. You can keep playing with the mouse.';
}
