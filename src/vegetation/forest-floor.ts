import * as THREE from 'three';
import { addMicroSurface } from '../rendering/surface-maps';
import { defaultAssets, type AssetSettings } from '../assets/settings';
import { previewInstance } from '../assets/asset-scales';
import { smallestVisible, type InstanceCulling } from './instance-culling';
import { heightAt, lake, moisture, noise, pathDistance, pathX, randomFrom, riverBounds, waterRatio, WORLD_SIZE } from '../world/terrain';

type Detail = { x: number; z: number; size: number; angle: number; tone: THREE.Color; rank: number };

/** The mesh serves the isolated preview. The world draws its instances through a culled source. */
function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, details: Detail[]) {
  details.sort((a, b) => a.rank - b.rank);
  const mesh = new THREE.InstancedMesh(geometry, material, details.length);
  const pose = new THREE.Object3D();
  for (const [i, detail] of details.entries()) {
    pose.position.set(detail.x, heightAt(detail.x, detail.z) + .012, detail.z);
    pose.rotation.set(0, detail.angle, 0);
    pose.scale.setScalar(detail.size);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    mesh.setColorAt(i, detail.tone);
  }
  return mesh;
}

function mushroomGeometry(kind: 'cap' | 'stem', variant: number, capSegments = 30) {
  const cap = kind === 'cap';
  const wide = variant === 0;
  const points = cap
    ? [[0, .63], [.20, .615], [.39, .63], [.52, .67], [.55, .72], [.51, .81], [.39, .91], [.22, .974], [0, .96]]
    : [[0, -.04], [.115, -.045], [.119, .14], [.085, .45], [.085, .63], [.112, .69], [0, .69]];
  const geometry = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(
    r * (cap && !wide ? .78 : 1.0),
    cap ? (wide ? y : .67 + (y - .64) * 1.22) : y,
  )), cap ? capSegments : 9);
  const position = geometry.attributes.position;
  const shades: number[] = [];
  const base = new THREE.Color();
  const cream = new THREE.Color('#d5c2a0');
  const skin = new THREE.Color(wide ? '#cead87' : '#ad764e');
  const inner = new THREE.Color(wide ? '#9e7555' : '#775034');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const angle = Math.atan2(z, x);
    const part = Math.hypot(x, z);
    const irregularity = 1 + Math.sin(angle * 5 + variant) * .045 + Math.sin(angle * 3) * .055;
    const lean = y * y * (wide ? .145 : -.124);
    position.setXYZ(i, x * irregularity + lean, y + (cap ? .047 * Math.sin(angle * 4 + .6) * part : .0), z * irregularity);
    if (!cap) {
      base.set('#cab897').multiplyScalar(.81 + y * .46);
    } else if (y < .708) {
      base.copy(cream).multiplyScalar(.85 + .12 * Math.sin(angle * 13 + .45));
    } else {
      const outer = THREE.MathUtils.smoothstep(part, .04, .49);
      base.copy(inner).lerp(skin, outer).multiplyScalar(.95 + noise(x * 15, z * 15) * .11);
    }
    shades.push(base.r, base.g, base.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function leafGeometry() {
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([
    0, .017, -.56, -.25, .05, -.20, -.32, .015, .12, -.18, .055, .37,
    0, .11, .58, .20, .02, .29, .31, .035, .02, .19, .015, -.37, 0, .10, .02,
  ], 3));
  leaf.setIndex([0, 1, 8, 1, 2, 8, 2, 3, 8, 3, 4, 8, 4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 0, 8]);
  leaf.computeVertexNormals();
  return leaf;
}

function reedGeometry() {
  const rng = randomFrom(903);
  const positions: number[] = [], shades: number[] = [], indices: number[] = [];
  const dark = new THREE.Color('#493f29'), tip = new THREE.Color('#aa9f6b'), color = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const angle = rng() * Math.PI * 2;
    const sideX = Math.cos(angle), sideZ = Math.sin(angle);
    const rise = .54 + rng() * .58, bend = .1 + rng() * .32;
    const spread = .055 + rng() * .16, width = .009 + rng() * .016;
    const start = positions.length / 3;
    for (let ring = 0; ring < 5; ring++) {
      const t = ring / 4, reach = spread + bend * t * t * t;
      const blade = width * (1.0 - t * .92);
      const x = sideX * reach, z = sideZ * reach;
      positions.push(x - blade * sideZ, rise*t, z + blade*sideX,
        x + sideX * blade * .48, rise*t, z + sideZ * blade * .48,
        x + blade*sideZ, rise*t, z - blade*sideX);
      color.copy(dark).lerp(tip, t*.84 + rng()*.14);
      shades.push(color.r, color.g, color.b, color.r * 1.13, color.g * 1.13, color.b * 1.13, color.r, color.g, color.b);
      if (ring > 0) {
        const a = start + ring * 3 - 3;
        indices.push(a, a+3, a+1, a+1, a+3, a+4, a+1, a+4, a+2, a+2, a+4, a+5);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeForestFloor(culling: InstanceCulling) {
  const group = new THREE.Group();
  const groundDetails = new THREE.Group();
  group.add(groundDetails);
  const rng = randomFrom(16823);
  const makeDetail = (x: number, z: number, size: number, tone: THREE.Color, rank = rng()) => ({
    x, z, size, tone, rank, angle: rng() * Math.PI*2,
  });
  const pale = new THREE.Color('#faf5ea'), tan = new THREE.Color('#ba977e');
  const mushrooms: Detail[][] = [[], []];
  function mushroomCluster(cx: number, cz: number, count: number, rank: number) {
    const variant = rng() < .72 ? 0 : 1;
    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2, radius = Math.sqrt(rng()) * .69;
      const x = cx + Math.cos(angle) * radius, z = cz + Math.sin(angle) * radius * .72;
      if (waterRatio(x, z) < 1.049 || pathDistance(x, z) < .92) continue;
      const size = .046 + rng() * .082;
      mushrooms[variant].push(makeDetail(x, z, size, pale.clone().lerp(tan, rng() * .56), rank));
    }
  }
  mushroomCluster(pathX(17.7) + 1.44, 17.7, 12, .07);
  mushroomCluster(pathX(14.3) - 1.34, 14.3, 9, .08);
  mushroomCluster(lake.viewpoint.x + .23, lake.viewpoint.z + 1.55, 12, .07);
  mushroomCluster(lake.viewpoint.x - .20, lake.viewpoint.z - 1.65, 8, .10);
  for (let i = 0; i < 195; i++) {
    const x = (rng() - .5) * 132, z = (rng() - .5) * 132;
    if (moisture(x, z) < .39 || waterRatio(x, z) < 1.09 || pathDistance(x, z) < 1.28) continue;
    mushroomCluster(x, z, 3 + Math.floor(rng() * 9), rng());
  }
  const capMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 });
  addMicroSurface(capMaterial, 'pores', 3, .35);
  const stemMaterial = addMicroSurface(capMaterial.clone(), 'fiber', 3, .4);
  const fungi = mushrooms.flatMap((entries, i) => [
    scatter(mushroomGeometry('cap', i), capMaterial, entries),
    scatter(mushroomGeometry('stem', i), stemMaterial, entries),
  ]);
  function plant({ geometry, material, instanceMatrix, instanceColor }: THREE.InstancedMesh, parent: THREE.Group, coarse?: THREE.BufferGeometry) {
    const swap = coarse ? 10 : smallestVisible;
    const model = (shape: THREE.BufferGeometry, pixels: readonly [number, number]) => culling.addModel({
      geometry: shape, material: material as THREE.Material, metric: 'pixels', range: () => pixels, parent,
    });
    const models = [model(geometry, [swap, Infinity])];
    if (coarse) models.push(model(coarse, [smallestVisible, swap]));
    return culling.addSource(instanceMatrix.array as Float32Array, instanceColor!.array as Float32Array, models);
  }
  const fungiPatches = fungi.map((mesh, i) => plant(mesh, groundDetails, i % 2 === 0 ? mushroomGeometry('cap', i / 2, 12) : undefined));

  const straw = new THREE.Color('#e3d49f'), dry = new THREE.Color('#b6a278');
  const reeds: Detail[] = [];
  for (let i = 0; i < 1080; i++) {
    const angle = rng() * Math.PI * 2, radial = .90 + rng() * .32;
    const x = lake.x + Math.cos(angle) * lake.radiusX * radial;
    const z = lake.z + Math.sin(angle) * lake.radiusZ * radial;
    const shore = waterRatio(x, z);
    if (shore < .955 || shore > 1.099 || noise(x * .43, z * .43 + 8) < .02 ||
      pathDistance(x, z) < .81) continue;
    const nearView = Math.hypot(x - lake.viewpoint.x, z - lake.viewpoint.z) < 4.0;
    const tall = !nearView && shore < 1.056;
    const size = tall ? .27 + rng() * .73 : .11 + rng() * .27;
    reeds.push(makeDetail(x, z, size, straw.clone().lerp(dry, rng())));
  }
  const riverReeds = randomFrom(3892);
  for (let i = 0; i < 3600; i++) {
    const x = riverBounds.left + riverReeds() * (riverBounds.right - riverBounds.left);
    const z = riverBounds.north + riverReeds() * (riverBounds.south - riverBounds.north);
    const shore = waterRatio(x, z);
    if (shore < .94 || shore > 1.15 || pathDistance(x, z) < 1.5 || noise(x * .51, z * .51) < -.12) continue;
    reeds.push(makeDetail(x, z, .26 + riverReeds() * .61, straw.clone().lerp(dry, riverReeds())));
  }
  const reedMaterial = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: .88 });
  addMicroSurface(reedMaterial, 'fiber', 5, .5);
  const reedMesh = scatter(reedGeometry(), reedMaterial, reeds);
  const reedPatch = plant(reedMesh, group);

  const litter: Detail[] = [];
  const autumnColors = ['#c68132', '#b58746', '#e3a53d', '#914c2f', '#ae783f'].map(value => new THREE.Color(value));
  for (let i = 0; i < 1950; i++) {
    const z = (rng() - .5) * 115;
    const x = i < 700 ? pathX(z) + (rng() - .5) * 8 : lake.x + (rng() - .5) * 68;
    if (waterRatio(x, z) < 1.01 || Math.abs(x) > WORLD_SIZE / 2 - 1 || noise(x * .105, z * .105) < -.34) continue;
    litter.push(makeDetail(x, z, .045 + rng() * .080, autumnColors[Math.floor(rng()*autumnColors.length)]));
  }
  const litterMaterial = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8 });
  addMicroSurface(litterMaterial, 'fiber', 4, .5);
  const leafMesh = scatter(leafGeometry(), litterMaterial, litter);
  const litterPatch = plant(leafMesh, groundDetails);
  let reedsFromLandscape = 1;
  let appearance = defaultAssets;

  function updateReedCount() {
    reedPatch.setCount(Math.round(reeds.length * Math.min(1, reedsFromLandscape * appearance.reedDensity / 100)));
  }

  return {
    group,
    setWinter(enabled: boolean) {
      groundDetails.visible = !enabled;
    },
    preview(id: string) {
      if (id === 'reed') return previewInstance(reedMesh, appearance.reedWidth / 100, appearance.reedHeight / 100);
      if (id === 'litter') return previewInstance(leafMesh, appearance.litterSize / 100);
      if (id === 'mushroom') {
        const model = new THREE.Group();
        const size = appearance.mushroomSize / 100;
        model.add(previewInstance(fungi[0], size * appearance.mushroomCap / 100, size), previewInstance(fungi[1], size));
        return model;
      }
      return null;
    },
    setAssets(assets: AssetSettings) {
      appearance = assets;
      const size = assets.mushroomSize / 100;
      fungiPatches.forEach((patch, index) => patch.scale(index % 2 === 0 ? size * assets.mushroomCap / 100 : size, size));
      reedPatch.scale(assets.reedWidth / 100, assets.reedHeight / 100);
      reedMaterial.color.set(assets.reedTint);
      updateReedCount();
      litterPatch.scale(assets.litterSize / 100);
      litterPatch.setCount(Math.min(litter.length, Math.round(litter.length * assets.litterDensity / 100)));
      litterMaterial.color.set(assets.litterTint);
      capMaterial.color.set(assets.mushroomTint);
    },
    apply(autumn: boolean, density: number) {
      for (const [i, entries] of mushrooms.entries()) {
        const threshold = autumn ? .09 + density * .91 : .05 + density * .63;
        const firstHidden = entries.findIndex(detail => detail.rank > threshold);
        const count = firstHidden < 0 ? entries.length : firstHidden;
        fungiPatches[i * 2].setCount(count);
        fungiPatches[i * 2 + 1].setCount(count);
      }
      reedsFromLandscape = .53 + density * .47;
      updateReedCount();
      litterPatch.setVisible(autumn);
    },
  };
}
