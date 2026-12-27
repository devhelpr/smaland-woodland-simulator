import * as THREE from 'three';
import { store } from '../kernel/kernel';
import { heightAt, moisture, noise, waterRatio, WORLD_SIZE } from '../world/terrain';

const halfWorld = WORLD_SIZE / 2;
const spacing = 1.5;
const size = WORLD_SIZE / spacing + 1;
const indexAt = (x: number, z: number) => z * size + x;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

type Crown = { x: number; z: number; radius: number; density: number };

export function makeHabitat(crowns: readonly Crown[]) {
  const heights = new Float32Array(size * size);
  const canopy = new Float32Array(heights.length);
  const data = new Uint8Array(heights.length * 4);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      heights[indexAt(x, z)] = heightAt(x * spacing - halfWorld, z * spacing - halfWorld);
    }
  }

  for (const crown of crowns) {
    const cx = (crown.x + halfWorld) / spacing, cz = (crown.z + halfWorld) / spacing;
    const radius = crown.radius / spacing;
    for (let z = Math.max(0, Math.ceil(cz - radius)); z <= Math.min(size - 1, Math.floor(cz + radius)); z++) {
      for (let x = Math.max(0, Math.ceil(cx - radius)); x <= Math.min(size - 1, Math.floor(cx + radius)); x++) {
        const distance = Math.hypot(x - cx, z - cz) / radius;
        const index = indexAt(x, z);
        const shade = crown.density * (1 - smoothstep(distance, .18, 1));
        canopy[index] += (1 - canopy[index]) * shade;
      }
    }
  }

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const index = indexAt(x, z);
      const worldX = x * spacing - halfWorld, worldZ = z * spacing - halfWorld;
      const left = heights[indexAt(Math.max(0, x - 1), z)], right = heights[indexAt(Math.min(size - 1, x + 1), z)];
      const top = heights[indexAt(x, Math.max(0, z - 1))], bottom = heights[indexAt(x, Math.min(size - 1, z + 1))];
      const slope = smoothstep(Math.hypot(right - left, bottom - top) / (2 * spacing), .08, .78);
      const hollow = smoothstep((left + right + top + bottom) * .25 - heights[index], -.15, .19);
      const shore = waterRatio(worldX, worldZ);
      const bank = 1 - smoothstep(shore, 1.035, 1.28);
      const damp = clamp(.12 + moisture(worldX, worldZ) * .62 + hollow * .16 + bank * .28 - slope * .16, 0, 1);
      const shade = canopy[index];
      const patch = noise(worldX * .18 + 7, worldZ * .18 - 3);
      const moss = clamp(.22 + damp * .56 + shade * .20 + patch * .16 - slope * .18 - bank * .15, 0, 1);
      const offset = index * 4;
      data[offset] = Math.round(damp * 255);
      data[offset + 1] = Math.round(shade * 255);
      data[offset + 2] = Math.round(slope * 255);
      data[offset + 3] = Math.round(moss * 255);
    }
  }

  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  // Match GPU texel centres and filtering when sampling the map for plant placement.
  const uv = new THREE.Vector2(1 / (size * spacing), (halfWorld / spacing + .5) / size);
  return {
    texture, uv,
    /** Arguments for `configure_habitat`: the kernel samples its own copy when it sows plants. */
    kernelMap: [store(data), size, spacing, halfWorld] as const,
    sample(x: number, z: number) {
      const gx = clamp((x + halfWorld) / spacing, 0, size - 1);
      const gz = clamp((z + halfWorld) / spacing, 0, size - 1);
      const ix = Math.floor(gx), iz = Math.floor(gz);
      const right = Math.min(size - 1, ix + 1), bottom = Math.min(size - 1, iz + 1);
      const topLeft = indexAt(ix, iz) * 4, topRight = indexAt(right, iz) * 4;
      const bottomLeft = indexAt(ix, bottom) * 4, bottomRight = indexAt(right, bottom) * 4;
      const channel = (i: number) => lerp(lerp(data[topLeft + i], data[topRight + i], gx - ix),
        lerp(data[bottomLeft + i], data[bottomRight + i], gx - ix), gz - iz) / 255;
      return { damp: channel(0), shade: channel(1), slope: channel(2), moss: channel(3) };
    },
  };
}

export type Habitat = ReturnType<typeof makeHabitat>;
