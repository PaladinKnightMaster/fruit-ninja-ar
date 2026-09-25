import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import {
  AppBase,
  AppOptions,
  CULLFACE_NONE,
  CameraComponentSystem,
  Color,
  DEVICETYPE_WEBGL2,
  Entity,
  MeshInstance,
  PROJECTION_ORTHOGRAPHIC,
  RESOLUTION_AUTO,
  RenderComponentSystem,
  StandardMaterial,
  createGraphicsDevice,
} from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import { feedbackAgeMs, sparkOffset } from './effects';
import { graphicsBackendLabel } from './graphics-backend';
import { fruitKindIndex } from './fruit-art';
import { createFruitMeshLibrary } from './fruit-meshes';
import type { FruitMeshLibrary } from './fruit-meshes';
import {
  gameplayPerpendicular,
  gameplayToWorld,
  isFiniteVec,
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
import {
  backgroundColor,
  cameraDistance,
  flashColor,
  flashDurationMs,
  flashPlaneZ,
  flashRadiusScale,
  flashSlotNames,
  fruitFleshColors,
  fruitSkinColors,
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
  sliceHalfOffset,
  slicePlaneZ,
  sparkColor,
  sparkDurationMs,
  sparkMarkerRadius,
  sparkPlaneZ,
  sparkSlotNames,
  sparkSpeedPerMs,
  sparksPerHit,
  targetPlaneZ,
  trailColor,
  trailMarkerRadius,
  trailPlaneZ,
  trailSlotNames,
} from './scene-config';
import { createSliceAudio } from './slice-audio';
import { presentSlashTrail } from './slash-trail';
import type { TrailPoint } from './slash-trail';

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
   * Measurement hook. The production shell does not pass this.
   * The development shell passes it so a local debug download can store frame time.
   * Recording does not change which entities are shown and does not decide hits.
   */
  recordUpdate?: (record: SceneUpdateRecord) => void;
}

export interface MinimalMouseScene {
  /** Runs `step` once per engine frame, then applies the returned snapshot. */
  start(step: () => SceneFrame): void;
  /** WebGL2 or WebGPU, plus the browser renderer string when it is available. */
  graphicsBackend(): string;
  /** Resume the slice tone after a user gesture. Sound is not required to play. */
  unlockAudio(): void;
  dispose(): void;
}

interface WholeSlot {
  entity: Entity;
  skin: MeshInstance;
  kind: number;
}

interface HalfSlot {
  entity: Entity;
  skin: MeshInstance;
  flesh: MeshInstance;
  kind: number;
}

interface HitSlot {
  halfA: HalfSlot;
  halfB: HalfSlot;
}

/**
 * Full-screen WebGL2 scene: a fixed fruit pool, a pointer marker, a slash
 * trail, and a fixed pool of authored slice halves, flashes, and sparks.
 * Mouse and camera samples share that pointer marker.
 * Hit tests stay in game-core. A visual failure does not call `step` again.
 * The live camera is not a texture in this scene.
 */
export async function createMinimalMouseScene(
  canvas: HTMLCanvasElement,
  sceneOptions?: MinimalMouseSceneOptions,
): Promise<MinimalMouseScene> {
  const device = await createWebGl2Device(canvas);
  const graphicsLabel = graphicsBackendLabel(device.deviceType, readUnmaskedRenderer(device));
  const app = new AppBase(canvas);
  const sliceAudio = createSliceAudio();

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

    const library = createFruitMeshLibrary(device);
    const skinMaterials = fruitSkinColors.map((color) => createFlatMaterial(color));
    const fleshMaterials = fruitFleshColors.map((color) => createFlatMaterial(color));
    const pointerMaterial = createFlatMaterial(pointerColor);
    const trailMaterial = createFlatMaterial(trailColor);
    const flashMaterial = createFlatMaterial(flashColor);
    const sparkMaterial = createFlatMaterial(sparkColor);
    const fruitSlots = fruitSlotNames.map((name) => createWhole(name, library, skinMaterials, app));
    const hitSlots: HitSlot[] = hitSlotNames.map(([nameA, nameB]) => ({
      halfA: createHalf(nameA, library, skinMaterials, fleshMaterials, app),
      halfB: createHalf(nameB, library, skinMaterials, fleshMaterials, app),
    }));
    const pointer = createSphere(pointerSlotName, pointerMaterial, app);
    const trailEntities = trailSlotNames.map((name) => createSphere(name, trailMaterial, app));
    const flashEntities = flashSlotNames.map((name) => createSphere(name, flashMaterial, app));
    const sparkEntities = sparkSlotNames.map((name) => createSphere(name, sparkMaterial, app));

    let activeVisuals: readonly ActiveFruitVisual[] = [];
    let hitVisuals: readonly HitFeedbackVisual[] = [];
    let trail: TrailPoint[] = [];
    let started = false;
    let disposed = false;
    let reportedStepFailure = false;
    let reportedVisualFailure = false;
    let reportedAudioFailure = false;

    function aspect(): number | null {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!(width > 0) || !(height > 0)) {
        return null;
      }
      return width / height;
    }

    function hideAll(): void {
      for (const slot of fruitSlots) {
        hide(slot.entity);
      }
      for (const slot of hitSlots) {
        hide(slot.halfA.entity);
        hide(slot.halfB.entity);
      }
      hide(pointer);
      for (const entity of trailEntities) {
        hide(entity);
      }
      for (const entity of flashEntities) {
        hide(entity);
      }
      for (const entity of sparkEntities) {
        hide(entity);
      }
    }

    function applyFrame(frame: SceneFrame): void {
      const previousActive = activeVisuals;
      activeVisuals = presentActiveFruits(previousActive, frame.activeFruits, fruitSlots.length);
      hitVisuals = presentHitFeedback(
        hitVisuals,
        frame.events,
        (fruitId) => colliderRadiusFor(fruitId, activeVisuals, previousActive, hitFeedbackRadius),
        frame.nowMs,
        hitFeedbackDurationMs,
        hitSlots.length,
      );
      trail = presentSlashTrail(trail, frame.pointer, trailEntities.length);
      try {
        sliceAudio.playEvents(frame.events);
      } catch (error) {
        if (!reportedAudioFailure) {
          reportedAudioFailure = true;
          console.error('Slice audio failed. Gameplay hits stay in game-core.', error);
        }
      }

      const viewAspect = aspect();
      if (!viewAspect) {
        hideAll();
        return;
      }
      placeActiveFruits(fruitSlots, activeVisuals, viewAspect, library, skinMaterials);
      placeHitFeedback(hitSlots, hitVisuals, viewAspect, library, skinMaterials, fleshMaterials);
      placeFlashes(flashEntities, hitVisuals, frame.nowMs, viewAspect);
      placeSparks(sparkEntities, hitVisuals, frame.nowMs, viewAspect);
      placeTrail(trailEntities, trail, viewAspect);
      placePointer(pointer, presentPointer(frame.pointer), viewAspect);
    }

    return {
      graphicsBackend(): string {
        return graphicsLabel;
      },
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
              fruitShown: countWholes(fruitSlots),
              splitPairsShown: countSplitPairs(hitSlots),
              pointerEnabled: pointer.enabled,
            });
          });
        } else {
          app.on('update', runFrame);
        }
        app.start();
      },
      unlockAudio(): void {
        if (disposed) {
          return;
        }
        sliceAudio.unlock();
      },
      dispose(): void {
        if (disposed) {
          return;
        }
        disposed = true;
        sliceAudio.dispose();
        for (const material of [
          ...skinMaterials,
          ...fleshMaterials,
          pointerMaterial,
          trailMaterial,
          flashMaterial,
          sparkMaterial,
        ]) {
          material.destroy();
        }
        library.release();
        app.destroy();
      },
    };
  } catch (error) {
    sliceAudio.dispose();
    try {
      app.destroy();
    } catch {
      device.destroy();
    }
    throw error;
  }
}

function placeActiveFruits(
  slots: readonly WholeSlot[],
  visuals: readonly ActiveFruitVisual[],
  aspect: number,
  library: FruitMeshLibrary,
  skins: readonly StandardMaterial[],
): void {
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    const visual = visuals[index];
    if (!slot) {
      continue;
    }
    if (!visual) {
      hide(slot.entity);
      continue;
    }
    assignWhole(slot, fruitKindIndex(visual.fruitId), library, skins);
    const scale = sphereScaleForGameplayRadius(
      visual.colliderRadius,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(slot.entity);
      continue;
    }
    showAt(slot.entity, world, scale, targetPlaneZ);
  }
}

function placeHitFeedback(
  slots: readonly HitSlot[],
  visuals: readonly HitFeedbackVisual[],
  aspect: number,
  library: FruitMeshLibrary,
  skins: readonly StandardMaterial[],
  flesh: readonly StandardMaterial[],
): void {
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    const visual = visuals[index];
    if (!slot) {
      continue;
    }
    if (!visual) {
      hide(slot.halfA.entity);
      hide(slot.halfB.entity);
      continue;
    }
    const kind = fruitKindIndex(visual.fruitId);
    assignHalf(slot.halfA, kind, library, skins, flesh);
    assignHalf(slot.halfB, kind, library, skins, flesh);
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
      hide(slot.halfA.entity);
      hide(slot.halfB.entity);
      continue;
    }
    showAt(slot.halfA.entity, worldA, scale, slicePlaneZ);
    showAt(slot.halfB.entity, worldB, { x: -scale.x, y: scale.y, z: scale.z }, slicePlaneZ);
  }
}

function placeFlashes(
  entities: readonly Entity[],
  visuals: readonly HitFeedbackVisual[],
  nowMs: number,
  aspect: number,
): void {
  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index];
    const visual = visuals[index];
    if (!entity) {
      continue;
    }
    const ageMs = visual ? feedbackAgeMs(visual.hideAtMs, nowMs, hitFeedbackDurationMs) : null;
    if (!visual || ageMs === null || ageMs < 0 || ageMs > flashDurationMs) {
      hide(entity);
      continue;
    }
    const scale = sphereScaleForGameplayRadius(
      visual.colliderRadius * flashRadiusScale,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(entity);
      continue;
    }
    showAt(entity, world, scale, flashPlaneZ);
  }
}

function placeSparks(
  entities: readonly Entity[],
  visuals: readonly HitFeedbackVisual[],
  nowMs: number,
  aspect: number,
): void {
  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index];
    if (!entity) {
      continue;
    }
    const visual = visuals[Math.floor(index / sparksPerHit)];
    const ageMs = visual ? feedbackAgeMs(visual.hideAtMs, nowMs, hitFeedbackDurationMs) : null;
    if (!visual || ageMs === null || ageMs < 0 || ageMs > sparkDurationMs) {
      hide(entity);
      continue;
    }
    const offset = sparkOffset(index, ageMs, sparkSpeedPerMs);
    if (!offset) {
      hide(entity);
      continue;
    }
    const position = { x: visual.position.x + offset.x, y: visual.position.y + offset.y };
    if (!isFiniteVec(position)) {
      hide(entity);
      continue;
    }
    const scale = sphereScaleForGameplayRadius(
      sparkMarkerRadius,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(position, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(entity);
      continue;
    }
    showAt(entity, world, scale, sparkPlaneZ);
  }
}

function placeTrail(entities: readonly Entity[], points: readonly TrailPoint[], aspect: number): void {
  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index];
    const point = points[index];
    if (!entity) {
      continue;
    }
    if (!point) {
      hide(entity);
      continue;
    }
    const fade = points.length > 0 ? (index + 1) / points.length : 1;
    const scale = sphereScaleForGameplayRadius(
      trailMarkerRadius * (0.45 + 0.55 * fade),
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(point, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(entity);
      continue;
    }
    showAt(entity, world, scale, trailPlaneZ);
  }
}

function placePointer(
  entity: Entity,
  visual: { visible: boolean; position: { x: number; y: number } | null },
  aspect: number,
): void {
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
  showAt(entity, world, scale, pointerPlaneZ);
}

function assignWhole(
  slot: WholeSlot,
  kind: number,
  library: FruitMeshLibrary,
  skins: readonly StandardMaterial[],
): void {
  if (slot.kind === kind) {
    return;
  }
  const mesh = library.whole[kind];
  const material = skins[kind];
  if (!mesh || !material) {
    return;
  }
  slot.kind = kind;
  slot.skin.mesh = mesh;
  slot.skin.material = material;
}

function assignHalf(
  slot: HalfSlot,
  kind: number,
  library: FruitMeshLibrary,
  skins: readonly StandardMaterial[],
  flesh: readonly StandardMaterial[],
): void {
  if (slot.kind === kind) {
    return;
  }
  const skinMesh = library.halfSkin[kind];
  const fleshMesh = library.halfFlesh[kind];
  const skinMaterial = skins[kind];
  const fleshMaterial = flesh[kind];
  if (!skinMesh || !fleshMesh || !skinMaterial || !fleshMaterial) {
    return;
  }
  slot.kind = kind;
  slot.skin.mesh = skinMesh;
  slot.skin.material = skinMaterial;
  slot.flesh.mesh = fleshMesh;
  slot.flesh.material = fleshMaterial;
}

function showAt(
  entity: Entity,
  world: WorldPoint,
  scale: { x: number; y: number; z: number },
  z: number,
): void {
  entity.enabled = true;
  entity.setLocalPosition(world.x, world.y, z);
  entity.setLocalScale(scale.x, scale.y, scale.z);
}

function hide(entity: Entity): void {
  entity.enabled = false;
}

/** Enabled whole-fruit entities. This count is not a collision result. */
function countWholes(slots: readonly WholeSlot[]): number {
  let count = 0;
  for (const slot of slots) {
    if (slot.entity.enabled) {
      count += 1;
    }
  }
  return count;
}

/** Slots whose two halves are both showing. This count is not a collision result. */
function countSplitPairs(slots: readonly HitSlot[]): number {
  let count = 0;
  for (const slot of slots) {
    if (slot.halfA.entity.enabled && slot.halfB.entity.enabled) {
      count += 1;
    }
  }
  return count;
}

function createWhole(
  name: string,
  library: FruitMeshLibrary,
  skins: readonly StandardMaterial[],
  app: AppBase,
): WholeSlot {
  const mesh = library.whole[0];
  const material = skins[0];
  if (!mesh || !material) {
    throw new Error('PlayCanvas fruit art is missing the apple mesh');
  }
  const entity = new Entity(name);
  const skin = new MeshInstance(mesh, material, entity);
  entity.addComponent('render', { meshInstances: [skin] });
  disableShadows(entity, name);
  entity.enabled = false;
  app.root.addChild(entity);
  return { entity, skin, kind: 0 };
}

function createHalf(
  name: string,
  library: FruitMeshLibrary,
  skins: readonly StandardMaterial[],
  fleshMaterials: readonly StandardMaterial[],
  app: AppBase,
): HalfSlot {
  const skinMesh = library.halfSkin[0];
  const fleshMesh = library.halfFlesh[0];
  const skinMaterial = skins[0];
  const fleshMaterial = fleshMaterials[0];
  if (!skinMesh || !fleshMesh || !skinMaterial || !fleshMaterial) {
    throw new Error('PlayCanvas fruit art is missing a sliced half');
  }
  const entity = new Entity(name);
  const skin = new MeshInstance(skinMesh, skinMaterial, entity);
  const flesh = new MeshInstance(fleshMesh, fleshMaterial, entity);
  entity.addComponent('render', { meshInstances: [skin, flesh] });
  disableShadows(entity, name);
  entity.enabled = false;
  app.root.addChild(entity);
  return { entity, skin, flesh, kind: 0 };
}

function createSphere(name: string, material: StandardMaterial, app: AppBase): Entity {
  const entity = new Entity(name);
  entity.addComponent('render', { type: 'sphere' });
  disableShadows(entity, name);
  const render = entity.render;
  if (!render) {
    throw new Error(`PlayCanvas did not attach a render component to ${name}`);
  }
  render.material = material;
  entity.enabled = false;
  app.root.addChild(entity);
  return entity;
}

function disableShadows(entity: Entity, name: string): void {
  const render = entity.render;
  if (!render) {
    throw new Error(`PlayCanvas did not attach a render component to ${name}`);
  }
  render.castShadows = false;
  render.receiveShadows = false;
}

function createFlatMaterial(rgb: { r: number; g: number; b: number }): StandardMaterial {
  const material = new StandardMaterial();
  material.diffuse = new Color(rgb.r, rgb.g, rgb.b);
  material.emissive = new Color(rgb.r, rgb.g, rgb.b);
  material.useLighting = false;
  material.cull = CULLFACE_NONE;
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

function readUnmaskedRenderer(device: GraphicsDevice): string | null {
  const candidate = device as GraphicsDevice & { unmaskedRenderer?: unknown };
  const value = candidate.unmaskedRenderer;
  return typeof value === 'string' ? value : null;
}

function isGraphicsDevice(value: unknown): value is GraphicsDevice {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { deviceType?: unknown; destroy?: unknown };
  return typeof candidate.deviceType === 'string' && typeof candidate.destroy === 'function';
}
