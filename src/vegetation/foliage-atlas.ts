/*!
 * Foliage atlases and cards for the tree crowns. The folded cards, the needle painting and the padded cutouts are
 * adapted from ProcThreeTree (https://github.com/SamG-Coder/ProcThreeTree).
 *
 * MIT License
 *
 * Copyright (c) 2026 SamG-Coder and contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import * as THREE from 'three';
import type { makeTreeWood } from './tree-wood';

const { clamp, lerp } = THREE.MathUtils;

/** Length, width and density of needles or leaves, as shares of their natural size. */
export type FoliageSettings = { length: number; width: number; density: number };
export type NeedleStroke = { a: THREE.Vector3; b: THREE.Vector3; radius: number; light: number; needle: boolean };

export const atlasSize = 1024;
export const cellSize = atlasSize / 2;
/** Three cells hold single shoots. The last one holds a whole bough for the middle and far models. */
export const shootCells = 3, boughCell = 3;
export const crownAlphaTest = .33;

/** An empty atlas. The gaps carry the foliage color, so filtered edges do not pick up a dark outline. */
export function blankAtlas(red: number, green: number, blue: number) {
  const pixels = new Uint8Array(atlasSize * atlasSize * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = red;
    pixels[i + 1] = green;
    pixels[i + 2] = blue;
  }
  return pixels;
}

/** Draws needles and twigs as tapered strokes. The nearest stroke wins, whatever the order. */
export function needlePainter(colors: { needle: string; fresh: string; twig: string }) {
  const depth = new Float32Array(atlasSize * atlasSize).fill(-Infinity);
  const background = new THREE.Color(colors.needle).convertLinearToSRGB();
  const fresh = new THREE.Color(colors.fresh).convertLinearToSRGB();
  const wood = new THREE.Color(colors.twig).convertLinearToSRGB();
  const pixels = blankAtlas(background.r * 200, background.g * 200, background.b * 200);

  function stroke({ a, b, radius, light, needle }: NeedleStroke, cell: number, scaleX: number, scaleY: number, needleWidth: number) {
    const x0 = cellSize * .5 + a.x * scaleX, y0 = cellSize * .005 + a.y * scaleY;
    const dx = (b.x - a.x) * scaleX, dy = (b.y - a.y) * scaleY;
    const inverse = 1 / Math.max(.00001, dx * dx + dy * dy);
    const size = Math.max(needle ? needleWidth : 1.3, radius * scaleY);
    const left = cell % 2 * cellSize, bottom = (cell >> 1) * cellSize;
    const fromX = Math.max(2, Math.ceil(x0 + Math.min(0, dx) - size)), toX = Math.min(cellSize - 3, Math.floor(x0 + Math.max(0, dx) + size));
    const fromY = Math.max(2, Math.ceil(y0 + Math.min(0, dy) - size)), toY = Math.min(cellSize - 3, Math.floor(y0 + Math.max(0, dy) + size));
    const fade = needle ? clamp(light * .59, 0, .78) : 0;
    for (let y = fromY; y <= toY; y++) {
      for (let x = fromX; x <= toX; x++) {
        const t = clamp(((x - x0) * dx + (y - y0) * dy) * inverse, 0, 1);
        const distance = (x - x0 - dx * t) ** 2 + (y - y0 - dy * t) ** 2;
        const width = size * (needle ? 1 - .62 * t ** 4 : 1 - .16 * t);
        if (distance > width * width) continue;
        const z = lerp(a.z, b.z, t), index = (bottom + y) * atlasSize + left + x;
        if (depth[index] > z) continue;
        depth[index] = z;
        const ridge = 1 - distance / (width * width);
        // Younger side shoots shade the middle of a spray.
        const exposure = clamp(y / cellSize + .8 * Math.abs(x / cellSize - .5), 0, 1);
        const value = needle ? .38 + .56 * light + .07 * ridge + .40 * t + .22 * exposure : .60 + .32 * light + .22 * exposure;
        const from = needle ? background : wood;
        pixels[index * 4] = clamp(255 * value * lerp(from.r, fresh.r, fade), 0, 255);
        pixels[index * 4 + 1] = clamp(255 * value * lerp(from.g, fresh.g, fade), 0, 255);
        pixels[index * 4 + 2] = clamp(255 * value * lerp(from.b, fresh.b, fade), 0, 255);
        pixels[index * 4 + 3] = 255;
      }
    }
  }

  return { pixels, stroke };
}

/** Shrinks the atlas while keeping the share of visible texels, so distant crowns stay as dense as near ones. */
function shrinkAtlas(pixels: Uint8Array) {
  const threshold = crownAlphaTest * 255;
  const levels = [{ data: pixels, width: atlasSize, height: atlasSize }];
  const cells = [0, 1, 2, 3];
  /** Calls back with the alpha index of every texel in one cell. */
  const eachAlpha = (cell: number, size: number, visit: (index: number) => void) => {
    const half = size / 2, left = cell % 2 * half, bottom = (cell >> 1) * half;
    for (let y = bottom; y < bottom + half; y++) {
      for (let x = left; x < left + half; x++) visit((y * size + x) * 4 + 3);
    }
  };
  const targets = cells.map(cell => {
    let visible = 0;
    eachAlpha(cell, atlasSize, index => { if (pixels[index] >= threshold) visible++; });
    return visible / cellSize ** 2;
  });
  let source = Float32Array.from(pixels);
  for (let size = atlasSize / 2; size >= 1; size /= 2) {
    const next = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const to = (y * size + x) * 4;
        let weight = 0;
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const from = ((y * 2 + oy) * size * 2 + x * 2 + ox) * 4;
          const share = source[from + 3] + 1;
          weight += share;
          for (let channel = 0; channel < 3; channel++) next[to + channel] += source[from + channel] ** 2 * share;
          next[to + 3] += source[from + 3] / 4;
        }
        for (let channel = 0; channel < 3; channel++) next[to + channel] = Math.sqrt(next[to + channel] / weight);
      }
    }
    const data = Uint8Array.from(next);
    if (size >= 8) {
      // Edge smoothing thins needles and leaves, so give the distant levels a little extra.
      const fuller = size <= 256 ? 1.25 : 1.08;
      for (const cell of cells) {
        const texels: number[] = [];
        eachAlpha(cell, size, index => { texels.push(next[index]); });
        texels.sort((first, second) => second - first);
        const kept = Math.min(1, targets[cell] * (cell === boughCell ? 1 : fuller));
        const faintest = texels[Math.max(0, Math.ceil(kept * texels.length) - 1)];
        const scale = THREE.MathUtils.clamp((threshold + .5) / Math.max(1, faintest), .25, 10);
        eachAlpha(cell, size, index => { data[index] = Math.min(255, next[index] * scale); });
      }
    }
    levels.push({ data, width: size, height: size });
    source = next;
  }
  return levels;
}

export function atlasTexture(pixels: Uint8Array) {
  const texture = new THREE.DataTexture(null, atlasSize, atlasSize);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = false;
  updateAtlas(texture, pixels);
  return texture;
}

export function updateAtlas(texture: THREE.Texture, pixels: Uint8Array) {
  const levels = shrinkAtlas(pixels);
  (texture as THREE.DataTexture).image = levels[0];
  texture.mipmaps = levels;
  texture.needsUpdate = true;
}

export function makeSprays() {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  return {
    /** A card folded along its twig, with the lit face up. */
    add(base: THREE.Vector3, heading: THREE.Vector3, across: THREE.Vector3, length: number, width: number,
      cell: number, shade: number, fold = .22) {
      const direction = heading.clone().normalize();
      const side = across.clone().addScaledVector(direction, -across.dot(direction)).normalize();
      if (!side.lengthSq()) return;
      const normal = side.clone().cross(direction);
      if (normal.y < 0) {
        side.negate();
        normal.negate();
      }
      const first = positions.length / 3;
      const left = cell % 2 * .5, bottom = (cell >> 1) * .5;
      for (let row = 0; row < 2; row++) {
        for (let column = -1; column <= 1; column++) {
          const point = base.clone().addScaledVector(direction, length * row)
            .addScaledVector(side, width * .5 * column)
            .addScaledVector(normal, (column === 0 ? 0 : -width * fold) - row * length * .06);
          const facing = normal.clone().addScaledVector(side, column * fold * 1.6).normalize();
          positions.push(point.x, point.y, point.z);
          normals.push(facing.x, facing.y, facing.z);
          const light = shade * (row ? 1.10 : .84);
          colors.push(light, light, light);
          uv.push(left + .002 + .496 * (column + 1) / 2, bottom + .002 + .496 * row);
        }
      }
      indices.push(first, first + 1, first + 3, first + 1, first + 4, first + 3,
        first + 1, first + 2, first + 4, first + 2, first + 5, first + 4);
    },
    finish() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(indices);
      return geometry;
    },
  };
}

type Wood = ReturnType<typeof makeTreeWood>;
/** Wood for the three detail levels. The isolated preview only builds the first. */
export type CrownWood = { wood: Wood; middle: Wood | null; distant: Wood | null; repeat: number };
export const radial = (angle: number) => new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
