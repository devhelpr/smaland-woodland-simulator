import * as THREE from 'three';
import { randomFrom } from './terrain';
import type { TreeKind } from './tree-types';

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
    curl = new THREE.Vector3(), dry = 0) {
    const axis = tip.clone().sub(base);
    const side = sideways.clone().addScaledVector(axis, -sideways.dot(axis) / axis.lengthSq()).normalize();
    const normal = axis.clone().cross(side).normalize();
    const sections = notched ? [.23, .38, .52, .67, .79]
      : oval < .5 ? [.17, .38, .62, .81] : [.30, .63];
    let previous = vertex(base, color, .77);
    for (const [i, t] of sections.entries()) {
      const mid = base.clone().addScaledVector(axis, t).addScaledVector(curl, Math.sin(t * Math.PI));
      const edge = width * Math.sin(t * Math.PI) ** oval * (notched && i % 2 ? .73 : 1);
      const shade = 1 - t * .21;
      const center = vertex(mid.clone().addScaledVector(normal, cup * Math.sin(t * Math.PI)), color, shade);
      const left = vertex(mid.clone().addScaledVector(side, edge), color, shade * .79);
      const right = vertex(mid.addScaledVector(side, -edge), color, shade * .91);
      if (i === 0) indices.push(previous, left, center, previous, center, right);
      else indices.push(previous, previous + 1, center, previous + 1, left, center,
        previous + 2, previous, center, previous + 2, center, right);
      previous = center;
    }
    const aged = dry > 0 ? color.clone().lerp(new THREE.Color('#9e8852'), dry) : color;
    const end = vertex(tip, aged, .92);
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

  function spray(start: THREE.Vector3, end: THREE.Vector3, transverse: THREE.Vector3, color: THREE.Color) {
    const axis = end.clone().sub(start);
    const side = transverse.clone().addScaledVector(axis, -transverse.dot(axis) / axis.lengthSq());
    const normal = axis.clone().cross(side).normalize();
    const first = positions.length / 3;
    const stations = [0, .28, .65, 1];
    for (const [row, t] of stations.entries()) {
      const bow = Math.sin(t * Math.PI);
      const center = start.clone().addScaledVector(axis, t).addScaledVector(normal, bow * axis.length() * .21);
      const lateral = side.clone().multiplyScalar(.033 + .95 * bow ** .87);
      for (const [column, edge] of [-1, 0, 1].entries()) {
        const point = center.clone().addScaledVector(lateral, edge)
          .addScaledVector(normal, -.30 * Math.abs(edge) * bow * side.length());
        vertex(point, color, edge === 0 ? 1 : .90, t, column / 2);
        if (row > 0 && column > 0) {
          const top = first + (row - 1) * 3 + column - 1;
          const bottom = top + 3;
          indices.push(top, bottom, top + 1, top + 1, bottom, bottom + 1);
        }
      }
    }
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
    leaf, spike, twig, spray, berry,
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

export function makeCrownFoliage(kind: TreeKind, seed: number, length: number, width: number, density: number,
  birch?: { hue: number; leafSize: number; leafRoundness: number; teeth: number }) {
  const rng = randomFrom(2187 + seed * 89);
  const mesh = foliageMesh();
  const bark = new THREE.Color(birch ? '#544536' : '#596145');
  const count = Math.round((birch ? 8 : 15) * density);
  const pine = kind === 'pine';

  return {
    sprig(start: THREE.Vector3, end: THREE.Vector3, transverse: THREE.Vector3) {
      const axis = end.clone().sub(start);
      const span = axis.length();
      if (span < .0001) return;
      const side = transverse.clone().addScaledVector(axis, -transverse.dot(axis) / axis.lengthSq()).normalize();
      if (side.lengthSq() === 0) return;
      const lift = axis.clone().cross(side).normalize();
      const spread = transverse.length();
      const bend = lift.clone().multiplyScalar(span * (.10 + rng() * .11));
      const along = (t: number) => start.clone().addScaledVector(axis, t).addScaledVector(bend, Math.sin(t * Math.PI));
      mesh.twig([start, along(.33), along(.67), end], side, span * .010, bark);
      if (!count) return;

      const shoots = span > .061 ? 3 : 2;
      for (let j = 0; j < shoots; j++) {
        const sign = j % 2 === 0 ? 1 : -1;
        const t = .24 + j * (.53 / shoots) + (rng() - .5) * .16;
        const root = along(t);
        const tip = along(Math.min(1, t + .29 + rng() * .21))
          .addScaledVector(side, sign * spread * (.30 + rng() * .47));
        tip.y -= span * (pine ? .075 : birch ? .17 : .27) * (.61 + rng() * .59);
        const middle = root.clone().lerp(tip, .49).addScaledVector(lift, span * .045);
        if (j === 0) mesh.twig([root, middle, tip], lift, span * .005, bark);
        else mesh.spike(root, tip, lift, span * .005, bark);
        const fan = lift.clone().multiplyScalar(spread * (.20 + rng() * .30) * sign)
          .addScaledVector(side, spread * (.36 + rng() * .22));
        const tone = mesh.shade((birch?.hue ?? (pine ? 100 : 119)) + rng() * 14, .14, .74 + rng() * .16);
        mesh.spray(root, tip, fan, tone);
      }

      for (let i = 0; i < count; i++) {
        const t = .15 + (i + rng() * .87) * .79 / count;
        const spin = i * 2.399 + rng() * .70;
        const ray = side.clone().multiplyScalar(Math.cos(spin)).addScaledVector(lift, Math.sin(spin));
        const attachment = along(t);
        const size = (birch?.leafSize ?? 1) * length * (.68 + rng() * .66) * (1 - t * .31);
        const bladeLength = Math.min(span * (birch ? .115 : pine ? .13 : .078), birch ? .0065 : pine ? .008 : .0041) * size;
        const greener = mesh.shade((birch?.hue ?? (pine ? 100 : 115)) + rng() * 20, .26 + rng() * .23,
          (birch ? .29 : .24) + rng() * .18);
        if (birch) {
          const base = attachment.clone().addScaledVector(ray, bladeLength * .36);
          const tip = base.clone().addScaledVector(ray, bladeLength).addScaledVector(axis, .31 * bladeLength / span);
          tip.y -= bladeLength * (.13 + rng() * .23);
          const transverse = ray.clone().cross(axis).normalize().addScaledVector(lift, (rng() - .5) * .44);
          mesh.spike(attachment, base, transverse, bladeLength * .042, bark);
          const leafWidth = bladeLength * width * birch.leafRoundness * .42;
          mesh.leaf(base, tip, transverse, leafWidth, leafWidth * .36, greener,
            birch.leafRoundness, birch.teeth > .25);
        } else {
          const pairs = pine ? 2 : 1;
          for (let needle = 0; needle < pairs; needle++) {
            const tip = attachment.clone().addScaledVector(ray, bladeLength * (.65 + rng() * .27))
              .addScaledVector(axis, bladeLength * (.39 + needle * .29) / span);
            mesh.spike(attachment, tip, ray.clone().cross(axis), bladeLength * width * (pine ? .037 : .078), greener);
          }
        }
      }
    },
    finish: mesh.finish,
  };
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
