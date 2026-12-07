import * as THREE from 'three';

export function makeAnimalShadow() {
  const shadowSize = 32;
  const pixels = new Uint8Array(shadowSize * shadowSize * 4);
  for (let i = 0; i < shadowSize * shadowSize; i++) {
    const x = 2 * (i % shadowSize + .5) / shadowSize - 1;
    const y = 2 * (Math.floor(i / shadowSize) + .5) / shadowSize - 1;
    pixels[i * 4 + 3] = 128 * (1 - THREE.MathUtils.smoothstep(Math.hypot(x, y), .15, 1));
  }
  const shade = new THREE.DataTexture(pixels, shadowSize, shadowSize);
  shade.magFilter = shade.minFilter = THREE.LinearFilter;
  shade.needsUpdate = true;
  const shadow = new THREE.MeshBasicMaterial({ map: shade, transparent: true, opacity: .63, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  return (width: number, length: number) => {
    const mesh = new THREE.Mesh(shadowPlane, shadow);
    mesh.position.y = .07;
    mesh.scale.set(width, 1, length);
    return mesh;
  };
}
