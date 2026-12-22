import { cameraChoiceLabel } from './shell-flow';

/** The Start Camera button the shell already mounts. */
export interface CameraButtonControl {
  disabled: boolean;
  textContent: string | null;
}

/** The status line under that button. */
export interface CameraStatusControl {
  hidden: boolean;
  textContent: string | null;
}

/** Which provider the game loop reads. False means the mouse. */
export interface CameraPointerSelection {
  useCamera: boolean;
}

export const startCameraLabel = cameraChoiceLabel;
export const cameraOnLabel = 'Camera on';

export function beginCameraStart(button: CameraButtonControl, status: CameraStatusControl): void {
  button.disabled = true;
  status.hidden = true;
}

export function markCameraLive(button: CameraButtonControl, selection: CameraPointerSelection): void {
  button.disabled = true;
  button.textContent = cameraOnLabel;
  selection.useCamera = true;
}

/**
 * Drop the camera pointer and let the mouse drive the game again.
 * `message` is the existing sentence from `cameraErrorMessage`.
 */
export function releaseCameraToMouse(
  button: CameraButtonControl,
  status: CameraStatusControl,
  selection: CameraPointerSelection,
  message: string,
): void {
  selection.useCamera = false;
  button.disabled = false;
  button.textContent = startCameraLabel;
  status.hidden = false;
  status.textContent = message;
}

function isPointerTracked(candidate: unknown): boolean {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    'trackingState' in candidate &&
    (candidate as { trackingState?: unknown }).trackingState === 'tracked'
  );
}

function pointerTimestampMs(candidate: unknown): number {
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    'sourceTimestampMs' in candidate &&
    typeof (candidate as { sourceTimestampMs?: unknown }).sourceTimestampMs === 'number'
  ) {
    const ts = (candidate as { sourceTimestampMs: number }).sourceTimestampMs;
    return Number.isFinite(ts) ? ts : Number.NEGATIVE_INFINITY;
  }
  return Number.NEGATIVE_INFINITY;
}

/**
 * Selects between mouse and touch pointers in non-camera mode (`FR-016` / `FR-017`).
 * Prefers whichever provider is currently `'tracked'`, or whichever emitted the
 * fresher `sourceTimestampMs` sample.
 */
export function selectCursorOrTouchPointer<T>(
  mousePointer: T | null,
  touchPointer: T | null = null,
): T | null {
  if (touchPointer === null) {
    return mousePointer;
  }
  if (mousePointer === null) {
    return touchPointer;
  }
  const mouseTracked = isPointerTracked(mousePointer);
  const touchTracked = isPointerTracked(touchPointer);
  if (touchTracked && !mouseTracked) {
    return touchPointer;
  }
  if (mouseTracked && !touchTracked) {
    return mousePointer;
  }
  return pointerTimestampMs(touchPointer) >= pointerTimestampMs(mousePointer)
    ? touchPointer
    : mousePointer;
}

export function selectPointer<T>(
  useCamera: boolean,
  cameraPointer: T | null,
  mousePointer: T | null,
  touchPointer: T | null = null,
): T | null {
  if (useCamera) {
    return cameraPointer;
  }
  return selectCursorOrTouchPointer(mousePointer, touchPointer);
}
