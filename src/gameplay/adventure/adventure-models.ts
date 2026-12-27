import * as THREE from 'three';
import { markMoving } from '../../rendering/shader-library';
import { addMicroSurface } from '../../rendering/surface-maps';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeAdventureMaterials, type AdventureSurfaces } from './adventure-materials';
import { randomFrom } from '../../world/terrain';

type Point = [number, number, number];
const circle = Math.PI * 2;

function mesh(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

// Bake rigid details by material so claws, rivets and rubble don't each take a draw call.
function batch(parent: THREE.Group) {
  const batches = new Map<THREE.Material, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
  for (const child of parent.children) {
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material) || child.material.transparent) continue;
    const parts = batches.get(child.material) ?? [];
    parts.push(child);
    batches.set(child.material, parts);
  }
  for (const [material, parts] of batches) {
    if (parts.length === 1) continue;
    const geometries = parts.map(part => {
      part.updateMatrix();
      return (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(part.matrix);
    });
    const geometry = mergeGeometries(geometries);
    for (const source of geometries) source.dispose();
    if (geometry) {
      parent.remove(...parts);
      mesh(parent, geometry, material);
    }
  }
}

function stoneGeometry(seed: number, detail: number) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const vertex = geometry.attributes.position;
  for (let i = 0; i < vertex.count; i++) {
    const x = vertex.getX(i), y = vertex.getY(i), z = vertex.getZ(i);
    const shape = 1 + Math.sin(x * 7 + z * 5 + seed) * .083 + Math.cos(y * 8 - z * 4 - seed) * .095;
    vertex.setXYZ(i, x * shape + y * .17, Math.max(-.78, y * shape), z * shape);
  }
  // Share normals across the UV seams while retaining some of the chipped planes.
  const positionsOnly = new THREE.BufferGeometry();
  positionsOnly.setAttribute('position', vertex);
  const welded = mergeVertices(positionsOnly);
  welded.computeVertexNormals();
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const smooth = new THREE.Vector3(), face = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    smooth.fromBufferAttribute(welded.attributes.normal, welded.index!.getX(i));
    face.fromBufferAttribute(normals, i).lerp(smooth, .77).normalize();
    normals.setXYZ(i, face.x, face.y, face.z);
  }
  welded.dispose();
  positionsOnly.dispose();
  return geometry;
}

function timber(points: Point[], start: number, end: number, steps = 10, sides = 9) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  const geometry = new THREE.TubeGeometry(curve, steps, 1, sides);
  const vertex = geometry.attributes.position;
  const center = new THREE.Vector3(), offset = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, center);
    const radius = THREE.MathUtils.lerp(start, end, t);
    for (let j = 0; j <= sides; j++) {
      const index = i * (sides + 1) + j;
      const angle = j / sides * circle;
      const ridges = 1 + Math.cos(angle * 3 + t * 4) * .15 + Math.sin(angle * 5 - t * 7) * .10;
      offset.fromBufferAttribute(vertex, index).sub(center).multiplyScalar(radius * ridges).add(center);
      vertex.setXYZ(index, offset.x, offset.y, offset.z);
      // Tube UVs run lengthwise along U, while the bark fibres run along V.
      geometry.attributes.uv.setXY(index, j / sides, t);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

function crystalGeometry(seed: number, height: number, width: number, sides = 7) {
  const random = randomFrom(seed);
  const lower: Point[] = [], waist: Point[] = [], shoulder: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = i / sides * circle + (random() - .5) * .18;
    const x = Math.cos(angle) * width, z = Math.sin(angle) * width;
    lower.push([x * .57 - width * .14, height * (-.39 + random() * .09), z * .62]);
    waist.push([x, height * (-.23 + random() * .12), z]);
    shoulder.push([x * .83 + width * .23, height * (.17 + random() * .17), z * .80]);
  }
  const tip: Point = [width * .53, height * .60, width * -.23];
  const base: Point = [-width * .24, -height * .51, 0];
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const shade = .48 + random() * .5;
    const faceWidth = .48 + random() * .28;
    function vertex(point: Point, u: number, brightness = shade) {
      positions.push(...point);
      uvs.push(u, (point[1] - base[1]) / (tip[1] - base[1]));
      colors.push(brightness, brightness, brightness);
    }
    vertex(base, .45, shade * .55); vertex(lower[i], .1); vertex(lower[j], faceWidth);
    vertex(lower[i], .1); vertex(waist[i], .1); vertex(waist[j], faceWidth, shade * .79);
    vertex(lower[i], .1); vertex(waist[j], faceWidth, shade * .79); vertex(lower[j], faceWidth);
    vertex(waist[i], .1); vertex(shoulder[i], .1); vertex(shoulder[j], faceWidth);
    vertex(waist[i], .1); vertex(shoulder[j], faceWidth); vertex(waist[j], faceWidth, shade * .79);
    vertex(shoulder[i], .1); vertex(tip, .48, 1); vertex(shoulder[j], faceWidth);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeAdventureModels(surfaces: AdventureSurfaces) {
  const group = markMoving(new THREE.Group());
  group.visible = false;
  const { stone, mossy, wood, splitWood, brass, trim, glass, mineral, liveLight, deadLight } = makeAdventureMaterials(surfaces);
  const copperOxide = new THREE.MeshStandardMaterial({ map: brass.map, color: '#303b30', roughness: .82, metalness: .3 });
  addMicroSurface(copperOxide, 'pores', 5, .5);
  const eyeSocket = new THREE.MeshStandardMaterial({ map: surfaces.bark, color: '#271c20', roughness: .96 });
  addMicroSurface(eyeSocket, 'pores', 5, .5);
  const calmEyes = mineral('#c4a4ec', 1.65);
  const attackEyes = mineral('#ff6656', 2.3);
  const stunnedEyes = mineral('#ffe6a4', 2.3);
  const rockShapes = Array.from({ length: 5 }, (_, i) => stoneGeometry(i * 11, 3));
  const mossShapes = Array.from({ length: 3 }, (_, i) => stoneGeometry(i * 7 + 5, 2));
  const rivet = new THREE.SphereGeometry(.024, 8, 6);

  function rock(parent: THREE.Group, x: number, y: number, z: number, sx: number, sy: number, sz: number, variant: number, covered = false) {
    const shapes = covered ? mossShapes : rockShapes;
    const object = mesh(parent, shapes[variant % shapes.length], covered ? mossy : stone, x, y, z);
    object.scale.set(sx, sy, sz);
    object.rotation.y = variant * 2.4;
    return object;
  }

  function foundation(parent: THREE.Group, seed: number, scale: number) {
    rock(parent, 0, .21 * scale, 0, .51 * scale, .32 * scale, .43 * scale, seed);
    const random = randomFrom(seed);
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * circle + random() * .4;
      const distance = (.35 + random() * .17) * scale;
      const size = (.09 + random() * .14) * scale;
      const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance;
      rock(parent, x, size * .26, z, size, size * .65, size * .88, seed + i);
      rock(parent, x * .97, size * .73, z * .97, size * .81, size * .29, size * .73, seed + i, true);
    }
    rock(parent, -.22 * scale, .39 * scale, .05 * scale, .24 * scale, .105 * scale, .30 * scale, seed, true);
    rock(parent, .20 * scale, .40 * scale, -.13 * scale, .23 * scale, .085 * scale, .23 * scale, seed + 1, true);
  }

  function turning(parent: THREE.Group, profile: [number, number][], y: number, material = brass, sides = 32) {
    return mesh(parent, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides), material, 0, y);
  }

  const beacon = new THREE.Group();
  group.add(beacon);
  const pedestal = new THREE.Group();
  beacon.add(pedestal);
  foundation(pedestal, 22, 1.18);
  rock(pedestal, 0, .49, 0, .32, .33, .28, 1);
  rock(pedestal, 0, .76, 0, .38, .115, .34, 2);
  batch(pedestal);

  const lantern = new THREE.Group();
  beacon.add(lantern);
  lantern.position.y = .82;
  turning(lantern, [[0, 0], [.25, 0], [.32, .03], [.33, .08], [.30, .11], [.27, .12],
    [.29, .145], [.28, .17], [0, .17]], 0);
  turning(lantern, [[.318, .045], [.338, .052], [.338, .069], [.322, .079]], 0, trim);
  turning(lantern, [[0, 0], [.093, 0], [.107, .03], [.068, .055], [.045, .080], [0, .08]], .16, trim);
  turning(lantern, [[0, 0], [.31, 0], [.34, .025], [.34, .057], [.305, .074], [.28, .088],
    [.245, .115], [.17, .19], [.09, .22], [.076, .27], [.077, .31], [.096, .326], [0, .34]], .60);
  turning(lantern, [[.328, 0], [.352, .008], [.352, .025], [.333, .038]], .623, trim);
  turning(lantern, [[.071, 0], [.085, .009], [.080, .018], [.071, .025]], .837, trim);
  turning(lantern, [[.075, 0], [.087, .009], [.084, .018], [.076, .023]], .895, trim);
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.078, .90, 0), new THREE.Vector3(-.13, 1.01, 0), new THREE.Vector3(0, 1.085, 0),
    new THREE.Vector3(.13, 1.01, 0), new THREE.Vector3(.078, .90, 0),
  ]);
  mesh(lantern, new THREE.TubeGeometry(handleCurve, 22, .014, 8), trim);

  function pane(angle: number, corners: [number, number][]) {
    const positions: number[] = [], uvs: number[] = [];
    for (const [u, v] of corners) {
      const x = (u - .5) * .248, y = .17 + v * .431;
      const radius = .231 + Math.sin(v * Math.PI) * .025;
      positions.push(radius * Math.sin(angle) + x * Math.cos(angle), y, radius * Math.cos(angle) - x * Math.sin(angle));
      uvs.push(u, v);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(corners.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]);
    geometry.computeVertexNormals();
    mesh(lantern, geometry, glass);
  }
  for (let i = 0; i < 6; i++) {
    const angle = i / 6 * circle;
    const x = Math.sin(angle), z = Math.cos(angle);
    mesh(lantern, timber([[x * .269, .143, z * .269], [x * .292, .37, z * .292],
      [x * .274, .618, z * .274]], .019, .014, 9, 8), brass);
    mesh(lantern, rivet, trim, x * .291, .132, z * .291);
    mesh(lantern, rivet, trim, x * .284, .605, z * .284);
    const middle = angle + circle / 12;
    if (i === 1 || i === 4) {
      pane(middle, [[0, 0], [1, 0], [.72, .37], [.22, .23]]);
      pane(middle, [[0, 1], [.47, 1], [0, .49]]);
      pane(middle, [[1, 1], [1, .56], [.72, .82]]);
    } else {
      pane(middle, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  }
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * circle;
    const vent = mesh(lantern, rivet, copperOxide, Math.sin(angle) * .075, .875, Math.cos(angle) * .075);
    vent.scale.set(.33, .79, .19);
    vent.rotation.y = angle;
  }
  batch(lantern);
  const flame = mesh(lantern, crystalGeometry(43, .29, .093), deadLight, 0, .35);

  function makeShard(color: string) {
    const root = new THREE.Group();
    const plinth = new THREE.Group();
    const core = new THREE.Group();
    group.add(root);
    root.add(plinth, core);
    const seed = Number.parseInt(color.slice(1), 16);
    foundation(plinth, seed, .94);
    const crystal = mineral(color, .66);
    const flecks = mineral(color, .34);
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.4;
      const small = mesh(plinth, crystalGeometry(seed + i, .078 + i * .022, .024 + i * .003), flecks,
        Math.cos(angle) * .24, .44 - (i % 2) * .04, Math.sin(angle) * .23);
      small.rotation.set(.24 * Math.sin(angle), angle, .35 * Math.cos(angle));
    }
    core.position.y = 1.19;
    mesh(core, crystalGeometry(seed, .79, .183, 8), crystal).rotation.set(.21, .14, -.29);
    mesh(core, crystalGeometry(seed + 1, .43, .096), crystal, -.16, -.17, .02).rotation.z = .49;
    mesh(core, crystalGeometry(seed + 2, .31, .071), crystal, .14, -.18, .055).rotation.z = -.57;
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4;
      const chip = mesh(core, crystalGeometry(seed + i + 3, .068 + (i % 3) * .026, .023 + (i % 3) * .008), flecks,
        Math.cos(angle) * (.39 + i * .024), (i % 3 - 1) * .26, Math.sin(angle) * (.39 + i * .024));
      chip.rotation.set(angle, angle * .5, i);
    }
    batch(plinth);
    batch(core);
    return { root, core };
  }

  function makeWatcher(index: number) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const shell = new THREE.Group();
    const eyes: THREE.Mesh[] = [];
    const arms: THREE.Group[] = [], legs: THREE.Group[] = [];
    root.add(body);
    body.add(shell);
    group.add(root);
    const random = randomFrom(179 + index * 23);
    const branch = (parent: THREE.Group, points: Point[], start: number, end: number, material = wood) =>
      mesh(parent, timber(points, start, end), material);

    rock(shell, 0, .87, -.05, .335, .52, .225, index).material = wood;
    rock(shell, 0, 1.43, .018, .29, .29, .22, index + 2).material = wood;
    for (let i = 0; i < 8; i++) {
      const angle = i / 8 * circle;
      const x = Math.sin(angle), z = Math.cos(angle);
      branch(shell, [[x * .185, .48, z * .125], [x * .29, .77, z * .19],
        [x * .311, 1.05, z * .20], [x * .16, 1.29, z * .12]],
      .049 + random() * .022, .009, i % 3 === 0 ? splitWood : wood);
      rock(shell, x * .28, 1.03 + random() * .24, z * .17, .091, .105, .067, i, true);
    }

    for (const side of [-1, 1]) {
      const lean = index === 1 ? side * .08 : side * -.035;
      branch(shell, [[side * .17, 1.54, .02], [side * .29, 1.77, .01],
        [side * .48, 1.96, -.05], [side * .48 + lean, 2.21, -.10]], .082, .006);
      branch(shell, [[side * .36, 1.86, 0], [side * .57, 1.91, .03],
        [side * (.67 + index * .026), 2.08, .055]], .052, .005, splitWood);
      branch(shell, [[side * .44, 1.96, -.05], [side * .28, 2.06, -.15],
        [side * .29, 2.25 + lean, -.18]], .037, .005);
      branch(shell, [[side * .48, 2.06, -.07], [side * .60, 2.15, -.09],
        [side * .62, 2.27, -.10]], .026, .004);
      rock(shell, side * .28, 1.62, -.042, .114, .069, .093, index + 2, true);

      const socket = mesh(shell, rockShapes[0], eyeSocket, side * .112, 1.46, .215);
      socket.scale.set(.087, .054, .046);
      socket.rotation.z = side * .23;
      const eye = mesh(body, crystalGeometry(13, .046, .044), calmEyes, side * .112, 1.46, .256);
      eye.rotation.set(.22, .1 * side, side * .21);
      eyes.push(eye);
      branch(shell, [[side * .032, 1.48, .259], [side * .12, 1.514, .256],
        [side * .208, 1.53, .197], [side * .238, 1.56, .148]], .026, .01, splitWood);
      branch(shell, [[side * .221, 1.45, .15], [side * .184, 1.34, .207], [side * .045, 1.26, .153]], .046, .018);
      branch(shell, [[side * .04, 1.41, .224], [side * .055, 1.30, .232], [side * .017, 1.23, .196]], .027, .008, splitWood);

      const arm = new THREE.Group();
      body.add(arm);
      arms.push(arm);
      arm.position.set(side * .245, 1.12, -.02);
      branch(arm, [[0, .01, 0], [side * .203, -.21, -.07], [side * .247, -.44, .09],
        [side * .30, -.60, .175]], .108, .038);
      branch(arm, [[side * .10, -.07, .02], [side * .22, -.26, .00],
        [side * .24, -.45, .126]], .045, .009, splitWood);
      rock(arm, side * .08, -.03, -.02, .136, .078, .107, index, true);
      for (let i = 0; i < 3; i++) {
        const x = side * (.24 + i * .042);
        branch(arm, [[x, -.57, .16], [x + side * .015, -.695, .215 + i * .019],
          [x + side * .007, -.754 + i * .018, .28]], .029, .005, i === 1 ? splitWood : wood);
      }
      batch(arm);

      const leg = new THREE.Group();
      body.add(leg);
      legs.push(leg);
      leg.position.set(side * .147, .56, -.045);
      branch(leg, [[0, .04, 0], [side * .1, -.20, .05], [side * .091, -.46, -.045],
        [side * .12, -.499, .13]], .107, .034);
      for (let i = 0; i < 3; i++) {
        const x = side * (.065 + i * .045);
        branch(leg, [[x, -.43, -.02], [x, -.49, .082], [x + side * .025, -.51, .24 - i * .041]],
          .032, .004, i === 1 ? splitWood : wood);
      }
      batch(leg);
    }
    batch(shell);
    return {
      root, body,
      pose(age: number, stride: number) {
        for (let i = 0; i < arms.length; i++) {
          const swing = Math.sin(age + i * Math.PI) * stride;
          arms[i].rotation.x = swing * .36;
          legs[i].rotation.x = -swing * .46;
        }
      },
      setEyes(state: 'calm' | 'attack' | 'stunned') {
        const material = state === 'attack' ? attackEyes : state === 'stunned' ? stunnedEyes : calmEyes;
        for (const eye of eyes) eye.material = material;
      },
    };
  }

  const light = new THREE.PointLight('#ffc36b', 17, 7, 2);
  group.add(light);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(.87, 1, 48),
    new THREE.MeshBasicMaterial({ color: '#ffd483', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  group.add(ring);
  return { group, beacon, flame, liveLight, deadLight, makeShard, makeWatcher, light, ring };
}
