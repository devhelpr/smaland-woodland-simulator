import * as THREE from 'three';
import { randomFrom } from '../world/terrain';

type MicroKind = 'fiber' | 'pores';
const size = 256;
const cache = new Map<MicroKind, THREE.Texture>();

/** Tiling value noise with separate lattice sizes per axis. */
function lattice(random: () => number, cellsX: number, cellsY: number) {
  const values = Float32Array.from({ length: cellsX * cellsY }, random);
  return (u: number, v: number) => {
    const x = u * cellsX, y = v * cellsY;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = THREE.MathUtils.smoothstep(x - x0, 0, 1), fy = THREE.MathUtils.smoothstep(y - y0, 0, 1);
    const at = (i: number, j: number) => values[(j % cellsY) * cellsX + i % cellsX];
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(at(x0, y0), at(x0 + 1, y0), fx),
      THREE.MathUtils.lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
  };
}

/** Red and green hold the relief slope, blue holds roughness. */
function microTexture(kind: MicroKind) {
  const existing = cache.get(kind);
  if (existing) return existing;
  const random = randomFrom(kind === 'fiber' ? 5077 : 9241);
  const layers = kind === 'fiber'
    ? [[lattice(random, 24, 4), .42], [lattice(random, 64, 8), .36], [lattice(random, 128, 24), .22]] as const
    : [[lattice(random, 12, 12), .34], [lattice(random, 36, 36), .38], [lattice(random, 96, 96), .28]] as const;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = layers.reduce((sum, [noise, weight]) => sum + noise(x / size, y / size) * weight, 0);
    }
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = 127.5 + THREE.MathUtils.clamp((at(x + 1, y) - at(x - 1, y)) * 3, -1, 1) * 127.5;
      data[i + 1] = 127.5 + THREE.MathUtils.clamp((at(x, y + 1) - at(x, y - 1)) * 3, -1, 1) * 127.5;
      // Raised, handled parts are smoother than the pores between them.
      data[i + 2] = THREE.MathUtils.clamp(1.12 - at(x, y) * 1.2, 0, 1) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  cache.set(kind, texture);
  return texture;
}

/**
 * Adds a tiling normal and roughness map in model space, for models without suitable texture coordinates.
 * Frequency counts repeats per model unit.
 */
export function addMicroSurface<T extends THREE.MeshStandardMaterial>(material: T, kind: MicroKind,
  frequency: number, strength = .5) {
  material.normalMap = microTexture(kind);
  material.normalScale.set(strength, frequency);
  material.defines = { ...material.defines, MICRO_SURFACE: '' };
  return material;
}

function readPixels(texture: THREE.Texture, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = texture.image as { data?: Uint8Array; width: number; height: number };
  if (image.data) {
    // The one-pixel fallback map.
    context.fillStyle = `rgb(${image.data[0]},${image.data[1]},${image.data[2]})`;
    context.fillRect(0, 0, width, height);
  } else {
    context.drawImage(texture.image as CanvasImageSource, 0, 0, width, height);
  }
  return context.getImageData(0, 0, width, height).data;
}

function linearCanvasTexture(width: number, height: number, source: THREE.Texture, fill: (data: Uint8ClampedArray) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(width, height);
  fill(image.data);
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = source.wrapS;
  texture.wrapT = source.wrapT;
  texture.anisotropy = source.anisotropy;
  return texture;
}

/** Derives roughness from a color map: light, worn areas are smoother than dark crevices. */
export function roughnessFromColor(color: THREE.Texture, smooth: number, rough: number) {
  const { width, height } = color.image as { width: number; height: number };
  const w = Math.min(512, width), h = Math.min(512, height);
  const pixels = readPixels(color, w, h);
  let low = 255, high = 0;
  const luma = new Float32Array(w * h);
  for (let i = 0; i < luma.length; i++) {
    luma[i] = pixels[i * 4] * .2126 + pixels[i * 4 + 1] * .7152 + pixels[i * 4 + 2] * .0722;
    low = Math.min(low, luma[i]);
    high = Math.max(high, luma[i]);
  }
  return linearCanvasTexture(w, h, color, data => {
    for (let i = 0; i < luma.length; i++) {
      const value = THREE.MathUtils.lerp(rough, smooth, (luma[i] - low) / Math.max(1, high - low)) * 255;
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value;
      data[i * 4 + 3] = 255;
    }
  });
}

/** Packs three roughness maps in one texture. The ground shader is at the limit of 16 texture units. */
export function packRoughness(red: THREE.Texture, green: THREE.Texture, blue: THREE.Texture) {
  const width = 512, height = 512;
  const sources = [red, green, blue].map(texture => readPixels(texture, width, height));
  return linearCanvasTexture(width, height, red, data => {
    for (let i = 0; i < data.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) data[i + channel] = sources[channel][i + 1];
      data[i + 3] = 255;
    }
  });
}
