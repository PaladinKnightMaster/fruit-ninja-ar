/** Package identity for the input-touch boundary. */
export const packageId = '@camera-slice/input-touch' as const;

export { touchPixelsToNormalizedGameplay } from './normalize';
export type { TouchClientRect } from './normalize';
export { createTouchPointerProvider, touchTargetFromElement } from './touch-provider';
export type {
  TouchClientSample,
  TouchContactPoint,
  TouchEventType,
  TouchPointerEvent,
  TouchPointerProvider,
  TouchPointerProviderOptions,
  TouchPointerTarget,
} from './touch-provider';
