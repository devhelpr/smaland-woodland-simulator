import * as THREE from 'three';
import { floats, kernel, store } from '../kernel/kernel';
import { maximumTreeScale } from './vegetation-lod';

/**
 * How a model's draw range is measured:
 *   ground  horizontal distance in metres, as the undergrowth fades
 *   tree    distance to the crown relative to the tree's height, as the crowns fade
 *   pixels  radius on screen
 */
type Metric = 'ground' | 'tree' | 'pixels';
const metricCode = { ground: 0, tree: 1, pixels: 2 };

interface ModelOptions {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  metric: Metric;
  /** Lower and upper end of the draw range. Read at every update. */
  range: () => readonly [number, number];
  parent: THREE.Object3D;
}
export interface DrawnModel { setGeometry(geometry: THREE.BufferGeometry): void }
type Model = ModelOptions & { mesh: THREE.InstancedMesh; sources: Set<SourceState> };

export interface InstanceSource {
  /** The matrices passed to `addSource`. `scale` changes them in place. */
  readonly matrices: Float32Array;
  /** Draws only the first instances. */
  setCount(count: number): void;
  setVisible(visible: boolean): void;
  /** Scales all instances relative to their original size. Returns false if nothing changed. */
  scale(width: number, height?: number): boolean;
  dispose(): void;
}
type SourceState = {
  matrices: number; colors: number; count: number; visible: boolean;
  center: THREE.Vector3; radius: number; largest: number; distance: number;
};

/** The selection stays valid while the camera moves or turns less than this. */
const travel = .7;
const turn = THREE.MathUtils.degToRad(3);
/** Widening each side by this angle also covers a turn of `turn` in the corners of the image. */
const margin = THREE.MathUtils.degToRad(5);
const eyeSize = 27;

/** Radius below which an instance is too small to see, in pixels. */
export const smallestVisible = .3;

/**
 * Draws every model once, with only the instances that are in view and inside the model's detail range.
 * The kernel filters the instances whenever the camera has moved or turned far enough.
 */
export function makeInstanceCulling() {
  const models: Model[] = [];
  const casters = new Set<THREE.InstancedMesh>();
  const eyes = kernel.allocate(eyeSize * 2 * 4);
  const eyeData = new Float32Array(eyeSize * 2);
  const lastPosition = new THREE.Vector3(), lastOrientation = new THREE.Quaternion();
  const position = new THREE.Vector3(), orientation = new THREE.Quaternion(), normal = new THREE.Vector3();
  const lens = [0, 0, 0, 0];
  let mirrored: number | null = null;
  let height = 0;
  let dirty = true;
  let casting = false;
  let scratchMatrices = 0, scratchColors = 0, scratchSize = 0;

  function reserveScratch(count: number) {
    if (count <= scratchSize) return;
    if (scratchSize) {
      kernel.release(scratchMatrices, scratchSize * 64);
      kernel.release(scratchColors, scratchSize * 12);
    }
    scratchSize = Math.ceil(count * 1.5);
    scratchMatrices = kernel.allocate(scratchSize * 64);
    scratchColors = kernel.allocate(scratchSize * 12);
  }

  function setCapacity(mesh: THREE.InstancedMesh, capacity: number) {
    // Frees the previous GPU buffers.
    mesh.dispose();
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }

  function upload(attribute: THREE.InstancedBufferAttribute, data: Float32Array) {
    (attribute.array as Float32Array).set(data);
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, data.length);
    attribute.needsUpdate = true;
  }

  function aim(camera: THREE.PerspectiveCamera, mirrorLevel: number | null) {
    const { elements } = camera.projectionMatrix;
    const across = Math.tan(Math.atan(1 / elements[0]) + margin), up = Math.tan(Math.atan(1 / elements[5]) + margin);
    const planes = [
      [1, 0, -across, 0], [-1, 0, -across, 0], [0, 1, -up, 0], [0, -1, -up, 0], [0, 0, -1, -camera.near], [0, 0, 1, camera.far],
    ];
    planes.forEach(([x, y, z, offset], i) => {
      const scale = 1 / Math.hypot(x, y, z);
      normal.set(x, y, z).multiplyScalar(scale).applyQuaternion(orientation);
      const distance = offset * scale - normal.dot(position) + travel;
      eyeData.set([normal.x, normal.y, normal.z, distance], i * 4);
      // The mirror image of an instance is in view when the instance is in the mirrored view.
      const level = mirrorLevel ?? 0;
      eyeData.set([normal.x, -normal.y, normal.z, distance + 2 * level * normal.y], eyeSize + i * 4);
    });
    eyeData.set([position.x, position.y, position.z], 24);
    eyeData.set([position.x, 2 * (mirrorLevel ?? 0) - position.y, position.z], eyeSize + 24);
    floats(eyes, eyeData.length).set(eyeData);
  }

  function touches(source: SourceState, reach: number, farthest: number, eyeCount: number) {
    const { center } = source;
    const radius = source.radius + reach;
    source.distance = Math.hypot(center.x - position.x, center.z - position.z);
    if (source.distance - radius - travel > farthest) return false;
    for (let eye = 0; eye < eyeCount; eye++) {
      let inside = true;
      for (let i = eye * eyeSize, end = i + 24; i < end && inside; i += 4) {
        inside = eyeData[i] * center.x + eyeData[i + 1] * center.y + eyeData[i + 2] * center.z + eyeData[i + 3] > -radius;
      }
      if (inside) return true;
    }
    return false;
  }

  function select(model: Model, eyeCount: number, pixelScale: number, treeScale: number) {
    const { mesh, metric } = model;
    const { center, radius } = mesh.geometry.boundingSphere!;
    let [near, far] = model.range();
    if (metric === 'tree') {
      near *= treeScale;
      far *= treeScale;
    } else if (metric === 'pixels') {
      [near, far] = [pixelScale / far, pixelScale / near];
    }
    const nearby: SourceState[] = [];
    let candidates = 0;
    for (const source of model.sources) {
      if (!source.visible || !source.count) continue;
      const reach = source.largest * (center.length() + radius);
      const farthest = metric === 'ground' ? far : metric === 'tree' ? far * maximumTreeScale : far * reach;
      if (!touches(source, reach, farthest, eyeCount)) continue;
      nearby.push(source);
      candidates += source.count;
    }
    // Drawing from near to far hides more fragments early.
    nearby.sort((a, b) => a.distance - b.distance);
    reserveScratch(candidates);
    let count = 0;
    for (const source of nearby) {
      count += kernel.cull(source.matrices, source.colors, source.count, eyes, eyeCount, center.x, center.y, center.z, radius,
        metricCode[metric], near, far, metric === 'pixels' ? 0 : travel, scratchMatrices + count * 64, scratchColors + count * 12);
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (!count) return;
    if (count > mesh.instanceMatrix.count) setCapacity(mesh, Math.ceil(count * 1.5));
    upload(mesh.instanceMatrix, floats(scratchMatrices, count * 16));
    upload(mesh.instanceColor!, floats(scratchColors, count * 3));
  }

  return {
    addModel(options: ModelOptions): DrawnModel & Model {
      const { geometry, material, parent } = options;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const mesh = new THREE.InstancedMesh(geometry, material, 1);
      setCapacity(mesh, 1);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      parent.add(mesh);
      const model = {
        ...options, mesh, sources: new Set<SourceState>(),
        setGeometry(next: THREE.BufferGeometry) {
          if (!next.boundingSphere) next.computeBoundingSphere();
          mesh.geometry = next;
          dirty = true;
        },
      };
      models.push(model);
      return model;
    },

    /** Adds a patch of instances that share a set of models, such as the levels of detail of one plant. */
    addSource(matrices: Float32Array, colors: Float32Array, drawnBy: readonly { sources: Set<SourceState> }[]): InstanceSource {
      const total = matrices.length / 16;
      let original: Float32Array | undefined;
      let width = 1, height = 1;
      const bounds = new THREE.Box3(), root = new THREE.Vector3();
      for (let i = 12; i < matrices.length; i += 16) bounds.expandByPoint(root.fromArray(matrices, i));
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      const state: SourceState = {
        matrices: store(matrices), colors: store(colors), count: total, visible: true,
        center: sphere.center, radius: Math.max(0, sphere.radius), largest: 0, distance: 0,
      };
      function measure() {
        state.largest = 0;
        for (let i = 0; i < matrices.length; i += 4) {
          if (i % 16 !== 12) state.largest = Math.max(state.largest, Math.hypot(matrices[i], matrices[i + 1], matrices[i + 2]));
        }
      }
      measure();
      for (const { sources } of drawnBy) sources.add(state);
      dirty = true;
      return {
        matrices,
        setCount(count) {
          if (state.count === count) return;
          state.count = count;
          dirty = true;
        },
        setVisible(visible) {
          if (state.visible === visible) return;
          state.visible = visible;
          dirty = true;
        },
        scale(nextWidth, nextHeight = nextWidth) {
          if (nextWidth === width && nextHeight === height) return false;
          width = nextWidth;
          height = nextHeight;
          original ??= matrices.slice();
          for (let i = 0; i < matrices.length; i++) {
            const column = i >> 2 & 3;
            if (column < 3) matrices[i] = original[i] * (column === 1 ? height : width);
          }
          floats(state.matrices, matrices.length).set(matrices);
          measure();
          dirty = true;
          return true;
        },
        dispose() {
          for (const { sources } of drawnBy) sources.delete(state);
          kernel.release(state.matrices, matrices.byteLength);
          kernel.release(state.colors, colors.byteLength);
          dirty = true;
        },
      };
    },

    /** Registers a mesh that only draws into the shadow map, where instances outside the view still count. */
    addCaster(mesh: THREE.InstancedMesh) {
      let count = 0;
      mesh.castShadow = true;
      mesh.visible = casting;
      mesh.onBeforeRender = () => {
        count = mesh.count;
        mesh.count = 0;
      };
      mesh.onAfterRender = () => { mesh.count = count; };
      casters.add(mesh);
    },
    removeCaster(mesh: THREE.InstancedMesh) {
      casters.delete(mesh);
      mesh.dispose();
    },
    /** Casters take part only in frames that redraw the shadow map. */
    castShadows(active: boolean) {
      if (casting === active) return;
      casting = active;
      for (const mesh of casters) mesh.visible = active;
    },

    invalidate() { dirty = true; },
    /** Pass the water level while the water, and so its reflection, is in view. */
    update(camera: THREE.PerspectiveCamera, imageHeight: number, mirrorLevel: number | null) {
      camera.updateWorldMatrix(true, false);
      position.setFromMatrixPosition(camera.matrixWorld);
      orientation.setFromRotationMatrix(camera.matrixWorld);
      const { elements } = camera.projectionMatrix;
      const nextLens = [elements[0], elements[5], camera.near, camera.far];
      if (!dirty && mirrorLevel === mirrored && imageHeight === height && nextLens.every((value, i) => value === lens[i])
        && position.distanceTo(lastPosition) < travel && orientation.angleTo(lastOrientation) < turn) return;
      nextLens.forEach((value, i) => { lens[i] = value; });
      mirrored = mirrorLevel;
      height = imageHeight;
      dirty = false;
      lastPosition.copy(position);
      lastOrientation.copy(orientation);
      aim(camera, mirrorLevel);
      const pixelScale = elements[5] * imageHeight / 2;
      const treeScale = THREE.MathUtils.clamp(elements[5] / 1.60, .75, 1);
      for (const model of models) select(model, mirrorLevel === null ? 1 : 2, pixelScale, treeScale);
    },
  };
}

export type InstanceCulling = ReturnType<typeof makeInstanceCulling>;
