import * as THREE from 'three';
import { randomFrom } from '../world/terrain';
import type { TreeKind } from './tree-types';
import type { Curve } from './tree-wood';

export type PlantKind = 'fern' | 'bilberry' | 'grass' | 'moss';

function foliageMesh() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = [];
  const tint = new THREE.Color();
  const vertex = (point: THREE.Vector3, color: THREE.Color, shade = 1, u = -2, v = 0) => {
    const index = positions.length / 3;
    positions.push(point.x, point.y, point.z);
    uv.push(u, v);
    colors.push(color.r * shade, color.g * shade, color.b * shade);
    return index;
  };

  function leaf(base: THREE.Vector3, tip: THREE.Vector3, sideways: THREE.Vector3, width: number,
    cup: number, color: THREE.Color, oval = .58, notched = false,
    curl = new THREE.Vector3(), dry = 0, twist = 0) {
    const axis = tip.clone().sub(base);
    const side = sideways.clone().addScaledVector(axis, -sideways.dot(axis) / axis.lengthSq()).normalize();
    const normal = axis.clone().cross(side).normalize();
    const along = axis.clone().normalize();
    const sections = notched ? [.23, .38, .52, .67, .79]
      : twist !== 0 ? [.22, .50, .78] : oval < .5 ? [.17, .38, .62, .81] : [.30, .63];
    let previous = twist ? vertex(base, color, .77, .5, 0) : vertex(base, color, .77);
    for (const [i, t] of sections.entries()) {
      const mid = base.clone().addScaledVector(axis, t).addScaledVector(curl, Math.sin(t * Math.PI));
      const edge = width * Math.sin(t * Math.PI) ** oval * (notched && i % 2 ? .73 : 1);
      const shade = 1 - t * .21;
      const angle = twist * t ** 1.3;
      const across = twist ? side.clone().applyAxisAngle(along, angle) : side;
      const ridge = twist ? normal.clone().applyAxisAngle(along, angle) : normal;
      const center = vertex(mid.clone().addScaledVector(ridge, cup * Math.sin(t * Math.PI)), color, shade, twist ? .5 : -2, t);
      const left = vertex(mid.clone().addScaledVector(across, edge), color, shade * .79, twist ? 0 : -2, t);
      const right = vertex(mid.addScaledVector(across, -edge), color, shade * .91, twist ? 1 : -2, t);
      if (i === 0) indices.push(previous, left, center, previous, center, right);
      else indices.push(previous, previous + 1, center, previous + 1, left, center,
        previous + 2, previous, center, previous + 2, center, right);
      previous = center;
    }
    const aged = dry > 0 ? color.clone().lerp(new THREE.Color('#9e8852'), dry) : color;
    const end = vertex(tip, aged, .92, twist ? .5 : -2, 1);
    indices.push(previous, previous + 1, end, previous + 2, previous, end);
  }

  // Three sides and a pointed tip give a narrow leaf a solid cross-section.
  function spike(base: THREE.Vector3, tip: THREE.Vector3, side: THREE.Vector3, width: number, color: THREE.Color) {
    const axis = tip.clone().sub(base);
    const across = side.clone().addScaledVector(axis, -side.dot(axis) / axis.lengthSq()).normalize();
    const up = axis.clone().cross(across).normalize();
    const a = vertex(base.clone().addScaledVector(across, width), color, .92);
    const b = vertex(base.clone().addScaledVector(across, -width), color, .73);
    const c = vertex(base.clone().addScaledVector(up, width * .78), color);
    const d = vertex(tip, color, 1.12);
    indices.push(a, b, d, b, c, d, c, a, d);
  }

  function twig(points: THREE.Vector3[], side: THREE.Vector3, width: number, color: THREE.Color) {
    const first = positions.length / 3;
    for (const [i, point] of points.entries()) {
      const tangent = points[Math.min(i + 1, points.length - 1)].clone()
        .sub(points[Math.max(0, i - 1)]).normalize();
      const across = side.clone().addScaledVector(tangent, -side.dot(tangent)).normalize();
      const up = tangent.clone().cross(across);
      const radius = width * (1 - .88 * i / (points.length - 1));
      for (let edge = 0; edge < 3; edge++) {
        const angle = edge * Math.PI * 2 / 3;
        vertex(point.clone().addScaledVector(across, Math.cos(angle) * radius)
          .addScaledVector(up, Math.sin(angle) * radius), color, .85 + edge * .09);
        if (i === 0) continue;
        const lower = first + (i - 1) * 3;
        const next = (edge + 1) % 3;
        indices.push(lower + edge, lower + edge + 3, lower + next,
          lower + next, lower + edge + 3, lower + next + 3);
      }
    }
  }

  function needle(base: THREE.Vector3, tip: THREE.Vector3, sideways: THREE.Vector3, width: number,
    tint: THREE.Color, solid: boolean) {
    const axis = tip.clone().sub(base);
    const side = sideways.clone().cross(axis).normalize();
    const up = axis.clone().cross(side).normalize();
    const shoulder = base.clone().lerp(tip, .43).addScaledVector(up, axis.length() * .09);
    const root = vertex(base, tint, .77);
    const left = vertex(shoulder.clone().addScaledVector(side, width), tint, .88);
    const right = vertex(shoulder.clone().addScaledVector(side, -width), tint, .96);
    const ridge = vertex(shoulder.addScaledVector(up, width * .90), tint, 1.04);
    const point = vertex(tip, tint, 1.10);
    indices.push(root, left, ridge, root, ridge, right, left, point, ridge, ridge, point, right);
    if (solid) indices.push(root, right, left, left, right, point);
  }

  function berry(center: THREE.Vector3, radius: number, color: THREE.Color) {
    const base = positions.length / 3;
    for (const [x, y, z] of [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]]) {
      vertex(center.clone().add(new THREE.Vector3(x, y, z).multiplyScalar(radius)), color, y > 0 ? 1.23 : .83);
    }
    for (let i = 1; i <= 4; i++) {
      const next = i % 4 + 1;
      indices.push(base, base + next, base + i, base + 5, base + i, base + next);
    }
  }

  return {
    leaf, spike, twig, needle, berry,
    shade(hue: number, saturation: number, lightness: number) {
      return tint.setHSL(hue / 360, saturation, lightness, THREE.SRGBColorSpace);
    },
    finish() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

type LeafProfile = { hue: number; leafSize: number; leafRoundness: number; teeth: number };
type CrownSettings = { length: number; width: number; density: number; birch?: LeafProfile };
type Twig = (curve: Curve, radius: number, sections: number) => void;

export function makeCrownFoliage(kind: TreeKind, settings: CrownSettings, addTwig?: Twig) {
  const mesh = foliageMesh();
  const { length, width, density, birch } = settings;
  const pine = kind === 'pine';
  const petiole = new THREE.Color('#676336');

  function sprig(start: THREE.Vector3, end: THREE.Vector3, transverse: THREE.Vector3, seed: number) {
    const rng = randomFrom(seed);
    const axis = end.clone().sub(start);
    const span = axis.length();
    if (span < .0001) return;
    const side = transverse.clone().addScaledVector(axis, -transverse.dot(axis) / axis.lengthSq()).normalize();
    if (!side.lengthSq()) return;
    const lift = axis.clone().cross(side).normalize();
    const spread = transverse.length();
    const bow = span * (.07 + rng() * .10);
    const shoot: Curve = t => start.clone().addScaledVector(axis, t)
      .addScaledVector(lift, Math.sin(Math.PI * t) * bow);
    addTwig?.(shoot, span * (birch ? .010 : .014), 3);

    const laterals = pine ? 2 : 3;
    for (let j = 0; j <= laterals; j++) {
      const sign = j % 2 ? 1 : -1;
      const t = .17 + j * (.57 / laterals) + rng() * .09;
      const axial = j === laterals;
      const root = shoot(t);
      const tip = axial ? end : shoot(Math.min(.96, t + (birch ? .19 : .24) + rng() * .15))
        .addScaledVector(side, sign * spread * (.53 + rng() * .65))
        .addScaledVector(lift, spread * (rng() - .48) * (pine ? 1.4 : .88));
      if (!axial) tip.y -= spread * (birch ? .38 : pine ? .08 : .48) * (.7 + rng() * .65);
      const ray = tip.clone().sub(root);
      const twig: Curve = s => root.clone().addScaledVector(ray, s)
        .addScaledVector(lift, Math.sin(Math.PI * s) * ray.length() * .12);
      if (!axial) addTwig?.(twig, span * (birch ? .0041 : .0054), 2);

      const count = Math.round((birch ? 7 : pine ? 10 : 13) * density * (axial ? 1.15 : 1));
      for (let i = 0; i < count; i++) {
        const progress = .14 + (i + rng() * .82) / count * .84;
        const attachment = axial ? shoot(THREE.MathUtils.lerp(t, 1, progress)) : twig(progress);
        const rotation = i * (birch ? Math.PI * .93 : 2.39996) + j * .62 + rng() * .5;
        const forward = axial ? axis : ray;
        const lateral = side.clone().addScaledVector(forward, -side.dot(forward) / forward.lengthSq()).normalize();
        const normal = forward.clone().cross(lateral).normalize();
        const outward = lateral.clone().multiplyScalar(Math.cos(rotation)).addScaledVector(normal, Math.sin(rotation));
        const growth = (.76 + rng() * .65) * (1.05 - progress * .28);
        const green = mesh.shade((birch?.hue ?? (pine ? 94 : 106)) + 12 * rng() - 4 * progress,
          (birch ? .32 : .23) + rng() * .18, (birch ? .30 : .22) + rng() * .13 + progress * .055);
        if (birch) {
          const blade = Math.min(.0115, span * .18) * birch.leafSize * length * growth;
          const direction = outward.clone().addScaledVector(forward, .28 / forward.length()).normalize();
          const stem = attachment.clone().addScaledVector(direction, blade * .28);
          const leafTip = stem.clone().addScaledVector(direction, blade);
          leafTip.y -= blade * (.12 + rng() * .36);
          const across = direction.clone().cross(forward).normalize().addScaledVector(normal, (rng() - .5) * .5);
          mesh.spike(attachment, stem, across, blade * .045, petiole);
          const bladeWidth = blade * width * birch.leafRoundness * .46;
          const curl = normal.clone().multiplyScalar(blade * (rng() * .25 - .12));
          const twist = (rng() > .5 ? 1 : -1) * (.22 + rng() * .80);
          mesh.leaf(stem, leafTip, across, bladeWidth, bladeWidth * (.23 + rng() * .48), green,
            birch.leafRoundness, birch.teeth > .25, curl, 0, twist);
        } else {
          const blade = Math.min(pine ? .0096 : .0065, span * (pine ? .23 : .17)) * length * growth;
          const needles = pine ? 2 : 1;
          for (let n = 0; n < needles; n++) {
            const diverge = pine ? (n === 0 ? -.19 : .19) : 0;
            const direction = outward.clone().addScaledVector(normal, diverge)
              .addScaledVector(forward, (pine ? .8 : .4) / forward.length()).normalize();
            const tip = attachment.clone().addScaledVector(direction, blade * (.87 + rng() * .22));
            mesh.needle(attachment, tip, normal.clone().addScaledVector(lateral, .37),
              blade * width * (pine ? .040 : .082), green, !pine);
          }
        }
      }
    }
  }

  return { sprig, finish: mesh.finish };
}

export function bakeCrownAtlas(canvas: HTMLCanvasElement, kind: TreeKind, settings: CrownSettings) {
  const context = canvas.getContext('2d')!;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  if (settings.density === 0) return;
  const foliage = makeCrownFoliage(kind, settings);
  // Project a cluster of the same modeled shoots into two stacked atlas cells.
  const count = settings.birch ? 6 : kind === 'spruce' ? 14 : 11;
  const rng = randomFrom(29691);
  for (let i = 0; i < count; i++) {
    const spread = .039 + rng() * .013;
    const bottom = new THREE.Vector3(.037 * rng(), (rng() - .5) * .020, (rng() - .5) * .018);
    const top = new THREE.Vector3(.095 + rng() * .029, (rng() - .5) * .048, (rng() - .5) * .052);
    foliage.sprig(bottom, top, new THREE.Vector3(0, (rng() - .5) * spread * 1.35, spread), 29691 + i * 1783);
  }
  const mesh = foliage.finish();
  const { position, color } = mesh.attributes;
  const index = mesh.index!;
  const tint = new THREE.Color();
  for (let view = 0; view < 2; view++) {
    const angle = view * Math.PI * .39;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const projected = Array.from({ length: position.count }, (_, i) => {
      const y = position.getY(i), z = position.getZ(i);
      return { u: position.getX(i), v: z * cos + y * sin, depth: y * cos - z * sin };
    });
    if (!projected.length) continue;
    let uMin = Infinity, uMax = -Infinity, vExtent = 0;
    for (const { u, v } of projected) {
      uMin = Math.min(uMin, u);
      uMax = Math.max(uMax, u);
      vExtent = Math.max(vExtent, Math.abs(v));
    }
    const points = projected.map(p => ({
      x: width * (.045 + .91 * (p.u - uMin) / Math.max(.0001, uMax - uMin)),
      y: height * (.25 + view * .5 - .225 * p.v / Math.max(.0001, vExtent)),
      depth: p.depth,
    }));
    const faces = Array.from({ length: index.count / 3 }, (_, i) => {
      const a = index.getX(i * 3), b = index.getX(i * 3 + 1), c = index.getX(i * 3 + 2);
      return { a, b, c, depth: points[a].depth + points[b].depth + points[c].depth };
    }).sort((a, b) => a.depth - b.depth);
    for (const { a, b, c } of faces) {
      tint.setRGB((color.getX(a) + color.getX(b) + color.getX(c)) / 3,
        (color.getY(a) + color.getY(b) + color.getY(c)) / 3, (color.getZ(a) + color.getZ(b) + color.getZ(c)) / 3);
      context.fillStyle = tint.getStyle(THREE.SRGBColorSpace);
      context.beginPath();
      context.moveTo(points[a].x, points[a].y);
      context.lineTo(points[b].x, points[b].y);
      context.lineTo(points[c].x, points[c].y);
      context.fill();
      if (!settings.birch) {
        context.strokeStyle = context.fillStyle;
        context.lineWidth = 1.24;
        context.stroke();
      }
    }
  }
  mesh.dispose();
}

export function solidPlantGeometry(kind: PlantKind) {
  const rng = randomFrom(391 + ['fern', 'bilberry', 'grass', 'moss'].indexOf(kind) * 123);
  const mesh = foliageMesh();
  const stemColor = new THREE.Color('#627238');
  const berryColor = new THREE.Color('#343b55');
  const vertical = new THREE.Vector3(0, 1, 0);
  const stems = { fern: 7, bilberry: 5, grass: 23, moss: 16 }[kind];

  for (let i = 0; i < stems; i++) {
    const angle = i * 2.399 + rng() * .55;
    const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const side = vertical.clone().cross(direction);
    const length = (kind === 'fern' ? .85 : kind === 'bilberry' ? .46 : .36) * (.65 + rng() * .46);
    const height = (kind === 'fern' ? .42 : kind === 'bilberry' ? .51 : kind === 'grass' ? .56 : .105) * (.42 + rng() * .72);
    const root = direction.clone().multiplyScalar(rng() * (kind === 'moss' ? .29 : .13));
    root.y = .015;
    const arch = (t: number) => {
      const point = root.clone().addScaledVector(direction, length * t ** 1.32);
      point.y += height * (kind === 'fern' ? Math.sin(t * 2.16) : Math.sin(t * 1.36));
      return point;
    };
    if (kind === 'grass') {
      const tip = arch(1);
      const curl = vertical.clone().multiplyScalar(height * (.18 + rng() * .22))
        .addScaledVector(side, (rng() - .5) * .16);
      const tone = mesh.shade(66 + rng() * 34, .24 + rng() * .24, .27 + rng() * .16);
      mesh.leaf(root, tip, side, .006 + rng() * .011, .008, tone, .34, false, curl, rng() ** 3 * .86);
      continue;
    }
    if (kind === 'moss') {
      const tip = root.clone().addScaledVector(direction, .063 + rng() * .124);
      tip.y += height;
      const middle = root.clone().lerp(tip, .42).addScaledVector(vertical, .026);
      const hue = 59 + rng() * 31;
      mesh.twig([root, middle, tip], side, .0048, mesh.shade(hue, .39, .25));
      for (let j = 1; j <= 5; j++) {
        const base = root.clone().lerp(tip, j / 6).addScaledVector(vertical, Math.sin(j * Math.PI / 6) * .025);
        const end = base.clone().addScaledVector(side, (j % 2 ? 1 : -1) * (.022 + rng() * .024))
          .addScaledVector(direction, .035 + rng() * .019).addScaledVector(vertical, .018 + rng() * .013);
        mesh.spike(base, end, direction, .003 + rng() * .003, mesh.shade(hue, .38, .29 + rng() * .18));
      }
      continue;
    }

    const segments = kind === 'fern' ? 5 : 3;
    mesh.twig(Array.from({ length: segments + 1 }, (_, j) => arch(j / segments)), side, .009, stemColor);
    const pairs = kind === 'fern' ? 8 : 5;
    for (let j = 1; j <= pairs; j++) {
      const t = j / (pairs + 1);
      const length = (kind === 'fern' ? .20 : .155) * (.41 + Math.sin(t * Math.PI) * .71) * (1 - .49*t);
      for (const sign of [-1, 1]) {
        const growth = length * (.74 + rng() * .49);
        const base = arch(t + sign * .019 + (rng() - .5) * .028);
        const tip = base.clone().addScaledVector(side, sign * growth)
          .addScaledVector(direction, growth * (.31 + rng() * .25))
          .addScaledVector(vertical, growth * (kind === 'fern' ? -.12 + rng() * .28 : .24));
        mesh.leaf(base, tip, direction.clone().addScaledVector(vertical, .28),
          growth * (kind === 'fern' ? .18 : .40), growth * .14,
          mesh.shade((kind === 'fern' ? 77 : 92) + rng() * 25, .29 + rng() * .15, .26 + rng() * .19),
          kind === 'fern' ? .84 : .63, kind === 'fern' && j % 3 === 1, vertical.clone().multiplyScalar(growth * .14));
        if (kind === 'bilberry' && j < 4 && rng() < .25) {
          mesh.berry(base.clone().lerp(tip, .46).addScaledVector(vertical, -.019), .022, berryColor);
        }
      }
    }
  }
  return mesh.finish();
}
