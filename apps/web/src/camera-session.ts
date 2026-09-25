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

export function selectPointer<T>(
  useCamera: boolean,
  cameraPointer: T | null,
  mousePointer: T | null,
): T | null {
  if (useCamera) {
    return cameraPointer;
  }
  return mousePointer;
}
