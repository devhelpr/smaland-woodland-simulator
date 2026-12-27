import * as THREE from 'three';
import type { AssetSettings } from '../assets/settings';
import type { Habitat } from '../vegetation/habitat';
import { createNoise2D } from 'simplex-noise';
import { dock } from './landmarks';
import { packRoughness } from '../rendering/surface-maps';

export const WORLD_SIZE = 456;
export const CORE_SIZE = 144;
export const SPAWN_Z = 20;
export const lake = {
  x: 14, z: -24, radiusX: 14.4, radiusZ: 17.5, level: .35, depth: 2.15,
  viewpoint: { x: dock.x - .62, z: dock.z, yaw: -Math.PI / 2, pitch: -.17 },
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

// CPU queries and GLSL evaluate the same shape parameters in their own execution paths.
type Wave = readonly [amplitude: number, frequency: number];
const wave = (value: number, [amplitude, frequency]: Wave, phase = 0) =>
  amplitude * Math.sin(value * frequency + phase);
const glslFloat = (value: number) => Number.isInteger(value) ? `${value}.0` : String(value);
const glslWave = (value: string, [amplitude, frequency]: Wave, phase?: string) =>
  `${glslFloat(amplitude)} * sin(${value} * ${glslFloat(frequency)}${phase ? ` + (${phase})` : ''})`;

const trail = {
  shift: 4, localA: [3.8, .063], localB: [2.8, .117],
  outerStart: 45, outerEnd: 95, outerA: [16, .020], outerB: [8, .039],
  branchOffset: .28,
} as const;
export const pathX = (z: number) => wave(z - trail.shift, trail.localA) + wave(z, trail.localB)
  + THREE.MathUtils.smoothstep(Math.abs(z), trail.outerStart, trail.outerEnd)
    * (wave(z, trail.outerA) + wave(z, trail.outerB));

export const bridge = { x: pathX(50), z: 50, width: 2.35, length: 5.8, rise: .34 };
const westLakeX = -27;
const eastLakeX = 47;
const river = {
  bendStart: 2.5, bendEnd: 8, centerA: [-6, .095], centerB: [2, .22],
  baseWidth: 1.65, widthA: [.42, .27], widthB: [.24, .61], widthC: [.11, 1.23],
  sideB: 1.35, sideC: -.8, depth: 1.35, shallow: .24, deep: .76,
} as const;
const riverBend = (x: number) => THREE.MathUtils.smoothstep(Math.abs(x - bridge.x), river.bendStart, river.bendEnd);
const riverZ = (x: number) => {
  const dx = x - bridge.x;
  return bridge.z + riverBend(x) * (wave(dx, river.centerA) + wave(dx, river.centerB));
};
const riverHalfWidth = (x: number, side: number) => river.baseWidth + riverBend(x) * (
  wave(x, river.widthA) + wave(x, river.widthB, side * river.sideB) + wave(x, river.widthC, side * river.sideC)
);
const smallLakes = [
  { x: westLakeX, z: riverZ(westLakeX), radiusX: 8.2, radiusZ: 6.0 },
  { x: eastLakeX, z: riverZ(eastLakeX), radiusX: 10.6, radiusZ: 7.2 },
];
export const riverBounds = { left: -61, right: 81, north: 24, south: 85 };

type Point = readonly [number, number];
const lineTo = (z: number): Point => [pathX(z), z];
const tracks: Point[][] = [
  [lineTo(-13), [-2.9, -22], [dock.x - .62, dock.z], [dock.x, dock.z]],
  [lineTo(9), [11, 10], [22, 12.5]],
  [lineTo(36), [-27, 34], [-53, 45], [-71, 46], [-94.7, 53.4], [-112, 64], [-161, 100], [-195, 138]],
  [lineTo(-63), [22, -71], [50, -83], [82.9, -95.2], [111, -117], [148, -146], [182, -162]],
  [lineTo(-87), [-40, -104], [-71, -111], [-95, -128], [-127.6, -127], [-158, -162], [-190, -182]],
];
const segments = tracks.flatMap(track => track.slice(1).map(([endX,endZ], i) => {
  const [x,z] = track[i];
  const dx = endX-x, dz = endZ-z;
  return { x, z, dx, dz, lengthSquared: dx*dx + dz*dz };
}));

const hills = [
  [24, 9, 8, 16, 24], [-26, 13, 5.0, 22, 36],
  [-103, 56, 22, 49, 39], [84, -111, 28, 54, 39],
  [-132, -144, 33, 63, 47], [99, 127, 23, 44, 58],
  [164, 18, 24, 42, 53], [-180, 142, 29, 44, 54],
];

export function pathDistance(x: number, z: number) {
  const main = Math.abs(x - pathX(z));
  let branchSquared = Infinity;
  for (const segment of segments) {
    const localX = x - segment.x, localZ = z - segment.z;
    const along = THREE.MathUtils.clamp((localX * segment.dx + localZ * segment.dz) / segment.lengthSquared, 0, 1);
    branchSquared = Math.min(branchSquared, (localX - segment.dx*along)**2 + (localZ - segment.dz*along)**2);
  }
  return Math.min(main, Math.sqrt(branchSquared) + trail.branchOffset);
}

const trailGLSL = `${glslWave(`(p.y - ${glslFloat(trail.shift)})`, trail.localA)} + ${glslWave('p.y', trail.localB)}
  + smoothstep(${glslFloat(trail.outerStart)}, ${glslFloat(trail.outerEnd)}, abs(p.y))
    * (${glslWave('p.y', trail.outerA)} + ${glslWave('p.y', trail.outerB)})`;
const branchGLSL = segments.map(({x,z,dx,dz}) =>
  `distanceToTrail(p - vec2(${x.toFixed(5)},${z.toFixed(5)}),vec2(${dx.toFixed(5)},${dz.toFixed(5)}))`)
  .reduce((a,b) => `min(${a},${b})`);

const basinFadeStart = 1.6;
const basinFadeEnd = 2.4;
const basinWaves = [
  [[.097, 3], .4], [[.065, 5], -1.7], [[.023, 8], .6], [[.024, 13], -1.1], [[.013, 21], 2.4],
] as const;

function basinRatio(x: number, z: number, basin: typeof smallLakes[number]) {
  const nx = (x - basin.x) / basin.radiusX, nz = (z - basin.z) / basin.radiusZ;
  const radius = Math.hypot(nx, nz);
  if (radius > basinFadeEnd) return radius;
  const angle = Math.atan2(nz, nx);
  let outline = 1;
  for (const [shape, phase] of basinWaves) outline += wave(angle, shape, phase);
  return radius / THREE.MathUtils.lerp(outline, 1, THREE.MathUtils.smoothstep(radius, basinFadeStart, basinFadeEnd));
}

export const lakeRatio = (x: number, z: number) => basinRatio(x, z, lake);

function riverShore(x: number, z: number, inMeters = false) {
  if (x < riverBounds.left || x > riverBounds.right || z < riverBounds.north || z > riverBounds.south) return Infinity;
  let channel = Infinity;
  if (x >= westLakeX && x <= eastLakeX) {
    const centerOffset = z - riverZ(x);
    const width = riverHalfWidth(x, Math.sign(centerOffset));
    const offset = Math.abs(centerOffset);
    channel = inMeters ? offset - width : offset / width;
  }
  const [west, east] = smallLakes;
  const westRatio = basinRatio(x, z, west), eastRatio = basinRatio(x, z, east);
  return inMeters
    ? Math.min(channel, (westRatio - 1) * west.radiusZ, (eastRatio - 1) * east.radiusZ)
    : Math.min(channel, westRatio, eastRatio);
}

export const waterRatio = (x: number, z: number) => Math.min(lakeRatio(x, z), riverShore(x, z));
const basinGLSL = (basin: typeof smallLakes[number]) =>
  `basinRatio(point, vec2(${basin.x.toFixed(6)}, ${basin.z.toFixed(6)}), vec2(${basin.radiusX.toFixed(1)}, ${basin.radiusZ.toFixed(1)}))`;

export const waterGLSL = `
float basinRatio(vec2 point, vec2 center, vec2 radii) {
  vec2 offset = (point - center) / radii;
  float radius = length(offset);
  if (radius > ${glslFloat(basinFadeEnd)}) return radius;
  float angle = atan(offset.y, offset.x + 1e-6);
  float outline = 1.0 + ${basinWaves.map(([shape, phase]) => glslWave('angle', shape, glslFloat(phase))).join(' + ')};
  return radius / mix(outline, 1.0, smoothstep(${glslFloat(basinFadeStart)}, ${glslFloat(basinFadeEnd)}, radius));
}
float lakeRatio(vec2 point) {
  return ${basinGLSL(lake)};
}
float riverRatio(vec2 point) {
  if (point.x < ${riverBounds.left}.0 || point.x > ${riverBounds.right}.0 ||
      point.y < ${riverBounds.north}.0 || point.y > ${riverBounds.south}.0) return 1000.0;
  float channel = 1000.0;
  if (point.x >= ${westLakeX}.0 && point.x <= ${eastLakeX}.0) {
    float dx = point.x - ${bridge.x.toFixed(6)};
    float bend = smoothstep(${glslFloat(river.bendStart)}, ${glslFloat(river.bendEnd)}, abs(dx));
    float center = ${glslFloat(bridge.z)} + bend * (${glslWave('dx', river.centerA)} + ${glslWave('dx', river.centerB)});
    float offset = point.y - center;
    float side = sign(offset);
    float width = ${glslFloat(river.baseWidth)} + bend * (${glslWave('point.x', river.widthA)}
      + ${glslWave('point.x', river.widthB, `side * ${glslFloat(river.sideB)}`)}
      + ${glslWave('point.x', river.widthC, `side * ${glslFloat(river.sideC)}`)});
    channel = abs(offset) / width;
  }
  return min(channel, min(${basinGLSL(smallLakes[0])}, ${basinGLSL(smallLakes[1])}));
}
float waterDepth(vec2 point) {
  float channel = max(0.0, 1.0 - riverRatio(point));
  return max((1.0 - lakeRatio(point)) * ${glslFloat(lake.depth)},
    channel * (${glslFloat(river.shallow)} + ${glslFloat(river.deep)} * channel) * ${glslFloat(river.depth)});
}
`;
export const moisture = (x: number, z: number) => noise(x * .044 + 18, z * .044 + 2) * .5 + .5;
export const opening = (x: number, z: number) => 1 - THREE.MathUtils.smoothstep(waterRatio(x, z), 1.04, 1.52);

export function heightAt(x: number, z: number) {
  const warp = noise(x * .031, z * .031) * 5;
  const broad = noise((x + warp) * .012, (z - warp) * .012) * 2.35;
  const rolling = noise(x * .063 + 8, z * .063) * .72;
  const micro = noise(x * .23, z * .23) * .23 + noise(x * .59, z * .59) * .048;
  const trailDistance = pathDistance(x, z);
  const edge = THREE.MathUtils.smoothstep(trailDistance, .6, 2.6);
  let upland = noise(x*.018 + 6, z*.018 - 11) * 4.8 * THREE.MathUtils.smoothstep(Math.hypot(x,z), 56, 112);
  for (const [cx,cz,rise,rx,rz] of hills) {
    const slope = ((x - cx) / rx)**2 + ((z - cz) / rz)**2;
    if (slope < 5) upland += rise * Math.exp(-slope * 1.55) * (1 - THREE.MathUtils.smoothstep(slope, 3.8, 5));
  }
  const ground = broad + rolling + upland + micro * (.15 + edge * .85) - .13 * (1 - edge);
  const bankDistance = riverShore(x, z, true);
  if (bankDistance < 0) {
    const channel = 1 - riverShore(x, z);
    return lake.level - channel * (river.shallow + river.deep * channel) * river.depth;
  }
  if (bankDistance < 19) {
    const approach = (1 - THREE.MathUtils.smoothstep(trailDistance, 1.05, 2.2))
      * (1 - THREE.MathUtils.smoothstep(Math.abs(z - bridge.z), 3.4, 8))
      * (1 - THREE.MathUtils.smoothstep(Math.abs(x - bridge.x), 2.5, 4));
    // Low ground blends out across a wider floodplain to keep the waterline from sitting on a narrow ridge.
    const floodplain = 8 + 8 * THREE.MathUtils.smoothstep(lake.level - ground, 0, 1.5)
      + noise(x * .09 + 2, z * .09) * 2.5;
    const rise = THREE.MathUtils.clamp((ground - lake.level) / floodplain, .035, .25);
    const naturalBank = THREE.MathUtils.lerp(lake.level + bankDistance * rise, ground,
      THREE.MathUtils.smoothstep(bankDistance, .45, floodplain));
    const trailBank = lake.level + .27 * THREE.MathUtils.smoothstep(bankDistance, 0, 1.08);
    if (approach > 0 || bankDistance < floodplain) return THREE.MathUtils.lerp(naturalBank, trailBank, approach);
  }
  if (Math.abs(x-lake.x) > lake.radiusX*1.73 || Math.abs(z-lake.z) > lake.radiusZ*1.73) return ground;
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
  snow: { value: number };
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

export const snowReliefGLSL = `
// Rotate each layer differently, so no lattice lines up with the world axes or another layer.
const mat2 snowCrustAxes = mat2(.788, .616, -.616, .788);
const mat2 snowGrainAxes = mat2(.391, .920, -.920, .391);
vec2 snowGradient(vec2 cell) {
  float angle = 6.2831853 * hashSurface(cell);
  return vec2(cos(angle), sin(angle));
}
// Fade a layer out before its cells shrink to the size of a pixel.
float snowDetail(vec2 p) {
  return 1.0 - smoothstep(.22, .72, length(fwidth(p)));
}
// Return the gradient in texture space and a height sample. Gradient noise keeps cell outlines out of the lighting.
vec3 snowRelief(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 blend = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 change = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = snowGradient(i), gb = snowGradient(i + vec2(1.0, 0.0));
  vec2 gc = snowGradient(i + vec2(0.0, 1.0)), gd = snowGradient(i + 1.0);
  float a = dot(ga, f), b = dot(gb, f - vec2(1.0, 0.0));
  float c = dot(gc, f - vec2(0.0, 1.0)), d = dot(gd, f - 1.0);
  float twist = a - b - c + d;
  vec2 slope = mix(mix(ga, gb, blend.x), mix(gc, gd, blend.x), blend.y)
    + change * (blend.yx * twist + vec2(b, c) - a);
  return vec3(slope * .5, .5 + .75 * mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y));
}
// Sum layers from hand-sized dents down to grains. One dominant size reads as a repeating pattern.
// Each layer fades out before it reaches pixel size. Returns the slope in p and a height sample.
vec3 snowCrust(vec2 p) {
  mat2 axes = snowCrustAxes * 2.7;
  // Wind packs some areas smooth and leaves others rough.
  float roughness = mix(.25, 1.0, smoothstep(.32, .68, surfaceNoise(snowGrainAxes * p * 1.3 + 4.7)));
  float strength = .085;
  vec3 total = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec2 uv = axes * p + float(i) * 7.3;
    float detail = snowDetail(uv);
    if (detail > 0.0) {
      vec3 layer = snowRelief(uv);
      total += vec3(layer.xy * axes / length(axes[0]), (layer.z - .5) * .8) * strength * detail;
    }
    axes = snowCrustAxes * axes * 2.17;
    strength *= .80;
  }
  return total * roughness;
}
`;

export function terrainMaterial(settings: MaterialSettings, floor: SurfaceMaps, moss: SurfaceMaps,
  featherMoss: THREE.Texture, granite: SurfaceMaps, gravel: SurfaceMaps, habitat: Habitat) {
  // Red: soil, green: moss, blue: granite. Packing leaves a texture unit for the environment map.
  const roughness = packRoughness(floor.roughness, moss.roughness, granite.roughness);
  const material = new THREE.MeshStandardMaterial({ roughness: .97, normalMap: floor.normal, roughnessMap: roughness });
  const appearance = {
    mossScale: { value: 1 }, mossTint: { value: new THREE.Color() }, soilTint: { value: new THREE.Color() },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      ...appearance,
      habitatMap: { value: habitat.texture }, habitatUV: { value: habitat.uv },
      mossCover: settings.moss, autumnAmount: settings.autumn, snowAmount: settings.snow,
      floorTex: { value: floor.color }, mossTex: { value: moss.color }, stoneTex: { value: granite.color },
      stoneNormalTex: { value: granite.normal },
      mossNormalTex: { value: moss.normal }, featherTex: { value: featherMoss },
      gravelTex: { value: gravel.color }, gravelNormalTex: { value: gravel.normal },
      gravelRoughHeightTex: { value: gravel.roughness },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vForestWorld; varying vec3 vForestNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvForestWorld = (modelMatrix * vec4(position, 1.0)).xyz; vForestNormal = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vForestWorld;
        varying vec3 vForestNormal;
        uniform float mossCover, autumnAmount, mossScale, snowAmount;
        uniform vec3 mossTint, soilTint;
        uniform sampler2D habitatMap;
        uniform vec2 habitatUV;
        uniform sampler2D floorTex, mossTex, stoneTex, mossNormalTex, featherTex;
        uniform sampler2D stoneNormalTex;
        uniform sampler2D gravelTex, gravelNormalTex, gravelRoughHeightTex;
        ${surfaceNoiseGLSL}
        ${waterGLSL}
        ${snowReliefGLSL}
        float distanceToTrail(vec2 local, vec2 dir) {
          vec2 delta = local - dir * clamp(dot(local,dir) / dot(dir,dir),0.0,1.0);
          return dot(delta,delta);
        }
        vec3 blendTex(sampler2D tex, vec3 p, vec3 weights) {
          return texture2D(tex, p.zy).rgb * weights.x
               + texture2D(tex, p.xz).rgb * weights.y
               + texture2D(tex, p.xy).rgb * weights.z;
        }
        // Andersson §5.2.3: overlay adds texture to the transition and preserves fully covered areas.
        float detailMask(float base, float detail, float strength) {
          float blend = base < .5 ? 2.0 * base * detail : 1.0 - 2.0 * (1.0-base) * (1.0-detail);
          return mix(base, blend, strength);
        }
      `)
      .replace('#include <map_fragment>', `
        vec2 p = vForestWorld.xz;
        vec3 n = normalize(vForestNormal);
        vec3 weights = pow(abs(n), vec3(6.0));
        weights /= dot(weights, vec3(1.0));
        vec4 habitat = texture2D(habitatMap, p * habitatUV.x + habitatUV.y);
        float damp = habitat.r;
        float patches = surfaceNoise(p * .61 + vec2(17.4, 8.3));
        float litter = surfaceNoise(p * 2.4 + vec2(5.2, 14.7));
        float mossPattern = habitat.a * .67 + patches * .23 + litter * .10;
        float trail = ${trailGLSL};
        float pathEdge = min(abs(p.x - trail), sqrt(${branchGLSL}) + ${glslFloat(trail.branchOffset)});
        float edge = pathEdge + .77*(patches-.5) + .32*(litter-.5);
        float tread = 1.0 - smoothstep(.36, 1.07, edge + .13*damp);
        float verge = 1.0 - smoothstep(.80, 1.63, edge);
        float shore = min(lakeRatio(p), riverRatio(p)) - 1.0;
        float bankTexture = surfaceNoise(p*2.9)*.67 + surfaceNoise(p*7.3)*.33;
        float wetBank = 1.0 - smoothstep(-.015, .105, shore + .095*(bankTexture-.5));
        vec3 soilPoint = vForestWorld * vec3(.68, .68, -.68);
        vec3 mossPoint = vForestWorld * vec3(.96, .96, -.96) * mossScale;
        vec2 trailUV = soilPoint.xz * 1.85 + vec2(.37, .71);
        vec3 needles = blendTex(floorTex, soilPoint, weights);
        vec3 feather = blendTex(featherTex, mossPoint*.77, weights);
        vec3 trailGrain = texture2D(stoneTex, trailUV).rgb;
        const vec3 luma = vec3(.2126, .7152, .0722);
        float needleValue = dot(needles, luma);
        float featherValue = dot(feather, luma);
        float trailValue = dot(trailGrain, luma);
        // The existing color maps supply the fine masks in the same coordinates as the visible material.
        float needleDetail = smoothstep(.045, .18, needleValue);
        float mossDetail = smoothstep(.035, .20, featherValue);
        float packed = detailMask(tread, 1.0 - needleDetail, .87);
        float mossBase = smoothstep(.45, .78, mossPattern + (mossCover-.45)*.54 + (patches-.5)*.24);
        float cover = detailMask(mossBase, mossDetail, .83)
          * (1.0-packed) * (1.0-verge*.56) * smoothstep(0.0, .25, mossCover);
        cover *= 1.0 - wetBank * (.65 + bankTexture*.28);
        vec3 rock = blendTex(stoneTex, vForestWorld*.5, weights);
        float stone = smoothstep(.14,.49,1.0-n.y) * smoothstep(.32,.66,mossPattern);
        stone = detailMask(stone, smoothstep(.11, .33, dot(rock, luma)), .7);

        // The two-meter scan covers the tread. Its height breaks up the blend along the verges.
        float gravelCover = (1.0 - smoothstep(.86, 1.52, edge))
          * smoothstep(.015, .062, shore);
        vec2 gravelUV = vec2(p.x, -p.y) * .5;
        vec2 gravelDx = dFdx(gravelUV), gravelDy = dFdy(gravelUV);
        vec3 gravelColor = vec3(0.0);
        vec3 gravelNormal = vec3(0.0, 0.0, 1.0);
        float gravelRoughness = .9;
        if (gravelCover > 0.0) {
          gravelColor = textureGrad(gravelTex, gravelUV, gravelDx, gravelDy).rgb;
          gravelNormal = textureGrad(gravelNormalTex, gravelUV, gravelDx, gravelDy).xyz * 2.0 - 1.0;
          // Red holds height and green holds roughness. Sample the bump slope at the same mip level.
          vec2 surface = textureGrad(gravelRoughHeightTex, gravelUV, gravelDx, gravelDy).rg;
          const vec2 bumpStep = vec2(1.0 / 512.0, 0.0);
          float heightX = textureGrad(gravelRoughHeightTex, gravelUV + bumpStep.xy, gravelDx, gravelDy).r;
          float heightY = textureGrad(gravelRoughHeightTex, gravelUV + bumpStep.yx, gravelDx, gravelDy).r;
          gravelNormal.xy = gravelNormal.xy * .83 + (surface.rr - vec2(heightX, heightY)) * .65;
          gravelCover = detailMask(gravelCover, smoothstep(.52, .87, surface.r), .9);
          gravelRoughness = mix(.56, .97, surface.g);
        }

        vec3 humus = mix(needles, needleValue * vec3(1.16, .91, .69), .47);
        humus *= mix(.49, 1.04, patches * .56 + litter * .21 + (1.0 - habitat.g) * .23);
        float earthValue = mix(.16, trailValue, .68) * mix(.57, 1.23, patches * .70 + litter * .30);
        earthValue *= .91 + .19 * needleDetail;
        vec3 packedSoil = earthValue * vec3(1.19, .94, .68);
        vec3 soil = mix(humus, packedSoil, packed);
        float bankGravel = (1.0 - smoothstep(.035,.16,abs(shore))) * smoothstep(.53,.76,bankTexture);
        soil = mix(soil, trailGrain*.73, bankGravel*.53);
        soil *= mix(vec3(1.0), vec3(.65,.70,.67), wetBank);
        vec3 green = mix(blendTex(mossTex, mossPoint, weights), feather * vec3(1.36, 1.31, 1.16), .79);
        green *= mix(vec3(.59,.71,.60),vec3(1.27,1.18,.92), patches * .55 + mossPattern * .45);
        soil *= mix(vec3(1.0), vec3(1.26,.89,.62), autumnAmount * (1.0 - packed*.74));
        vec3 forestSurface = mix(mix(soil * soilTint, green * mossTint, cover), rock * .76, stone);
        gravelColor *= soilTint * vec3(.74, .70, .64) * mix(.76, 1.08, patches);
        diffuseColor.rgb *= mix(forestSurface, gravelColor, gravelCover)
          * mix(.78, 1.14, damp) * (1.0 - wetBank*.12);
        float snowCover = 0.0;
        float snowRoughness = .83;
        vec2 snowSlope = vec2(0.0);
        if (snowAmount > 0.0) {
          float drift = surfaceNoise(p * .31 + vec2(5.4, 18.6));
          float compaction = 1.0 - smoothstep(.44, 1.18, pathEdge + .24 * (patches - .5));
          float powder = smoothstep(.19, .67, drift * .51 + patches * .33 + litter * .16);
          float dryBank = smoothstep(-.018, .075, shore + .045 * (bankTexture - .5));
          snowCover = snowAmount * mix(.72 + .28 * powder, 1.0, compaction)
            * smoothstep(.27, .78, n.y) * dryBank;

          // Broad drifts, centimeter-scale crust and filtered grains share the same world coordinates.
          mat2 windAxes = mat2(.89, .46, -.46, .89);
          vec2 driftUV = (windAxes * p) * vec2(1.6, 3.8);
          vec2 grainUV = snowGrainAxes * p * 72.0;
          float driftDetail = snowDetail(driftUV);
          float grainDetail = snowDetail(grainUV);
          vec3 mounds = snowRelief(driftUV);
          vec3 crust = snowCrust(p);
          vec3 grains = snowRelief(grainUV);
          snowSlope = transpose(windAxes) * (mounds.xy * vec2(.13, .27))
            * driftDetail * mix(1.0, .28, compaction);
          snowSlope += crust.xy + grains.xy * snowGrainAxes * grainDetail * .05;

          float sparkle = smoothstep(.80, .99, grains.z) * grainDetail;
          vec3 snow = mix(vec3(.83,.88,.93), vec3(.67,.73,.79), compaction);
          snow *= .90 + powder * .08 + crust.z * .3;
          snowRoughness = mix(.84, .64, compaction) - sparkle * .17;

          // Fine grit fills the gaps between the larger instanced chips near the player.
          vec2 gritUV = snowCrustAxes * p * 27.0;
          vec2 cell = floor(gritUV);
          float size = hashSurface(cell + 17.0);
          vec2 chip = vec2(hashSurface(cell), hashSurface(cell + 31.0)) * .50 + .25;
          vec2 chipAxis = snowGradient(cell + 53.0);
          vec2 chipPoint = fract(gritUV) - chip;
          chipPoint = vec2(dot(chipPoint, chipAxis), dot(chipPoint, vec2(-chipAxis.y, chipAxis.x)) * 1.6);
          float footprint = length(chipPoint) + (grains.z - .5) * .09;
          float chipSize = mix(.05, .19, hashSurface(cell + 71.0));
          float pixel = length(fwidth(gritUV));
          float snowGrit = (1.0 - smoothstep(chipSize - pixel * .5, chipSize + .06 + pixel * .5, footprint))
            * smoothstep(.64, .98, size) * (1.0 - smoothstep(.25, .7, pixel)) * compaction;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(snow, trailGrain * .78, snowGrit * .72), snowCover);
        }
      `)
      .replace('#include <normal_fragment_maps>', `
        vec3 soilNormal = texture2D(normalMap, soilPoint.xz).xyz * 2.0 - 1.0;
        vec3 mossNormal = texture2D(mossNormalTex, mossPoint.xz).xyz * 2.0 - 1.0;
        vec3 trailNormal = texture2D(stoneNormalTex, trailUV).xyz * 2.0 - 1.0;
        trailNormal.xy *= .61;
        vec3 surfaceNormal = mix(mix(soilNormal, trailNormal, packed), mossNormal, cover);
        surfaceNormal = mix(surfaceNormal, vec3(0.0, 0.0, 1.0), stone);
        surfaceNormal = mix(surfaceNormal, gravelNormal, gravelCover);
        float detailFade = 1.0 - smoothstep(14.0, 42.0, length(vViewPosition));
        surfaceNormal.xy *= detailFade * (.91 + cover * .12) * max(0.0, n.y);
        surfaceNormal = mix(surfaceNormal, vec3(-snowSlope.x, snowSlope.y, 1.0), snowCover);
        normal = normalize(getTangentFrame(-vViewPosition, normal, soilPoint.xz) * surfaceNormal);
      `)
      .replace('#include <roughnessmap_fragment>', `
        float soilRoughness = texture2D(roughnessMap, soilPoint.xz).r;
        float mossRoughness = texture2D(roughnessMap, mossPoint.xz).g;
        float trailRoughness = texture2D(roughnessMap, trailUV).b;
        trailRoughness = .82 + .12 * trailRoughness;
        float dryRoughness = mix(mix(soilRoughness, trailRoughness, packed), mossRoughness, cover);
        dryRoughness = mix(dryRoughness, .91, stone);
        dryRoughness = mix(dryRoughness, gravelRoughness, gravelCover);
        float roughnessFactor = clamp(dryRoughness * (.97 - .16*damp) - .18*wetBank, .43, .97);
        roughnessFactor = mix(roughnessFactor, snowRoughness, snowCover);
      `)
      .replace('#include <aomap_fragment>', `
        // Dense canopy covers part of the sky that lights the floor. Litter and moss trap what is left.
        float skyVisibility = mix(1.0, .66, habitat.g);
        reflectedLight.indirectDiffuse *= skyVisibility;
        reflectedLight.indirectSpecular *= skyVisibility * mix(.55, 1.0, max(gravelCover, wetBank));
      `);
  };
  return {
    material,
    setAssets(assets: AssetSettings) {
      appearance.mossScale.value = 100 / assets.mossTextureScale;
      appearance.mossTint.value.set(assets.mossTint);
      appearance.soilTint.value.set(assets.soilTint);
    },
  };
}

function pebbleGeometry(seed: number, detail: number) {
  const rng = randomFrom(seed);
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const { position, normal, uv } = geometry.attributes;
  const planes = [
    new THREE.Vector3(.36 - rng() * .72, 1, .32 - rng() * .64).normalize().divideScalar(.65 + rng() * .21),
    new THREE.Vector3(-.2, 1, .6).normalize().divideScalar(.86 + rng() * .1),
    new THREE.Vector3(0, -1, 0).divideScalar(.66),
  ];
  for (let side = 0; side < 6; side++) {
    const angle = (side + rng() * .45) * Math.PI / 3;
    planes.push(new THREE.Vector3(Math.cos(angle), (rng() - .5) * .8, Math.sin(angle))
      .normalize().divideScalar(.66 + rng() * .35));
  }
  const texU = rng(), texV = rng();
  const point = new THREE.Vector3(), outward = new THREE.Vector3();
  const colors = new Float32Array(position.count * 3);
  // A smooth maximum of the plane distances rounds the edges without hiding the fracture faces.
  const sharpness = 8 + rng() * 6;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    outward.set(0, 0, 0);
    let distance = 0;
    for (const plane of planes) {
      const projection = Math.max(0, plane.dot(point));
      const weight = projection ** (sharpness - 1);
      distance += projection * weight;
      outward.addScaledVector(plane, weight);
    }
    point.multiplyScalar(distance ** (-1 / sharpness));
    outward.normalize();
    position.setXYZ(i, point.x, point.y, point.z);
    normal.setXYZ(i, outward.x, outward.y, outward.z);
    uv.setXY(i, texU + (point.x + point.y * .37) * .23, texV + (-point.z + point.y * .23) * .23);
    // The part buried in the tread receives less ambient light.
    const shade = .76 + .24 * THREE.MathUtils.smoothstep(point.y, -.18, .64);
    colors.fill(shade, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export function makeTerrain(material: THREE.Material, rock: SurfaceMaps, snow: MaterialSettings['snow']) {
  const group = new THREE.Group();
  const chunkSize = 24;
  const half = WORLD_SIZE / 2;
  const chunks = new Map<string, {
    ground: THREE.Mesh<THREE.PlaneGeometry>;
    gravel?: THREE.InstancedMesh[];
    fineGravel?: THREE.InstancedMesh[];
  }>();
  const indexOf = (value: number) => Math.floor((value + half) / chunkSize);
  const distance = 153;
  const gravelDistance = 56;
  const fineGravelDistance = 36;
  const pebbleShapes = [107, 419, 863].map(seed => pebbleGeometry(seed, 2));
  const gritShapes = [pebbleGeometry(1201, 0)];
  const pebbleMaterial = new THREE.MeshStandardMaterial({
    map: rock.color, normalMap: rock.normal, normalScale: new THREE.Vector2(.72, .72),
    roughnessMap: rock.roughness, roughness: 1, vertexColors: true,
  });
  pebbleMaterial.onBeforeCompile = shader => {
    shader.uniforms.snowAmount = snow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float snowAmount;')
      .replace('#include <map_fragment>', `
        vec3 grain = texture2D(map, vMapUv).rgb;
        float mineral = dot(grain, vec3(.2126, .7152, .0722));
        diffuseColor.rgb *= mix(vec3(mineral), grain, .42) * mix(1.34, 1.86, smoothstep(.10, .29, mineral));
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Use the stone's slope after instancing, independent of the viewing angle.
        float upward = dot(normalize(vNormal), viewMatrix[1].xyz);
        float powder = smoothstep(.10, .29, mineral);
        float snowCap = snowAmount * smoothstep(-.32, .62, upward + .18 * (powder - .5));
        vec3 snowColor = vec3(.67, .73, .79) * mix(.91, .98, powder);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowCap);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(.56, .98, roughnessFactor), .84, snowCap);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, snowCap * .82));
      `);
  };
  const pebbleColors = ['#e1e2df', '#f7eed8', '#cedadd', '#bfc3c0', '#f5f3ed'].map(color => new THREE.Color(color));
  const gritColors = ['#d3d4d1', '#e4dbcd', '#eee9e5', '#c6cbd0', '#f2efe7'].map(color => new THREE.Color(color));
  const pose = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const groundNormal = new THREE.Vector3();
  const tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  const stoneRotation = new THREE.Quaternion();

  function makeGravel(x: number, z: number, ground: THREE.Mesh<THREE.PlaneGeometry>, fine = false) {
    // A conservative bound avoids sampling chunks well away from every trail.
    if (pathDistance(ground.position.x, ground.position.z) > 30) return [];
    const rng = randomFrom(82037 + indexOf(x) * 31469 + indexOf(z) * 27487 + (fine ? 2549 : 0));
    const pebbles: { x: number; z: number; size: number }[] = [];
    const cells = fine ? 132 : 60;
    const trailLimit = fine ? 1.17 : 1.63;
    const spacing = chunkSize / cells;
    for (let row = 0; row < cells; row++) {
      for (let col = 0; col < cells; col++) {
        const px = (col + rng()) * spacing, pz = (row + rng()) * spacing;
        const trail = pathDistance(x + px, z + pz);
        if (trail > trailLimit) continue;
        const patch = noise((x + px) * .76, (z + pz) * .76 + 9);
        const shoulder = THREE.MathUtils.smoothstep(trail, .25, .92)
          * (1 - THREE.MathUtils.smoothstep(trail, 1.18, 1.63));
        const density = fine
          ? (.58 + patch * .29) * (1 - THREE.MathUtils.smoothstep(trail, .48, trailLimit))
          : .17 + patch * .17 + shoulder * .42;
        if (rng() > density || waterRatio(x + px, z + pz) < 1.02) continue;
        const size = fine ? .008 + rng() ** 2.5 * .034 : .013 + rng() ** 2.8 * .058;
        pebbles.push({ x: px, z: pz, size });
      }
    }
    const shapes = fine ? gritShapes : pebbleShapes;
    const batches = shapes.slice(0, pebbles.length).map((shape, variant) => {
      const mesh = new THREE.InstancedMesh(shape, pebbleMaterial, Math.ceil((pebbles.length - variant) / shapes.length));
      mesh.receiveShadow = true;
      return mesh;
    });
    const colors = fine ? gritColors : pebbleColors;
    const { position } = ground.geometry.attributes;
    const resolution = ground.geometry.parameters.widthSegments;
    const step = chunkSize / resolution;
    const stride = resolution + 1;
    for (const [i, detail] of pebbles.entries()) {
      const gx = detail.x / step, gz = detail.z / step;
      const col = Math.floor(gx), row = Math.floor(gz);
      const u = gx - col, v = gz - row;
      const nw = row * stride + col, sw = nw + stride;
      const ne = nw + 1, se = sw + 1;
      // Seat each stone in the rendered triangle and follow its slope at stitched edges.
      const nwY = position.getY(nw), neY = position.getY(ne);
      const swY = position.getY(sw), seY = position.getY(se);
      const upper = u + v <= 1;
      const dx = upper ? neY - nwY : seY - swY;
      const dz = upper ? swY - nwY : seY - neY;
      const height = upper ? nwY + u * dx + v * dz : seY - (1 - u) * dx - (1 - v) * dz;
      groundNormal.set(-dx, step, -dz).normalize();
      pose.position.set(x + detail.x, height - detail.size * .045, z + detail.z);
      tilt.set((rng() - .5) * .36, rng() * Math.PI * 2, (rng() - .5) * .36);
      pose.quaternion.setFromUnitVectors(up, groundNormal).multiply(stoneRotation.setFromEuler(tilt));
      pose.scale.set(detail.size, detail.size * (.26 + rng() * .26), detail.size * (.51 + rng() * .43));
      pose.updateMatrix();
      const mesh = batches[i % shapes.length];
      const instance = Math.floor(i / shapes.length);
      mesh.setMatrixAt(instance, pose.matrix);
      mesh.setColorAt(instance, colors[Math.floor(rng() * colors.length)]);
    }
    return batches;
  }

  function createChunk(x: number, z: number) {
    const centerX = x + chunkSize / 2, centerZ = z + chunkSize / 2;
    const nearRiver = x < riverBounds.right && x + chunkSize > riverBounds.left
      && z < riverBounds.south && z + chunkSize > riverBounds.north;
    const fine = Math.hypot(centerX, centerZ + 10) < 66 || nearRiver;
    const resolution = fine ? 48 : 24;
    const geometry = new THREE.PlaneGeometry(chunkSize, chunkSize, resolution, resolution);
    geometry.rotateX(-Math.PI / 2);
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const px = centerX + position.getX(i);
      const pz = centerZ + position.getZ(i);
      let y = heightAt(px, pz);
      if (fine) {
        const row = Math.floor(i / (resolution + 1)), col = i % (resolution + 1);
        // Match the one-meter edge samples even when the neighboring tile is coarser.
        if ((row === 0 || row === resolution) && col % 2) y = (heightAt(px - .5, pz) + heightAt(px + .5, pz)) * .5;
        if ((col === 0 || col === resolution) && row % 2) y = (heightAt(px, pz - .5) + heightAt(px, pz + .5)) * .5;
      }
      position.setY(i, y);
      const dx = (heightAt(px + .16, pz) - heightAt(px - .16, pz)) / .32;
      const dz = (heightAt(px, pz + .16) - heightAt(px, pz - .16)) / .32;
      const length = Math.hypot(dx, 1, dz);
      normal.setXYZ(i, -dx / length, 1 / length, -dz / length);
    }
    const ground = new THREE.Mesh(geometry, material);
    ground.position.set(centerX, 0, centerZ);
    ground.receiveShadow = true;
    return ground;
  }

  function update(px: number, pz: number) {
    for (const [key, { ground, gravel, fineGravel }] of chunks) {
      const range = Math.hypot(ground.position.x - px, ground.position.z - pz);
      if (range <= distance + chunkSize * 1.8) {
        for (const batch of gravel ?? []) batch.visible = range <= gravelDistance;
        for (const batch of fineGravel ?? []) batch.visible = range <= fineGravelDistance;
        continue;
      }
      group.remove(ground);
      ground.geometry.dispose();
      for (const batch of [...(gravel ?? []), ...(fineGravel ?? [])]) {
        group.remove(batch);
        batch.dispose();
      }
      chunks.delete(key);
    }
    const maxIndex = WORLD_SIZE / chunkSize - 1;
    for (let iz = Math.max(0,indexOf(pz-distance)); iz <= Math.min(maxIndex,indexOf(pz+distance)); iz++) {
      for (let ix = Math.max(0,indexOf(px-distance)); ix <= Math.min(maxIndex,indexOf(px+distance)); ix++) {
        const x = ix*chunkSize-half, z = iz*chunkSize-half, key = `${ix},${iz}`;
        const range = Math.hypot(x + chunkSize*.5 - px, z + chunkSize*.5 - pz);
        if (range > distance) continue;
        let chunk = chunks.get(key);
        if (!chunk) {
          chunk = { ground: createChunk(x,z) };
          chunks.set(key, chunk);
          group.add(chunk.ground);
        }
        if (range <= gravelDistance && chunk.gravel === undefined) {
          chunk.gravel = makeGravel(x, z, chunk.ground);
          for (const batch of chunk.gravel) group.add(batch);
        }
        if (range <= fineGravelDistance && chunk.fineGravel === undefined) {
          chunk.fineGravel = makeGravel(x, z, chunk.ground, true);
          for (const batch of chunk.fineGravel) group.add(batch);
        }
      }
    }
  }
  return { group, update };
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
