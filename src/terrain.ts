import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';

export const WORLD_SIZE = 144;
export const SPAWN_Z = 20;

export function randomFrom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export const noise = createNoise2D(randomFrom(1268));
export const pathX = (z: number) => 3.8 * Math.sin((z - 4) * .063) + 2.8 * Math.sin(z * .117);
export const pathDistance = (x: number, z: number) => Math.abs(x - pathX(z));
export const moisture = (x: number, z: number) => noise(x * .044 + 18, z * .044 + 2) * .5 + .5;
export const opening = (x: number, z: number) => Math.max(0, 1 - Math.hypot((x - 12) / 16, (z + 15) / 24));

export function heightAt(x: number, z: number) {
  const warp = noise(x * .031, z * .031) * 5;
  const broad = noise((x + warp) * .012, (z - warp) * .012) * 2.35;
  const rolling = noise(x * .063 + 8, z * .063) * .72;
  const micro = noise(x * .23, z * .23) * .23 + noise(x * .59, z * .59) * .048;
  const edge = THREE.MathUtils.smoothstep(pathDistance(x, z), .6, 2.6);
  return broad + rolling + micro * (.15 + edge * .85) - .13 * (1 - edge);
}

export interface MaterialSettings {
  moss: { value: number };
  time: { value: number };
  wind: { value: number };
}

export interface SurfaceMaps {
  color: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
}

export const surfaceNoiseGLSL = `
float hashSurface(vec2 p) {
  return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453);
}
float surfaceNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hashSurface(i),hashSurface(i+vec2(1,0)),f.x),
    mix(hashSurface(i+vec2(0,1)),hashSurface(i+vec2(1,1)),f.x),f.y);
}
`;

export function terrainMaterial(settings: MaterialSettings, floor: SurfaceMaps, moss: SurfaceMaps, granite: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ roughness: .97, normalMap: floor.normal, roughnessMap: floor.roughness });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      mossCover: settings.moss,
      floorTex: { value: floor.color }, mossTex: { value: moss.color }, stoneTex: { value: granite },
      mossNormalTex: { value: moss.normal }, mossRoughTex: { value: moss.roughness },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vForestWorld; varying vec3 vForestNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvForestWorld = (modelMatrix * vec4(position, 1.0)).xyz; vForestNormal = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vForestWorld;
        varying vec3 vForestNormal;
        uniform float mossCover;
        uniform sampler2D floorTex, mossTex, stoneTex, mossNormalTex, mossRoughTex;
        ${surfaceNoiseGLSL}
        vec3 blendTex(sampler2D tex, vec3 p, vec3 weights) {
          return texture2D(tex, p.zy).rgb * weights.x
               + texture2D(tex, p.xz).rgb * weights.y
               + texture2D(tex, p.xy).rgb * weights.z;
        }
      `)
      .replace('#include <map_fragment>', `
        vec2 p = vForestWorld.xz;
        vec3 n = normalize(vForestNormal);
        vec3 weights = pow(abs(n), vec3(6.0));
        weights /= dot(weights, vec3(1.0));
        float damp = surfaceNoise(p*.23 + vec2(8.0, 3.0));
        float mossPattern = damp*.54 + surfaceNoise(p*1.52)*.33 + surfaceNoise(p*7.3)*.13;
        float trail = 3.8 * sin((p.y - 4.0)*.063) + 2.8 * sin(p.y*.117);
        float edge = abs(p.x - trail) + .49*(surfaceNoise(p*1.3)-.5);
        float dirt = 1.0 - smoothstep(.38, 1.29, edge + .28*damp + .22*surfaceNoise(p*5.3));
        float cover = smoothstep(.43, .75, mossPattern + (mossCover-.45)*.64) * (1.0-dirt*.98) * smoothstep(0.0, .25, mossCover);
        float stone = smoothstep(.14,.49,1.0-n.y) * smoothstep(.32,.66,mossPattern);
        vec3 soilPoint = vForestWorld * vec3(.68, .68, -.68);
        vec3 mossPoint = vForestWorld * vec3(.96, .96, -.96);
        vec3 soil = blendTex(floorTex, soilPoint, weights) * mix(vec3(.74,.77,.68),vec3(1.32,1.20,1.08),dirt);
        vec3 green = blendTex(mossTex, mossPoint, weights) * mix(vec3(.62,.72,.53),vec3(1.10,1.18,.79),mossPattern);
        vec3 rock = blendTex(stoneTex, vForestWorld*.5, weights) * .76;
        diffuseColor.rgb *= mix(mix(soil, green, cover), rock, stone) * mix(.69, 1.10, damp);
      `)
      .replace('#include <normal_fragment_maps>', `
        vec3 soilNormal = texture2D(normalMap, soilPoint.xz).xyz * 2.0 - 1.0;
        vec3 mossNormal = texture2D(mossNormalTex, mossPoint.xz).xyz * 2.0 - 1.0;
        vec3 surfaceNormal = mix(soilNormal, mossNormal, cover);
        float detailFade = 1.0 - smoothstep(12.0, 34.0, length(vViewPosition));
        surfaceNormal.xy *= detailFade * (.65 + cover * .19) * n.y;
        normal = normalize(getTangentFrame(-vViewPosition, normal, soilPoint.xz) * surfaceNormal);
      `)
      .replace('#include <roughnessmap_fragment>', `
        float soilRoughness = texture2D(roughnessMap, soilPoint.xz).g;
        float mossRoughness = texture2D(mossRoughTex, mossPoint.xz).g;
        float roughnessFactor = clamp(mix(soilRoughness, mossRoughness, cover) * (.97 - .16*damp), .56, .97);
      `);
  };
  return material;
}

export function makeTerrain(material: THREE.Material) {
  const terrain = new THREE.Group();
  const chunkSize = 24;
  for (let z = -WORLD_SIZE / 2; z < WORLD_SIZE / 2; z += chunkSize) {
    for (let x = -WORLD_SIZE / 2; x < WORLD_SIZE / 2; x += chunkSize) {
      const geometry = new THREE.PlaneGeometry(chunkSize, chunkSize, 48, 48);
      geometry.rotateX(-Math.PI / 2);
      const positions = geometry.attributes.position;
      const normals = geometry.attributes.normal;
      for (let i = 0; i < positions.count; i++) {
        const px = x + chunkSize / 2 + positions.getX(i);
        const pz = z + chunkSize / 2 + positions.getZ(i);
        positions.setY(i, heightAt(px, pz));
        const dx = (heightAt(px + .16, pz) - heightAt(px - .16, pz)) / .32;
        const dz = (heightAt(px, pz + .16) - heightAt(px, pz - .16)) / .32;
        const length = Math.hypot(dx, 1, dz);
        normals.setXYZ(i, -dx / length, 1 / length, -dz / length);
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x + chunkSize / 2, 0, z + chunkSize / 2);
      mesh.receiveShadow = true;
      terrain.add(mesh);
    }
  }
  return terrain;
}

export function surfaceTexture(kind: 'floor' | 'rock' | 'moss') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  const rng = randomFrom(403);
  const base = { floor: [99, 77, 50], rock: [111, 111, 104], moss: [102, 119, 52] }[kind];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const grain = .96 + noise(x * .115, y * .115) * .21 + noise(x * .42, y * .42) * .27 + (rng() - .5) * .35;
      for (let channel = 0; channel < 3; channel++) image.data[i + channel] = base[channel] * grain;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  for (let i = 0; i < 2200; i++) {
    const x = rng() * size, y = rng() * size;
    const pale = rng() > .61;
    context.strokeStyle = kind === 'moss' ? (pale ? '#d1cf7857' : '#273a194e') : (pale ? '#c9b38b6b' : '#29251d72');
    context.lineWidth = rng() + .35;
    const length = kind === 'floor' ? 2 + rng() * 9 : .5 + rng() * 3;
    const a = rng() * Math.PI * 2;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(a) * length, y + Math.sin(a) * length);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  configureTexture(texture, true);
  return texture;
}

export function configureTexture(texture: THREE.Texture, color: boolean) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
