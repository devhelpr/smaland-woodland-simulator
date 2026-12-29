/*!
 * Scots pine (Pinus sylvestris). The brush layout, the crown proportions and the bark colors are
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
import { boughCell, cellSize, makeSprays, needlePainter, radial, shootCells, type CrownWood, type FoliageSettings, type NeedleStroke } from './foliage-atlas';
import type { Curve } from './tree-wood';

const TAU = Math.PI * 2;
const goldenAngle = 2.39996;
const { clamp, lerp, degToRad, smoothstep } = THREE.MathUtils;

export const pineCrownStart = .50;
/** Crown width at equal steps from the lowest limbs to the domed top. */
const crownWidths = [.66, .90, 1, .76, .36];

// Dimensions of one shoot in metres. Needles grow in pairs.
const shoot = { length: .50, span: .25, needle: .078, rise: .45, pairs: 2, bundles: 40 };

/** A main twig with a few side shoots. Each one ends in a brush of long needles. */
function makeShoot(variant: number, settings: FoliageSettings) {
  const rng = randomFrom(98 + 7381 + 7583 * variant);
  const jitter = () => rng() * 2 - 1;
  const strokes: NeedleStroke[] = [];
  const forward = new THREE.Vector3(0, 0, 1);
  const { length, span } = shoot;
  const needleLength = Math.min(shoot.needle * settings.length, span * .92);
  const leader = length * .965 - needleLength;
  const lean = span * .19 * jitter(), phase = rng() * TAU;
  const axis = (t: number) => new THREE.Vector3(lean * t + .085 * span * Math.sin(Math.PI * t), leader * t, span * .16 * t * t);

  function brush(a: THREE.Vector3, b: THREE.Vector3, size: number) {
    const direction = b.clone().sub(a);
    const clothed = Math.min(direction.length() * .92, size * 1.7);
    direction.normalize();
    const side = direction.clone().cross(forward).normalize(), front = side.clone().cross(direction);
    const count = Math.round(shoot.bundles * settings.density), start = rng() * TAU;
    for (let i = 0; i < count; i++) {
      const t = (i + .5 + .35 * jitter()) / count;
      const base = b.clone().addScaledVector(direction, -clothed * (1 - t));
      const turn = start + i * goldenAngle + .3 * jitter();
      // The oldest needles stand out sideways and the youngest close around the bud.
      const slope = Math.min(1.5, -.2 + (.75 + .55 * shoot.rise) * Math.max(0, t) ** .85 + .42 * t ** 5 + .13 * jitter());
      const spread = .035 + .05 * rng(), reach = size * (.62 + .38 * rng());
      for (let j = 0; j < shoot.pairs; j++) {
        const around = (j + .25 * jitter()) * TAU / shoot.pairs;
        const yaw = turn + Math.cos(around) * spread, pitch = slope + Math.sin(around) * spread * .69;
        const outward = side.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(front, Math.sin(yaw))
          .multiplyScalar(Math.cos(pitch)).addScaledVector(direction, Math.sin(pitch));
        strokes.push({
          a: base, b: base.clone().addScaledVector(outward, reach * (.92 + .13 * rng())), needle: true, radius: .0009 * settings.width,
          light: .16 + .42 * t + .24 * outward.z + .29 * jitter(),
        });
      }
    }
  }

  const twig = (a: THREE.Vector3, b: THREE.Vector3, radius: number) => strokes.push({ a, b, radius, needle: false, light: .42 });
  const sideShoots = 6;
  let previous = new THREE.Vector3();
  for (let i = 0; i <= sideShoots; i++) {
    const last = i === sideShoots, t = last ? 1 : .14 + .70 * (i + .4 + .3 * jitter()) / sideShoots;
    const knot = axis(t);
    twig(previous, knot, .0055 * (1 - .4 * t));
    if (last) brush(previous, knot, needleLength);
    else {
      const size = needleLength * (.82 + .12 * rng());
      const sign = (i + variant) % 2 ? 1 : -1;
      const wide = Math.max(span * .3, span * .97 - size);
      const tip = new THREE.Vector3(knot.x * .5 + sign * wide * (.62 + .38 * rng()) * (1 - .45 * t * t),
        Math.min(leader, knot.y + wide * (.45 + .4 * rng())), knot.z + span * .34 * Math.sin(phase + 2.4 * i));
      twig(knot, tip, .003);
      brush(knot, tip, size);
    }
    previous = knot;
  }
  return strokes;
}

/** Three shoots and one whole bough, painted front to back into a square atlas. */
export function paintPineAtlas(settings: FoliageSettings) {
  const { pixels, stroke } = needlePainter({ needle: '#35503a', fresh: '#728a5c', twig: '#80522f' });
  const scaleX = cellSize * .495 / shoot.span, scaleY = cellSize * .99 / shoot.length;
  const needleWidth = 1.15 * settings.width;
  const shoots = Array.from({ length: shootCells }, (_, variant) => makeShoot(variant, settings));
  for (const [cell, strokes] of shoots.entries()) {
    for (const line of strokes) stroke(line, cell, scaleX, scaleY, needleWidth);
  }

  // The bough is a fan of the same shoots, fullest at its end.
  const rng = randomFrom(29691);
  const up = new THREE.Vector3(0, 0, 1), pose = new THREE.Matrix4();
  const boughShoots = 13;
  stroke({ a: new THREE.Vector3(), b: new THREE.Vector3(0, shoot.length * .58, 0), radius: .004, light: .3, needle: false },
    boughCell, scaleX, scaleY, needleWidth);
  for (let i = 0; i < boughShoots; i++) {
    const t = i / (boughShoots - 1), last = i === boughShoots - 1;
    const angle = last ? 0 : (i % 2 ? 1 : -1) * (1.10 - .55 * t + (rng() - .5) * .4);
    const scale = last ? .34 : .23 + rng() * .12;
    pose.makeRotationAxis(up, angle).scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(0, shoot.length * (.05 + .59 * t), (rng() - .4) * .08);
    for (const [n, line] of shoots[i % shootCells].entries()) {
      if (line.needle && n % 3 === 0) continue;
      // Side twigs disappear between the needles at this scale. Brown ones would tint the distant crowns.
      stroke({ ...line, needle: line.needle || line.radius <= .003, a: line.a.clone().applyMatrix4(pose), b: line.b.clone().applyMatrix4(pose) },
        boughCell, scaleX, scaleY, needleWidth * .80);
    }
  }
  return pixels;
}

type Trunk = {
  rng: () => number;
  variant: number;
  center: (height: number) => THREE.Vector3;
  radius: number;
  bark: CrownWood;
};

/** A bare trunk under an open, domed crown. Needles only grow on the young ends, so they form separate pads. */
export function growPineCrown({ rng, variant, center, radius, bark }: Trunk, assets: AssetSettings, density: number) {
  const near = makeSprays(), middle = makeSprays(), distant = makeSprays();
  const { wood, repeat } = bark;
  const percent = (key: 'branchLength' | 'branchThickness' | 'branchTaper' | 'branchCurve' | 'branchStart' | 'branchStack'
    | 'branchAttachJitter' | 'branchEmbed' | 'branchPitchNatural' | 'branchTiers' | 'branchesPerTier') => assets[key] / 100;
  const limbTint = (t: number) => [lerp(.96, .72, t), lerp(.94, .72, t), lerp(.92, .74, t)];
  const twigTint = () => [.60, .62, .66];
  const deadTint = () => [.62, .64, .68];
  const envelope = (level: number) => {
    const position = level * (crownWidths.length - 1), i = Math.min(crownWidths.length - 2, Math.floor(position));
    return lerp(crownWidths[i], crownWidths[i + 1], smoothstep(position - i, 0, 1));
  };

  /** Brushes crowd the outer half of a twig and turn up to the light. */
  function dress(path: Curve, count: number, size: number, shade: number, seed: number) {
    if (density === 0) return;
    const phase = rng() * TAU;
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / count, last = i === count - 1;
      const base = path(last ? .92 : .30 + .62 * t);
      const tangent = path(Math.min(1, t + .05)).sub(path(Math.max(0, t - .15))).normalize();
      const flank = tangent.clone().cross(new THREE.Vector3(0, 1, 0));
      if (flank.lengthSq() < .001) flank.copy(radial(phase));
      flank.normalize().applyAxisAngle(tangent, phase + i * goldenAngle);
      const heading = tangent.clone().addScaledVector(flank, last ? (rng() - .5) * .3 : .60 + rng() * .45);
      heading.y += .26 + rng() * .22;
      const across = heading.clone().cross(tangent);
      if (across.lengthSq() < .001) across.copy(flank);
      across.applyAxisAngle(heading.clone().normalize(), (rng() - .5) * 1.7);
      const length = size * (.80 + rng() * .40);
      near.add(base, heading, across, length, length, (seed + i) % shootCells, shade * (.85 + rng() * .30), .18);
    }
  }

  // Dead stubs stay behind where the crown has moved up.
  for (let i = 0; i < 7; i++) {
    const height = lerp(.24, pineCrownStart, rng()), angle = rng() * TAU, reach = (.012 + .045 * rng() ** 2) * percent('branchLength');
    const start = center(height), out = radial(angle), droop = rng() * .5 - .15;
    wood.branch(t => start.clone().addScaledVector(out, radius * .4 + reach * t).add(new THREE.Vector3(0, -reach * droop * t * t, 0)),
      radius * .10, radius * .035, 2, 4, deadTint, repeat * 2.5);
  }

  const tiers = Math.max(1, Math.round(6 * percent('branchTiers')));
  const branches = Math.max(1, Math.round(4 * percent('branchesPerTier')));
  const gap = assets.branchGap === 0 ? TAU / branches : degToRad(assets.branchGap);
  const scale = percent('branchLength');
  for (let i = 0; i < tiers; i++) {
    for (let j = 0; j < branches; j++) {
      const level = clamp((i + .15 + .55 * j / branches + (rng() - .5) * .6 * percent('branchAttachJitter')) / Math.max(1, tiers - .3), 0, 1);
      const height = clamp(pineCrownStart + percent('branchStart') + level * (.94 - pineCrownStart) * percent('branchStack'), .035, .97);
      const angle = degToRad(assets.branchRotation) + j * gap + i * degToRad(assets.branchWhorlAngle)
        + (rng() * 2 - 1) * (degToRad(assets.branchYawJitter) + .15 * percent('branchAttachJitter'));
      const outward = radial(angle), sideways = radial(angle + Math.PI / 2);
      const naturalReach = .185 * envelope(level) * (.62 + rng() * .56);
      const reach = naturalReach * scale;
      const stem = radius * (1 - .94 * height);
      // Old limbs spread level. Those near the top climb and close the dome.
      const naturalRise = Math.min(naturalReach * (lerp(.0, .54, level ** 1.4) + rng() * .28), (.99 - height) * .75);
      const pitch = Math.atan2(naturalRise, naturalReach) * percent('branchPitchNatural') + degToRad(assets.branchAngle);
      const rise = Math.tan(clamp(pitch, -1.32, 1.32)) * reach;
      const span = Math.hypot(reach, rise);
      const sweep = (rng() - .5) * .62, crook = (rng() - .5) * .16, kink = rng() * TAU;
      const root = center(height).addScaledVector(outward, stem * (1 - percent('branchEmbed')) * .70);
      const limb: Curve = t => root.clone().addScaledVector(outward, reach * t)
        .addScaledVector(sideways, reach * (sweep * t * t + crook * Math.sin(Math.PI * 2 * t)))
        .add(new THREE.Vector3(0, rise * t + span * (.09 * t ** 3 - .08 * Math.sin(Math.PI * t) + .035 * t * Math.sin(7 * t + kink))
          + reach * percent('branchCurve') * t * t, 0));
      const size = Math.min(stem * .62, radius * lerp(.36, .20, level)) * percent('branchThickness');
      const taper = percent('branchTaper');
      wood.branch(limb, size, size * taper, 8, 6, limbTint, repeat * 2.5, j * .15);
      bark.middle?.branch(limb, size, size * taper, 5, 4, limbTint, repeat * 2.5, j * .15);
      bark.distant?.branch(limb, size, size * taper, 2, 3, limbTint, repeat * 2.5, j * .15);

      const forks = 6 + assets.branchForks;
      const begin = clamp(.36 * assets.branchForkStart / 52, .05, .85);
      const forkTurn = assets.branchForkAngle / 40, forkRise = Math.tan(degToRad(assets.branchForkRise)) - Math.tan(degToRad(12));
      const shootSize = .036;
      for (let f = 0; f < forks; f++) {
        const v = (f + .6 + rng() * .31) / forks, last = f === forks - 1;
        const attach = begin + (1 - begin) * v, anchor = limb(attach);
        const turn = angle + (f % 2 ? 1 : -1) * (last ? rng() * .20 : (.42 + (1 - v) * .75 + rng() * .35) * forkTurn);
        const extension = (.018 + span * (.16 + .17 * (1 - v))) * (.85 + rng() * .40) * assets.branchForkLength / 44;
        const lift = .16 + rng() * .40 + forkRise;
        const along = radial(turn);
        const fork: Curve = t => anchor.clone().addScaledVector(along, extension * t)
          .add(new THREE.Vector3(0, extension * (lift * t ** 1.4 - .10 * Math.sin(Math.PI * t)), 0));
        const forkSize = size * lerp(1, taper, attach ** .65) * .56;
        wood.branch(fork, forkSize, forkSize * .32, 4, 4, limbTint, repeat * 2.8, f * .19);
        bark.middle?.branch(fork, forkSize, forkSize * .32, 2, 3, limbTint, repeat * 2.8, f * .19);

        const outer = clamp(attach * .7 + level * .35, 0, 1);
        const shade = lerp(.76, 1.10, outer) * (.90 + rng() * .20);
        const seed = variant * 7 + i * 5 + j * 3 + f;
        const twigs = 5;
        for (let m = 0; m < twigs; m++) {
          const q = .30 + .70 * (m + .75 + rng() * .25) / twigs, end = m === twigs - 1;
          const twigTurn = turn + (m % 2 ? -1 : 1) * (end ? rng() * .2 : .55 + .5 * (1 - q) + rng() * .45);
          const length = (.020 + .26 * extension) * (.85 + .45 * rng());
          const climb = .10 + rng() * .55, origin = fork(Math.min(1, q)), out = radial(twigTurn);
          const twig: Curve = t => origin.clone().addScaledVector(out, length * t).add(new THREE.Vector3(0, length * climb * t ** 1.4, 0));
          wood.branch(twig, forkSize * .32, forkSize * .12, 2, 3, twigTint, repeat * 3);
          dress(twig, 4, shootSize, shade, seed + m);
        }

        if (!bark.middle || density === 0) continue;
        // Flat, slightly tilted tufts keep the pads and the gaps between them.
        const tufts = 3;
        for (let m = 0; m < tufts; m++) {
          const end = m === tufts - 1;
          const heading = radial(turn + (end ? 0 : (m % 2 ? -1 : 1) * (.55 + rng() * .5)));
          heading.y = .22 + rng() * .45;
          const across = heading.clone().cross(new THREE.Vector3(0, 1, 0)).normalize()
            .applyAxisAngle(heading.clone().normalize(), (m - 1) * .95 + (rng() - .5) * .8);
          const tuft = (shootSize * 1.25 + extension * .62) * (.85 + rng() * .30);
          middle.add(fork(.30 + .25 * m), heading, across, tuft, tuft * .95, boughCell, shade * (.88 + rng() * .24));
          if (end || (m === 0 && f % 2 === 0)) {
            distant.add(fork(.22 + .20 * m), heading, across, tuft * 1.28, tuft * 1.22, boughCell, shade * (.90 + rng() * .20));
          }
        }
      }
    }
  }

  // A tuft of young shoots rounds off the leader.
  for (let i = 0; i < 9; i++) {
    const origin = center(lerp(.93, .992, i / 8)), out = radial(i * goldenAngle + variant), length = lerp(.060, .018, i / 8);
    const twig: Curve = t => origin.clone().addScaledVector(out, length * t).add(new THREE.Vector3(0, length * (.35 * t + .35 * t * t), 0));
    wood.branch(twig, radius * .06, radius * .025, 3, 3, twigTint, repeat * 3);
    dress(twig, 4, .035, 1.08, i);
  }
  if (bark.middle && density > 0) {
    for (let i = 0; i < 4; i++) {
      const out = radial(i * TAU / 4 + variant), upward = out.clone().multiplyScalar(.55).setY(1);
      middle.add(center(.935), upward, radial(i * TAU / 4 + variant + Math.PI / 2), .085, .080, boughCell, 1.05);
      if (i < 2) distant.add(center(.93), new THREE.Vector3(0, 1, 0), out, .092, .095, boughCell, 1.05);
    }
  }
  return { near, middle, distant };
}
