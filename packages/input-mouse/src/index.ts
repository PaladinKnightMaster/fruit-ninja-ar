/** Package identity for the input-mouse boundary. */
export const packageId = '@camera-slice/input-mouse' as const;

export { clientPixelsToNormalizedGameplay } from './normalize';
export type { MouseClientRect } from './normalize';
export { createMousePointerProvider, mouseTargetFromElement } from './mouse-provider';
export type {
  MouseClientSample,
  MousePointerEvent,
  MousePointerEventType,
  MousePointerProvider,
  MousePointerProviderOptions,
  MousePointerTarget,
} from './mouse-provider';
