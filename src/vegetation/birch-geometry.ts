/*!
 * Birches. The growth pattern, the leaf outlines and the bark layout are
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
import { atlasSize, blankAtlas, boughCell, cellSize, makeSprays, radial, shootCells, type CrownWood } from './foliage-atlas';
import type { BirchKind } from './tree-types';
import type { Curve } from './tree-wood';

const TAU = Math.PI * 2;
const { clamp, lerp, degToRad, smoothstep } = THREE.MathUtils;

/** `lift` raises the limbs, `droop` lets the twigs hang and `widths` is the crown outline from base to top. */
export const birchProfiles = {
  // Silver birch, Betula pendula.
  birch: {
    start: .26, reach: .165, lift: .50, droop: .72, tiers: 7, widths: [.70, 1, .97, .72, .26],
    leaf: '#3d6126', fresh: '#7d9a42', leafWidth: .40, leafSize: .056, outline: 'diamond',
    bark: [1.10, 1.09, 1.04], barkRepeat: 4.3, barkBase: .62,
  },
  // Downy birch, Betula pubescens.
  birchDowny: {
    start: .25, reach: .178, lift: .60, droop: .34, tiers: 7, widths: [.86, 1, .82, .60, .24],
    leaf: '#3b5a28', fresh: '#748f40', leafWidth: .426, leafSize: .054, outline: 'ovate',
    bark: [.88, .84, .75], barkRepeat: 4.6, barkBase: .55,
  },
  // Cut-leaved silver birch, Betula pendula 'Laciniata'.
  birchLaciniata: {
    start: .22, reach: .138, lift: .56, droop: 1.05, tiers: 8, widths: [.86, 1, .88, .62, .22],
    leaf: '#41672a', fresh: '#829f47', leafWidth: .43, leafSize: .064, outline: 'cut',
    bark: [1.12, 1.11, 1.07], barkRepeat: 4.2, barkBase: .66,
  },
  // Erman's birch, Betula ermanii.
  birchErmanii: {
    start: .23, reach: .188, lift: .44, droop: .24, tiers: 7, widths: [.80, 1, .98, .78, .32],
    leaf: '#3c5926', fresh: '#708a3b', leafWidth: .39, leafSize: .064, outline: 'triangle',
    bark: [1.22, 1.05, .86], barkRepeat: 3.5, barkBase: .80,
  },
} satisfies Record<BirchKind, {
  start: number; reach: number; lift: number; droop: number; tiers: number; widths: [number, number, number, number, number];
  leaf: string; fresh: string; leafWidth: number; leafSize: number; outline: 'diamond' | 'ovate' | 'cut' | 'triangle';
  bark: [number, number, number]; barkRepeat: number; barkBase: number;
}>;
type BirchProfile = typeof birchProfiles[BirchKind];
type LeafSettings = { length: number; width: number; density: number };

/** Half the blade width at a point along the midrib, before the species width is applied. */
function outlineAt(shape: BirchProfile['outline'], f: number, side: number) {
  const arch = Math.sin(Math.PI * f);
  // A large tooth carries smaller ones on its outer edge.
  const tooth = (count: number) => (f * count + side * .16 + 1) % 1;
  if (shape === 'ovate') return .90 * arch ** .52 * (1.17 - .36 * f) * (1 - .36 * f ** 6) * (1 - .10 * tooth(9));
  const shoulder = shape === 'triangle' ? .20 : .274 + .022 * side;
  const rise = Math.min(1, f / shoulder), taper = Math.max(0, (f - shoulder) / (1 - shoulder));
  const blade = .92 * (rise * (2 - rise)) ** .66 * (1 - taper ** 1.55) * (1 - (shape === 'triangle' ? .42 : .58) * taper ** 2);
  if (shape === 'cut') return blade * (1 - .70 * tooth(4.6) ** 1.3);
  return blade * (1 - .11 * tooth(8) - .05 * tooth(21));
}

type Leaf = { x: number; y: number; angle: number; length: number; tilt: number; fresh: number; light: number };
type Shoot = { twigs: { x: number; y: number; toX: number; toY: number; radius: number }[]; leaves: Leaf[] };
// One leafy twig in metres. Its cell is square.
const shootLength = .34;

/** Leaves alternate along a slender twig and its short side shoots. */
function makeShoot(variant: number, profile: BirchProfile, settings: LeafSettings): Shoot {
  const rng = randomFrom(6132 + variant * 7607);
  const twigs: Shoot['twigs'] = [], leaves: Leaf[] = [];
  const leafScale = profile.leafSize * settings.length;

  function dress(x: number, y: number, heading: number, length: number, count: number, sway: number) {
    const at = (t: number) => {
      const across = sway * Math.sin(Math.PI * t);
      return { x: x + Math.sin(heading) * length * t + Math.cos(heading) * across, y: y + Math.cos(heading) * length * t - Math.sin(heading) * across };
    };
    const joints = 6;
    for (let i = 0; i < joints; i++) {
      const from = at(i / joints), to = at((i + 1) / joints);
      twigs.push({ ...from, toX: to.x, toY: to.y, radius: .0015 * (1 - .6 * i / joints) });
    }
    for (let i = 0; i < count; i++) {
      const last = i === count - 1, t = last ? 1 : .10 + .86 * (i + rng() * .5) / count;
      const node = at(t), side = i % 2 ? 1 : -1;
      const angle = heading + (last ? (rng() - .5) * .3 : side * (1.10 - .42 * t + (rng() - .5) * .55));
      const size = leafScale * (.72 + rng() * .42) * (last ? .82 : 1);
      const stalk = size * .27;
      twigs.push({ ...node, toX: node.x + Math.sin(angle) * stalk, toY: node.y + Math.cos(angle) * stalk, radius: .0006 });
      leaves.push({
        x: node.x + Math.sin(angle) * stalk, y: node.y + Math.cos(angle) * stalk, angle, length: size,
        // Leaves hang at different turns, so some show less of their width.
        tilt: .58 + .42 * rng(), fresh: clamp(.10 + .42 * t * rng() + .34 * rng(), 0, 1), light: .70 + rng() * .42,
      });
    }
  }

  const reach = shootLength - leafScale * 1.1;
  dress(0, .002, (rng() - .5) * .10, reach, Math.round(11 * settings.density), (variant % 2 ? .012 : -.012));
  for (let i = 0; i < 3; i++) {
    const side = (i + variant) % 2 ? 1 : -1;
    dress(0, reach * (.18 + i * .20), side * (.62 + rng() * .25), shootLength * (.30 - i * .04), Math.round(5 * settings.density), side * .008);
  }
  return { twigs, leaves };
}

export function paintBirchAtlas(kind: BirchKind, settings: LeafSettings) {
  const profile: BirchProfile = birchProfiles[kind];
  const base = new THREE.Color(profile.leaf).convertLinearToSRGB(), fresh = new THREE.Color(profile.fresh).convertLinearToSRGB();
  const pixels = blankAtlas(base.r * 235, base.g * 235, base.b * 235);
  const scale = cellSize * .985 / shootLength;

  /** Paints every texel of a cell around a segment. The callback returns a color, or nothing outside the shape. */
  function paint(cell: number, x: number, y: number, toX: number, toY: number, margin: number,
    shade: (along: number, across: number) => readonly [number, number, number] | null) {
    const fromX = cellSize / 2 + x * scale, fromY = cellSize * .005 + y * scale;
    const dx = (toX - x) * scale, dy = (toY - y) * scale, size = Math.hypot(dx, dy);
    if (size < .01) return;
    const left = cell % 2 * cellSize, bottom = (cell >> 1) * cellSize, pad = margin * scale + 1;
    for (let v = Math.max(2, Math.floor(fromY + Math.min(0, dy) - pad)); v <= Math.min(cellSize - 3, fromY + Math.max(0, dy) + pad); v++) {
      for (let u = Math.max(2, Math.floor(fromX + Math.min(0, dx) - pad)); u <= Math.min(cellSize - 3, fromX + Math.max(0, dx) + pad); u++) {
        const px = u - fromX, py = v - fromY;
        const color = shade((px * dx + py * dy) / (size * size), (px * dy - py * dx) / size / scale);
        if (!color) continue;
        const index = ((bottom + v) * atlasSize + left + u) * 4;
        for (let channel = 0; channel < 3; channel++) pixels[index + channel] = clamp(color[channel] * 255, 0, 255);
        pixels[index + 3] = 255;
      }
    }
  }

  function paintShoot({ twigs, leaves }: Shoot, cell: number, size: number, turn: number, x: number, y: number, light: number) {
    const sin = Math.sin(turn), cos = Math.cos(turn);
    const place = (px: number, py: number) => ({ x: x + (px * cos + py * sin) * size, y: y + (py * cos - px * sin) * size });
    for (const twig of twigs) {
      const from = place(twig.x, twig.y), to = place(twig.toX, twig.toY);
      const radius = Math.max(twig.radius * size, 1.1 / scale);
      paint(cell, from.x, from.y, to.x, to.y, radius, (t, across) => t < 0 || t > 1 || Math.abs(across) > radius ? null
        : [.33 * light, .25 * light, .18 * light]);
    }
    for (const leaf of leaves) {
      const from = place(leaf.x, leaf.y), length = leaf.length * size, angle = leaf.angle + turn;
      const width = length * profile.leafWidth * settings.width * leaf.tilt;
      paint(cell, from.x, from.y, from.x + Math.sin(angle) * length, from.y + Math.cos(angle) * length, width, (f, across) => {
        if (f <= 0 || f >= 1) return null;
        const side = across < 0 ? -1 : 1, edge = Math.abs(across) / width;
        if (edge > outlineAt(profile.outline, f, side)) return null;
        const vein = Math.abs((f * 7 - edge * 2.1 + 10) % 1 - .5);
        const relief = (edge < .055 ? 1.17 : vein > .43 ? 1.08 : 1) * (side < 0 ? 1.04 : .93) * (1.05 - .13 * f);
        const value = leaf.light * light * relief * 1.12;
        return [lerp(base.r, fresh.r, leaf.fresh) * value, lerp(base.g, fresh.g, leaf.fresh) * value, lerp(base.b, fresh.b, leaf.fresh) * value];
      });
    }
  }

  const shoots = Array.from({ length: shootCells }, (_, variant) => makeShoot(variant, profile, settings));
  shoots.forEach((shoot, cell) => paintShoot(shoot, cell, 1, 0, 0, 0, 1));
  const rng = randomFrom(29691);
  const boughShoots = 13;
  paint(boughCell, 0, 0, 0, shootLength * .68, .0016, (t, across) => t < 0 || t > 1 || Math.abs(across) > .0016 ? null : [.30, .22, .16]);
  for (let i = 0; i < boughShoots; i++) {
    const t = i / (boughShoots - 1), last = i === boughShoots - 1;
    const turn = last ? 0 : (i % 2 ? 1 : -1) * (1.0 - .55 * t + (rng() - .5) * .8);
    // Later shoots lie on top and catch more light.
    paintShoot(shoots[i % shootCells], boughCell, last ? .36 : .26 + rng() * .17, turn, 0, shootLength * (.06 + .59 * t), .78 + .28 * t);
  }
  return pixels;
}

type BirchTrunk = {
  rng: () => number;
  variant: number;
  center: (height: number, onFork: boolean) => THREE.Vector3;
  /** A second stem, for the downy birch. */
  fork?: { angle: number; end: number };
  radius: number;
  bark: CrownWood;
};

/** Limbs climb and arch over. Fine twigs hang from their forks, the longest on the outside of the crown. */
export function growBirchCrown({ rng, variant, center, fork: secondStem, radius, bark }: BirchTrunk, kind: BirchKind, assets: AssetSettings, density: number) {
  const profile: BirchProfile = birchProfiles[kind];
  const near = makeSprays(), middle = makeSprays(), distant = makeSprays();
  const { wood, repeat } = bark;
  const [red, green, blue] = profile.bark;
  // White bark ends in dark collars at the trunk and turns brown towards the twigs.
  const limbTint = (t: number) => {
    const white = smoothstep(t, .01, .13) * .55 + .30, brown = smoothstep(t, .15, .85);
    return [lerp(red * white, .36, brown), lerp(green * white, .28, brown), lerp(blue * white, .23, brown)];
  };
  const twigTint = () => [.33, .24, .19];
  const envelope = (level: number) => {
    const position = clamp(level, 0, 1) * (profile.widths.length - 1), i = Math.min(profile.widths.length - 2, Math.floor(position));
    return lerp(profile.widths[i], profile.widths[i + 1], smoothstep(position - i, 0, 1));
  };

  /** Leafy shoots alternate along a twig and turn around it, so a hanging twig looks full from every side. */
  function dress(path: Curve, count: number, size: number, shade: number, seed: number) {
    if (density === 0) return;
    const phase = rng() * TAU;
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / count, last = i === count - 1;
      const base = path(last ? .90 : t * .92);
      const tangent = path(Math.min(1, t + .05)).sub(path(Math.max(0, t - .15))).normalize();
      const flank = tangent.clone().cross(new THREE.Vector3(0, 1, 0));
      if (flank.lengthSq() < .001) flank.copy(radial(phase));
      flank.normalize().applyAxisAngle(tangent, phase + i * 2.39996);
      const heading = tangent.clone().addScaledVector(flank, last ? (rng() - .5) * .3 : .55 + rng() * .55);
      // Leaves are heavy for their thin stalks.
      heading.y -= .22 + profile.droop * .30;
      const across = heading.clone().cross(tangent);
      if (across.lengthSq() < .001) across.copy(flank);
      across.applyAxisAngle(heading.clone().normalize(), (rng() - .5) * 1.9);
      const length = size * (.80 + rng() * .40);
      near.add(base, heading, across, length, length, (seed + i) % shootCells, shade * (.84 + rng() * .32), .16);
    }
  }

  const percent = (key: 'branchLength' | 'branchThickness' | 'branchTaper' | 'branchCurve' | 'branchStart' | 'branchStack'
    | 'branchAttachJitter' | 'branchEmbed' | 'branchPitchNatural' | 'branchTiers' | 'branchesPerTier') => assets[key] / 100;
  const tiers = Math.max(1, Math.round(profile.tiers * percent('branchTiers')));
  const branches = Math.max(1, Math.round(4 * percent('branchesPerTier')));
  const gap = assets.branchGap === 0 ? TAU / branches : degToRad(assets.branchGap);
  const scale = percent('branchLength');
  const crownEnd = .95;

  for (let i = 0; i < tiers; i++) {
    for (let j = 0; j < branches; j++) {
      const onFork = Boolean(secondStem) && (i + j) % 2 === 1;
      // Birch limbs do not grow in whorls. Spread them over the whole height of a tier.
      const level = clamp((i + (j + .5) / branches + (rng() - .5) * .8 * percent('branchAttachJitter')) / tiers, 0, 1);
      const top = onFork ? secondStem!.end - .025 : .97;
      const height = clamp(profile.start + percent('branchStart') + level * (crownEnd - profile.start) * percent('branchStack') - (onFork ? .06 : 0), .035, top);
      const around = degToRad(assets.branchRotation) + j * gap + i * (degToRad(assets.branchWhorlAngle) + .28)
        + (rng() * 2 - 1) * (degToRad(assets.branchYawJitter) + .12 * percent('branchAttachJitter'));
      const angle = onFork ? secondStem!.angle + Math.atan2(Math.sin(around), Math.abs(Math.cos(around)) + .19) : around;
      const outward = radial(angle), sideways = radial(angle + Math.PI / 2);
      const naturalReach = profile.reach * envelope(level) * (.74 + rng() * .46);
      const reach = naturalReach * scale;
      const stem = radius * (onFork ? .67 : 1) * (1 - .94 * height);
      // Limbs reach for the light, but stay below the leader.
      const naturalRise = Math.min((1 - height) * (profile.lift * (.34 + .64 * level) + .145 * rng()), 1.02 - height);
      const pitch = Math.atan2(naturalRise, naturalReach) * percent('branchPitchNatural') + degToRad(assets.branchAngle);
      const rise = Math.tan(clamp(pitch, -1.32, 1.32)) * reach;
      const span = Math.hypot(reach, rise);
      const arch = .07 + .13 * (1 - level) * profile.droop, sweep = (rng() - .5) * .42;
      const root = center(height, onFork).addScaledVector(outward, stem * (1 - percent('branchEmbed')) * .70);
      const limb: Curve = t => root.clone().addScaledVector(outward, reach * t).addScaledVector(sideways, reach * sweep * t * t)
        .add(new THREE.Vector3(0, rise * t + span * arch * Math.sin(Math.PI * t) + reach * percent('branchCurve') * t * t, 0));
      const size = Math.min(stem * .62, radius * lerp(.42, .17, level)) * percent('branchThickness');
      const taper = percent('branchTaper');
      wood.branch(limb, size, size * taper, 7, 6, limbTint, repeat * 2.5, j * .15);
      bark.middle?.branch(limb, size, size * taper, 4, 4, limbTint, repeat * 2.5, j * .15);
      if ((i + j) % 3 !== 0) bark.distant?.branch(limb, size, size * taper, 2, 3, limbTint, repeat * 2.5, j * .15);

      const forks = 6 + assets.branchForks;
      const begin = clamp(.26 * assets.branchForkStart / 52, .05, .8);
      const forkTurn = assets.branchForkAngle / 40, forkRise = Math.tan(degToRad(assets.branchForkRise)) - Math.tan(degToRad(12));
      const shootSize = .043 * lerp(1, .78, level);
      for (let f = 0; f < forks; f++) {
        const v = (f + .6 + rng() * .31) / forks, last = f === forks - 1;
        const attach = begin + (1 - begin) * v, anchor = limb(attach);
        const turn = angle + (f % 2 ? 1 : -1) * (last ? rng() * .20 : (.32 + (1 - v) * 1.05 + rng() * .35) * forkTurn);
        const extension = span * (.21 + .17 * (1 - v)) * (.98 + rng() * .28) * assets.branchForkLength / 44;
        const lift = (.47 + profile.lift * .55 + rng() * .52) * (.89 - .81 * v * profile.droop) * .80 + forkRise;
        const along = radial(turn);
        const fork: Curve = t => anchor.clone().addScaledVector(along, extension * .87 * t)
          .add(new THREE.Vector3(0, extension * (lift * t - profile.droop * .34 * t ** 3), 0));
        const forkSize = size * lerp(1, taper, attach ** .65) * .56;
        wood.branch(fork, forkSize, forkSize * .30, 4, 4, t => limbTint(.45 + .55 * t), repeat * 2.8, f * .19);
        bark.middle?.branch(fork, forkSize, forkSize * .30, 2, 3, t => limbTint(.45 + .55 * t), repeat * 2.8, f * .19);

        const outer = clamp(attach * .75 + level * .30, 0, 1);
        const shade = lerp(.72, 1.10, outer) * (.90 + rng() * .20);
        const seed = variant * 7 + i * 5 + j * 3 + f;
        const twigs = 5;
        for (let m = 0; m < twigs; m++) {
          const q = (m + .88 + rng() * .115) / twigs;
          const twigTurn = turn + (m % 2 ? -1 : 1) * (m === twigs - 1 ? rng() * .4 : .75 + rng() * .95);
          const length = (.024 + .30 * extension) * (1 + .42 * rng());
          const drop = .39 * level + .47 * rng() - profile.droop * (.46 + 2.1 * v * q);
          const origin = fork(q), out = radial(twigTurn);
          // A twig leaves its fork level and then bends down under the leaves.
          const twig: Curve = t => origin.clone().addScaledVector(out, length * .68 * t ** .8)
            .add(new THREE.Vector3(0, length * (drop * t ** 1.5 + .16 * Math.sin(Math.PI * t)), 0));
          wood.branch(twig, forkSize * .26, forkSize * .08, 3, 3, twigTint, repeat * 3);
          dress(twig, Math.max(3, Math.round(2.8 + 30 * length)), shootSize, shade, seed + m);
        }

        if (!bark.middle || density === 0) continue;
        // Loose tufts hang from the fork. They follow its twigs, so the outline stays as open as up close.
        const tufts = 4;
        for (let m = 0; m < tufts; m++) {
          const q = (m + .75 + rng() * .25) / tufts;
          const heading = radial(turn + (m % 2 ? -1 : 1) * (m === tufts - 1 ? rng() * .4 : .55 + rng() * .95));
          heading.y = .25 * level + .35 * rng() - profile.droop * (.40 + 1.1 * v * q);
          const across = radial(rng() * TAU).add(new THREE.Vector3(0, .35, 0));
          const tuft = (shootSize * 1.05 + extension * .42) * (.82 + rng() * .40), origin = fork(q * .95);
          middle.add(origin, heading, across, tuft, tuft * .92, boughCell, shade * (.88 + rng() * .24));
          if (m === tufts - 1 || (m === 1 && f % 2 === 0)) {
            distant.add(fork(q * .7), heading, across, tuft * 1.38, tuft * 1.32, boughCell, shade * (.90 + rng() * .20));
          }
        }
      }
    }
  }

  // Leafy leaders close the crown.
  for (const onFork of secondStem ? [false, true] : [false]) {
    const end = onFork ? secondStem!.end : 1;
    for (let i = 0; i < 5; i++) {
      const height = end - .10 + i * .024, origin = center(height, onFork), out = radial(i * 2.39996 + variant);
      const length = lerp(.055, .022, i / 4);
      const twig: Curve = t => origin.clone().addScaledVector(out, length * .60 * t).add(new THREE.Vector3(0, length * (1.1 * t - .35 * t * t), 0));
      wood.branch(twig, radius * .05, radius * .015, 3, 3, twigTint, repeat * 3);
      dress(twig, 4, .034, 1.10, i);
    }
    if (!bark.middle || density === 0) continue;
    for (let i = 0; i < 2; i++) {
      const across = radial(i * Math.PI / 2 + variant), upward = new THREE.Vector3(0, 1, 0);
      middle.add(center(end - .09, onFork), upward, across, .12, .085, boughCell, 1.05);
      distant.add(center(end - .09, onFork), upward, across, .13, .095, boughCell, 1.05);
    }
  }
  return { near, middle, distant };
}
