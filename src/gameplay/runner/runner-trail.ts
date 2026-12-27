import * as THREE from 'three';
import { addMicroSurface } from '../../rendering/surface-maps';
import { solidPlantGeometry } from '../../vegetation/foliage-geometry';
import type { createWorld } from '../../world/create-world';
import { randomFrom } from '../../world/terrain';
import { laneOffset, trailHeight, trailX } from './runner-trail-shape';
import type { AnimalKind, AnimalModelFactory } from './runner-animal-models';
import { makeWildlife } from './runner-wildlife';
import { makeRunnerLog } from './runner-log';
import { makeRunnerAmber } from './runner-amber';
import { branchClearance, branchHeight, isStormwood, runnerChunkLayout, runnerChunkLength as chunkLength, type ObstacleKind } from './runner-course';

type TrailWorld = Pick<Awaited<ReturnType<typeof createWorld>>, 'forest' | 'trailSurfaces'>;
export type RunnerCollision = ObstacleKind | AnimalKind;
export type TrackWarning = 'runnerStormwood' | 'runnerLowBranch';
type Obstacle = { kind: ObstacleKind; distance: number; x: number; yaw: number };
const chunkCount = 5;
const pathHalfWidth = 2.85;
const obstacleSizes = {
  log: { halfWidth: .69, halfDepth: .24, height: .42 },
  branch: { halfWidth: .75, halfDepth: .24, height: branchHeight },
  boulder: { halfWidth: .59, halfDepth: .53, height: 1.25 },
};

function makeGroundMaterial({ floor, gravel }: TrailWorld['trailSurfaces']) {
  const material = new THREE.MeshStandardMaterial({
    map: floor.color, normalMap: floor.normal, roughnessMap: floor.roughness, roughness: 1, vertexColors: true,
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
  mesh.receiveShadow = true;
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
  const daylight = new THREE.Color('#bec9b6'), stormlight = new THREE.Color('#a7b3b0');
  const sky = daylight.clone();
  const fog = new THREE.FogExp2(daylight, .027);
  scene.background = sky;
  scene.fog = fog;
  const sun = new THREE.DirectionalLight('#fff0cb', 2.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -17;
  sun.shadow.camera.right = 17;
  sun.shadow.camera.top = 19;
  sun.shadow.camera.bottom = -19;
  sun.shadow.camera.far = 54;
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .026;
  sun.shadow.intensity = .77;
  const skyFill = new THREE.DirectionalLight('#f0d7b6', .58);
  skyFill.position.set(6, 4, 8);
  scene.add(sun, sun.target, skyFill, new THREE.HemisphereLight('#e5efd9', '#585233', .62));
  const groundMaterial = makeGroundMaterial(trailSurfaces);
  const makeWildlifeSlot = makeWildlife(animalModels);
  const makeAmber = makeRunnerAmber();
  const bark = new THREE.MeshStandardMaterial({
    map: trailSurfaces.bark, normalMap: trailSurfaces.barkNormal, roughnessMap: trailSurfaces.barkRough, roughness: 1,
  });
  const log = makeRunnerLog(trailSurfaces, obstacleSizes.log);
  log.geometry.computeBoundingBox();
  const logBottom = log.geometry.boundingBox!.min.y;
  const branchScale = (branchHeight - branchClearance) / (obstacleSizes.log.height - logBottom);
  const stump = new THREE.CylinderGeometry(.065, .13, branchClearance + .06, 10);
  stump.translate(0, branchClearance / 2, 0);
  const granite = forest.trailRocks();
  const rockBounds = obstacleSizes.boulder;
  const rockShapes = granite.boulders.map((source, i) => {
    const geometry = source.clone().rotateY(.47 + i * 1.8);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const size = bounds.getSize(new THREE.Vector3());
    // Match the visible tops and footprints to the runner's existing obstacle envelope.
    geometry.translate(-(bounds.min.x + size.x / 2), 0, -(bounds.min.z + size.z / 2));
    return {
      geometry,
      width: 2 * rockBounds.halfWidth / size.x,
      height: rockBounds.height / bounds.max.y,
      depth: 2 * rockBounds.halfDepth / size.z,
    };
  });

  const trees = (['spruce', 'pine'] as const).map(kind => {
    const { trunk, crown, canopy } = forest.trailTree(kind);
    return {
      trunk, crown,
      needles: addMicroSurface(new THREE.MeshStandardMaterial({
        map: canopy, alphaTest: .35, side: THREE.DoubleSide, roughness: .92,
      }), 'fiber', 46, .5),
    };
  });
  const grasses = solidPlantGeometry('grass');
  const ferns = solidPlantGeometry('fern');
  const foliage = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .86 });
  addMicroSurface(foliage, 'fiber', 9, .5);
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
    const logs = batch(group, log.geometry, log.materials, 5);
    const posts = batch(group, stump, bark, 2);
    const stones = batch(group, granite.gravel, granite.material, 12);
    const rocks = rockShapes.map(shape => batch(group, shape.geometry, granite.material, 5));
    for (const prop of [logs, posts, stones, ...rocks]) {
      prop.castShadow = prop.receiveShadow = true;
    }
    const obstacles: Obstacle[] = [];
    const drops = Array.from({ length: 4 }, () => {
      const model = makeAmber();
      group.add(model.group);
      return { model, distance: 0, x: 0, y: 0, ground: 0, state: 'absent' as 'absent' | 'waiting' | 'resolved' };
    });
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
      logs.count = posts.count = 0;
      for (const rock of rocks) rock.count = 0;
      obstacles.length = 0;
      animal?.model.removeFromParent();
      animal = index < 0 ? undefined : encounter(index, start + 30);
      if (animal) group.add(animal.model);
      const layout = runnerChunkLayout(index);
      for (const { at, obstacles: row } of layout.rows) {
        const distance = start + at;
        for (const { lane, kind, style } of row) {
          const offset = laneOffset(lane);
          const x = trailX(distance) + offset;
          const y = trailHeight(distance, offset);
          const yaw = kind === 'log' ? (style < .5 ? .27 : Math.PI - .27) + (style - .5) * .15 : 0;
          obstacles.push({ kind, distance, x, yaw });
          switch (kind) {
            case 'log':
              place(logs, logs.count++, x, y, -at, 1, 1, 1, yaw, .92);
              break;
            case 'branch': {
              const beamHeight = y + branchClearance - logBottom * branchScale;
              place(logs, logs.count++, x, beamHeight, -at, 1.07, branchScale, .88, 0, .9);
              for (const side of [-1, 1]) {
                place(posts, posts.count++, x + side * .69, y - .025, -at, 1, 1, 1, style * 6, .77);
              }
              break;
            }
            case 'boulder': {
              const variant = Math.floor(style * rocks.length);
              const { width, height, depth } = rockShapes[variant];
              place(rocks[variant], rocks[variant].count++, x, y, -at, width, height, depth, 0, .94);
              break;
            }
          }
        }
      }
      for (const [i, drop] of drops.entries()) {
        const spec = layout.amber[i];
        drop.state = spec ? 'waiting' : 'absent';
        if (!spec) continue;
        const offset = laneOffset(spec.lane);
        drop.distance = start + spec.at;
        drop.x = trailX(drop.distance) + offset;
        drop.ground = trailHeight(drop.distance, offset);
        drop.y = spec.y;
        drop.model.group.position.set(drop.x, drop.ground + spec.y, -spec.at);
      }
      for (const mesh of [...stands.flatMap(({ wood, leaves }) => [wood, leaves]), grass, fern, logs, posts, stones, ...rocks]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }

    return { group, fill, obstacles, drops, get animal() { return animal; }, get index() { return index; } };
  }
  const chunks = Array.from({ length: chunkCount }, makeChunk);
  function update(distance: number, animateAmber = true) {
    granite.travel.value = distance;
    const lightCenter = trailX(distance + 11);
    sun.target.position.set(lightCenter, 0, -11);
    sun.position.set(lightCenter - 8, 16, -20);
    const current = Math.floor(distance / chunkLength);
    const local = distance - current * chunkLength;
    const storm = isStormwood(current)
      ? Math.min(isStormwood(current - 1) ? 1 : THREE.MathUtils.smoothstep(local, 0, 10),
        isStormwood(current + 1) ? 1 : 1 - THREE.MathUtils.smoothstep(local, chunkLength - 8, chunkLength))
      : 0;
    sky.copy(daylight).lerp(stormlight, storm);
    fog.color.copy(sky);
    fog.density = .027 + .005 * storm;
    sun.intensity = 2.25 - .45 * storm;
    for (let index = current - 1; index < current + chunkCount - 1; index++) {
      const chunk = chunks[(index + chunkCount) % chunkCount];
      if (chunk.index !== index) chunk.fill(index);
      const origin = index * chunkLength;
      chunk.group.position.z = distance - origin;
      chunk.animal?.draw(distance, origin);
      for (const drop of chunk.drops) {
        drop.model.group.visible = drop.state === 'waiting' && drop.distance - distance < 49;
        if (drop.model.group.visible) {
          drop.model.draw(drop.ground + drop.y, animateAmber ? distance * 1.45 + drop.distance * .41 : 0);
        }
      }
    }
  }

  function reset(animateAmber: boolean) {
    for (const chunk of chunks) {
      for (const drop of chunk.drops) if (drop.state === 'resolved') drop.state = 'waiting';
    }
    update(0, animateAmber);
  }

  function amberAt(distance: number, x: number, handHeight: number) {
    for (const { drops } of chunks) {
      for (const drop of drops) {
        if (drop.state !== 'waiting') continue;
        const ahead = drop.distance - distance;
        if (ahead < -.60) {
          drop.state = 'resolved';
          return 'missed';
        }
        if (Math.abs(ahead) < .57 && Math.abs(x - drop.x) < .55 && Math.abs(handHeight - drop.y) < .38) {
          drop.state = 'resolved';
          return 'collected';
        }
      }
    }
  }

  function trackWarning(distance: number): TrackWarning | undefined {
    for (const { index, obstacles } of chunks) {
      if (!obstacles.some(obstacle => obstacle.kind === 'branch'
        && obstacle.distance - distance >= -1 && obstacle.distance - distance <= 13)) continue;
      return isStormwood(index) ? 'runnerStormwood' : 'runnerLowBranch';
    }
  }

  function collision(distance: number, x: number, jumpHeight: number, headHeight = 1.77 + jumpHeight): RunnerCollision | undefined {
    const radius = .22;
    for (const { animal, obstacles } of chunks) {
      if (animal?.hits(distance, x, jumpHeight)) return animal.kind;
      for (const obstacle of obstacles) {
        const size = obstacleSizes[obstacle.kind];
        const dz = obstacle.distance - distance;
        if (Math.abs(dz) > size.halfDepth + size.halfWidth + radius || jumpHeight >= size.height) continue;
        if (obstacle.kind === 'branch' && headHeight < branchClearance) continue;
        const dx = x - obstacle.x;
        const sin = Math.sin(obstacle.yaw), cos = Math.cos(obstacle.yaw);
        if (Math.abs(dx * sin + dz * cos) < size.halfDepth + radius
          && Math.abs(dx * cos - dz * sin) < size.halfWidth + radius) return obstacle.kind;
      }
    }
  }

  function warning(distance: number) {
    for (const { animal } of chunks) {
      const threat = animal?.warning(distance);
      if (threat) return threat;
    }
  }

  return { scene, sun, reset, update, collision, warning, trackWarning, amberAt };
}
