import * as THREE from 'three';
import { solidPlantGeometry } from '../../vegetation/foliage-geometry';
import type { createWorld } from '../../world/create-world';
import { randomFrom } from '../../world/terrain';
import { laneOffset, trailHeight, trailX } from './runner-trail-shape';
import type { AnimalKind, AnimalModelFactory } from './runner-animal-models';
import { makeWildlife } from './runner-wildlife';

type TrailWorld = Pick<Awaited<ReturnType<typeof createWorld>>, 'forest' | 'trailSurfaces'>;
type ObstacleKind = 'log' | 'boulder';
export type RunnerCollision = ObstacleKind | AnimalKind;
type Obstacle = { kind: ObstacleKind; distance: number; x: number };
const chunkLength = 36;
const chunkCount = 5;
const pathHalfWidth = 2.85;
const obstacleSizes = {
  log: { halfWidth: .69, halfDepth: .24, height: .42 },
  boulder: { halfWidth: .59, halfDepth: .53, height: 1.25 },
};

function makeGroundMaterial({ floor, gravel }: TrailWorld['trailSurfaces']) {
  const material = new THREE.MeshStandardMaterial({
    map: floor.color, roughness: .94, vertexColors: true,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.trailGravel = { value: gravel.color };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D trailGravel;')
      .replace('#include <map_fragment>', `
        vec3 litter = texture2D(map, vMapUv).rgb * vec3(.71, .78, .56);
        vec3 gravel = texture2D(trailGravel, vMapUv * 1.7).rgb * vec3(.83, .67, .49);
        float edge = abs(vMapUv.x * 2.8) + .23 * sin(vMapUv.y * 13.0) + .12 * sin(vMapUv.y * 35.0);
        diffuseColor.rgb *= mix(gravel, litter, smoothstep(${pathHalfWidth - .2}, ${pathHalfWidth + .55}, edge));
      `);
  };
  return material;
}

function makeGround(material: THREE.Material) {
  const geometry = new THREE.PlaneGeometry(1, 1, 56, chunkLength);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  geometry.setAttribute('color', colors);
  const mesh = new THREE.Mesh(geometry, material);
  return {
    mesh,
    fill(start: number) {
      for (let i = 0; i < position.count; i++) {
        const offset = 28 - (i % 57);
        const local = Math.floor(i / 57);
        const distance = start + local;
        const shade = .81 + .14 * Math.sin(distance * .43 + offset * .42) * Math.sin(distance * .26 - offset * .98);
        position.setXYZ(i, trailX(distance) + offset, trailHeight(distance, offset), -local);
        uv.setXY(i, offset / 2.8, distance / 2.8);
        colors.setXYZ(i, shade, shade, shade);
      }
      position.needsUpdate = uv.needsUpdate = colors.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    },
  };
}

export function makeRunnerTrail({ forest, trailSurfaces }: TrailWorld, animalModels?: AnimalModelFactory) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bec9b6');
  scene.fog = new THREE.FogExp2('#bec9b6', .027);
  const sun = new THREE.DirectionalLight('#fff0cb', 2.25);
  sun.position.set(-5, 10, -6);
  const skyFill = new THREE.DirectionalLight('#f0d7b6', .58);
  skyFill.position.set(6, 4, 8);
  scene.add(sun, skyFill, new THREE.HemisphereLight('#e5efd9', '#585233', 1.6));
  const groundMaterial = makeGroundMaterial(trailSurfaces);
  const makeWildlifeSlot = makeWildlife(animalModels);
  const bark = new THREE.MeshStandardMaterial({
    map: trailSurfaces.bark, normalMap: trailSurfaces.barkNormal, roughness: .95,
  });
  const ends = new THREE.MeshStandardMaterial({ color: '#b28a5d', roughness: 1 });
  const rock = new THREE.MeshStandardMaterial({
    map: trailSurfaces.rock.color, normalMap: trailSurfaces.rock.normal, roughness: .97,
  });
  const logShape = obstacleSizes.log;
  const log = new THREE.CylinderGeometry(logShape.halfDepth * .86, logShape.halfDepth, logShape.halfWidth * 2, 10);
  log.rotateZ(Math.PI / 2);
  const stone = new THREE.IcosahedronGeometry(1, 1);
  const vertices = stone.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const variation = 1 + .10 * Math.sin(x * 13 + y * 11 + z * 7);
    vertices.setXYZ(i, x * variation, y * variation, z * variation);
  }
  stone.computeVertexNormals();

  const trees = (['spruce', 'pine'] as const).map(kind => {
    const { trunk, crown, canopy } = forest.trailTree(kind);
    return {
      trunk, crown,
      needles: new THREE.MeshStandardMaterial({
        map: canopy, alphaTest: .35, side: THREE.DoubleSide, roughness: 1,
      }),
    };
  });
  const grasses = solidPlantGeometry('grass');
  const ferns = solidPlantGeometry('fern');
  const foliage = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();

  function batch(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], count: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }

  function place(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number,
    width: number, height: number, depth: number, angle: number, brightness: number) {
    transform.position.set(x, y, z);
    transform.scale.set(width, height, depth);
    transform.rotation.y = angle;
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, tint.setScalar(brightness));
  }

  function makeChunk() {
    const group = new THREE.Group();
    scene.add(group);
    const ground = makeGround(groundMaterial);
    group.add(ground.mesh);
    const stands = trees.map(({ trunk, crown, needles }) => ({
      wood: batch(group, trunk, bark, 28), leaves: batch(group, crown, needles, 28),
    }));
    const grass = batch(group, grasses, foliage, 114);
    const fern = batch(group, ferns, foliage, 30);
    const logs = batch(group, log, [bark, ends, ends], 6);
    const stones = batch(group, stone, rock, 18);
    const obstacles: Obstacle[] = [];
    const encounter = makeWildlifeSlot();
    let animal: ReturnType<typeof encounter> | undefined;
    let index = Infinity;

    function fill(chunkIndex: number) {
      index = chunkIndex;
      const start = index * chunkLength;
      const rng = randomFrom(843291 + index * 2137);
      ground.fill(start);

      function plant(meshes: THREE.InstancedMesh[], count: number, verge: number, spread: number,
        minSize: number, sizeRange: number) {
        for (let i = 0; i < count; i++) {
          const local = (i + rng()) / count * chunkLength;
          const distance = start + local;
          const side = i % 2 === 0 ? -1 : 1;
          const offset = side * (verge + rng() * spread);
          const size = minSize + rng() * sizeRange;
          const angle = rng() * Math.PI * 2;
          const brightness = .60 + rng() * .40;
          for (const mesh of meshes) {
            place(mesh, i, trailX(distance) + offset, trailHeight(distance, offset) - .035,
              -local, size, size, size, angle, brightness);
          }
        }
      }

      for (const { wood, leaves } of stands) plant([wood, leaves], 28, 4.65, 20, 6, 9);
      plant([grass], 114, pathHalfWidth + .10, 7.5, .5, 1.2);
      plant([fern], 30, pathHalfWidth + .65, 7, .6, .9);
      plant([stones], 12, pathHalfWidth + .7, 10, .18, .65);
      logs.count = 0;
      stones.count = 12;
      obstacles.length = 0;
      animal?.model.removeFromParent();
      animal = index < 0 ? undefined : encounter(index, start + 30);
      if (animal) group.add(animal.model);
      for (const local of [6, 18]) {
        const distance = start + local;
        if (distance < 18) continue;
        const firstLane = distance === 18 ? 0 : Math.floor(rng() * 3) - 1;
        const nextLane = rng() < .5 ? 1 : 2;
        const extraLane = ((firstLane + 1 + nextLane) % 3) - 1;
        const lanes = distance >= 72 && rng() < .66 ? [firstLane, extraLane] : [firstLane];
        for (const lane of lanes) {
          const offset = laneOffset(lane);
          const x = trailX(distance) + offset;
          const y = trailHeight(distance, offset);
          const kind = distance === 18 || rng() < .5 ? 'log' : 'boulder';
          obstacles.push({ kind, distance, x });
          if (kind === 'log') {
            place(logs, logs.count++, x, y + .17, -local, 1, 1, 1, (rng() - .5) * .22, .82);
          } else {
            const size = obstacleSizes.boulder;
            place(stones, stones.count++, x, y + .52, -local, size.halfWidth, .77, size.halfDepth, rng(), .88);
          }
        }
      }
      for (const mesh of [...stands.flatMap(({ wood, leaves }) => [wood, leaves]), grass, fern, logs, stones]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }

    return { group, fill, obstacles, get animal() { return animal; }, get index() { return index; } };
  }
  const chunks = Array.from({ length: chunkCount }, makeChunk);
  function update(distance: number) {
    const current = Math.floor(distance / chunkLength);
    for (let index = current - 1; index < current + chunkCount - 1; index++) {
      const chunk = chunks[(index + chunkCount) % chunkCount];
      if (chunk.index !== index) chunk.fill(index);
      const origin = index * chunkLength;
      chunk.group.position.z = distance - origin;
      chunk.animal?.draw(distance, origin);
    }
  }

  function collision(distance: number, x: number, jumpHeight: number): RunnerCollision | undefined {
    const radius = .22;
    for (const { animal, obstacles } of chunks) {
      if (animal?.hits(distance, x, jumpHeight)) return animal.kind;
      for (const obstacle of obstacles) {
        const size = obstacleSizes[obstacle.kind];
        if (Math.abs(obstacle.distance - distance) < size.halfDepth + radius
          && Math.abs(obstacle.x - x) < size.halfWidth + radius
          && jumpHeight < size.height) return obstacle.kind;
      }
    }
  }

  function warning(distance: number) {
    for (const { animal } of chunks) {
      const threat = animal?.warning(distance);
      if (threat) return threat;
    }
  }

  return { scene, update, collision, warning };
}
