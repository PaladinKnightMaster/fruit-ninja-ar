/** Live camera stays hidden until a developer turns this on. */
export const cameraPreviewDefaultEnabled = false;

export const cameraPreviewToggleId = 'camera-preview-toggle';

export interface CameraPreviewControl {
  enabled(): boolean;
}

/**
 * Developer flag for the camera `<video>` element.
 * Off leaves the feed hidden. The control does not attach that video to the game scene.
 */
export function mountCameraPreview(
  parent: { append(button: HTMLButtonElement): void },
  onChange: (enabled: boolean) => void,
  createButton: () => HTMLButtonElement = () => document.createElement('button'),
): CameraPreviewControl {
  const button = createButton();
  button.id = cameraPreviewToggleId;
  button.type = 'button';
  button.textContent = 'Camera preview';
  button.title = 'Show the camera element. The game scene does not use this video.';
  button.setAttribute('aria-pressed', 'false');

  let enabled = cameraPreviewDefaultEnabled;

  button.addEventListener('click', () => {
    enabled = !enabled;
    button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    onChange(enabled);
  });

  parent.append(button);

  return {
    enabled(): boolean {
      return enabled;
    },
  };
}
