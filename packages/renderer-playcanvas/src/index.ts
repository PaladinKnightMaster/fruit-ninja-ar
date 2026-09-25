/** PlayCanvas presentation for the Phase 0 mouse scene. */
export const packageId = '@camera-slice/renderer-playcanvas' as const;

export { createFreshPointerGate } from './fresh-pointer-sample';
export type { FreshPointerGate } from './fresh-pointer-sample';
export { createMinimalMouseScene } from './scene';
export type {
  MinimalMouseScene,
  MinimalMouseSceneOptions,
  SceneFrame,
  SceneUpdateRecord,
} from './scene';
