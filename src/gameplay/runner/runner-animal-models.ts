import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { makeFallbackAnimalModels, type AnimalKind } from './runner-animal-fallback';
import { makeAnimalShadow } from './runner-animal-shadow';

export type { AnimalKind };
export type AnimalModelFactory = ReturnType<typeof makeFallbackAnimalModels>;

const species = {
  moose: { shadow: [1.32, 2.30], stride: .42, crouch: .34, lift: .067, delay: 2.75, neck: .17 },
  deer: { shadow: [1.00, 1.80], stride: .53, crouch: .53, lift: .093, delay: 1.30, neck: .23 },
  fox: { shadow: [.48, 1.05], stride: .64, crouch: .68, lift: .055, delay: 1.1, neck: .20 },
  boar: { shadow: [.87, 1.70], stride: .48, crouch: .38, lift: .052, delay: 2.38, neck: .12 },
};

function bone(model: THREE.Object3D, name: string) {
  const match = model.getObjectByName(name);
  if (!(match instanceof THREE.Bone)) throw new Error(`Missing wildlife bone ${name}`);
  return match;
}

export async function loadAnimalModels(): Promise<AnimalModelFactory> {
  const loader = new GLTFLoader();
  const makeShadow = makeAnimalShadow();
  const makeFallback = makeFallbackAnimalModels();
  const templates = new Map<AnimalKind, THREE.Group>();
  const kinds = Object.keys(species) as AnimalKind[];
  await Promise.all(kinds.map(async kind => {
    try {
      const url = `${import.meta.env.BASE_URL}models/wildlife/${kind}.glb`;
      const { scene } = await loader.loadAsync(url);
      bone(scene, 'Body');
      bone(scene, 'Neck');
      for (const prefix of ['frontL', 'frontR', 'hindL', 'hindR']) {
        for (const name of ['Hip', 'Knee', 'Hoof']) bone(scene, prefix + name);
      }
      scene.traverse(node => {
        // The resting box is too small for a full stride. The encounter culls the rig as a whole.
        if (node instanceof THREE.SkinnedMesh) node.frustumCulled = false;
      });
      templates.set(kind, scene);
    } catch (error) {
      console.warn(`Could not load the detailed Forest Run model for ${kind}.`, error);
    }
  }));

  return kind => {
    const template = templates.get(kind);
    if (!template) return makeFallback(kind);

    const root = new THREE.Group();
    const model = clone(template);
    const config = species[kind];
    const shadow = makeShadow(config.shadow[0], config.shadow[1]);
    root.add(model, shadow);
    const body = bone(model, 'Body');
    const neck = bone(model, 'Neck');
    const tail = model.getObjectByName('Tail');
    const legs = ['frontL', 'frontR', 'hindL', 'hindR'].map((prefix, index) => {
      const hind = index >= 2;
      return {
        hind, hip: bone(model, prefix + 'Hip'), knee: bone(model, prefix + 'Knee'),
        hoof: bone(model, prefix + 'Hoof'), lag: (index % 2) * config.delay + (hind ? Math.PI : 0),
      };
    });

    function pose(gait: number, effort: number, alert: boolean) {
      const brace = alert ? 1 : 0;
      const pushOff = Math.sin(gait * 2 - .45);
      body.position.y = effort * (config.lift * (.2 + .75 * pushOff)) - .019 * brace * (1 - effort);
      body.rotation.x = effort * pushOff * (kind === 'fox' ? .075 : .036);
      body.rotation.z = .028 * effort * Math.cos(gait);
      neck.rotation.x = config.neck * brace + .075 * effort * Math.cos(gait * 2);
      neck.rotation.y = Math.sin(gait * .56) * (1 - effort) * .10;
      if (tail) {
        tail.rotation.y = Math.sin(gait - .8) * (kind === 'fox' ? .23 : .12);
        tail.rotation.x = -.16 * effort + .10 * Math.cos(gait - 1.2);
      }
      for (const { hip, knee, hoof, hind, lag } of legs) {
        const cycle = gait + lag;
        const swing = Math.sin(cycle);
        const recover = Math.max(0, Math.cos(cycle + .29)) ** 1.35;
        hip.rotation.x = config.stride * swing * effort;
        knee.rotation.x = config.crouch * recover * effort * (hind ? -1 : 1);
        hoof.rotation.x = effort * (.31 * recover - hip.rotation.x * .54 - knee.rotation.x * .28);
      }
    }
    return { root, pose };
  };
}
