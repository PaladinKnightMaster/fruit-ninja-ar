import { PREVIEW_BOX_STYLE } from './preview-canvas';

/** Live camera stays hidden until a developer turns this on. */
export const cameraPreviewDefaultEnabled = false;

export const cameraPreviewToggleId = 'camera-preview-toggle';

/** Id of the positioned wrapper the camera video and overlay live in. */
export const cameraPreviewWrapperId = 'camera-preview-wrapper';

export interface CameraPreviewControl {
  enabled(): boolean;
  /** Show the toggle. Hiding it also turns the preview off. */
  setVisible(visible: boolean): void;
}

/**
 * Create the positioned wrapper that holds the camera `<video>` and the
 * annotation canvas.
 *
 * The camera package appends its video to whatever parent it is given, and this
 * wrapper is that parent. It exists so the annotation canvas can be positioned
 * over the video with `position: absolute` and share its box. The package's own
 * `DEBUG_PREVIEW_STYLE` and `setDebugPreview` are untouched; the wrapper is
 * presentation owned by the app.
 *
 * Returns the wrapper and the annotation canvas, already stacked, so the caller
 * appends one element rather than two siblings that could drift apart.
 */
export function createCameraPreviewWrapper(options?: {
  createContainer?: () => HTMLDivElement;
  createCanvas?: () => HTMLCanvasElement;
}): { wrapper: HTMLDivElement; canvas: HTMLCanvasElement } {
  const container = options?.createContainer?.() ?? document.createElement('div');
  const canvas = options?.createCanvas?.() ?? document.createElement('canvas');
  container.id = cameraPreviewWrapperId;
  // `position: fixed` matches where the package parks the video, so the wrapper
  // sits in the same corner and the canvas covers it exactly. The size is the
  // shared constant so the wrapper, the annotation canvas, and the package's
  // video style cannot drift apart.
  container.style.cssText = `${PREVIEW_BOX_STYLE}z-index:3;`;
  container.append(canvas);
  return { wrapper: container, canvas };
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
  button.hidden = true;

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
    setVisible(visible: boolean): void {
      button.hidden = !visible;
      if (visible || !enabled) {
        return;
      }
      enabled = false;
      button.setAttribute('aria-pressed', 'false');
      onChange(false);
    },
  };
}
