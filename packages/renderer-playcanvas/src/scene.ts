import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import {
  AppBase,
  AppOptions,
  CameraComponentSystem,
  Color,
  DEVICETYPE_WEBGL2,
  Entity,
  PROJECTION_ORTHOGRAPHIC,
  RESOLUTION_AUTO,
  RenderComponentSystem,
  StandardMaterial,
  createGraphicsDevice,
} from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import {
  backgroundColor,
  cameraDistance,
  fruitSlotNames,
  hitFeedbackDurationMs,
  hitFeedbackRadius,
  hitSlotNames,
  orthoHalfHeight,
  pointerColor,
  pointerMarkerRadius,
  pointerPlaneZ,
  pointerSlotName,
  primitiveSphereRadius,
  sliceColor,
  sliceHalfOffset,
  targetColor,
  targetPlaneZ,
} from './scene-config';
import {
  gameplayPerpendicular,
  gameplayToWorld,
  sphereScaleForGameplayRadius,
} from './gameplay-space';
import type { WorldPoint } from './gameplay-space';
import {
  colliderRadiusFor,
  presentActiveFruits,
  presentHitFeedback,
  presentPointer,
} from './present';
import type { ActiveFruitVisual, HitFeedbackVisual } from './present';

/**
 * One frame of authoritative state. The scene does not produce these events.
 * `activeFruits` is the set still in play. Missed and sliced fruit are omitted.
 */
export interface SceneFrame {
  activeFruits: readonly FruitState[];
  pointer: PointerState | null;
  events: readonly GameEvent[];
  /**
   * Milliseconds on the presentation clock. Hit feedback hides when this
   * reaches the split's `hideAtMs`. It is not a collision timestamp.
   */
  nowMs: number;
}

/**
 * Timing for one presented frame. The game shell does not ask for this.
 * The counts are how many pooled entities were enabled after presentation.
 * They are not a hit test, and they do not describe only pool slot 0.
 */
export interface SceneUpdateRecord {
  /** Milliseconds inside the PlayCanvas `update` callback, before the draw. */
  updateMs: number;
  /**
   * Milliseconds from the start of that callback through `frameend`,
   * after PlayCanvas has submitted the WebGL2 draw.
   */
  frameMs: number;
  /** Enabled fruit-pool entities. A miss or a slice leaves this at zero for that fruit. */
  fruitShown: number;
  /** Hit slots with both halves enabled. A slot exists only after a prepared `fruit-sliced` event. */
  splitPairsShown: number;
  pointerEnabled: boolean;
}

export interface MinimalMouseSceneOptions {
  /**
   * Measurement hook. Absent on the game-shell path, which does not time itself.
   * Recording does not change which entities are shown and does not decide hits.
   */
  recordUpdate?: (record: SceneUpdateRecord) => void;
}

export interface MinimalMouseScene {
  /** Runs `step` once per engine frame, then applies the returned snapshot. */
  start(step: () => SceneFrame): void;
  dispose(): void;
}

interface HitSlot {
  halfA: Entity;
  halfB: Entity;
}

/**
 * Full-screen WebGL2 scene: a fixed fruit pool, a pointer marker, and a fixed
 * pool of slice splits. Mouse and camera samples share that pointer marker.
 * Hit tests stay in game-core. A visual failure does not call `step` again.
 * The live camera is not a texture in this scene.
 */
export async function createMinimalMouseScene(
  canvas: HTMLCanvasElement,
  sceneOptions?: MinimalMouseSceneOptions,
): Promise<MinimalMouseScene> {
  const device = await createWebGl2Device(canvas);
  const app = new AppBase(canvas);

  try {
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem, CameraComponentSystem];
    options.resourceHandlers = [];
    app.init(options);
    app.setCanvasResolution(RESOLUTION_AUTO);

    const camera = new Entity('camera');
    camera.addComponent('camera', {
      clearColor: new Color(backgroundColor.r, backgroundColor.g, backgroundColor.b, 1),
      projection: PROJECTION_ORTHOGRAPHIC,
      orthoHeight: orthoHalfHeight,
      nearClip: 0.1,
      farClip: cameraDistance + 10,
    });
    camera.setLocalPosition(0, 0, cameraDistance);
    app.root.addChild(camera);
    if (!camera.camera) {
      throw new Error('PlayCanvas did not attach a camera');
    }

    const targetMaterial = createFlatMaterial(targetColor);
    const sliceMaterial = createFlatMaterial(sliceColor);
    const pointerMaterial = createFlatMaterial(pointerColor);
    const fruitEntities = fruitSlotNames.map((name) => createSphere(name, targetMaterial, app));
    const hitSlots: HitSlot[] = hitSlotNames.map(([nameA, nameB]) => ({
      halfA: createSphere(nameA, sliceMaterial, app),
      halfB: createSphere(nameB, sliceMaterial, app),
    }));
    const pointer = createSphere(pointerSlotName, pointerMaterial, app);

    let activeVisuals: readonly ActiveFruitVisual[] = [];
    let hitVisuals: readonly HitFeedbackVisual[] = [];
    let started = false;
    let disposed = false;
    let reportedStepFailure = false;
    let reportedVisualFailure = false;

    function aspect(): number | null {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!(width > 0) || !(height > 0)) {
        return null;
      }
      return width / height;
    }

    function hideAllFruit(): void {
      for (const entity of fruitEntities) {
        hide(entity);
      }
      for (const slot of hitSlots) {
        hide(slot.halfA);
        hide(slot.halfB);
      }
    }

    function applyFrame(frame: SceneFrame): void {
      const previousActive = activeVisuals;
      activeVisuals = presentActiveFruits(previousActive, frame.activeFruits, fruitEntities.length);
      hitVisuals = presentHitFeedback(
        hitVisuals,
        frame.events,
        (fruitId) => colliderRadiusFor(fruitId, activeVisuals, previousActive, hitFeedbackRadius),
        frame.nowMs,
        hitFeedbackDurationMs,
        hitSlots.length,
      );

      const viewAspect = aspect();
      if (!viewAspect) {
        hideAllFruit();
        hide(pointer);
        return;
      }
      placeActiveFruits(fruitEntities, activeVisuals, viewAspect);
      placeHitFeedback(hitSlots, hitVisuals, viewAspect);
      placePointer(pointer, presentPointer(frame.pointer), viewAspect);
    }

    return {
      start(step: () => SceneFrame): void {
        if (started || disposed) {
          return;
        }
        started = true;

        const runFrame = (): void => {
          if (disposed) {
            return;
          }
          let frame: SceneFrame;
          try {
            frame = step();
          } catch (error) {
            if (!reportedStepFailure) {
              reportedStepFailure = true;
              console.error('Game step failed. The renderer will not invent a hit.', error);
            }
            return;
          }
          try {
            applyFrame(frame);
          } catch (error) {
            if (!reportedVisualFailure) {
              reportedVisualFailure = true;
              console.error('PlayCanvas failed to show a frame. Gameplay hits stay in game-core.', error);
            }
          }
        };

        const recordUpdate = sceneOptions?.recordUpdate;
        if (recordUpdate) {
          let pending: { updateMs: number; startedAt: number } | null = null;
          app.on('update', () => {
            if (disposed) {
              return;
            }
            const startedAt = performance.now();
            runFrame();
            if (disposed) {
              return;
            }
            pending = { updateMs: performance.now() - startedAt, startedAt };
          });
          app.on('frameend', () => {
            if (!pending) {
              return;
            }
            const sample = pending;
            pending = null;
            const frameMs = performance.now() - sample.startedAt;
            recordUpdate({
              updateMs: sample.updateMs,
              frameMs,
              fruitShown: countEnabled(fruitEntities),
              splitPairsShown: countSplitPairs(hitSlots),
              pointerEnabled: pointer.enabled,
            });
          });
        } else {
          app.on('update', runFrame);
        }
        app.start();
      },
      dispose(): void {
        if (disposed) {
          return;
        }
        disposed = true;
        targetMaterial.destroy();
        sliceMaterial.destroy();
        pointerMaterial.destroy();
        app.destroy();
      },
    };
  } catch (error) {
    try {
      app.destroy();
    } catch {
      device.destroy();
    }
    throw error;
  }
}

function placeActiveFruits(
  entities: readonly Entity[],
  visuals: readonly ActiveFruitVisual[],
  aspect: number,
): void {
  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index];
    const visual = visuals[index];
    if (!entity) {
      continue;
    }
    if (!visual) {
      hide(entity);
      continue;
    }
    const scale = sphereScaleForGameplayRadius(
      visual.colliderRadius,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(entity);
      continue;
    }
    showSphere(entity, world, scale, targetPlaneZ);
  }
}

function placeHitFeedback(
  slots: readonly HitSlot[],
  visuals: readonly HitFeedbackVisual[],
  aspect: number,
): void {
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    const visual = visuals[index];
    if (!slot) {
      continue;
    }
    if (!visual) {
      hide(slot.halfA);
      hide(slot.halfB);
      continue;
    }
    const scale = sphereScaleForGameplayRadius(
      visual.colliderRadius,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const axis = gameplayPerpendicular(visual.slashDirection) ?? { x: 1, y: 0 };
    const centerA = {
      x: visual.position.x + axis.x * sliceHalfOffset,
      y: visual.position.y + axis.y * sliceHalfOffset,
    };
    const centerB = {
      x: visual.position.x - axis.x * sliceHalfOffset,
      y: visual.position.y - axis.y * sliceHalfOffset,
    };
    const worldA = gameplayToWorld(centerA, aspect, orthoHalfHeight);
    const worldB = gameplayToWorld(centerB, aspect, orthoHalfHeight);
    if (!scale || !worldA || !worldB) {
      hide(slot.halfA);
      hide(slot.halfB);
      continue;
    }
    showSphere(slot.halfA, worldA, scale, targetPlaneZ);
    showSphere(slot.halfB, worldB, scale, targetPlaneZ);
  }
}

function placePointer(entity: Entity, visual: { visible: boolean; position: { x: number; y: number } | null }, aspect: number): void {
  if (!visual.visible || !visual.position) {
    hide(entity);
    return;
  }
  const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
  const scale = sphereScaleForGameplayRadius(
    pointerMarkerRadius,
    aspect,
    orthoHalfHeight,
    primitiveSphereRadius,
  );
  if (!world || !scale) {
    hide(entity);
    return;
  }
  showSphere(entity, world, scale, pointerPlaneZ);
}

function showSphere(entity: Entity, world: WorldPoint, scale: { x: number; y: number; z: number }, z: number): void {
  entity.enabled = true;
  entity.setLocalPosition(world.x, world.y, z);
  entity.setLocalScale(scale.x, scale.y, scale.z);
}

function hide(entity: Entity): void {
  entity.enabled = false;
}

/** Enabled entities in a fixed pool. This count is not a collision result. */
function countEnabled(entities: readonly Entity[]): number {
  let count = 0;
  for (const entity of entities) {
    if (entity.enabled) {
      count += 1;
    }
  }
  return count;
}

/** Slots whose two halves are both showing. This count is not a collision result. */
function countSplitPairs(slots: readonly HitSlot[]): number {
  let count = 0;
  for (const slot of slots) {
    if (slot.halfA.enabled && slot.halfB.enabled) {
      count += 1;
    }
  }
  return count;
}

function createSphere(name: string, material: StandardMaterial, app: AppBase): Entity {
  const entity = new Entity(name);
  entity.addComponent('render', { type: 'sphere' });
  const render = entity.render;
  if (!render) {
    throw new Error(`PlayCanvas did not attach a render component to ${name}`);
  }
  render.material = material;
  render.castShadows = false;
  render.receiveShadows = false;
  entity.enabled = false;
  app.root.addChild(entity);
  return entity;
}

function createFlatMaterial(rgb: { r: number; g: number; b: number }): StandardMaterial {
  const material = new StandardMaterial();
  material.diffuse = new Color(rgb.r, rgb.g, rgb.b);
  material.emissive = new Color(rgb.r, rgb.g, rgb.b);
  material.useLighting = false;
  material.update();
  return material;
}

async function createWebGl2Device(canvas: HTMLCanvasElement): Promise<GraphicsDevice> {
  const created: unknown = await createGraphicsDevice(canvas, {
    deviceTypes: [DEVICETYPE_WEBGL2],
    xrCompatible: false,
  });
  if (!isGraphicsDevice(created) || created.deviceType !== DEVICETYPE_WEBGL2) {
    if (isGraphicsDevice(created)) {
      created.destroy();
    }
    throw new Error('Camera Slice requires a WebGL2 graphics device');
  }
  return created;
}

function isGraphicsDevice(value: unknown): value is GraphicsDevice {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { deviceType?: unknown; destroy?: unknown };
  return typeof candidate.deviceType === 'string' && typeof candidate.destroy === 'function';
}
