import { Mesh } from 'playcanvas';
import type { GraphicsDevice } from 'playcanvas';
import { authoredFruit, fruitKindCount } from './fruit-art';
import type { AuthoredMeshData } from './fruit-art';

/** GPU copies of the authored fruit states. Created once with the scene. */
export interface FruitMeshLibrary {
  whole: Mesh[];
  halfSkin: Mesh[];
  halfFlesh: Mesh[];
  release(): void;
}

export function createFruitMeshLibrary(device: GraphicsDevice): FruitMeshLibrary {
  const whole: Mesh[] = [];
  const halfSkin: Mesh[] = [];
  const halfFlesh: Mesh[] = [];
  for (let kind = 0; kind < fruitKindCount; kind += 1) {
    const art = authoredFruit(kind);
    whole.push(uploadAuthoredMesh(device, art.whole));
    halfSkin.push(uploadAuthoredMesh(device, art.halfSkin));
    halfFlesh.push(uploadAuthoredMesh(device, art.halfFlesh));
  }
  return {
    whole,
    halfSkin,
    halfFlesh,
    release(): void {
      for (const mesh of [...whole, ...halfSkin, ...halfFlesh]) {
        releaseAuthoredMesh(mesh);
      }
    },
  };
}

function uploadAuthoredMesh(device: GraphicsDevice, data: AuthoredMeshData): Mesh {
  const mesh = new Mesh(device);
  mesh.setPositions(data.positions);
  mesh.setNormals(data.normals);
  mesh.setIndices(data.indices);
  mesh.update();
  return mesh;
}

function releaseAuthoredMesh(mesh: Mesh): void {
  mesh.vertexBuffer.destroy();
  for (const buffer of mesh.indexBuffer) {
    buffer.destroy();
  }
}
