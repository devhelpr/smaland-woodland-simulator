import * as THREE from 'three';
import { markMoving } from '../../rendering/shader-library';
import { addMicroSurface } from '../../rendering/surface-maps';

export function makeRunnerAmber() {
  const geometry = new THREE.IcosahedronGeometry(.14, 0);
  geometry.scale(.77, 1.42, .69);
  const resin = new THREE.MeshStandardMaterial({
    color: '#ffc050', emissive: '#ff7b12', emissiveIntensity: 1.05, roughness: .22, flatShading: true,
  });
  addMicroSurface(resin, 'pores', 4, .18);
  const resolution = 32;
  const pixels = new Uint8Array(resolution * resolution * 4);
  for (let i = 0; i < resolution * resolution; i++) {
    const x = 2 * (i % resolution + .5) / resolution - 1;
    const y = 2 * (Math.floor(i / resolution) + .5) / resolution - 1;
    pixels[i * 4] = 255;
    pixels[i * 4 + 1] = 144;
    pixels[i * 4 + 2] = 25;
    pixels[i * 4 + 3] = 88 * Math.max(0, 1 - Math.hypot(x, y)) ** 1.75;
  }
  const glow = new THREE.DataTexture(pixels, resolution, resolution);
  glow.magFilter = glow.minFilter = THREE.LinearFilter;
  glow.colorSpace = THREE.SRGBColorSpace;
  glow.needsUpdate = true;
  const auraMaterial = new THREE.SpriteMaterial({
    map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  return () => {
    const group = markMoving(new THREE.Group());
    const shard = new THREE.Mesh(geometry, resin);
    const aura = new THREE.Sprite(auraMaterial);
    aura.scale.setScalar(.78);
    group.add(shard, aura);
    return {
      group,
      draw(y: number, animation: number) {
        group.position.y = y + .055 * Math.sin(animation);
        shard.rotation.set(.26, animation * .64, .18);
      },
    };
  };
}
