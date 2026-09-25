/** PlayCanvas presentation. Authored fruit, the pointer, the slash trail, and slice splits. Score stays in the web shell. */
export const packageId = '@camera-slice/renderer-playcanvas' as const;

export { createFreshPointerGate } from './fresh-pointer-sample';
export type { FreshPointerGate } from './fresh-pointer-sample';
export { fruitPoolSize, hitFeedbackPoolSize } from './scene-config';
export { createMinimalMouseScene } from './scene';
export type {
  MinimalMouseScene,
  MinimalMouseSceneOptions,
  SceneFrame,
  SceneUpdateRecord,
} from './scene';
