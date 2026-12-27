import init from './forest-kernel.wasm?init';

/** Functions exported by `kernel/src`. Pointers are byte offsets into `memory`. */
interface KernelExports {
  memory: WebAssembly.Memory;
  allocate(bytes: number): number;
  release(pointer: number, bytes: number): void;
  configure_trail(permutation: number, values: number, count: number): void;
  configure_land(values: number, count: number): void;
  configure_habitat(data: number, size: number, spacing: number, halfWorld: number): void;
  noise(x: number, y: number): number;
  path_distance(x: number, z: number): number;
  lake_ratio(x: number, z: number): number;
  water_ratio(x: number, z: number): number;
  height_at(x: number, z: number): number;
  fill_chunk(centerX: number, centerZ: number, size: number, resolution: number, stitched: boolean,
    positions: number, normals: number): void;
  sow_plants(minX: number, minZ: number, maxX: number, maxZ: number, cell: number): void;
  sow_gravel(x: number, z: number, size: number, seed: number, fine: boolean, shapes: number,
    positions: number, resolution: number, palette: number, tones: number): void;
  bed_count(kind: number): number;
  bed_matrices(kind: number): number;
  bed_colors(kind: number): number;
  bed_ranks(kind: number): number;
  cull(matrices: number, colors: number, count: number, eyes: number, eyeCount: number,
    centerX: number, centerY: number, centerZ: number, radius: number, metric: number, near: number, far: number,
    slack: number, outMatrices: number, outColors: number): number;
}

/** Available once `loadKernel` has resolved. */
export let kernel: KernelExports;

export async function loadKernel() {
  kernel ??= (await init()).exports as unknown as KernelExports;
}

// Views must be made for each use: memory moves to a new buffer whenever it grows.
export const floats = (pointer: number, length: number) => new Float32Array(kernel.memory.buffer, pointer, length);
export const doubles = (pointer: number, length: number) => new Float64Array(kernel.memory.buffer, pointer, length);

/** Copies data into kernel memory. The caller owns the block. */
export function store(data: Float32Array | Float64Array | Uint8Array) {
  const pointer = kernel.allocate(data.byteLength);
  new Uint8Array(kernel.memory.buffer, pointer, data.byteLength)
    .set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  return pointer;
}

/** Instances of one model. Plants also have ranks, in rising order. */
export type Bed = { matrices: Float32Array; colors: Float32Array; ranks: Float64Array };

/** Copies the result of `sow_plants` or `sow_gravel`, which the next call overwrites. */
export function readBed(kind: number): Bed {
  const count = kernel.bed_count(kind);
  return {
    matrices: floats(kernel.bed_matrices(kind), count * 16).slice(),
    colors: floats(kernel.bed_colors(kind), count * 3).slice(),
    ranks: doubles(kernel.bed_ranks(kind), count).slice(),
  };
}
