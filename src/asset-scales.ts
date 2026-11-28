import type { InstancedMesh } from 'three';

export function refreshInstanceBounds(mesh: InstancedMesh) {
  const visible = mesh.count;
  mesh.count = mesh.instanceMatrix.count;
  mesh.computeBoundingSphere();
  mesh.count = visible;
}

export function makeInstanceScale(mesh: InstancedMesh) {
  const original = mesh.instanceMatrix.array.slice();
  let width = 1, height = 1;
  return (nextWidth: number, nextHeight = nextWidth) => {
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    const matrices = mesh.instanceMatrix.array;
    for (let i = 0; i < matrices.length; i += 16) {
      for (let component = 0; component < 3; component++) {
        matrices[i + component] = original[i + component] * width;
        matrices[i + 4 + component] = original[i + 4 + component] * height;
        matrices[i + 8 + component] = original[i + 8 + component] * width;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    refreshInstanceBounds(mesh);
  };
}
