import * as THREE from 'three';
import type { LoadingProgress } from '../ui/shell';
import { makeLake } from '../rendering/lake';
import { roughnessFromColor } from '../rendering/surface-maps';
import { makeInstanceCulling } from '../vegetation/instance-culling';
import { makeForestFloor } from '../vegetation/forest-floor';
import { birchTexture, makeVegetation } from '../vegetation/vegetation';
import { makeStructures } from './structures';
import { configureTexture, makeTerrain, prepareTerrain, surfaceTexture, terrainMaterial, type SurfaceMaps } from './terrain';

export async function createWorld(sunDirection: THREE.Vector3, sunColor: THREE.Color,
  progress: LoadingProgress, waitForPaint: () => Promise<void>) {
  progress(0, 'loadingMaterials');
  const materials = new THREE.LoadingManager();
  materials.onProgress = (_url, loaded, total) => progress(Math.round(60 * loaded / total));
  const loader = new THREE.TextureLoader(materials);
  const asset = async (name: string, color: boolean, fallback: () => THREE.Texture) => {
    try {
      return configureTexture(await loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}.webp`), color);
    } catch (error) {
      console.warn(`Materiaal ${name} kon niet worden geladen.`, error);
      return fallback();
    }
  };
  const solidMap = (rgb: [number, number, number]) => {
    const data = new THREE.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
    data.needsUpdate = true;
    return configureTexture(data, false);
  };
  const neutralNormal = () => solidMap([128, 128, 255]);
  const neutralRoughness = () => solidMap([230, 230, 230]);
  const loadSurface = async (name: string, fallback: () => THREE.Texture): Promise<SurfaceMaps> => {
    const [color, normal, roughness] = await Promise.all([
      asset(name, true, fallback),
      asset(`${name}-normal`, false, neutralNormal),
      asset(`${name}-rough`, false, neutralRoughness),
    ]);
    return { color, normal, roughness };
  };
  const terrainReady = prepareTerrain();
  const [floor, moss, rock, gravel, birch, bark, barkNormal, featherMoss] = await Promise.all([
    loadSurface('floor', () => surfaceTexture('floor')),
    loadSurface('moss', () => surfaceTexture('moss')),
    loadSurface('rock', () => surfaceTexture('rock')),
    loadSurface('gravel', () => surfaceTexture('rock')),
    loadSurface('birch', birchTexture),
    asset('bark', true, () => surfaceTexture('floor')),
    asset('bark-normal', false, neutralNormal),
    asset('smaland-feather-moss', true, () => surfaceTexture('moss')),
  ]);
  await terrainReady;
  const culling = makeInstanceCulling();
  const barkRough = roughnessFromColor(bark, .72, .99);
  progress(65, 'loadingVegetation');
  await waitForPaint();
  const uniforms = { moss: { value: .75 }, wind: { value: .26 }, time: { value: 0 }, autumn: { value: 0 }, snow: { value: 0 } };
  const forest = makeVegetation(uniforms, { bark, barkNormal, barkRough, birch, rock, moss, floor, featherMoss }, culling);
  const forestFloor = makeForestFloor(culling);
  progress(80, 'loadingLandscape');
  await waitForPaint();
  const water = makeLake(uniforms, sunDirection, sunColor, true);
  const ground = terrainMaterial(uniforms, floor, moss, featherMoss, rock, gravel, forest.habitat);
  const terrain = makeTerrain(ground.material, rock, uniforms.snow, culling);
  const structures = makeStructures(bark, barkNormal, barkRough, uniforms.snow);

  return { uniforms, culling, forest, forestFloor, water, ground, terrain, structures, trailSurfaces: { floor, gravel, bark, barkNormal, barkRough, featherMoss }, adventureSurfaces: { rock, moss, bark, barkNormal, barkRough, featherMoss } };
}
