import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';

export const WORLD_SIZE = 144;
export const SPAWN_Z = 20;
export const lake = {
  x: 14, z: -24, radiusX: 14.4, radiusZ: 17.5, level: .35, depth: 2.15,
  viewpoint: { x: -2.9, z: -22, yaw: -1.63, pitch: -.055 },
};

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
const spurStart = { x: pathX(-13), z: -13 };
const spurX = lake.viewpoint.x - spurStart.x, spurZ = lake.viewpoint.z - spurStart.z;

export function pathDistance(x: number, z: number) {
  const along = THREE.MathUtils.clamp(((x - spurStart.x) * spurX + (z - spurStart.z) * spurZ) / (spurX ** 2 + spurZ ** 2), 0, 1);
  const spur = Math.hypot(x - spurStart.x - spurX * along, z - spurStart.z - spurZ * along) + .33;
  return Math.min(Math.abs(x - pathX(z)), spur);
}

export function lakeRatio(x: number, z: number) {
  const nx = (x - lake.x) / lake.radiusX, nz = (z - lake.z) / lake.radiusZ;
  const angle = Math.atan2(nz, nx);
  const outline = 1 + Math.sin(angle * 3 + .4) * .097 + Math.sin(angle * 5 - 1.7) * .065
    + Math.sin(angle * 8 + .6) * .023 + Math.sin(angle * 13 - 1.1) * .024 + Math.sin(angle * 21 + 2.4) * .013;
  return Math.hypot(nx, nz) / outline;
}

export const lakeRatioGLSL = `
float lakeRatio(vec2 point) {
  vec2 offset = (point - vec2(${lake.x.toFixed(1)}, ${lake.z.toFixed(1)})) / vec2(${lake.radiusX}, ${lake.radiusZ});
  float angle = atan(offset.y, offset.x + 1e-6);
  float outline = 1.0 + sin(angle*3.0+.4)*.097 + sin(angle*5.0-1.7)*.065
    + sin(angle*8.0+.6)*.023 + sin(angle*13.0-1.1)*.024 + sin(angle*21.0+2.4)*.013;
  return length(offset) / outline;
}
`;
export const moisture = (x: number, z: number) => noise(x * .044 + 18, z * .044 + 2) * .5 + .5;
export const opening = (x: number, z: number) => 1 - THREE.MathUtils.smoothstep(lakeRatio(x, z), 1.04, 1.52);

export function heightAt(x: number, z: number) {
  const warp = noise(x * .031, z * .031) * 5;
  const broad = noise((x + warp) * .012, (z - warp) * .012) * 2.35;
  const rolling = noise(x * .063 + 8, z * .063) * .72;
  const micro = noise(x * .23, z * .23) * .23 + noise(x * .59, z * .59) * .048;
  const edge = THREE.MathUtils.smoothstep(pathDistance(x, z), .6, 2.6);
  const ground = broad + rolling + micro * (.15 + edge * .85) - .13 * (1 - edge);
  const shore = lakeRatio(x, z);
  if (shore > 1.39) return ground;
  const basin = lake.level + (shore - 1) * (shore < 1 ? lake.depth : 4.1);
  return THREE.MathUtils.lerp(basin, ground, THREE.MathUtils.smoothstep(shore, 1.03, 1.39));
}

export interface MaterialSettings {
  moss: { value: number };
  time: { value: number };
  wind: { value: number };
  autumn: { value: number };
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

export function terrainMaterial(settings: MaterialSettings, floor: SurfaceMaps, moss: SurfaceMaps, featherMoss: THREE.Texture, granite: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ roughness: .97, normalMap: floor.normal, roughnessMap: floor.roughness });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      mossCover: settings.moss, autumnAmount: settings.autumn,
      floorTex: { value: floor.color }, mossTex: { value: moss.color }, stoneTex: { value: granite },
      mossNormalTex: { value: moss.normal }, mossRoughTex: { value: moss.roughness }, featherTex: { value: featherMoss },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vForestWorld; varying vec3 vForestNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvForestWorld = (modelMatrix * vec4(position, 1.0)).xyz; vForestNormal = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vForestWorld;
        varying vec3 vForestNormal;
        uniform float mossCover, autumnAmount;
        uniform sampler2D floorTex, mossTex, stoneTex, mossNormalTex, mossRoughTex, featherTex;
        ${surfaceNoiseGLSL}
        ${lakeRatioGLSL}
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
        vec2 fromSpur = p - vec2(${spurStart.x.toFixed(5)}, ${spurStart.z.toFixed(5)});
        vec2 spurVector = vec2(${spurX.toFixed(5)}, ${spurZ.toFixed(5)});
        float spur = length(fromSpur - spurVector * clamp(dot(fromSpur,spurVector)/dot(spurVector,spurVector),0.0,1.0)) + .33;
        float edge = min(abs(p.x - trail), spur) + .49*(surfaceNoise(p*1.3)-.5);
        float dirt = 1.0 - smoothstep(.38, 1.29, edge + .28*damp + .22*surfaceNoise(p*5.3));
        float cover = smoothstep(.43, .75, mossPattern + (mossCover-.45)*.64) * (1.0-dirt*.98) * smoothstep(0.0, .25, mossCover);
        float shore = lakeRatio(p) - 1.0;
        float bankTexture = surfaceNoise(p*2.9)*.67 + surfaceNoise(p*7.3)*.33;
        float wetBank = 1.0 - smoothstep(-.015, .105, shore + .095*(bankTexture-.5));
        cover *= 1.0 - wetBank * (.65 + bankTexture*.28);
        float stone = smoothstep(.14,.49,1.0-n.y) * smoothstep(.32,.66,mossPattern);
        vec3 soilPoint = vForestWorld * vec3(.68, .68, -.68);
        vec3 mossPoint = vForestWorld * vec3(.96, .96, -.96);
        vec3 soil = blendTex(floorTex, soilPoint, weights) * mix(vec3(.83,.85,.78),vec3(1.30,1.31,1.29),dirt);
        float gravel = (1.0 - smoothstep(.035,.16,abs(shore))) * smoothstep(.53,.76,bankTexture);
        soil = mix(soil, texture2D(stoneTex,p*1.9).rgb*.73, gravel*.53);
        soil *= mix(vec3(1.0), vec3(.65,.70,.67), wetBank);
        vec3 feather = blendTex(featherTex, mossPoint*.77, weights);
        vec3 green = mix(blendTex(mossTex, mossPoint, weights), feather * vec3(1.36, 1.31, 1.16), .79);
        green *= mix(vec3(.83,.90,.76),vec3(1.26,1.24,1.03),mossPattern);
        soil *= mix(vec3(1.0), vec3(1.26,.89,.62), autumnAmount * (1.0 - dirt*.74));
        vec3 rock = blendTex(stoneTex, vForestWorld*.5, weights) * .76;
        diffuseColor.rgb *= mix(mix(soil, green, cover), rock, stone) * mix(.78, 1.14, damp) * (1.0 - wetBank*.12);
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
        float roughnessFactor = clamp(mix(soilRoughness, mossRoughness, cover) * (.97 - .16*damp) - .18*wetBank, .43, .97);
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
