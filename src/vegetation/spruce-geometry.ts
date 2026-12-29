/*!
 * Norway spruce (Picea abies). The shoot layout, the crown proportions and the needle painting are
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
import type { AssetSettings } from '../assets/settings';
import { randomFrom } from '../world/terrain';
import type { Curve, makeTreeWood } from './tree-wood';

const TAU = Math.PI * 2;
const goldenAngle = 2.39996;
const { clamp, lerp, degToRad } = THREE.MathUtils;

type NeedleSettings = { length: number; width: number; density: number };
type Stroke = { a: THREE.Vector3; b: THREE.Vector3; radius: number; light: number; needle: boolean };

// Dimensions of one shoot in metres.
const shoot = { length: .59, span: .59 * .38 * .81, needleMin: .010, needleMax: .025, rise: .27, sweep: .54, pairs: 16 };
const shootAspect = shoot.span * 2 / shoot.length;

/** A main twig along +Y with staggered side shoots and younger forks. Needles spiral around every twig. */
function makeShoot(variant: number, settings: NeedleSettings) {
  const rng = randomFrom(2203 + 7381 + 7607 * variant);
  const jitter = () => rng() * 2 - 1;
  const strokes: Stroke[] = [];
  const forward = new THREE.Vector3(0, 0, 1);
  const { length, span } = shoot;
  const needleReach = Math.min(.23 * length, shoot.needleMax);
  const leader = length * .955 - needleReach;
  const lean = span * jitter() * .19;
  const curve = span * (.065 + rng() * .14) * (variant % 2 ? 1 : -1);
  const axis = (t: number) => new THREE.Vector3(lean * t + curve * Math.sin(Math.PI * t), leader * t, span * .14 * t * t);

  function twig(a: THREE.Vector3, b: THREE.Vector3, order: number, fresh: number) {
    const direction = b.clone().sub(a);
    const size = direction.length();
    direction.normalize();
    const side = direction.clone().cross(forward).normalize();
    const face = side.clone().cross(direction);
    strokes.push({ a, b, needle: false, light: .38, radius: order === 0 ? .0032 - .0019 * fresh : order === 1 ? .0017 : .001 });
    const sites = Math.round(size * 1.32 * (order === 0 ? .54 : 1) * settings.density / .00145);
    const phase = rng() * TAU;
    for (let i = 0; i < sites; i++) {
      const t = (i + .5 + .29 * jitter()) / sites;
      const base = a.clone().addScaledVector(direction, size * t);
      const turn = phase + i * goldenAngle + .27 * jitter();
      const slope = clamp(shoot.rise * 1.46 + .26 * jitter() + .52 * t ** 5, .04, 1.28);
      const outward = side.clone().multiplyScalar(Math.cos(turn)).addScaledVector(face, Math.sin(turn))
        .multiplyScalar(Math.cos(slope)).addScaledVector(direction, Math.sin(slope));
      const reach = lerp(shoot.needleMin, shoot.needleMax, .15 + .7 * rng() + .15 * Math.sin(Math.PI * t)) * settings.length;
      strokes.push({
        a: base, b: base.clone().addScaledVector(outward, reach), needle: true, radius: .00083 * settings.width,
        light: .05 + .37 * fresh + .18 * t + .34 * jitter() + outward.z * .24,
      });
    }
  }

  const count = Math.round(shoot.pairs * (.40 + .15 * rng()));
  let previous = new THREE.Vector3();
  for (let i = 0; i <= count; i++) {
    const f = i === count ? 1 : .065 + .81 * (i + .39 + jitter() * .32) / count;
    const origin = axis(f);
    twig(previous, origin, 0, f);
    previous = origin;
    if (i === count) break;
    const sign = (i + variant) % 2 ? 1 : -1;
    const wide = (span * .91 - sign * origin.x) * (1 - .68 * f * f);
    const dx = sign * Math.max(span * .1, wide - needleReach * .74) * (.62 + .38 * rng());
    const dy = Math.min(leader * (1 - f) * .85, span * (shoot.sweep + .31 + .62 * rng()));
    const end = origin.clone().add(new THREE.Vector3(dx, dy, span * (.44 * jitter() + .13)));
    const forks = 1 + Math.floor(rng() * 2);
    let last = origin;
    for (let j = 0; j <= forks; j++) {
      const u = j === forks ? 1 : (j + .6 + .22 * jitter()) / (forks + .5);
      const knot = origin.clone().lerp(end, u);
      knot.x += Math.sin(u * Math.PI) * dx * .12;
      knot.y -= Math.sin(u * Math.PI) * dy * .13;
      twig(last, knot, 1, u * .7 + f * .3);
      last = knot;
      if (j === forks) break;
      const turn = j % 2 ? sign : -sign;
      const branch = new THREE.Vector3(dx * .24 + turn * dy * .32, dy * .28 - turn * dx * .38, span * .32 * jitter())
        .multiplyScalar(.36 + .61 * rng()).add(knot);
      const limit = Math.max(span * .4, Math.min(span * .84, span * .96 - needleReach));
      branch.x = clamp(branch.x, -limit, limit);
      branch.y = Math.min(leader, branch.y);
      twig(knot, branch, 2, .65 + .35 * f);
    }
  }
  return strokes;
}

const atlasSize = 1024;
const cellSize = atlasSize / 2;
const shootCells = 3, boughCell = 3;
export const spruceAlphaTest = .33;
const needleColor = new THREE.Color('#21452d'), freshColor = new THREE.Color('#5b7a3a'), twigColor = new THREE.Color('#75492e');

/** Three shoots and one whole bough, painted front to back into a square atlas. */
function paintAtlas(settings: NeedleSettings) {
  const pixels = new Uint8Array(atlasSize * atlasSize * 4);
  const depth = new Float32Array(atlasSize * atlasSize).fill(-Infinity);
  const background = needleColor.clone().convertLinearToSRGB();
  const fresh = freshColor.clone().convertLinearToSRGB();
  const wood = twigColor.clone().convertLinearToSRGB();
  // Fill the gaps with needle color, so filtered edges do not pick up a dark outline.
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = background.r * 200;
    pixels[i + 1] = background.g * 200;
    pixels[i + 2] = background.b * 200;
  }

  function stroke({ a, b, radius, light, needle }: Stroke, cell: number, scaleX: number, scaleY: number, needleWidth: number) {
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

  const shoots = Array.from({ length: shootCells }, (_, variant) => makeShoot(variant, settings));
  const needleWidth = 1.25 * settings.width;
  for (const [cell, strokes] of shoots.entries()) {
    for (const line of strokes) stroke(line, cell, cellSize * .495 / shoot.span, cellSize * .99 / shoot.length, needleWidth);
  }

  // The bough is a fan of the same shoots along a shared axis.
  const rng = randomFrom(29691);
  const up = new THREE.Vector3(0, 0, 1);
  const pose = new THREE.Matrix4();
  const boughShoots = 11;
  stroke({ a: new THREE.Vector3(), b: new THREE.Vector3(0, shoot.length * .55, 0), radius: .003, light: .3, needle: false },
    boughCell, cellSize * .495 / (shoot.length * .5), cellSize * .99 / shoot.length, needleWidth);
  for (let i = 0; i < boughShoots; i++) {
    const t = i / (boughShoots - 1), last = i === boughShoots - 1;
    const angle = last ? 0 : (i % 2 ? 1 : -1) * (1.02 - .55 * t + (rng() - .5) * .4);
    const scale = last ? .46 : .54 - .10 * t + rng() * .09;
    pose.makeRotationAxis(up, angle).scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(0, shoot.length * (.02 + .50 * t), (rng() - .4) * .08);
    shoots[i % shootCells].forEach((line, n) => {
      if (line.needle && n % 4) return;
      // At this scale needles hide all but the main twigs.
      const needle = line.needle || line.radius <= .0017;
      stroke({ ...line, needle, a: line.a.clone().applyMatrix4(pose), b: line.b.clone().applyMatrix4(pose) },
        boughCell, cellSize * .495 / (shoot.length * .5), cellSize * .99 / shoot.length, needleWidth);
    });
  }
  return pixels;
}

/** Shrinks the atlas while keeping the share of visible texels, so distant crowns stay as dense as near ones. */
function shrinkAtlas(pixels: Uint8Array) {
  const threshold = spruceAlphaTest * 255;
  const levels = [{ data: pixels, width: atlasSize, height: atlasSize }];
  const cells = [0, 1, 2, 3];
  /** Calls back with the alpha index of every texel in one cell. */
  const eachAlpha = (cell: number, size: number, visit: (index: number) => void) => {
    const half = size / 2, left = cell % 2 * half, bottom = (cell >> 1) * half;
    for (let y = bottom; y < bottom + half; y++) {
      for (let x = left; x < left + half; x++) visit((y * size + x) * 4 + 3);
    }
  };
  const coverage = (data: Uint8Array | Float32Array, cell: number, size: number, scale: number) => {
    let visible = 0;
    eachAlpha(cell, size, index => { if (data[index] * scale >= threshold) visible++; });
    return visible / (size / 2) ** 2;
  };
  const targets = cells.map(cell => coverage(pixels, cell, atlasSize, 1));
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
      // Edge smoothing thins small needles, so give the distant levels a little extra.
      const fuller = size <= 256 ? 1.25 : 1.08;
      for (const cell of cells) {
        let low = .25, high = 10;
        for (let step = 0; step < 12; step++) {
          const middle = (low + high) / 2;
          if (coverage(next, cell, size, middle) < targets[cell] * (cell === boughCell ? 1 : fuller)) low = middle;
          else high = middle;
        }
        eachAlpha(cell, size, index => { data[index] = Math.min(255, next[index] * high); });
      }
    }
    levels.push({ data, width: size, height: size });
    source = next;
  }
  return levels;
}

export function makeSpruceAtlas(settings: NeedleSettings) {
  const texture = new THREE.DataTexture(null, atlasSize, atlasSize);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = false;
  bakeSpruceAtlas(texture, settings);
  return texture;
}

export function bakeSpruceAtlas(texture: THREE.Texture, settings: NeedleSettings) {
  const levels = shrinkAtlas(paintAtlas(settings));
  (texture as THREE.DataTexture).image = levels[0];
  texture.mipmaps = levels;
  texture.needsUpdate = true;
}

function makeSprays() {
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
type Trunk = {
  rng: () => number;
  variant: number;
  center: (height: number) => THREE.Vector3;
  radius: number;
  bark: { wood: Wood; middle: Wood | null; distant: Wood | null; repeat: number };
};

/** Limbs carry forks to both sides. Pendent twigs with needled shoots hang from every fork. */
export function growSpruceCrown({ rng, variant, center, radius, bark }: Trunk, assets: AssetSettings, density: number) {
  const near = makeSprays(), middle = makeSprays(), distant = makeSprays();
  const { wood, repeat } = bark;
  const percent = (key: 'branchLength' | 'branchThickness' | 'branchTaper' | 'branchCurve' | 'branchStart' | 'branchStack'
    | 'branchAttachJitter' | 'branchEmbed' | 'branchPitchNatural' | 'branchTiers' | 'branchesPerTier') => assets[key] / 100;
  const limbTint = (t: number) => [lerp(.80, .60, t), lerp(.74, .54, t), lerp(.68, .47, t)];
  const twigTint = () => [.58, .47, .37];
  const stemRadius = (height: number) => radius * (1 - .94 * height);
  const radial = (angle: number) => new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));

  const spray: typeof near.add = (...card) => { if (density > 0) near.add(...card); };
  /** Shoots alternate along a twig and one continues its axis. */
  function dress(path: Curve, count: number, size: number, shade: number, seed: number) {
    const phase = rng() * TAU;
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / count, last = i === count - 1;
      const base = path(last ? .90 : t * .92);
      const tangent = path(Math.min(1, t + .05)).sub(path(Math.max(0, t - .15))).normalize();
      const flank = tangent.clone().cross(new THREE.Vector3(0, 1, 0));
      if (flank.lengthSq() < .001) flank.copy(radial(phase));
      flank.normalize().applyAxisAngle(tangent, .37 * Math.sin(phase));
      const normal = flank.clone().cross(tangent);
      const jitter = rng() * 2 - 1;
      const heading = tangent.clone()
        .addScaledVector(flank, last ? jitter * .07 : (i % 2 ? -1 : 1) * (1.12 - .54 * t + .32 * jitter))
        .addScaledVector(normal, .31 * t - .21 + (rng() * 2 - 1) * .37);
      const across = heading.clone().cross(normal).applyAxisAngle(heading.clone().normalize(),
        .64 * Math.sin(phase + i * 2.4) + (rng() * 2 - 1) * .24);
      const length = size * (last ? 1.06 : .83 + .11 * t) * (.79 + rng() * .42);
      spray(base, heading, across, length, length * shootAspect * 1.12, (seed + i) % shootCells, shade * (.86 + rng() * .28));
    }
  }

  const tiers = Math.max(1, Math.round(11 * percent('branchTiers')));
  const branches = Math.max(1, Math.round(5 * percent('branchesPerTier')));
  const crownStart = .17, crownEnd = .975;
  const gap = assets.branchGap === 0 ? TAU / branches : degToRad(assets.branchGap);
  const length = percent('branchLength');

  // Shaded limbs below the crown die back to bare stubs.
  for (let i = 0; i < 6; i++) {
    const height = .055 + rng() * .115, angle = rng() * TAU, reach = (.012 + rng() * .035) * length;
    const start = center(height), out = radial(angle);
    wood.branch(t => start.clone().addScaledVector(out, reach * t).add(new THREE.Vector3(0, -reach * .25 * t * t, 0)),
      radius * .10, radius * .03, 2, 4, limbTint, repeat * 2.5);
  }

  for (let i = 0; i < tiers; i++) {
    for (let j = 0; j < branches; j++) {
      // Climb to the far side each time instead of winding a staircase up the crown.
      const slot = j % 2 * Math.ceil(branches / 2) + (j >> 1);
      const level = clamp((i + .20 + .60 * (j + .5) / branches + (rng() - .5) * .5 * percent('branchAttachJitter')) / tiers, 0, 1);
      const height = clamp(crownStart + percent('branchStart') + level * (crownEnd - crownStart) * percent('branchStack'), .035, .985);
      const angle = degToRad(assets.branchRotation) + slot * gap + i * degToRad(assets.branchWhorlAngle)
        + (rng() * 2 - 1) * degToRad(assets.branchYawJitter);
      const outward = radial(angle), sideways = radial(angle + Math.PI / 2);
      const crownReach = (1 - level) ** .82;
      const naturalReach = (.150 * crownReach + .010) * (.80 + rng() * .40);
      const reach = naturalReach * length;
      // Old limbs sag under their weight. Young ones near the top still point up.
      const naturalRise = lerp(-.20, .62, level ** 1.3) + (rng() - .5) * .18;
      const pitch = Math.atan(naturalRise) * percent('branchPitchNatural') + degToRad(assets.branchAngle);
      const rise = Math.tan(clamp(pitch, -1.32, 1.32));
      const sweep = (rng() - .5) * .24;
      const root = center(height).addScaledVector(outward, stemRadius(height) * (1 - percent('branchEmbed')) * .70);
      const limb: Curve = t => root.clone().addScaledVector(outward, reach * t).addScaledVector(sideways, reach * sweep * t * t)
        .add(new THREE.Vector3(0, reach * (rise * t + (1 - .7 * level) * (.42 * t ** 4 - .34 * t ** 2) + percent('branchCurve') * t * t), 0));
      const size = Math.min(stemRadius(height) * .62, radius * lerp(.27, .11, level)) * percent('branchThickness');
      const taper = percent('branchTaper');
      const sampled = (i + j) % 2 === 0;
      wood.branch(limb, size, size * taper, 6, 5, limbTint, repeat * 2.5, j * .15);
      bark.middle?.branch(limb, size, size * taper, 4, 4, limbTint, repeat * 2.5, j * .15);
      if (sampled) bark.distant?.branch(limb, size, size * taper, 2, 3, limbTint, repeat * 2.5, j * .15);

      // The narrow top carries small shoots, so it ends in a spire.
      const tipScale = Math.min(1, .50 + (1 - level) * 1.7);
      const shootSize = .043 * tipScale;
      const forks = Math.max(2, Math.round((7 + assets.branchForks) * lerp(1, .45, level)));
      const begin = clamp(.10 * assets.branchForkStart / 52, .03, .8);
      const forkTurn = assets.branchForkAngle / 40, forkRise = Math.tan(degToRad(assets.branchForkRise)) - Math.tan(degToRad(12));
      for (let f = 0; f < forks; f++) {
        const v = (f + .6 + rng() * .31) / forks, last = f === forks - 1;
        const attach = begin + (1 - begin) * v, anchor = limb(attach);
        const turn = angle + (f % 2 ? 1 : -1) * (last ? rng() * .12 : (.48 + (1 - v) * .82 + rng() * .21) * forkTurn);
        const natural = (.010 + .066 * (1 - level)) * (.98 + rng() * .28) * tipScale;
        const extension = Math.min(natural, last ? .5 * naturalReach : Infinity) * length * assets.branchForkLength / 44;
        const lift = -.16 + rng() * .18 + .26 * v + .24 * Math.sin(8 * f + angle * 1.43) + forkRise + level * .25;
        const along = radial(turn);
        const fork: Curve = t => anchor.clone().addScaledVector(along, extension * t)
          .add(new THREE.Vector3(0, extension * (lift * t - .12 * Math.sin(Math.PI * t)), 0));
        const forkSize = size * lerp(1, taper, attach ** .65) * .52;
        wood.branch(fork, forkSize, forkSize * .35, 3, 4, limbTint, repeat * 2.8, f * .19);
        bark.middle?.branch(fork, forkSize, forkSize * .35, 1, 3, limbTint, repeat * 2.8, f * .19);

        const outer = clamp(attach * .8 + level * .35, 0, 1);
        const shade = lerp(.80, 1.10, outer) * (.90 + rng() * .20);
        const seed = variant * 7 + i * 5 + j * 3 + f;
        const twigs = 4;
        for (let m = 0; m < twigs; m++) {
          const q = (m + .88 + rng() * .115) / twigs, end = m === twigs - 1;
          const twigTurn = turn + (m % 2 ? -1 : 1) * (end ? rng() * .12 : .62 + .46 * (1 - q) + rng() * .25);
          const twigLength = (.020 + .28 * extension) * (1 + .42 * rng()) * (.24 + .66 * (1 - level));
          // Side twigs near the trunk hang the most.
          const drop = (-.24 + .80 * rng()) * .73 + .21 * q - .19 - (.77 - .61 * v) * lerp(1, .35, level);
          const origin = fork(Math.min(q, 1)), out = radial(twigTurn);
          const twig: Curve = t => origin.clone().addScaledVector(out, twigLength * t)
            .add(new THREE.Vector3(0, twigLength * drop * t ** 1.3, 0));
          wood.branch(twig, forkSize * .34, forkSize * .10, 2, 3, twigTint, repeat * 3);
          dress(twig, 5, shootSize, shade, seed + m);
        }
        // Clothe the fork itself, or its shoots float beside bare wood.
        dress(fork, 5, shootSize * .92, shade * .92, seed);

        if (!bark.middle || density === 0) continue;
        const boughLength = extension * .95 + shootSize * 1.55;
        const heading = fork(1).sub(anchor).add(new THREE.Vector3(0, -extension * .16, 0));
        const flat = heading.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
        const hanging = flat.clone().applyAxisAngle(heading.clone().normalize(), (f % 2 ? 1 : -1) * 1.15);
        const start = anchor.clone().addScaledVector(heading.clone().normalize(), -shootSize * .25);
        middle.add(start, heading, flat, boughLength, boughLength * .72, boughCell, shade * 1.08);
        middle.add(start.clone().add(new THREE.Vector3(0, -shootSize * .12, 0)), heading, hanging, boughLength, boughLength * .60, boughCell, shade * .98);
        if (f % 2 === 0 || last) {
          distant.add(start, heading, f % 4 ? hanging : flat.applyAxisAngle(heading.clone().normalize(), (i + j) % 2 ? .5 : -.5),
            boughLength * 1.18, boughLength * 1.10, boughCell, shade * 1.06);
        }
      }
    }
  }

  // Close the leader with short upright shoots.
  for (let i = 0; i < 12; i++) {
    const height = lerp(.925, .992, i / 11), angle = i * goldenAngle;
    const heading = radial(angle).multiplyScalar(lerp(.95, .25, i / 11)).add(new THREE.Vector3(0, .75, 0));
    spray(center(height), heading, radial(angle + Math.PI / 2), lerp(.030, .020, i / 11), .017, i % shootCells, 1.05);
  }
  if (bark.middle && density > 0) {
    for (let i = 0; i < 3; i++) {
      const across = radial(i * TAU / 3);
      middle.add(center(.935), new THREE.Vector3(0, 1, 0), across, .078, .040, boughCell, 1);
      if (i < 2) distant.add(center(.93), new THREE.Vector3(0, 1, 0), across, .082, .048, boughCell, 1);
    }
  }
  return { near, middle, distant };
}
