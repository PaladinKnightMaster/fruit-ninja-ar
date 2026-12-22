import type { FruitState, GameEvent, PointerState } from '@camera-slice/contracts';
import {
  AppBase,
  AppOptions,
  BLEND_NORMAL,
  CULLFACE_NONE,
  CameraComponentSystem,
  Color,
  DEVICETYPE_WEBGL2,
  Entity,
  LightComponentSystem,
  MeshInstance,
  PROJECTION_ORTHOGRAPHIC,
  RESOLUTION_AUTO,
  RenderComponentSystem,
  StandardMaterial,
  createGraphicsDevice,
} from 'playcanvas';
import type { GraphicsDevice, Texture } from 'playcanvas';
import {
  feedbackAgeMs,
  shockwaveScaleFactor,
  sliceHalfPose,
  sparkOffset,
  sparkScaleFactor,
  splatterScaleFactor,
} from './effects';
import { graphicsBackendLabel } from './graphics-backend';
import { fruitKindIndex } from './fruit-art';
import { createFruitMeshLibrary } from './fruit-meshes';
import type { FruitMeshLibrary } from './fruit-meshes';
import {
  gameplayToWorld,
  isFiniteVec,
  sphereScaleForGameplayRadius,
} from './gameplay-space';
import type { WorldPoint } from './gameplay-space';
import {
  colliderRadiusFor,
  motionForFruit,
  presentActiveFruits,
  presentHitFeedback,
  presentPointer,
} from './present';
import type { ActiveFruitVisual, HitFeedbackVisual } from './present';
import {
  backdropPlaneZ,
  backdropSlotName,
  backgroundColor,
  bladePaletteForStreak,
  bladeStyleIds,
  bladeStyles,
  cameraDistance,
  cameraParallaxOffset,
  comboPointerColor,
  comboTrailColor,
  flashColor,
  flashDurationMs,
  flashPlaneZ,
  flashRadiusScale,
  flashSlotNames,
  fruitFleshColors,
  fruitJuiceColors,
  fruitSkinColors,
  fruitSlotNames,
  hitFeedbackDurationMs,
  hitFeedbackRadius,
  hitSlotNames,
  orthoHalfHeight,
  pointerMarkerRadius,
  pointerPlaneZ,
  pointerSlotName,
  primitiveSphereRadius,
  slicePlaneZ,
  sparkColor,
  sparkDurationMs,
  sparkMarkerRadius,
  sparkPlaneZ,
  sparkSlotNames,
  sparksPerHit,
  splatterPlaneZ,
  splatterRadiusScale,
  splatterSlotNames,
  targetPlaneZ,
  trailMarkerRadius,
  trailPlaneZ,
  trailSlotNames,
} from './scene-config';
import type { BladeStyleId } from './scene-config';
import { createSliceAudio } from './slice-audio';
import { presentSlashTrail, trailSegmentPose } from './slash-trail';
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
  /** Optional active combo streak (`>= 2` shifts the blade ribbon to fiery gold). */
  comboStreak?: number;
  /** Optional equipped Dojo blade style (`steel`, `bamboo`, `sakura`, `frost`, `dragon`). */
  bladeStyle?: BladeStyleId;
  /** Optional secondary hand pointer when Dual-Blade Beta mode (`numHands: 2`, ADR-020) is active. */
  secondaryPointer?: PointerState | null;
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
  /** Mute or unmute all synthesized gameplay audio cues. */
  setAudioMuted(muted: boolean): void;
  /** True when synthesized gameplay audio is muted. */
  audioMuted(): boolean;
  /** Optional presentation audio cues for round start, combo bonus, countdown, and round end. */
  playRoundStart(): void;
  playComboFanfare(comboSize: number): void;
  playCountdownTick(secondsLeft: number): void;
  playRoundEnd(reason: 'manual' | 'strikes' | 'time-up', isNewBest?: boolean): void;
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

interface SplatterSlot {
  entity: Entity;
  decal: MeshInstance;
  kind: number;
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
    options.componentSystems = [RenderComponentSystem, CameraComponentSystem, LightComponentSystem];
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

    const keyLight = new Entity('light-key');
    keyLight.addComponent('light', {
      type: 'directional',
      color: new Color(1, 0.98, 0.92),
      intensity: 1.15,
      castShadows: false,
    });
    // PlayCanvas directional lights shine along local -Y (0, -1, 0). Rotating
    // by +55 deg around X maps (0, -1, 0) to (0, -cos 55, -sin 55), shining
    // down and into -Z onto the +Z camera-facing side of the fruit.
    keyLight.setLocalEulerAngles(55, 0, -25);
    app.root.addChild(keyLight);

    const fillLight = new Entity('light-fill');
    fillLight.addComponent('light', {
      type: 'directional',
      color: new Color(0.82, 0.9, 1),
      intensity: 0.55,
      castShadows: false,
    });
    fillLight.setLocalEulerAngles(115, 0, 30);
    app.root.addChild(fillLight);

    const library = createFruitMeshLibrary(device);
    const skinMaterials = fruitSkinColors.map((color, index) =>
      createShadedMaterial(color, {
        diffuseScale: 0.72,
        emissiveScale: 0.54,
        specular: { r: 0.48, g: 0.45, b: 0.4 },
        shininess: 64,
        texture: library.skinTextures[index],
      }),
    );
    const fleshMaterials = fruitFleshColors.map((color, index) =>
      createShadedMaterial(color, {
        diffuseScale: 0.56,
        emissiveScale: 0.64,
        specular: { r: 0.25, g: 0.23, b: 0.18 },
        shininess: 36,
        texture: library.fleshTextures[index],
      }),
    );
    const splatterMaterials = library.splatterTextures.map((texture) =>
      createSplatterMaterial(texture),
    );
    const backdropMaterial = createBackdropMaterial(library.dojoWoodTexture);
    const juiceSparkMaterials = fruitJuiceColors.map((color) => createFlatMaterial(color));
    const stylePointerMaterials = Object.fromEntries(
      bladeStyleIds.map((id) => [id, createFlatMaterial(bladeStyles[id].pointerColor)]),
    ) as Record<BladeStyleId, StandardMaterial>;
    const styleTrailMaterials = Object.fromEntries(
      bladeStyleIds.map((id) => [
        id,
        createGlowMaterial(library.bladeGlowTexture, bladeStyles[id].trailColor),
      ]),
    ) as Record<BladeStyleId, StandardMaterial>;
    const comboPointerMaterial = createFlatMaterial(comboPointerColor);
    const comboTrailMaterial = createGlowMaterial(library.bladeGlowTexture, comboTrailColor);
    const flashMaterial = createGlowMaterial(library.shockwaveRingTexture, flashColor);
    const sparkMaterial = createFlatMaterial(sparkColor);
    const backdrop = createBackdrop(backdropSlotName, library, backdropMaterial, app);
    const fruitSlots = fruitSlotNames.map((name) => createWhole(name, library, skinMaterials, app));
    const hitSlots: HitSlot[] = hitSlotNames.map(([nameA, nameB]) => ({
      halfA: createHalf(nameA, library, skinMaterials, fleshMaterials, app),
      halfB: createHalf(nameB, library, skinMaterials, fleshMaterials, app),
    }));
    const splatterSlots = splatterSlotNames.map((name) =>
      createSplatter(name, library, splatterMaterials, app),
    );
    const pointer = createSphere(pointerSlotName, stylePointerMaterials.steel, app);
    const secondaryPointer = createSphere('pointer-secondary', stylePointerMaterials.bamboo, app);
    const trailEntities = trailSlotNames.map((name) =>
      createDisc(name, library, styleTrailMaterials.steel, app),
    );
    const flashEntities = flashSlotNames.map((name) =>
      createDisc(name, library, flashMaterial, app),
    );
    const sparkEntities = sparkSlotNames.map((name) => createSphere(name, sparkMaterial, app));

    let activeVisuals: readonly ActiveFruitVisual[] = [];
    let hitVisuals: readonly HitFeedbackVisual[] = [];
    let trail: TrailPoint[] = [];
    let secondaryTrail: TrailPoint[] = [];
    let smoothedParallaxX = 0;
    let smoothedParallaxY = 0;
    let bombShakeUntilMs = 0;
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
      hide(backdrop);
      for (const slot of fruitSlots) {
        hide(slot.entity);
      }
      for (const slot of hitSlots) {
        hide(slot.halfA.entity);
        hide(slot.halfB.entity);
      }
      hide(pointer);
      hide(secondaryPointer);
      for (const entity of trailEntities) {
        hide(entity);
      }
      for (const entity of flashEntities) {
        hide(entity);
      }
      for (const slot of splatterSlots) {
        hide(slot.entity);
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
        (fruitId) => motionForFruit(fruitId, activeVisuals, previousActive),
      );
      const hasSecondary = frame.secondaryPointer != null;
      const primaryTrailCap = hasSecondary
        ? Math.floor(trailEntities.length / 2)
        : trailEntities.length;
      const secondaryTrailCap = trailEntities.length - primaryTrailCap;
      trail = presentSlashTrail(trail, frame.pointer, primaryTrailCap);
      secondaryTrail = hasSecondary
        ? presentSlashTrail(secondaryTrail, frame.secondaryPointer ?? null, secondaryTrailCap)
        : [];
      try {
        sliceAudio.playEvents(frame.events);
        sliceAudio.playWhoosh(frame.pointer, frame.bladeStyle);
        if (frame.secondaryPointer) {
          sliceAudio.playWhoosh(frame.secondaryPointer, frame.bladeStyle);
        }
        let spawnedCount = 0;
        let missedCount = 0;
        for (const event of frame.events) {
          if (event.type === 'fruit-spawned') {
            spawnedCount += 1;
          } else if (event.type === 'fruit-missed') {
            missedCount += 1;
          }
        }
        if (spawnedCount > 0) {
          sliceAudio.playToss(spawnedCount);
        }
        if (missedCount > 0) {
          sliceAudio.playMiss();
        }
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
      for (const event of frame.events) {
        if (
          event.type === 'fruit-sliced' &&
          fruitKindIndex(event.payload.fruitId) === 5
        ) {
          bombShakeUntilMs = frame.nowMs + 260;
        }
      }
      const targetParallax = cameraParallaxOffset(frame.pointer, viewAspect);
      smoothedParallaxX += (targetParallax.x - smoothedParallaxX) * 0.14;
      smoothedParallaxY += (targetParallax.y - smoothedParallaxY) * 0.14;
      let shakeX = 0;
      let shakeY = 0;
      if (frame.nowMs < bombShakeUntilMs) {
        const decay = (bombShakeUntilMs - frame.nowMs) / 260;
        const mag = 0.014 * decay;
        shakeX = Math.sin(frame.nowMs * 0.095) * mag;
        shakeY = Math.cos(frame.nowMs * 0.125) * mag;
      }
      camera.setLocalPosition(smoothedParallaxX + shakeX, smoothedParallaxY + shakeY, cameraDistance);
      const equippedStyle: BladeStyleId = frame.bladeStyle ?? 'steel';
      const bladePalette = bladePaletteForStreak(frame.comboStreak ?? 0, equippedStyle);
      const activeTrailMaterial = bladePalette.comboActive
        ? comboTrailMaterial
        : styleTrailMaterials[equippedStyle];
      const activePointerMaterial = bladePalette.comboActive
        ? comboPointerMaterial
        : stylePointerMaterials[equippedStyle];
      placeBackdrop(backdrop, viewAspect);
      placeActiveFruits(fruitSlots, activeVisuals, viewAspect, library, skinMaterials);
      placeHitFeedback(hitSlots, hitVisuals, frame.nowMs, viewAspect, library, skinMaterials, fleshMaterials);
      placeSplatters(splatterSlots, hitVisuals, frame.nowMs, viewAspect, splatterMaterials);
      placeFlashes(flashEntities, hitVisuals, frame.nowMs, viewAspect);
      placeSparks(sparkEntities, hitVisuals, frame.nowMs, viewAspect, juiceSparkMaterials, sparkMaterial);
      if (hasSecondary) {
        placeTrail(
          trailEntities.slice(0, primaryTrailCap),
          trail,
          viewAspect,
          activeTrailMaterial,
          bladePalette.widthBoost,
        );
        placeTrail(
          trailEntities.slice(primaryTrailCap),
          secondaryTrail,
          viewAspect,
          activeTrailMaterial,
          bladePalette.widthBoost,
        );
      } else {
        placeTrail(
          trailEntities,
          trail,
          viewAspect,
          activeTrailMaterial,
          bladePalette.widthBoost,
        );
      }
      placePointer(
        pointer,
        presentPointer(frame.pointer, frame.nowMs),
        viewAspect,
        frame.pointer?.slashActive === true,
        activePointerMaterial,
      );
      placePointer(
        secondaryPointer,
        presentPointer(frame.secondaryPointer ?? null, frame.nowMs),
        viewAspect,
        frame.secondaryPointer?.slashActive === true,
        activePointerMaterial,
      );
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
      setAudioMuted(muted: boolean): void {
        sliceAudio.setMuted(muted);
      },
      audioMuted(): boolean {
        return sliceAudio.muted();
      },
      playRoundStart(): void {
        if (disposed) {
          return;
        }
        sliceAudio.playRoundStart();
      },
      playComboFanfare(comboSize: number): void {
        if (disposed) {
          return;
        }
        sliceAudio.playComboFanfare(comboSize);
      },
      playCountdownTick(secondsLeft: number): void {
        if (disposed) {
          return;
        }
        sliceAudio.playCountdownTick(secondsLeft);
      },
      playRoundEnd(reason: 'manual' | 'strikes' | 'time-up', isNewBest = false): void {
        if (disposed) {
          return;
        }
        sliceAudio.playRoundEnd(reason, isNewBest);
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
          ...splatterMaterials,
          ...juiceSparkMaterials,
          ...Object.values(stylePointerMaterials),
          ...Object.values(styleTrailMaterials),
          backdropMaterial,
          comboPointerMaterial,
          comboTrailMaterial,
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

function placeBackdrop(entity: Entity, aspect: number): void {
  const worldHeight = orthoHalfHeight * 2;
  const worldWidth = worldHeight * aspect;
  showAt(
    entity,
    { x: 0, y: 0 },
    { x: worldWidth, y: worldHeight, z: 1 },
    backdropPlaneZ,
  );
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
    assignWhole(slot, fruitKindIndex(visual.fruitId, visual.fruitType), library, skins);
    const isBoss = visual.fruitType === 'boss' || visual.fruitId.startsWith('boss-');
    const pulse = isBoss ? 1 + 0.05 * Math.sin(visual.rotation * 6) : 1;
    const scale = sphereScaleForGameplayRadius(
      visual.colliderRadius * pulse,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(slot.entity);
      continue;
    }
    showAt(slot.entity, world, uniformFruitScale(scale), targetPlaneZ);
    const deg = (visual.rotation * 180) / Math.PI;
    slot.entity.setLocalEulerAngles(deg * 0.35, deg * 0.25, deg);
  }
}

function placeHitFeedback(
  slots: readonly HitSlot[],
  visuals: readonly HitFeedbackVisual[],
  nowMs: number,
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
    const kind = fruitKindIndex(visual.fruitId, visual.fruitType);
    assignHalf(slot.halfA, kind, library, skins, flesh);
    assignHalf(slot.halfB, kind, library, skins, flesh);
    const scale = sphereScaleForGameplayRadius(
      visual.colliderRadius,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const rawAge = feedbackAgeMs(visual.hideAtMs, nowMs, hitFeedbackDurationMs);
    const ageMs = rawAge !== null && rawAge >= 0 ? rawAge : 0;
    const pose = sliceHalfPose(visual, ageMs);
    if (!pose) {
      hide(slot.halfA.entity);
      hide(slot.halfB.entity);
      continue;
    }
    const worldA = gameplayToWorld(pose.centerA, aspect, orthoHalfHeight);
    const worldB = gameplayToWorld(pose.centerB, aspect, orthoHalfHeight);
    if (!scale || !worldA || !worldB) {
      hide(slot.halfA.entity);
      hide(slot.halfB.entity);
      continue;
    }
    const halfScale = uniformFruitScale(scale);
    showAt(slot.halfA.entity, worldA, halfScale, slicePlaneZ);
    slot.halfA.entity.setLocalEulerAngles(pose.tiltDeg, pose.tiltDeg * 0.5, pose.angleDegA);
    showAt(slot.halfB.entity, worldB, halfScale, slicePlaneZ);
    slot.halfB.entity.setLocalEulerAngles(-pose.tiltDeg, -pose.tiltDeg * 0.5, pose.angleDegB);
  }
}

function uniformFruitScale(scale: { x: number; y: number; z: number }): {
  x: number;
  y: number;
  z: number;
} {
  const uniform = Math.sqrt(scale.x * scale.y);
  return { x: uniform, y: uniform, z: uniform };
}

function orientedScale(
  scale: { x: number; y: number; z: number },
  angleDeg: number,
): { x: number; y: number; z: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: Math.hypot(scale.x * cos, scale.y * sin),
    y: Math.hypot(scale.x * sin, scale.y * cos),
    z: scale.z,
  };
}

function placeSplatters(
  slots: readonly SplatterSlot[],
  visuals: readonly HitFeedbackVisual[],
  nowMs: number,
  aspect: number,
  splatters: readonly StandardMaterial[],
): void {
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    const visual = visuals[index];
    if (!slot) {
      continue;
    }
    const ageMs = visual ? feedbackAgeMs(visual.hideAtMs, nowMs, hitFeedbackDurationMs) : null;
    const factor =
      ageMs !== null ? splatterScaleFactor(ageMs, hitFeedbackDurationMs) : null;
    if (!visual || factor === null) {
      hide(slot.entity);
      continue;
    }
    assignSplatter(slot, fruitKindIndex(visual.fruitId, visual.fruitType), splatters);
    const baseScale = sphereScaleForGameplayRadius(
      visual.colliderRadius * splatterRadiusScale * factor,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
    if (!baseScale || !world) {
      hide(slot.entity);
      continue;
    }
    const cutDx = visual.slashDirection.x * aspect;
    const cutDy = -visual.slashDirection.y;
    const cutAngleDeg =
      Math.hypot(cutDx, cutDy) > 0 ? (Math.atan2(cutDy, cutDx) * 180) / Math.PI : 0;
    const aligned = orientedScale(baseScale, cutAngleDeg);
    showAt(
      slot.entity,
      world,
      { x: aligned.x * 1.18, y: aligned.y * 0.92, z: aligned.z },
      splatterPlaneZ,
    );
    slot.entity.setLocalEulerAngles(0, 0, cutAngleDeg);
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
    const ringFactor =
      ageMs !== null ? shockwaveScaleFactor(ageMs, flashDurationMs) : null;
    if (!visual || ageMs === null || ringFactor === null) {
      hide(entity);
      continue;
    }
    const baseScale = sphereScaleForGameplayRadius(
      visual.colliderRadius * flashRadiusScale * ringFactor,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
    if (!baseScale || !world) {
      hide(entity);
      continue;
    }
    const fade = 1 - ageMs / flashDurationMs;
    const cutDx = visual.slashDirection.x * aspect;
    const cutDy = -visual.slashDirection.y;
    const cutAngleDeg =
      Math.hypot(cutDx, cutDy) > 0 ? (Math.atan2(cutDy, cutDx) * 180) / Math.PI : 0;
    const aligned = orientedScale(baseScale, cutAngleDeg);
    const streakScale = {
      x: aligned.x * (0.95 + 0.18 * fade),
      y: aligned.y * (0.58 + 0.24 * fade),
      z: aligned.z * (0.58 + 0.24 * fade),
    };
    showAt(entity, world, streakScale, flashPlaneZ);
    entity.setLocalEulerAngles(0, 0, cutAngleDeg);
  }
}

function placeSparks(
  entities: readonly Entity[],
  visuals: readonly HitFeedbackVisual[],
  nowMs: number,
  aspect: number,
  juiceMaterials: readonly StandardMaterial[],
  fallbackMaterial: StandardMaterial,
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
    const offset = sparkOffset(visual, index, ageMs);
    const factor = sparkScaleFactor(ageMs, sparkDurationMs);
    if (!offset || factor === null) {
      hide(entity);
      continue;
    }
    const position = { x: visual.position.x + offset.x, y: visual.position.y + offset.y };
    if (!isFiniteVec(position)) {
      hide(entity);
      continue;
    }
    const scale = sphereScaleForGameplayRadius(
      sparkMarkerRadius * factor,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(position, aspect, orthoHalfHeight);
    if (!scale || !world) {
      hide(entity);
      continue;
    }
    if (entity.render) {
      entity.render.material =
        juiceMaterials[fruitKindIndex(visual.fruitId, visual.fruitType)] ?? fallbackMaterial;
    }
    showAt(entity, world, scale, sparkPlaneZ);
  }
}

function placeTrail(
  entities: readonly Entity[],
  points: readonly TrailPoint[],
  aspect: number,
  material: StandardMaterial,
  widthBoost = 1,
): void {
  for (let index = 0; index < entities.length; index += 1) {
    const entity = entities[index];
    if (!entity) {
      continue;
    }
    const pose = trailSegmentPose(points, index, aspect);
    if (!pose) {
      hide(entity);
      continue;
    }
    const baseScale = sphereScaleForGameplayRadius(
      trailMarkerRadius * (0.48 + 0.72 * pose.taper) * widthBoost,
      aspect,
      orthoHalfHeight,
      primitiveSphereRadius,
    );
    const world = gameplayToWorld(pose.midpoint, aspect, orthoHalfHeight);
    if (!baseScale || !world) {
      hide(entity);
      continue;
    }
    if (entity.render) {
      entity.render.material = material;
    }
    const worldSegmentScale = (pose.length * orthoHalfHeight * 2) / primitiveSphereRadius;
    const segmentScale = {
      x: Math.max(baseScale.x, worldSegmentScale + baseScale.y * 0.85),
      y: baseScale.y * 1.15,
      z: baseScale.z,
    };
    showAt(entity, world, segmentScale, trailPlaneZ);
    entity.setLocalEulerAngles(0, 0, pose.angleDeg);
  }
}

function placePointer(
  entity: Entity,
  visual: { visible: boolean; position: { x: number; y: number } | null },
  aspect: number,
  slashActive = false,
  material?: StandardMaterial,
): void {
  if (!visual.visible || !visual.position) {
    hide(entity);
    return;
  }
  const world = gameplayToWorld(visual.position, aspect, orthoHalfHeight);
  const scale = sphereScaleForGameplayRadius(
    pointerMarkerRadius * (slashActive ? 1.28 : 1),
    aspect,
    orthoHalfHeight,
    primitiveSphereRadius,
  );
  if (!world || !scale) {
    hide(entity);
    return;
  }
  if (material && entity.render) {
    entity.render.material = material;
  }
  showAt(entity, world, uniformFruitScale(scale), pointerPlaneZ);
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

function assignSplatter(
  slot: SplatterSlot,
  kind: number,
  splatters: readonly StandardMaterial[],
): void {
  if (slot.kind === kind) {
    return;
  }
  const material = splatters[kind];
  if (!material) {
    return;
  }
  slot.kind = kind;
  slot.decal.material = material;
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

function createSplatter(
  name: string,
  library: FruitMeshLibrary,
  splatterMaterials: readonly StandardMaterial[],
  app: AppBase,
): SplatterSlot {
  const material = splatterMaterials[0];
  if (!material) {
    throw new Error('PlayCanvas fruit art is missing a splatter material');
  }
  const entity = new Entity(name);
  const decal = new MeshInstance(library.splatterDisc, material, entity);
  entity.addComponent('render', { meshInstances: [decal] });
  disableShadows(entity, name);
  entity.enabled = false;
  app.root.addChild(entity);
  return { entity, decal, kind: 0 };
}

function createBackdrop(
  name: string,
  library: FruitMeshLibrary,
  material: StandardMaterial,
  app: AppBase,
): Entity {
  const entity = new Entity(name);
  const quad = new MeshInstance(library.backdropQuad, material, entity);
  entity.addComponent('render', { meshInstances: [quad] });
  disableShadows(entity, name);
  entity.enabled = false;
  app.root.addChild(entity);
  return entity;
}

function createDisc(
  name: string,
  library: FruitMeshLibrary,
  material: StandardMaterial,
  app: AppBase,
): Entity {
  const entity = new Entity(name);
  const disc = new MeshInstance(library.splatterDisc, material, entity);
  entity.addComponent('render', { meshInstances: [disc] });
  disableShadows(entity, name);
  entity.enabled = false;
  app.root.addChild(entity);
  return entity;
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

function createShadedMaterial(
  rgb: { r: number; g: number; b: number },
  options: {
    diffuseScale: number;
    emissiveScale: number;
    specular: { r: number; g: number; b: number };
    shininess: number;
    texture?: Texture | undefined;
  },
): StandardMaterial {
  const material = new StandardMaterial();
  if (options.texture) {
    material.diffuse = new Color(options.diffuseScale, options.diffuseScale, options.diffuseScale);
    material.emissive = new Color(options.emissiveScale, options.emissiveScale, options.emissiveScale);
    material.diffuseMap = options.texture;
    material.emissiveMap = options.texture;
  } else {
    material.diffuse = new Color(
      rgb.r * options.diffuseScale,
      rgb.g * options.diffuseScale,
      rgb.b * options.diffuseScale,
    );
    material.emissive = new Color(
      rgb.r * options.emissiveScale,
      rgb.g * options.emissiveScale,
      rgb.b * options.emissiveScale,
    );
  }
  material.specular = new Color(options.specular.r, options.specular.g, options.specular.b);
  material.shininess = options.shininess;
  material.useLighting = true;
  material.cull = CULLFACE_NONE;
  material.update();
  return material;
}

function createSplatterMaterial(texture: Texture): StandardMaterial {
  const material = new StandardMaterial();
  material.diffuse = new Color(1, 1, 1);
  material.emissive = new Color(1, 1, 1);
  material.emissiveMap = texture;
  material.opacityMap = texture;
  material.opacityMapChannel = 'a';
  material.blendType = BLEND_NORMAL;
  material.depthWrite = false;
  material.useLighting = false;
  material.cull = CULLFACE_NONE;
  material.update();
  return material;
}

function createGlowMaterial(
  texture: Texture,
  rgb: { r: number; g: number; b: number },
): StandardMaterial {
  const material = new StandardMaterial();
  material.diffuse = new Color(rgb.r, rgb.g, rgb.b);
  material.emissive = new Color(rgb.r, rgb.g, rgb.b);
  material.emissiveMap = texture;
  material.opacityMap = texture;
  material.opacityMapChannel = 'a';
  material.blendType = BLEND_NORMAL;
  material.depthWrite = false;
  material.useLighting = false;
  material.cull = CULLFACE_NONE;
  material.update();
  return material;
}

function createBackdropMaterial(texture: Texture): StandardMaterial {
  const material = new StandardMaterial();
  material.diffuse = new Color(1, 1, 1);
  material.emissive = new Color(1, 1, 1);
  material.emissiveMap = texture;
  material.useLighting = false;
  material.cull = CULLFACE_NONE;
  material.update();
  return material;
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
