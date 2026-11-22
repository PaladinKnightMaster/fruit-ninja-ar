import {
  ADDRESS_CLAMP_TO_EDGE,
  ADDRESS_REPEAT,
  FILTER_LINEAR,
  Mesh,
  PIXELFORMAT_RGBA8,
  Texture,
} from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import {
  authoredBackdropQuad,
  authoredFruit,
  authoredSplatterDisc,
  fruitKindCount,
} from './fruit-art';
import type { AuthoredMeshData } from './fruit-art';
import {
  authoredBladeGlowTexture,
  authoredDojoWoodTexture,
  authoredFruitTextures,
  authoredShockwaveRingTexture,
} from './fruit-textures';
import type { RgbaTextureData } from './fruit-textures';

/** GPU copies of the authored fruit states and procedural textures. Created once with the scene. */
export interface FruitMeshLibrary {
  whole: Mesh[];
  halfSkin: Mesh[];
  halfFlesh: Mesh[];
  splatterDisc: Mesh;
  backdropQuad: Mesh;
  skinTextures: Texture[];
  fleshTextures: Texture[];
  splatterTextures: Texture[];
  dojoWoodTexture: Texture;
  bladeGlowTexture: Texture;
  shockwaveRingTexture: Texture;
  release(): void;
}

export function createFruitMeshLibrary(device: GraphicsDevice): FruitMeshLibrary {
  const whole: Mesh[] = [];
  const halfSkin: Mesh[] = [];
  const halfFlesh: Mesh[] = [];
  const skinTextures: Texture[] = [];
  const fleshTextures: Texture[] = [];
  const splatterTextures: Texture[] = [];
  const splatterDisc = uploadAuthoredMesh(device, authoredSplatterDisc());
  const backdropQuad = uploadAuthoredMesh(device, authoredBackdropQuad());
  const dojoWoodTexture = uploadRgbaTexture(device, authoredDojoWoodTexture(), ADDRESS_CLAMP_TO_EDGE);
  const bladeGlowTexture = uploadRgbaTexture(device, authoredBladeGlowTexture(), ADDRESS_CLAMP_TO_EDGE);
  const shockwaveRingTexture = uploadRgbaTexture(
    device,
    authoredShockwaveRingTexture(),
    ADDRESS_CLAMP_TO_EDGE,
  );
  for (let kind = 0; kind < fruitKindCount; kind += 1) {
    const art = authoredFruit(kind);
    const textures = authoredFruitTextures(kind);
    whole.push(uploadAuthoredMesh(device, art.whole));
    halfSkin.push(uploadAuthoredMesh(device, art.halfSkin));
    halfFlesh.push(uploadAuthoredMesh(device, art.halfFlesh));
    skinTextures.push(uploadRgbaTexture(device, textures.skin, ADDRESS_REPEAT));
    fleshTextures.push(uploadRgbaTexture(device, textures.flesh, ADDRESS_CLAMP_TO_EDGE));
    splatterTextures.push(uploadRgbaTexture(device, textures.splatter, ADDRESS_CLAMP_TO_EDGE));
  }
  return {
    whole,
    halfSkin,
    halfFlesh,
    splatterDisc,
    backdropQuad,
    skinTextures,
    fleshTextures,
    splatterTextures,
    dojoWoodTexture,
    bladeGlowTexture,
    shockwaveRingTexture,
    release(): void {
      for (const mesh of [...whole, ...halfSkin, ...halfFlesh, splatterDisc, backdropQuad]) {
        releaseAuthoredMesh(mesh);
      }
      for (const texture of [
        ...skinTextures,
        ...fleshTextures,
        ...splatterTextures,
        dojoWoodTexture,
        bladeGlowTexture,
        shockwaveRingTexture,
      ]) {
        texture.destroy();
      }
    },
  };
}

function uploadAuthoredMesh(device: GraphicsDevice, data: AuthoredMeshData): Mesh {
  const mesh = new Mesh(device);
  mesh.setPositions(data.positions);
  mesh.setNormals(data.normals);
  mesh.setUvs(0, data.uvs);
  mesh.setIndices(data.indices);
  mesh.update();
  return mesh;
}

function uploadRgbaTexture(
  device: GraphicsDevice,
  rgba: RgbaTextureData,
  addressU: number,
): Texture {
  const texture = new Texture(device, {
    width: rgba.width,
    height: rgba.height,
    format: PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: FILTER_LINEAR,
    magFilter: FILTER_LINEAR,
    addressU,
    addressV: ADDRESS_CLAMP_TO_EDGE,
  });
  const pixels = texture.lock();
  pixels.set(rgba.data);
  texture.unlock();
  return texture;
}

function releaseAuthoredMesh(mesh: Mesh): void {
  mesh.vertexBuffer.destroy();
  for (const buffer of mesh.indexBuffer) {
    buffer.destroy();
  }
}
