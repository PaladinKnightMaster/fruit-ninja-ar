/** Package identity for the input-core boundary. */
export const packageId = '@camera-slice/input-core' as const;

export {
  copyPointerState,
  defaultPointerDeriveConfig,
  derivePointerState,
} from './derive-pointer';
export type { NormalizedPointerObservation, PointerDeriveConfig } from './derive-pointer';
