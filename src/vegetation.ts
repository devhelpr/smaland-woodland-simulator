import * as THREE from 'three';
import { branchGeometryKeys, defaultAssets, placementScaleLimits, type AssetSettings } from './assets';
import { makeInstanceScale, previewInstance, refreshInstanceBounds } from './asset-scales';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CORE_SIZE, heightAt, lake, lakeRatio, moisture, noise, opening, pathDistance, randomFrom, surfaceNoiseGLSL, WORLD_SIZE, type MaterialSettings, type SurfaceMaps } from './terrain';
import { erratics, sunsetOverlook, towers } from './landmarks';
import { makeCrownFoliage, solidPlantGeometry, type PlantKind } from './foliage-geometry';
import { makeHabitat } from './habitat';
import { applyVegetationLod, makeLodVisibility, type Lod } from './vegetation-lod';
import { birchNames, isBirch, type BirchKind, type TreeKind } from './tree-types';

type AssetKind = TreeKind | PlantKind;
type Specimen = { x: number; z: number; y: number; size: number; width: number; rotation: number; tone: number; rank: number };
type RockClearance = { x: number; y: number; z: number; radius: number };
type Obstacle = { x: number; z: number; radius: number; rank: number; kind: number | 'stone' | 'boulder' };
const cell = 18;
const treeRadii = {
  spruce: .016, pine: .018, birch: .013, birchDowny: .017, birchLaciniata: .011, birchErmanii: .015,
} satisfies Record<TreeKind, number>;
const birchProfiles = {
  birch: {
    start: .33, span: .60, width: .94, taper: .79, rise: .084, droop: .62,
    layers: 9, leaves: 14, leafSize: .83, leafRoundness: .78, teeth: .13, hue: 85, light: 29,
    bark: [.98, 1, .98], barkRepeat: 4.3, barkBase: .50,
  },
  birchDowny: {
    start: .32, span: .56, width: 1.20, taper: .72, rise: .072, droop: .39,
    layers: 9, leaves: 15, leafSize: .91, leafRoundness: 1.04, teeth: .085, hue: 77, light: 27,
    bark: [.79, .77, .68], barkRepeat: 4.6, barkBase: .42,
  },
  birchLaciniata: {
    start: .24, span: .69, width: .73, taper: .92, rise: .084, droop: 1.10,
    layers: 11, leaves: 16, leafSize: .76, leafRoundness: .73, teeth: .34, hue: 88, light: 27,
    bark: [1.04, 1.04, 1.01], barkRepeat: 4.2, barkBase: .55,
  },
  birchErmanii: {
    start: .30, span: .64, width: 1.03, taper: 1.10, rise: .10, droop: .23,
    layers: 10, leaves: 16, leafSize: 1.03, leafRoundness: 1.11, teeth: .10, hue: 91, light: 24,
    bark: [1.20, 1.08, .88], barkRepeat: 3.5, barkBase: .63,
  },
} satisfies Record<BirchKind, {
  start: number; span: number; width: number; taper: number; rise: number; droop: number;
  layers: number; leaves: number; leafSize: number; leafRoundness: number; teeth: number; hue: number; light: number;
  bark: [number, number, number]; barkRepeat: number; barkBase: number;
}>;
const birchForkHeight = .29;
const birchForkEnd = .91;
const birchForkSpread = .15;
const birchMainSpread = .095;

function birchForkOffset(t: number, end: number, spread: number) {
  const along = THREE.MathUtils.clamp((t - birchForkHeight) / (end - birchForkHeight), 0, 1);
  return spread * along ** 1.28;
}
const trunkLean = .076;
const TAU = Math.PI * 2;
const color = new THREE.Color();
const dummy = new THREE.Object3D();

function drawFoliage(canvas: HTMLCanvasElement, kind: AssetKind, length = 1, width = 1, density = 1) {
  const ctx = canvas.getContext('2d')!;
  const profile = isBirch(kind) ? birchProfiles[kind] : undefined;
  const rng = randomFrom(471);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = 'round';

  const stroke = (x: number, y: number, toX: number, toY: number, width: number, tint: string) => {
    ctx.strokeStyle = tint;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(toX, toY);
    ctx.stroke();
  };
  const leaf = (x: number, y: number, radius: number, width: number, angle: number, tint: string) => {
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, width, angle, 0, TAU);
    ctx.fill();
  };
  const birchLeaf = (x: number, y: number, length: number, width: number, angle: number, tint: string, teeth: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(length, width);
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.moveTo(-.88, 0);
    for (const side of [1, -1]) {
      for (let i = 1; i < 13; i++) {
        const fraction = (side === 1 ? i : 13 - i) / 13;
        const edge = Math.sin(Math.PI * fraction) ** .85 * (1.25 - .48 * fraction);
        ctx.lineTo(-.88 + fraction * 1.94, side * edge * (i % 2 ? 1 - teeth : 1.04));
      }
      ctx.lineTo(side === 1 ? 1.06 : -.88, 0);
    }
    ctx.fill();
    ctx.restore();
    stroke(x - Math.cos(angle) * length * .72, y - Math.sin(angle) * length * .72,
      x + Math.cos(angle) * length * .74, y + Math.sin(angle) * length * .74, .82, '#b3bb7b65');
  };
  const green = (min: number, hue = 67) => {
    const light = min + rng() * 27;
    return `hsl(${hue + rng() * 32} ${25 + rng() * 25}% ${light}%)`;
  };

  if (kind === 'moss') {
    for (let j = 0; j < 180; j++) {
      const x = 25 + rng() * 462, mound = Math.sin((x - 25) * Math.PI / 462);
      const y = 251 - mound * rng() * 171;
      const spread = 2.8 + rng() * 6.5;
      for (let k = 0; k < 5; k++) {
        leaf(x + (rng() - .5) * 17, y + (rng() - .5) * 21, spread, 1.25 + rng() * 2.4, rng() * TAU, green(29));
      }
    }
  } else if (kind === 'grass') {
    for (let j = 0; j < 35; j++) {
      const x = 25 + rng() * 460;
      const rise = 23 + rng() * 215;
      const dx = (rng() - .5) * 100;
      const w = 1 + rng() * 8;
      ctx.fillStyle = green(25);
      ctx.beginPath();
      ctx.moveTo(x - w / 2, 255);
      ctx.quadraticCurveTo(x, 255 - rise * .6, x + dx, 255 - rise);
      ctx.quadraticCurveTo(x + w, 255 - rise * .4, x + w / 2, 255);
      ctx.fill();
    }
  } else {
    const fern = kind === 'fern';
    const broadleaf = Boolean(profile) || kind === 'bilberry';
    const count = fern ? 24 : broadleaf ? 21 : 29;
    const spruce = kind === 'spruce';
    const foliageCount = Math.round((profile?.leaves ?? (fern ? 12 : broadleaf ? 7 : spruce ? 34 : 23)) * density);
    stroke(2, 130, 503, 115, fern ? 4 : 5, fern ? '#7e9040' : '#5a4c30');
    for (let j = 0; j < count; j++) {
      for (let side = -1; side <= 1; side += 2) {
        const t = (j + .7 * rng()) / count;
        const x = 24 + t * 461;
        const y = 128 - t * 13;
        const span = (15 + 82 * Math.pow(Math.sin(Math.PI * t), .64)) * (1.02 - .26 * t) * (.72 + rng() * .34);
        const dx = (fern ? 13 : 23) + rng() * (fern ? 11 : 47);
        stroke(x, y, x + dx, y + side * span, fern ? 2.2 : 2.7, fern ? '#65783a' : '#605435');
        for (let k = 0; k < foliageCount; k++) {
          const f = .13 + rng() * .88;
          const px = x + f * dx;
          const py = y + f * side * span;
          if (fern) {
            const radius = (11 - 6 * f) * (.6 + .5 * rng());
            leaf(px + radius * .55, py, radius, 2.4 + rng() * 1.8, side * -.19, green(33));
            leaf(px - radius * .55, py, radius, 2.1 + rng() * 1.5, side * .36, green(30));
          } else if (broadleaf) {
            const radius = 6 + rng() * 13;
            const cx = px + (rng() - .44) * 32, cy = py + (rng() - .5) * 24;
            stroke(px, py, cx, cy, 1.4, '#646035');
            const leafWidth = radius * (.48 + rng() * .25) * width;
            const angle = rng() * TAU;
            if (profile) birchLeaf(cx, cy, radius * length * profile.leafSize,
              leafWidth * profile.leafSize * profile.leafRoundness, angle, green(profile.light, profile.hue), profile.teeth);
            else leaf(cx, cy, radius * length, leafWidth, angle, green(29));
            if (kind === 'bilberry' && rng() < .17) {
              leaf(cx + 6, cy + 5, 4.4, 4.2, 0, '#343e57');
              leaf(cx + 4.7, cy + 3.5, 1.9, 1.3, 0, '#8090ad');
            }
          } else {
            const needle = (4 + rng() * 11) * (spruce ? 1.20 : 1.7) * length;
            const endX = px + needle * (.28 + rng());
            const endY = py + (rng() - .5) * needle * 2.1;
            const thickness = (spruce ? 1.85 : 1.5) + rng() * 2.3;
            stroke(px, py, endX, endY, thickness * width, green(spruce ? 20 : 28, spruce ? 102 : 67));
          }
        }
      }
    }
  }
}

function foliageTexture(kind: AssetKind) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  drawFoliage(canvas, kind);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function useMapOnSprays(fragmentShader: string) {
  // Negative UVs belong to the modeled needles and leaves, which use their vertex colors.
  return fragmentShader.replace('#include <map_fragment>', `if (vMapUv.x >= 0.0) {
    #include <map_fragment>
  }`);
}

function applyWind(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: MaterialSettings,
  sway: { value: number }, movement: number, tree: boolean) {
  shader.uniforms.forestTime = uniforms.time;
  shader.uniforms.forestWind = uniforms.wind;
  shader.uniforms.foliageSway = sway;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      uniform float forestTime, forestWind, foliageSway;
    `)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 windRoot = instanceMatrix[3].xyz;
      float gust = sin(forestTime * 1.45 + dot(windRoot.xz, vec2(.18, .11)));
      float eddy = sin(forestTime * 2.63 + windRoot.x * .32 - windRoot.z * .21);
      float height = max(position.y, 0.0);
      float bend = min(height * height, 1.4);
      ${tree ? 'bend *= .38 + min(length(position.xz) * 3.2, .64);' : ''}
      vec2 windOffset = vec2(.40 + .64 * gust + .22 * eddy, .29 * gust - .19 * eddy);
      vec2 localWind = vec2(dot(normalize(instanceMatrix[0].xz), windOffset),
        dot(normalize(instanceMatrix[2].xz), windOffset));
      transformed.xz += localWind * bend * forestWind * foliageSway * ${movement.toFixed(4)};
    `);
}

function foliage(kind: AssetKind, uniforms: MaterialSettings, movement: number, sway = { value: 1 }, solid = false, sprayMap: THREE.Texture | null = null, lod?: Lod) {
  const seasonalColors: Partial<Record<AssetKind, string>> = {
    birch: 'mix(vec3(1.68, 1.09, .095), vec3(1.47, .67, .078), autumnVariation)',
    birchDowny: 'mix(vec3(1.56, 1.22, .10), vec3(1.35, .88, .085), autumnVariation)',
    birchLaciniata: 'mix(vec3(1.74, 1.16, .082), vec3(1.52, .83, .064), autumnVariation)',
    birchErmanii: 'mix(vec3(1.59, .95, .11), vec3(1.52, .63, .075), autumnVariation)',
    fern: 'mix(vec3(1.12, .65, .24), vec3(.94, .39, .12), autumnVariation)',
    bilberry: 'mix(vec3(1.24, .36, .203), vec3(.92, .24, .17), autumnVariation)',
  };
  const autumnColor = seasonalColors[kind];
  const tree = kind === 'spruce' || kind === 'pine' || isBirch(kind);
  const crownBase = isBirch(kind) ? birchProfiles[kind].start : kind === 'spruce' ? .24 : .61;
  const material = new THREE.MeshStandardMaterial({
    map: solid ? sprayMap : foliageTexture(kind), vertexColors: solid, side: THREE.DoubleSide,
    alphaTest: !solid || sprayMap ? .43 : 0, alphaToCoverage: !solid || Boolean(sprayMap), roughness: .87,
  });
  material.onBeforeCompile = (shader) => {
    applyWind(shader, uniforms, sway, movement, tree);
    shader.uniforms.autumnAmount = uniforms.autumn;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying float vSeasonVariation, vFoliageExposure;
        varying vec3 vCanopyNormal;
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        vSeasonVariation = fract(sin(dot(root.xz, vec2(12.9898,78.233))) * 43758.5453);
        ${tree ? `
          vec3 crownRadius = vec3(position.x, (position.y - ${((1 + crownBase) / 2).toFixed(3)}) * .48, position.z);
          vCanopyNormal = mat3(modelViewMatrix) * mat3(instanceMatrix) * crownRadius;
          vFoliageExposure = mix(.65, 1.0, smoothstep(.024, .15, length(crownRadius)));
        ` : `
          vCanopyNormal = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
          vFoliageExposure = mix(${kind === 'moss' ? '.78' : '.64'}, 1.0,
            smoothstep(.015, ${kind === 'moss' ? '.11' : '.32'}, position.y));
        `}
        ${solid && !sprayMap ? `
          float form = vSeasonVariation;
          transformed.y *= mix(.87, 1.15, form);
          transformed.xz += min(position.y*position.y, 1.0) * vec2(cos(form*6.283), sin(form*6.283)) * .23;
        ` : ''}
      `);
    if (sprayMap) shader.fragmentShader = useMapOnSprays(shader.fragmentShader);
    if (autumnColor) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float autumnAmount; varying float vSeasonVariation;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float autumnVariation = vSeasonVariation;
          float leafLightness = dot(diffuseColor.rgb, vec3(.23,.66,.11));
          float seasonBlend = autumnAmount * mix(.51, 1.0, smoothstep(.09,.8,autumnVariation));
          diffuseColor.rgb = mix(diffuseColor.rgb, leafLightness * ${autumnColor} * 1.45, seasonBlend);
        `);
    }
    // Add transmission after the light has been shadowed, so shaded leaves stay shaded.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFoliageExposure; varying vec3 vCanopyNormal;')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        /getDirectionalLightInfo\( directionalLight, directLight \);([\s\S]*?)RE_Direct\( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight \);/,
        `getDirectionalLightInfo( directionalLight, directLight );$1
          reflectedLight.directDiffuse += material.diffuseColor * directLight.color
            * pow(.5 * (1.0 - dot(normal, directLight.direction)), 2.0) * .13;
          RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`,
      ))
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 canopyNormal = normalize(vCanopyNormal + vec3(0.0, .00001, 0.0));
        normal = normalize(mix(normal, canopyNormal, ${tree ? (solid ? '.32' : '.56') : (solid ? '.22' : '.40')}));
      `)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vFoliageExposure;
      `);
    if (lod) applyVegetationLod(shader, lod);
  };
  material.customProgramCacheKey = () => `forest-foliage-${kind}${solid ? '-solid' : ''}${lod ? '-lod' : ''}`;
  return material;
}

function tube(from: THREE.Vector3, to: THREE.Vector3, bottom: number, top: number, sides: number) {
  const direction = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(top, bottom, direction.length(), sides, 1, true);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return geometry;
}

function card(start: THREE.Vector3, end: THREE.Vector3, transverse: THREE.Vector3) {
  const axis = end.clone().sub(start);
  const bow = axis.clone().cross(transverse).normalize().multiplyScalar(axis.length() * .11);
  const mid = start.clone().lerp(end, .54).add(bow);
  const coords = [start.clone().addScaledVector(transverse, -.08), mid.clone().sub(transverse), end.clone().addScaledVector(transverse, -.06),
    start.clone().addScaledVector(transverse, .08), mid.clone().add(transverse), end.clone().addScaledVector(transverse, .06)];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords.flatMap(p => [p.x, p.y, p.z]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, .1, .54, 0, 1, .1, 0, .9, .54, 1, 1, .9], 2));
  geometry.setIndex([0, 1, 3, 3, 1, 4, 1, 2, 4, 4, 2, 5]);
  geometry.computeVertexNormals();
  return geometry;
}

function join(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return merged;
}

const foliageKeys = {
  spruce: ['spruceNeedleLength', 'spruceNeedleWidth', 'spruceNeedleDensity'],
  pine: ['pineNeedleLength', 'pineNeedleWidth', 'pineNeedleDensity'],
  birch: ['birchLeafLength', 'birchLeafWidth', 'birchLeafDensity'],
} as const;

function treeGeometry(kind: TreeKind, variant: number, distant: boolean, assets: AssetSettings) {
  const rng = randomFrom(4401 + variant * 37);
  const spruce = kind === 'spruce';
  const profile = isBirch(kind) ? birchProfiles[kind] : undefined;
  const forked = kind === 'birchDowny';
  const radius = treeRadii[kind];
  const lean = (rng() - .5) * trunkLean;
  const forkAngle = variant * 2.38 + .35;
  const forkDirection = new THREE.Vector3(Math.cos(forkAngle), 0, Math.sin(forkAngle));
  const bend = (t: number, secondary = false) => {
    const center = new THREE.Vector3(t * t * lean, t, t * t * lean * .4);
    if (forked) center.addScaledVector(forkDirection, secondary
      ? birchForkOffset(t, birchForkEnd, birchForkSpread) : -birchForkOffset(t, 1, birchMainSpread));
    return center;
  };
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const [leafLength, leafWidth, leafDensity] = foliageKeys[isBirch(kind) ? 'birch' : kind];
  const volume = distant ? null : makeCrownFoliage(kind, variant, assets[leafLength] / 100,
    assets[leafWidth] / 100, assets[leafDensity] / 100, profile);
  function sprig(start: THREE.Vector3, end: THREE.Vector3, transverse: THREE.Vector3) {
    if (volume) volume.sprig(start, end, transverse);
    else leaves.push(card(start, end, transverse));
  }
  function addWood(geometry: THREE.BufferGeometry, shade = 1, stem = false) {
    if (profile) {
      const positions = geometry.attributes.position;
      const colors = new Float32Array(positions.count * 3);
      for (let j = 0; j < positions.count; j++) {
        const base = stem ? THREE.MathUtils.lerp(profile.barkBase, 1,
          THREE.MathUtils.smoothstep(positions.getY(j), .012, .18)) : 1;
        for (let component = 0; component < 3; component++) {
          colors[j * 3 + component] = shade * base * profile.bark[component];
        }
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    wood.push(geometry);
  }

  function stemSegment(t: number, next: number, startRadius: number, endRadius: number, secondary = false) {
    const segment = tube(bend(t, secondary), bend(next, secondary), startRadius, endRadius, distant ? 5 : 7);
    if (profile) {
      const uv = segment.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setY(j, THREE.MathUtils.lerp(t, next, uv.getY(j)) * profile.barkRepeat);
    }
    addWood(segment, 1, true);
  }

  const segments = distant ? 3 : 8;
  for (let i = 0; i < segments; i++) {
    const t = i / segments, next = (i + 1) / segments;
    stemSegment(t, next, radius * (1 - .94 * t), radius * (1 - .94 * next));
  }
  if (forked) {
    const count = distant ? 3 : 6;
    for (let i = 0; i < count; i++) {
      const t = i / count, next = (i + 1) / count;
      stemSegment(THREE.MathUtils.lerp(birchForkHeight, birchForkEnd, t),
        THREE.MathUtils.lerp(birchForkHeight, birchForkEnd, next),
        radius * .68 * (1 - .93*t), radius * .68 * (1 - .93*next), true);
    }
  }
  for (let i = 0; i < 5; i++) {
    const angle = rng() * TAU, length = radius * (2.6 + rng() * 4.2);
    if (!distant) addWood(tube(bend(.012), new THREE.Vector3(Math.cos(angle) * length, -.013, Math.sin(angle) * length), radius * .53, radius * .07, 4), .47);
  }
  const tiers = Math.max(1, Math.round((profile?.layers ?? (spruce ? 11 : 6)) * assets.branchTiers / 100));
  const branches = Math.max(1, Math.round((spruce ? 5 : 4) * assets.branchesPerTier / 100));
  const simpleTiers = Math.max(1, Math.round(tiers * .67));
  const simpleBranches = Math.max(1, Math.round(branches * (spruce ? .60 : .75)));
  const thickness = assets.branchThickness / 100;
  const radians = THREE.MathUtils.degToRad;
  const taper = assets.branchTaper / 100;
  const bendAmount = assets.branchCurve / 100;
  const gap = assets.branchGap === 0 ? TAU / branches : radians(assets.branchGap);
  const rotation = radians(assets.branchRotation);
  const betweenWhorls = radians(assets.branchWhorlAngle);
  const yawJitter = radians(assets.branchYawJitter);
  const baseHeight = profile ? profile.start + (variant % 4) * .010 : spruce ? .24 : .61;
  const heightRange = profile?.span ?? (spruce ? .74 : .35);
  const crownWidth = profile?.width ?? (spruce ? .77 : .83);
  for (let i = 0; i < tiers; i++) {
    const fraction = i / tiers;
    const base = baseHeight + assets.branchStart / 100 + fraction * heightRange * assets.branchStack / 100;
    const trunkDead = spruce && i < 2;
    for (let j = 0; j < branches; j++) {
      const onFork = forked && (i + j) % 2 === 1;
      const stagger = profile ? (j / Math.max(1, branches - 1) - .5) * .086 : 0;
      const offset = ((rng() - .5) * .071 + stagger) * assets.branchAttachJitter / 100;
      const tier = THREE.MathUtils.clamp(base + offset - (onFork ? .075 : 0), .035, onFork ? birchForkEnd - .025 : .98);
      const around = rotation + j * gap + i * betweenWhorls + (rng() * 2 - 1) * yawJitter;
      const a = onFork ? forkAngle + Math.atan2(Math.sin(around), Math.abs(Math.cos(around)) + .19) : around;
      const birchEnvelope = profile ? Math.sin(Math.PI * (.25 + fraction * .72)) ** .54 * (1 - fraction * profile.taper * .40) : 0;
      const originalReach = profile ? (.039 + .145 * birchEnvelope) * (.71 + rng() * .58)
        : spruce ? (.144 * Math.pow(1 - fraction, .85) + .009) * (.68 + rng() * .66)
        : (.043 + .114 * Math.pow(Math.sin(Math.PI * (fraction * .79 + .15)), .8)) * (.65 + rng() * .63);
      if (trunkDead && rng() < .44) continue;
      const riseVariation = rng();
      const naturalRise = spruce ? -.034 + riseVariation * .041
        : profile ? profile.rise + riseVariation * .072 : .031 + riseVariation * .065;
      const bare = trunkDead && rng() < .48;
      // Subsample the same branch layout at distance, including its deterministic variation.
      if (distant && (Math.floor(i * simpleTiers / tiers) === Math.floor((i - 1) * simpleTiers / tiers)
        || Math.floor(j * simpleBranches / branches) === Math.floor((j - 1) * simpleBranches / branches))) continue;
      const reach = originalReach * crownWidth * (bare ? .38 : 1) * (assets.branchLength / 100);
      const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const sideways = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const inset = radius * (1 - .94 * tier) * (1 - assets.branchEmbed / 100);
      const root = bend(tier, onFork).addScaledVector(radial, inset);
      const pitch = Math.atan2(naturalRise, originalReach) * assets.branchPitchNatural / 100 + radians(assets.branchAngle);
      const rise = reach * Math.tan(THREE.MathUtils.clamp(pitch, -1.37, 1.37));
      const point = (t: number) => {
        const p = root.clone().addScaledVector(radial, reach * t);
        // The quadratic term bends the tip without changing the tangent at the trunk.
        p.y += rise * t + bendAmount * reach * t * t;
        return p;
      };
      const tip = point(1);
      const size = radius * (1 - tier) * thickness * .49;
      const pieces = distant || bendAmount === 0 ? 1 : 3;
      for (let k = 0; k < pieces; k++) {
        const t = k / pieces, end = (k + 1) / pieces;
        addWood(tube(point(t), point(end), size * THREE.MathUtils.lerp(1, taper, t), size * THREE.MathUtils.lerp(1, taper, end), 4), .61);
      }
      if (bare) continue;
      const spread = reach * (spruce ? .39 : .49) * (distant ? 1.30 : 1.0);
      if (profile) {
        sprig(point(.37), tip.clone().addScaledVector(radial, reach * .085),
          sideways.clone().multiplyScalar(spread * .86).add(new THREE.Vector3(0, spread * .39, 0)));
        const sprays = distant ? 2 : 3;
        for (let twig = 0; twig < sprays; twig++) {
          const side = (twig + j) % 2 === 0 ? 1 : -1;
          const offset = Math.sin(i * 2.15 + j * 3.37 + twig * 1.87 + variant);
          const start = point(.47 + twig * .14 + offset * .05);
          const end = start.clone().addScaledVector(radial, reach * (.24 + .06 * offset))
            .addScaledVector(sideways, spread * side * (.49 + .15 * offset));
          end.y -= reach * profile.droop * (.38 + twig * .17 + .13 * offset);
          const fan = sideways.clone().multiplyScalar(spread * (.74 - twig * .12) * side)
            .add(new THREE.Vector3(0, spread * (.34 + .30 * offset), 0));
          sprig(start, end, fan);
        }
      } else {
        const outerSprig = tip.clone().addScaledVector(radial, reach * .13);
        const hangingSprig = tip.clone().addScaledVector(radial, -reach * .04);
        if (spruce) {
          outerSprig.y -= reach * .18;
          hangingSprig.y -= reach * .35;
        }
        sprig(point(.18), outerSprig, sideways.clone().multiplyScalar(spread).add(new THREE.Vector3(0, spread * .53, 0)));
        sprig(point(.36), hangingSprig, sideways.clone().multiplyScalar(-spread * .64).add(new THREE.Vector3(0, spread * .75, 0)));
      }
      if (spruce) {
        const pendant = point(.67);
        const tip = pendant.clone().addScaledVector(radial, reach * .16);
        tip.y -= reach * .53;
        sprig(pendant, tip, sideways.clone().multiplyScalar(spread * .72));
      }
      if (distant) continue;

      for (let k = 0; k < assets.branchForks; k++) {
        const t = THREE.MathUtils.lerp(assets.branchForkStart / 100, .89, k / Math.max(1, assets.branchForks - 1));
        const forkRoot = point(t);
        const side = (k + j) % 2 === 0 ? 1 : -1;
        const turn = a + side * radians(assets.branchForkAngle);
        const forkReach = reach * (assets.branchForkLength / 100) * (.86 - k * .10);
        const forkDirection = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
        const forkTip = forkRoot.clone().addScaledVector(forkDirection, forkReach);
        forkTip.y += forkReach * Math.tan(radians(assets.branchForkRise));
        const forkSize = size * THREE.MathUtils.lerp(1, taper, t) * .53;
        addWood(tube(forkRoot, forkTip, forkSize, forkSize * taper, 4), .35);
        const forkWidth = spread * .58;
        const twig = forkTip.clone().addScaledVector(forkDirection, forkReach * .12);
        if (spruce || profile) twig.y -= forkReach * (profile?.droop ?? .30);
        sprig(forkRoot, twig,
          new THREE.Vector3(-Math.sin(turn) * forkWidth, forkWidth * .72, Math.cos(turn) * forkWidth));
      }
    }
  }
  if (spruce) sprig(bend(.87), bend(1.016), new THREE.Vector3(.020, 0, .014));
  if (profile) {
    const tip = bend(1.012);
    sprig(bend(.91), tip, new THREE.Vector3(.028, .009, .018));
    sprig(bend(.94), tip, new THREE.Vector3(-.015, .012, .023));
    if (forked) sprig(bend(.82, true), bend(birchForkEnd, true), new THREE.Vector3(.031, .008, -.019));
  }
  return { wood: join(wood), leaves: volume?.finish() ?? join(leaves) };
}

export function birchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const rng = randomFrom(219);
  ctx.fillStyle = '#c1bcb0';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 430; i++) {
    const x = rng() * 256, y = rng() * 512;
    ctx.fillStyle = i < 190 ? '#82776545' : i < 400 ? '#3c3732aa' : '#262420';
    ctx.fillRect(x, y, rng() * (i > 400 ? 72 : 26), .7 + rng() * (i > 400 ? 10 : 2.8));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function boulderGeometry(seed = 0, large = false) {
  // The large erratics need a denser silhouette. The smaller rocks share one lighter mesh.
  const geometry = new THREE.IcosahedronGeometry(1, large ? 9 : 4);
  const positions = geometry.attributes.position;
  const vertices: string[] = [];
  const rounded = (value: number) => Math.sign(value) * Math.pow(Math.abs(value), .91);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    vertices.push([x, y, z].map(value => Math.round(value * 10000)).join(','));
    const broad = noise(x * 1.19 + z * .54 + seed, y * 1.11 + z * .73);
    const weathering = noise(x * 3.1 + y * 1.27 + seed, z * 2.8 - seed * .7);
    const warp = .95 + broad * .12 + weathering * .025;
    const shoulder = 1 + y * .12 + z * .065;
    positions.setXYZ(i,
      rounded(x) * warp * (shoulder + .045 * Math.sin(seed)) + y * .10,
      rounded(y) * warp * (.94 + .05 * Math.cos(seed)) - (large ? .23 : .27),
      rounded(z) * warp * (1 - y * .09) * (.94 + .05 * Math.cos(seed)));
  }

  // Positions are duplicated along triangle and UV boundaries. Smooth across both.
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const sums = new Map<string, THREE.Vector3>();
  const face = new THREE.Vector3();
  for (const [i, key] of vertices.entries()) {
    const normal = sums.get(key) ?? new THREE.Vector3();
    sums.set(key, normal.add(face.fromBufferAttribute(normals, i)));
  }
  for (const normal of sums.values()) normal.normalize();
  for (const [i, key] of vertices.entries()) {
    const normal = sums.get(key)!;
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geometry;
}

function radiusFromOrigin(geometry: THREE.BufferGeometry) {
  const positions = geometry.attributes.position;
  let radiusSquared = 0;
  for (let i = 0; i < positions.count; i++) {
    radiusSquared = Math.max(radiusSquared, positions.getX(i) ** 2 + positions.getY(i) ** 2 + positions.getZ(i) ** 2);
  }
  return Math.sqrt(radiusSquared);
}

function boulderMaterial(rock: SurfaceMaps, moss: SurfaceMaps, floor: SurfaceMaps, featherMoss: THREE.Texture,
  uniforms: MaterialSettings, mossGrowth: { value: number }, contact: { rockMossScale: { value: number }; rockSoilTint: { value: THREE.Color }; rockMossTint: { value: THREE.Color } }) {
  const material = new THREE.MeshStandardMaterial({ roughness: .98 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      ...contact,
      rockMoss: uniforms.moss, rockAutumn: uniforms.autumn, mossGrowth,
      graniteColor: { value: rock.color }, graniteNormal: { value: rock.normal }, graniteRough: { value: rock.roughness },
      rockMossColor: { value: moss.color }, rockFeatherMoss: { value: featherMoss },
      rockMossNormal: { value: moss.normal }, rockMossRough: { value: moss.roughness },
      contactSoil: { value: floor.color },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStoneWorld, vStoneLocal, vStoneNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vStoneWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vStoneLocal = position;
        mat3 axes = mat3(instanceMatrix);
        vec3 scaleSquared = vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
        vStoneNormal = normalize(mat3(modelMatrix) * axes * (normal / scaleSquared));
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vStoneWorld, vStoneLocal, vStoneNormal;
        uniform float rockMoss, rockAutumn, mossGrowth, rockMossScale;
        uniform vec3 rockSoilTint, rockMossTint;
        uniform sampler2D graniteColor, graniteNormal, graniteRough;
        uniform sampler2D rockMossColor, rockFeatherMoss, rockMossNormal, rockMossRough, contactSoil;
        ${surfaceNoiseGLSL}
      `)
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
        vec3 rockLayer(sampler2D image, vec3 p, vec3 weights) {
          return texture2D(image,p.zy).rgb*weights.x + texture2D(image,p.xz).rgb*weights.y
            + texture2D(image,p.xy).rgb*weights.z;
        }
        mat3 rockTangentFrame(vec3 position, vec3 normal, vec2 uv) {
          vec3 dx = dFdx(position), dy = dFdy(position);
          vec2 ux = dFdx(uv), uy = dFdy(uv);
          vec3 tangent = cross(dy, normal) * ux.x + cross(normal, dx) * uy.x;
          vec3 bitangent = cross(dy, normal) * ux.y + cross(normal, dx) * uy.y;
          float magnitude = max(dot(tangent,tangent), dot(bitangent,bitangent));
          float inv = magnitude > 0.0 ? inversesqrt(magnitude) : 0.0;
          return mat3(tangent * inv, bitangent * inv, normal);
        }
        vec3 rockNormal(sampler2D image, vec2 uv, vec3 position, vec3 normal, float strength) {
          vec3 relief = texture2D(image, uv).xyz * 2.0 - 1.0;
          relief.xy *= strength;
          return rockTangentFrame(position, normal, uv) * relief;
        }
        vec3 rockRelief(sampler2D image, vec3 p, vec3 weights, vec3 normal, float strength) {
          return rockNormal(image, p.zy, -vViewPosition, normal, strength)*weights.x
            + rockNormal(image, p.xz, -vViewPosition, normal, strength)*weights.y
            + rockNormal(image, p.xy, -vViewPosition, normal, strength)*weights.z;
        }
      `)
      .replace('#include <map_fragment>', `
        vec3 grain = vStoneWorld * vec3(.81, .81, -.81);
        vec3 mossPoint = vStoneWorld * vec3(.96, .96, -.96) * rockMossScale;
        vec3 weights = pow(abs(normalize(vStoneNormal)),vec3(4.0));
        weights /= dot(weights,vec3(1.0));
        vec2 p = vStoneWorld.xz;
        float damp = surfaceNoise(p*.23 + vec2(8.0, 3.0));
        float breakup = surfaceNoise(p * 2.9)*.65 + surfaceNoise(vStoneWorld.xy * 7.2)*.35;
        // Local y=0 follows the ground tangent at each rock's buried origin.
        float contact = 1.0 - smoothstep(-.035, .34, vStoneLocal.y + .23*(breakup-.48));
        float mossAmount = rockMoss * mossGrowth;
        float topMoss = smoothstep(.36, .81, vStoneLocal.y*.60 + breakup*.61 + (mossAmount-.72)*.86);
        float footMoss = smoothstep(.28, .71, breakup*.68 + damp*.34 + (mossAmount-.55)*.54);
        float mossCoverage = mix(topMoss, footMoss, contact) * smoothstep(.0,.28,mossAmount);
        vec3 stone = diffuseColor.rgb * rockLayer(graniteColor, grain, weights) * mix(.78,.96,breakup);
        vec3 soil = texture2D(contactSoil, p * vec2(.68,-.68)).rgb * rockSoilTint;
        soil *= mix(vec3(1.0), vec3(1.26,.89,.62), rockAutumn);
        vec3 mossRgb = mix(rockLayer(rockMossColor, mossPoint, weights),
          rockLayer(rockFeatherMoss, mossPoint*.77, weights) * vec3(1.36,1.31,1.16), .79) * rockMossTint;
        diffuseColor.rgb = mix(mix(stone, soil * mix(.72,1.02,damp), contact*.91), mossRgb, mossCoverage);
      `)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(rockLayer(graniteRough, grain, weights).g, .96, contact);
        roughnessFactor = clamp(mix(roughnessFactor, rockLayer(rockMossRough, mossPoint, weights).g, mossCoverage), .52, .98);
      `)
      .replace('#include <normal_fragment_maps>', `
        float detail = 1.0 - smoothstep(15.0, 53.0, length(vViewPosition));
        vec3 stoneRelief = rockRelief(graniteNormal, grain, weights, normal, .50 * detail * (1.0 - .60*contact));
        vec3 mossRelief = rockRelief(rockMossNormal, mossPoint, weights, normal, .63 * detail);
        normal = normalize(mix(stoneRelief, mossRelief, mossCoverage));
      `);
  };
  return material;
}

function lowPlantGeometry(kind: AssetKind) {
  const parts = [];
  const rng = randomFrom(391);
  for (let i = 0; i < (kind === 'fern' ? 6 : 4); i++) {
    const a = i * 2.4 + rng() * .36;
    const direction = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const cross = new THREE.Vector3(-direction.z, .46, direction.x);
    if (kind === 'grass' || kind === 'moss') {
      const height = kind === 'moss' ? .25 : .71;
      const plane = new THREE.PlaneGeometry(1.0, height);
      plane.translate(0, height * .38, 0);
      plane.rotateY(a);
      parts.push(plane);
    } else {
      const length = (kind === 'fern' ? .83 : .48) * (.68 + rng() * .52);
      const tip = direction.multiplyScalar(length);
      tip.y = (kind === 'fern' ? .38 : .54) * (.68 + rng() * .42);
      const stalk = new THREE.Vector3(0, .04, 0);
      parts.push(card(stalk, tip, cross.multiplyScalar(kind === 'fern' ? .19 : .21)));
    }
  }
  return join(parts);
}

interface Batch { mesh: THREE.InstancedMesh; entries: Specimen[]; scale: ReturnType<typeof makeInstanceScale>; }

function batch(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, entries: Specimen[], shadows: boolean, groundAligned = false) {
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  entries.sort((a, b) => a.rank - b.rank);
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  for (const [index, entry] of entries.entries()) {
    dummy.position.set(entry.x, entry.y, entry.z);
    dummy.rotation.set(0, entry.rotation, 0);
    if (groundAligned) {
      const { x, z } = entry;
      const dx = heightAt(x + .3, z) - heightAt(x - .3, z);
      const dz = heightAt(x, z + .3) - heightAt(x, z - .3);
      normal.set(-dx, .6, -dz).normalize();
      dummy.quaternion.premultiply(tilt.setFromUnitVectors(up, normal));
    }
    dummy.scale.set(entry.size * entry.width, entry.size, entry.size * entry.width);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    color.setRGB(entry.tone, entry.tone * 1.015, entry.tone * .93);
    mesh.setColorAt(index, color);
  }
  mesh.computeBoundingSphere();
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  group.add(mesh);
  return { mesh, entries, scale: makeInstanceScale(mesh) };
}

function padWindBounds(geometry: THREE.BufferGeometry, margin: number) {
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += margin;
  return geometry;
}

function lodBatch(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, entries: Specimen[],
  shadows: boolean, detailGeometry: THREE.BufferGeometry, detailMaterial: THREE.Material, range: THREE.Vector3) {
  const simple = batch(group, geometry, material, entries, shadows);
  const detailed = new THREE.InstancedMesh(detailGeometry, detailMaterial, entries.length);
  detailed.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (simple.mesh.instanceColor) {
    detailed.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(entries.length * 3), 3);
    detailed.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  detailed.receiveShadow = true;
  detailed.count = 0;
  detailed.visible = false;
  group.add(detailed);
  const inRange = makeLodVisibility(entries, range);
  const selected: number[] = [];

  function copyDetailMatrices() {
    selected.forEach((source, index) => detailed.instanceMatrix.copyAt(index, simple.mesh.instanceMatrix, source));
    detailed.instanceMatrix.clearUpdateRanges();
    detailed.instanceMatrix.addUpdateRange(0, selected.length * 16);
    detailed.instanceMatrix.needsUpdate = true;
    detailed.computeBoundingSphere();
  }

  return {
    ...simple, detailed, inRange,
    selectDetail(x: number, z: number) {
      const radius = Math.min(range.y, range.z || Infinity) + 3;
      let count = 0, changed = false;
      if (inRange(x, z, true)) {
        for (let i = 0; i < simple.mesh.count; i++) {
          const entry = entries[i];
          if ((entry.x - x) ** 2 + (entry.z - z) ** 2 >= radius ** 2) continue;
          if (selected[count] !== i) changed = true;
          selected[count++] = i;
        }
      }
      changed ||= count !== selected.length;
      selected.length = count;
      detailed.count = count;
      detailed.visible = count > 0;
      if (!count || !changed) return;
      copyDetailMatrices();
      if (detailed.instanceColor && simple.mesh.instanceColor) {
        const target = detailed.instanceColor, source = simple.mesh.instanceColor;
        selected.forEach((entry, index) => target.copyAt(index, source, entry));
        target.clearUpdateRanges();
        target.addUpdateRange(0, count * 3);
        target.needsUpdate = true;
      }
    },
    scale(width: number, height = width) {
      const changed = simple.scale(width, height);
      if (changed && selected.length) copyDetailMatrices();
      return changed;
    },
  };
}

type LodBatch = ReturnType<typeof lodBatch>;

function limit(batch: Batch, density: number) {
  let start = 0, end = batch.entries.length;
  while (start < end) {
    const index = (start + end) >>> 1;
    if (batch.entries[index].rank <= density) start = index + 1;
    else end = index;
  }
  batch.mesh.count = start;

}

export function makeVegetation(uniforms: MaterialSettings, maps: {
  bark: THREE.Texture;
  barkNormal: THREE.Texture;
  birch: SurfaceMaps;
  rock: SurfaceMaps;
  moss: SurfaceMaps;
  floor: SurfaceMaps;
  featherMoss: THREE.Texture;
}) {
  const group = new THREE.Group();
  const stoneRng = randomFrom(99847);
  // Continue from the established tree seed so removing deadwood keeps the existing forest layout.
  const rng = randomFrom(556759196);
  const treeKinds: TreeKind[] = ['spruce', 'pine', ...Object.keys(birchNames) as BirchKind[]];
  const plantKinds = ['fern', 'bilberry', 'grass', 'moss'] as const;
  type TreePair = { trunk: LodBatch; crown: LodBatch; kind: number };
  const treeBatches: (TreePair & { variant: number })[][] = treeKinds.map(() => []);
  const treeRange = new THREE.Vector3(19, 27, 0);
  const plantRange = new THREE.Vector3(9, 18, 37);
  const treeLod = (detailed: boolean) => ({ range: treeRange, detailed });
  const plantLod = (detailed: boolean) => ({ range: plantRange, detailed });
  const treeMovement = .077;
  const mossGrowth = { value: 1 };
  const treeWidths = treeKinds.map(() => 1), treeHeights = treeKinds.map(() => 1);
  let assets = defaultAssets;
  const foliageSway = { value: 1 };
  const plantKeys = [
    ['fernWidth', 'fernHeight', 'fernDensity', 'fernTint'],
    ['bilberryWidth', 'bilberryHeight', 'bilberryDensity', 'bilberryTint'],
    ['grassWidth', 'grassHeight', 'grassDensity', 'grassTint'],
    ['mossWidth', 'mossHeight', 'mossTuftDensity', 'mossTuftTint'],
  ] as const;
  function scalePlant(plant: LodBatch, i: number) {
    const [width, height] = plantKeys[i];
    plant.scale(assets.plantSize * assets[width] / 10000, assets.plantSize * assets[height] / 10000);
  }
  function plantDensity(i: number, vegetation: number, moss: number) {
    const density = assets[plantKeys[i][2]];
    // A zero threshold can include rank-zero plants. Use a negative cutoff to hide the species fully.
    const coverage = (i === 3 ? moss : vegetation) * density / 100;
    return coverage === 0 ? -1 : Math.min(1, coverage);
  }
  const plantChunks: LodBatch[][] = [];
  const obstacles = new Map<string, Obstacle[]>();
  const rockClearances = new Map<string, RockClearance[]>();
  const sectorSize = 36;
  const boundary = WORLD_SIZE / 2;
  const sectorIndex = (position: number) => Math.floor(position / sectorSize);
  const sectorKey = (x: number, z: number) => `${x},${z}`;
  const isOuterSector = (ix: number, iz: number) =>
    !(ix >= -2 && ix < 2 && iz >= -2 && iz < 2) &&
    ix >= sectorIndex(-boundary) && iz >= sectorIndex(-boundary) &&
    ix <= sectorIndex(boundary) && iz <= sectorIndex(boundary);
  const sectorLayouts = new Map<string, ReturnType<typeof makeSectorLayout>>();
  const rockSpecs: Specimen[] = [];
  const keepClear = (x: number, z: number) => towers.some(t => (t.x - x)**2 + (t.z - z)**2 < 42)
    || erratics.some(r => (r.x - x)**2 + (r.z - z)**2 < (r.size*r.width*.76)**2)
    || (sunsetOverlook.x-x)**2 + (sunsetOverlook.z-z)**2 < 9;
  const sunsetEast = Math.sin(sunsetOverlook.azimuth), sunsetSouth = Math.cos(sunsetOverlook.azimuth);
  const sunSightline = (x: number, z: number) => {
    const dx = x - sunsetOverlook.x, dz = z - sunsetOverlook.z;
    const distance = dx*sunsetEast + dz*sunsetSouth;
    const sideways = dx*sunsetSouth - dz*sunsetEast;
    return distance > -2 && distance < 116 && Math.abs(sideways) < 2.4 + distance*.025;
  };

  const addObstacle = (x: number, z: number, radius: number, rank: number, kind: Obstacle['kind']) => {
    const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    const list = obstacles.get(key) ?? [];
    list.push({ x, z, radius, rank, kind });
    obstacles.set(key, list);
  };
  function reserveRock(entry: Specimen, modelRadius: number, maxScale: number) {
    // A sphere around the buried origin also contains the rock when it tilts with the slope.
    const radius = modelRadius * entry.size * Math.max(1, entry.width) * maxScale;
    const clearance = { x: entry.x, y: entry.y, z: entry.z, radius };
    // Include room for the widest possible trunk as well as the rock itself.
    const buffer = radius + 8;
    for (let z = Math.floor((entry.z - buffer) / cell); z <= Math.floor((entry.z + buffer) / cell); z++) {
      for (let x = Math.floor((entry.x - buffer) / cell); x <= Math.floor((entry.x + buffer) / cell); x++) {
        const key = sectorKey(x, z);
        const nearby = rockClearances.get(key) ?? [];
        nearby.push(clearance);
        rockClearances.set(key, nearby);
      }
    }
  }

  function treeClearsRocks(tree: Specimen, kind: number) {
    const nearby = rockClearances.get(sectorKey(Math.floor(tree.x / cell), Math.floor(tree.z / cell)));
    if (!nearby) return true;
    // Reserve room for the largest rock and widest trunk so resizing keeps placements stable.
    const minHeight = tree.size * placementScaleLimits.treeHeight[0] / 100;
    const maxWidth = tree.size * tree.width * placementScaleLimits.treeWidth[1] / 100;
    const species = treeKinds[kind];
    return !nearby.some(rock => {
      const height = THREE.MathUtils.clamp((rock.y + rock.radius - tree.y) / minHeight + .02, 0, 1);
      const lean = trunkLean * .5 * Math.hypot(1, .4) * height ** 2;
      const fork = species === 'birchDowny' ? birchForkOffset(height, birchForkEnd, birchForkSpread) : 0;
      const trunk = maxWidth * (treeRadii[species] + lean + fork);
      return (tree.x - rock.x) ** 2 + (tree.z - rock.z) ** 2 < (rock.radius + trunk + .08) ** 2;
    });
  }

  const specimen = (x: number, z: number, size: number, rank: number, width = 1, random = rng) => ({
    x, z, size, rank, width, y: heightAt(x, z), rotation: random() * TAU, tone: .66 + random() * .39,
  });

  const trunks = new THREE.MeshStandardMaterial({ map: maps.bark, normalMap: maps.barkNormal, normalScale: new THREE.Vector2(.72, .72), roughness: .94 });
  const spruceBark = trunks.clone();
  spruceBark.onBeforeCompile = (shader) => {
    shader.uniforms.featherMoss = { value: maps.featherMoss };
    shader.uniforms.trunkMoss = uniforms.moss;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSprucePosition; varying float vTrunkHeight;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSprucePosition = (modelMatrix * instanceMatrix * vec4(position,1.0)).xyz;
        vTrunkHeight = position.y;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSprucePosition;
        varying float vTrunkHeight;
        uniform float trunkMoss;
        uniform sampler2D featherMoss;
        ${surfaceNoiseGLSL}
      `)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float barkLightness = dot(diffuseColor.rgb, vec3(.26,.63,.11));
        float lichen = smoothstep(.59,.83,surfaceNoise(vSprucePosition.xy*5.4 + vSprucePosition.z*.9));
        vec3 greyBark = barkLightness * vec3(1.48,1.46,1.38) + lichen * vec3(.058,.072,.053);
        float mossFoot = (1.0-smoothstep(.01,.075,vTrunkHeight)) * trunkMoss;
        vec3 mossFiber = texture2D(featherMoss,(vSprucePosition.xy + vSprucePosition.zy) * .72).rgb;
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, greyBark, .88), mossFiber, mossFoot*.84);
      `);
  };
  const birch = new THREE.MeshStandardMaterial({
    map: maps.birch.color, normalMap: maps.birch.normal, roughnessMap: maps.birch.roughness,
    normalScale: new THREE.Vector2(.65, .65), roughness: .95, vertexColors: true,
  });
  const contact = {
    rockMossScale: { value: 1 }, rockSoilTint: { value: new THREE.Color() }, rockMossTint: { value: new THREE.Color() },
  };
  const rockMat = boulderMaterial(maps.rock, maps.moss, maps.floor, maps.featherMoss, uniforms, mossGrowth, contact);
  const rock = boulderGeometry();
  const stoneModelRadius = radiusFromOrigin(rock);
  const stoneMaxScale = placementScaleLimits.stoneSize[1] / 100;
  const boulderMaxScale = placementScaleLimits.boulderSize[1] / 100;

  for (let i = 0; i < 740; i++) {
    const x = (stoneRng() - .5) * (CORE_SIZE - 2), z = (stoneRng() - .5) * (CORE_SIZE - 2);
    if (pathDistance(x, z) < 1.67 || lakeRatio(x, z) < 1.014 || keepClear(x,z)) continue;
    const size = .075 + Math.pow(stoneRng(), 4.0) * 1.6;
    const entry = specimen(x, z, size, 0, 1.14 + stoneRng() * .67, stoneRng);
    rockSpecs.push(entry);
    if (size > .58) addObstacle(x, z, size * 1.1, 0, 'stone');
  }
  for (const [x, z, size] of [[7.8, 13.2, 1.14], [8.6, 12.1, .83], [-.6, 9, 1.31], [2.9, 2, 1.15], [11, 16.1, .82], [10.7, 14, 1.42]]) {
    rockSpecs.push(specimen(x, z, size, 0, 1.43, stoneRng));
    addObstacle(x, z, size * 1.17, 0, 'stone');
  }
  for (const [x, z, size, width] of [
    [-1.6, -23.9, .39, 1.82], [-.75, -23.5, .26, 1.29], [-1.45, -20.6, .44, 1.26],
    [-.15, -20.5, .16, 1.87], [14, -5.7, .86, 1.74], [26, -12, .42, 1.75],
    [30, -25, .93, 1.92], [29, -30, .77, 1.69], [19, -42, .69, 1.27], [6, -39, .41, 1.57],
  ]) {
    const stone = specimen(x, z, size, 0, width, stoneRng);
    rockSpecs.push(stone);
    addObstacle(x, z, size * width * .75, 0, 'stone');
  }
  const bankRng = randomFrom(17705);
  for (let clump = 0; clump < 23; clump++) {
    const angle = bankRng() * TAU;
    const dx = Math.cos(angle) * lake.radiusX, dz = Math.sin(angle) * lake.radiusZ;
    const edgeScale = 1 / lakeRatio(lake.x + dx, lake.z + dz);
    const cx = lake.x + dx * edgeScale, cz = lake.z + dz * edgeScale;
    for (let i = 0; i < 8; i++) {
      const x = cx + (bankRng() - .5) * 2.5, z = cz + (bankRng() - .5) * 2.5;
      if (pathDistance(x, z) < .85) continue;
      const size = .033 + bankRng() ** 2.6 * .24;
      rockSpecs.push({
        x, z, y: heightAt(x, z) - size * .10, size, width: 1.05 + bankRng() * .95,
        rank: 0, rotation: bankRng() * TAU, tone: .72 + bankRng() * .33,
      });
    }
  }

  for (const entry of rockSpecs) reserveRock(entry, stoneModelRadius, stoneMaxScale);
  const stones = batch(group, rock, rockMat, rockSpecs, true, true);
  const boulders: Batch[] = [];
  for (let variant = 0; variant < 3; variant++) {
    const entries = erratics.filter((_,index) => index % 3 === variant).map((b,index) => {
      addObstacle(b.x,b.z,b.size*b.width*.80,0,'boulder');
      return { ...b, y: heightAt(b.x,b.z), rank: 0, rotation: 2.3*index + variant, tone: .90 };
    });
    const geometry = boulderGeometry(variant*5.7 + 3, true);
    const radius = radiusFromOrigin(geometry);
    for (const entry of entries) reserveRock(entry, radius, boulderMaxScale);
    boulders.push(batch(group, geometry, rockMat, entries, true, true));
  }
  // Core trees can overlap stones whose centers sit across the streamed boundary.
  for (let iz = -3; iz <= 2; iz++) {
    for (let ix = -3; ix <= 2; ix++) indexSector(ix, iz);
  }

  function birchAt(x: number, z: number) {
    const seed = Math.imul(Math.floor(x * 4096), 407521) ^ Math.imul(Math.floor(z * 4096), 535361);
    const roll = randomFrom(seed)();
    const wet = moisture(x, z) > .58 || lakeRatio(x, z) < 1.29;
    if (roll < (wet ? .48 : .20)) return treeKinds.indexOf('birchDowny');
    if (roll > .91) return treeKinds.indexOf('birchLaciniata');
    if (roll > .84 && !wet) return treeKinds.indexOf('birchErmanii');
    return treeKinds.indexOf('birch');
  }

  function treeSize(kind: number, size: number) {
    const species = treeKinds[kind];
    return size * (species === 'birchDowny' ? .88 : species === 'birchErmanii' ? .93 : 1);
  }

  const variantCount = 5;
  const trees = Array.from({ length: treeKinds.length }, () => Array.from({ length: variantCount }, () => [] as Specimen[]));
  const placeTree = (x: number, z: number, size: number, kind: number, rank: number) => {
    if (sunSightline(x,z) || (x-sunsetOverlook.x)**2 + (z-sunsetOverlook.z)**2 < 12) return;
    const entry = specimen(x, z, treeSize(kind, size), rank, .73 + rng() * .42);
    const variant = Math.floor(rng() * variantCount);
    if (!treeClearsRocks(entry, kind)) return;
    trees[kind][variant].push(entry);
    addObstacle(x, z, entry.size * (kind < 2 ? .018 : treeRadii[treeKinds[kind]]), rank, kind);
  };
  for (let z = -70; z < 71; z += 2.65) {
    for (let x = -70; x < 71; x += 2.65) {
      const px = x + rng() * 2.35, pz = z + rng() * 2.35;
      const grove = noise(px * .038, pz * .039 + 8);
      if (pathDistance(px, pz) < 1.75 || lakeRatio(px, pz) < 1.08 || keepClear(px,pz) || Math.hypot(px - 4.6, pz - 17) < 3.0 ||
        rng() > .64 + grove * .19 - opening(px, pz) * .55) continue;
      const kind = rng() < .095 + opening(px, pz) * .38 ? birchAt(px, pz) : rng() < .22 - grove * .12 ? 1 : 0;
      const young = rng() < .16;
      const size = young ? 1.1 + rng() * 5.3 : 9 + rng() * (kind === 1 ? 13 : 10) + grove * 2;
      const distant = Math.max(Math.abs(px), Math.abs(pz)) > 49;
      placeTree(px, pz, size, kind, distant ? Math.min(.5, rng()) : rng());
    }
  }
  for (const [x, z, size, kind] of [[-.5, 18, 16, 0], [8.4, 17.5, 18, 0], [-.8, 4.9, 17, 1], [8.8, 8.5, 17, 2], [-6, 10.8, 17, 0], [13, 6.7, 16, 0], [6.2, 2.7, 10, 0], [7.3, 13, 3.7, 0]]) {
    if (lakeRatio(x, z) > 1.1) placeTree(x, z, size, kind, .18);
  }
  const shoreBirches: BirchKind[] = ['birch', 'birchLaciniata', 'birchDowny', 'birchErmanii'];
  for (let i = 0; i < 19; i++) {
    const angle = -.93 + i * .143;
    const x = lake.x + Math.cos(angle) * (lake.radiusX + 3.2 + rng()*2.7);
    const z = lake.z + Math.sin(angle) * (lake.radiusZ + 3.6 + rng()*2.1);
    if (lakeRatio(x, z) > 1.085 && pathDistance(x, z) > 1.7) {
      placeTree(x, z, 9.3 + rng()*5.9, i % 6 === 0 ? 0 : treeKinds.indexOf(shoreBirches[i % shoreBirches.length]), .22);
    }
  }
  // Project the reference forest once so the habitat is independent of streaming and render settings.
  const crowns: { x: number; z: number; radius: number; density: number }[] = [];
  function recordCrowns(entries: readonly Specimen[], kind: number) {
    for (const { x, z, size, width, rank } of entries) {
      const radius = size * width * (kind === 0 ? .17 : kind === 1 ? .15 : .20);
      crowns.push({ x, z, radius, density: (kind === 0 ? .80 : .62) * (1 - rank * .32) });
    }
  }

  for (let iz = sectorIndex(-boundary); iz <= sectorIndex(boundary); iz++) {
    for (let ix = sectorIndex(-boundary); ix <= sectorIndex(boundary); ix++) indexSector(ix, iz);
  }
  trees.forEach((variants, kind) => variants.forEach(entries => recordCrowns(entries, kind)));
  for (const { specimens } of sectorLayouts.values()) {
    specimens.forEach((entries, kind) => recordCrowns(entries.filter(tree => treeClearsRocks(tree, kind)), kind));
  }
  const habitat = makeHabitat(crowns);

  const foliageMaterials = treeKinds.map(kind => {
    const simple = foliage(kind, uniforms, treeMovement, foliageSway, false, null, treeLod(false));
    const { map, alphaTest } = simple;
    return {
      simple,
      detailed: foliage(kind, uniforms, treeMovement, foliageSway, true, map, treeLod(true)),
      preview: foliage(kind, uniforms, treeMovement, foliageSway, true, map),
      depth: new THREE.MeshDepthMaterial({ map, alphaTest, side: THREE.DoubleSide }),
    };
  });
  const barkMaterials = treeKinds.map(kind => {
    const source = kind === 'spruce' ? spruceBark : kind === 'pine' ? trunks : birch;
    const material = (lod?: Lod) => {
      const bark = source.clone();
      bark.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile(shader, renderer);
        applyWind(shader, uniforms, foliageSway, treeMovement, true);
        if (lod) applyVegetationLod(shader, lod);
      };
      bark.customProgramCacheKey = () => `forest-bark-${isBirch(kind) ? 'birch' : kind}-${lod?.detailed ?? 'preview'}`;
      return bark;
    };
    return { simple: material(treeLod(false)), detailed: material(treeLod(true)), preview: material() };
  });
  const buildTree = (kind: TreeKind, variant: number) => [false, true].map(distant => {
    const { wood, leaves } = treeGeometry(kind, variant, distant, assets);
    return { wood: padWindBounds(wood, .32), leaves: padWindBounds(leaves, .32) };
  });
  type TreeModels = ReturnType<typeof buildTree>;
  const coreModels = treeKinds.map(() => new Map<number, TreeModels>());

  function makeTreePair(zone: THREE.Group, models: TreeModels, kind: number, entries: Specimen[]): TreePair {
    const [detailed, simple] = models;
    const bark = barkMaterials[kind], leaves = foliageMaterials[kind];
    const trunk = lodBatch(zone, simple.wood, bark.simple, entries, true, detailed.wood, bark.detailed, treeRange);
    const crown = lodBatch(zone, simple.leaves, leaves.simple, entries, true, detailed.leaves, leaves.detailed, treeRange);
    // Use the same inexpensive canopy at all camera distances in the cached shadow map.
    crown.mesh.customDepthMaterial = leaves.depth;
    return { trunk, crown, kind };
  }

  // Share each species and seed geometry across tiles.
  const trunkTileSize = 36;
  for (const [kindIndex, kind] of treeKinds.entries()) {
    for (let v = 0; v < variantCount; v++) {
      if (!trees[kindIndex][v].length) continue;
      const models = buildTree(kind, v);
      coreModels[kindIndex].set(v, models);
      const tiles = new Map<string, Specimen[]>();
      for (const tree of trees[kindIndex][v]) {
        const key = sectorKey(Math.floor(tree.x / trunkTileSize), Math.floor(tree.z / trunkTileSize));
        const entries = tiles.get(key) ?? [];
        entries.push(tree);
        tiles.set(key, entries);
      }
      for (const entries of tiles.values()) {
        treeBatches[kindIndex].push({ ...makeTreePair(group, models, kindIndex, entries), variant: v });
      }
    }
  }

  const plantParts = plantKinds.map(kind => {
    const movement = kind === 'moss' ? .023 : .36;
    return {
      kind, mat: foliage(kind, uniforms, movement, undefined, false, null, plantLod(false)),
      geometry: padWindBounds(lowPlantGeometry(kind), .33),
      solidMat: foliage(kind, uniforms, movement, undefined, true, null, plantLod(true)),
      solidGeometry: padWindBounds(solidPlantGeometry(kind), .33),
      preview: foliage(kind, uniforms, movement, undefined, true),
    };
  });

  function makePlantBatch(zone: THREE.Group, part: typeof plantParts[number], entries: Specimen[]) {
    return lodBatch(zone, part.geometry, part.mat, entries, false, part.solidGeometry, part.solidMat, plantRange);
  }

  function sowPlants(minX: number, minZ: number, maxX: number, maxZ: number) {
    const entries = plantKinds.map(() => [] as Specimen[]);
    const { lerp, smoothstep } = THREE.MathUtils;
    for (let iz = Math.floor(minZ / cell); iz * cell < maxZ; iz++) {
      for (let ix = Math.floor(minX / cell); ix * cell < maxX; ix++) {
        const local = randomFrom(Math.imul(ix, 771359) ^ Math.imul(iz, 291763) ^ 9013);
        for (let i = 0; i < 680; i++) {
          const x = (ix + local()) * cell, z = (iz + local()) * cell;
          const positionRoll = local(), speciesRoll = local(), vigorRoll = local(), rank = local();
          const rotation = local() * TAU, tone = .66 + local() * .39;
          if (x < minX || x >= maxX || z < minZ || z >= maxZ) continue;
          // Taper the population budget across the landscape, independent of sector boundaries.
          const budget = lerp(1, .35, smoothstep(Math.max(Math.abs(x), Math.abs(z)), 42, 122));
          const verge = pathDistance(x, z);
          if (positionRoll > budget * smoothstep(verge, .91, 1.47)) continue;
          const shore = lakeRatio(x, z);
          if (shore < 1.016) continue;

          const { damp, shade, slope, moss } = habitat.sample(x, z);
          const patch = noise(x * .19 + 12, z * .19) * .5 + .5;
          const bank = 1 - smoothstep(shore, 1.035, 1.28);
          const mossWeight = .74 * smoothstep(moss, .30, .72);
          const fernWeight = .29 * smoothstep(damp, .37, .74) * lerp(.46, 1, shade) * (1 - slope * .62);
          const berryWeight = .29 * smoothstep(patch, .35, .69) * (1 - bank * .78)
            * lerp(.78, 1, shade) * lerp(1, .54, smoothstep(damp, .60, .88));
          const grassWeight = .26 * lerp(.55, 1, Math.max(bank, 1 - smoothstep(verge, 1.5, 4.8)))
            * (1 - shade * .81) * (1 - slope * .55) * lerp(.62, 1, 1 - patch);
          const weight = mossWeight + fernWeight + berryWeight + grassWeight;
          if (speciesRoll >= Math.min(1, weight)) continue;
          const pick = speciesRoll * Math.max(1, weight);
          const kind = pick < mossWeight ? 3 : pick < mossWeight + fernWeight ? 0
            : pick < mossWeight + fernWeight + berryWeight ? 1 : 2;
          const vigor = (kind === 0 ? damp : kind === 1 ? patch : kind === 2 ? 1 - shade : moss) * .55 + vigorRoll * .45;
          const size = kind === 0 ? lerp(.30, 1.09, vigor) : kind === 1 ? lerp(.25, .81, vigor)
            : kind === 2 ? lerp(.15, .66, vigor) : lerp(.16, .72, vigor);
          const y = heightAt(x, z);
          if (shore < 1.30 && y < lake.level) continue;
          entries[kind].push({ x, z, y, size, rank, width: 1, rotation, tone });
        }
      }
    }
    return entries;
  }

  for (let cz = -CORE_SIZE / 2; cz < CORE_SIZE / 2; cz += cell) {
    for (let cx = -CORE_SIZE / 2; cx < CORE_SIZE / 2; cx += cell) {
      const zone = new THREE.Group();
      const entries = sowPlants(cx, cz, cx + cell, cz + cell);
      const batches = plantParts.map((part, i) => makePlantBatch(zone, part, entries[i]));
      group.add(zone);
      plantChunks.push(batches);
    }
  }

  const lodTrees = treeKinds.map(kind => buildTree(kind, 7));
  const expanded = new Map<string, {
    zone: THREE.Group;
    centerX: number;
    centerZ: number;
    trees: TreePair[];
    plants: LodBatch[];
    stones: Batch;
    obstacles: Obstacle[];
  }>();
  let density = 1;

  function updateTreePair({ trunk, crown }: TreePair, [detailed, simple]: TreeModels) {
    trunk.mesh.geometry = simple.wood;
    crown.mesh.geometry = simple.leaves;
    trunk.detailed.geometry = detailed.wood;
    crown.detailed.geometry = detailed.leaves;
    refreshInstanceBounds(trunk.mesh);
    refreshInstanceBounds(crown.mesh);
    trunk.detailed.computeBoundingSphere();
    crown.detailed.computeBoundingSphere();
  }

  function rebuildTrees(i: number) {
    const kind = treeKinds[i];
    const oldModels = [...coreModels[i].values(), lodTrees[i]];
    for (const variant of coreModels[i].keys()) {
      coreModels[i].set(variant, buildTree(kind, variant));
    }
    lodTrees[i] = buildTree(kind, 7);
    for (const tree of treeBatches[i]) updateTreePair(tree, coreModels[i].get(tree.variant)!);
    for (const sector of expanded.values()) {
      for (const tree of sector.trees) {
        if (tree.kind === i) updateTreePair(tree, lodTrees[i]);
      }
    }
    for (const models of oldModels) {
      for (const { wood, leaves } of models) {
        wood.dispose();
        leaves.dispose();
      }
    }
  }

  function makeSectorLayout(ix: number, iz: number) {
    const local = randomFrom(Math.imul(ix,791923) ^ Math.imul(iz,1299691) ^ 42007);
    const minX = Math.max(-boundary,ix * sectorSize), maxX = Math.min(boundary,(ix+1)*sectorSize);
    const minZ = Math.max(-boundary,iz * sectorSize), maxZ = Math.min(boundary,(iz+1)*sectorSize);
    const specimens: Specimen[][] = treeKinds.map(() => []), stones: Specimen[] = [];
    const make = (x: number,z: number,size: number,rank: number,width = 1) => ({
      x,z,size,rank,width,y: heightAt(x,z)-.055,rotation: local()*TAU,tone: .66+local()*.39,
    });
    for (let z = minZ; z < maxZ; z += 3.35) {
      for (let x = minX; x < maxX; x += 3.35) {
        const px = x + local()*3.15, pz = z + local()*3.15;
        const grove = noise(px*.028,pz*.028+8);
        if (px >= maxX || pz >= maxZ || pathDistance(px,pz) < 1.8 || keepClear(px,pz) || sunSightline(px,pz) || local() > .74+grove*.23) continue;
        const variety = local(), kind = variety < .115 ? birchAt(px, pz) : variety < .29-grove*.10 ? 1 : 0;
        const size = local() < .18 ? 2+local()*5 : 9+local()*11+grove*1.8;
        const tree = make(px,pz,treeSize(kind, size),local(),.76+local()*.34);
        specimens[kind].push(tree);
      }
    }
    for (let i = 0; i < 29; i++) {
      const x = minX + local()*(maxX-minX), z = minZ + local()*(maxZ-minZ);
      if (pathDistance(x,z) < 1.5 || keepClear(x,z)) continue;
      const size = .08+local()**3*2.0;
      const stone = make(x,z,size,0,1.12+local()*.65);
      stones.push({ ...stone, y: heightAt(x, z) });
    }
    return { minX, maxX, minZ, maxZ, specimens, stones };
  }

  function indexSector(ix: number, iz: number) {
    if (!isOuterSector(ix, iz)) return;
    const key = sectorKey(ix, iz);
    if (sectorLayouts.has(key)) return;
    const layout = makeSectorLayout(ix, iz);
    sectorLayouts.set(key, layout);
    for (const stone of layout.stones) reserveRock(stone, stoneModelRadius, stoneMaxScale);
  }

  function createSector(ix: number, iz: number) {
    const { minX, maxX, minZ, maxZ, specimens, stones } = sectorLayouts.get(sectorKey(ix, iz))!;
    const zone = new THREE.Group();
    const obstacles: Obstacle[] = [];
    for (const { x, z, size, width } of stones) {
      if (size > .56) obstacles.push({ x, z, radius: size*width*.77, rank: 0, kind: 'stone' });
    }
    const plantEntries = sowPlants(minX, minZ, maxX, maxZ);
    const rockBatch = batch(zone,rock,rockMat,stones,true,true);
    rockBatch.scale(assets.stoneSize / 100);
    return {
      zone,stones: rockBatch,centerX: (minX+maxX)*.5,centerZ: (minZ+maxZ)*.5,obstacles,
      trees: specimens.flatMap((candidates, kind) => {
        const entries = candidates.filter(tree => treeClearsRocks(tree, kind));
        if (!entries.length) return [];
        for (const { x, z, size, rank } of entries) {
          obstacles.push({ x, z, radius: size * (kind < 2 ? .018 : treeRadii[treeKinds[kind]]), rank, kind });
        }
        const tree = makeTreePair(zone, lodTrees[kind], kind, entries);
        const { trunk, crown } = tree;
        trunk.scale(treeWidths[kind], treeHeights[kind]);
        crown.scale(treeWidths[kind], treeHeights[kind]);
        limit(trunk,density);
        limit(crown,density);
        return tree;
      }),
      plants: plantParts.map((part,i) => {
        const plant = makePlantBatch(zone, part, plantEntries[i]);
        scalePlant(plant, i);
        return plant;
      }),
    };
  }

  function updateSectors(px: number,pz: number,vegetation: number,moss: number) {
    const range = 136;
    for (const [key,sector] of expanded) {
      if (Math.hypot(px-sector.centerX,pz-sector.centerZ) < range+38) continue;
      group.remove(sector.zone);
      sector.zone.children.forEach(child => (child as THREE.InstancedMesh).dispose());
      expanded.delete(key);
    }
    for (let iz = sectorIndex(pz-range); iz <= sectorIndex(pz+range); iz++) {
      for (let ix = sectorIndex(px-range); ix <= sectorIndex(px+range); ix++) {
        if (!isOuterSector(ix, iz)) continue;
        const key = sectorKey(ix,iz);
        if (expanded.has(key) || Math.hypot(px-(ix+.5)*sectorSize,pz-(iz+.5)*sectorSize) > range) continue;
        const sector = createSector(ix,iz);
        expanded.set(key,sector);
        group.add(sector.zone);
      }
    }
    for (const sector of expanded.values()) {
      const dist = Math.hypot(px-sector.centerX,pz-sector.centerZ);
      sector.zone.visible = dist < range + 12;
      if (!sector.zone.visible) continue;
      sector.trees.forEach(tree => updateTreeVisibility(tree, px, pz));
      sector.plants.forEach((plant, i) => updatePlantVisibility(plant, i, px, pz, vegetation, moss));
    }
  }

  function collides(x: number, z: number, density: number) {
    const hits = (obstacle: Obstacle) => {
      if (obstacle.rank > density) return false;
      const kind = obstacle.kind;
      let scale = 1;
      if (typeof kind === 'number') scale = treeWidths[kind];
      else if (kind === 'stone') scale = assets.stoneSize / 100;
      else if (kind === 'boulder') scale = assets.boulderSize / 100;
      return (obstacle.x - x) ** 2 + (obstacle.z - z) ** 2 < (obstacle.radius * scale + .24) ** 2;
    };
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nearby = obstacles.get(`${cx + dx},${cz + dz}`);
        if (nearby?.some(hits)) return true;
      }
    }
    const sx = sectorIndex(x), sz = sectorIndex(z);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (expanded.get(sectorKey(sx+dx,sz+dz))?.obstacles.some(hits)) return true;
      }
    }
    return false;
  }

  function updateTreeVisibility({ trunk, crown }: TreePair, x: number, z: number) {
    trunk.selectDetail(x, z);
    crown.selectDetail(x, z);
  }

  function updatePlantVisibility(plant: LodBatch, i: number, x: number, z: number, vegetation: number, moss: number) {
    plant.mesh.visible = plant.inRange(x, z, false);
    if (plant.mesh.visible) limit(plant, plantDensity(i, vegetation, moss));
    plant.selectDetail(x, z);
  }

  function detail(x: number, z: number, vegetation: number, moss: number, distance: number) {
    const radius = 19 + (distance - 25) * .22;
    treeRange.set(radius - 3, radius + 5, 0);
    plantRange.z = distance;
    for (const batches of treeBatches) {
      for (const tree of batches) updateTreeVisibility(tree, x, z);
    }
    for (const batches of plantChunks) {
      batches.forEach((plant, i) => updatePlantVisibility(plant, i, x, z, vegetation, moss));
    }
    updateSectors(x, z, vegetation, moss);
  }

  return {
    group, habitat, collides, detail,
    preview(id: string, showFoliage: boolean) {
      const kind = treeKinds.indexOf(id as TreeKind);
      if (kind >= 0) {
        const specimen = new THREE.Group();
        const size = treeSize(kind, kind === 0 ? 15 : kind === 1 ? 14 : 12);
        const { wood, leaves } = (coreModels[kind].get(0) ?? lodTrees[kind])[0];
        specimen.scale.set(size * treeWidths[kind], size * treeHeights[kind], size * treeWidths[kind]);
        specimen.add(new THREE.InstancedMesh(wood, barkMaterials[kind].preview, 1));
        if (showFoliage) specimen.add(new THREE.InstancedMesh(leaves, foliageMaterials[kind].preview, 1));
        return specimen;
      }
      const plantIndex = plantParts.findIndex(part => part.kind === id);
      if (plantIndex >= 0) {
        const [width, height] = plantKeys[plantIndex];
        const part = plantParts[plantIndex];
        const mesh = new THREE.InstancedMesh(part.solidGeometry, part.preview, 1);
        const across = assets.plantSize * assets[width] / 10000;
        mesh.scale.set(across, assets.plantSize * assets[height] / 10000, across);
        return mesh;
      }
      if (id === 'stone') return previewInstance(stones.mesh, assets.stoneSize / 100);
      if (id === 'boulder') return previewInstance(boulders[0].mesh, 3.2 * assets.boulderSize / 100);
      return null;
    },
    setAssets(values: AssetSettings) {
      const previous = assets;
      assets = values;
      const branchChanged = branchGeometryKeys.some(key => previous[key] !== values[key]);
      let shadowChanged = branchChanged;
      for (const [i, kind] of treeKinds.entries()) {
        const keys = foliageKeys[isBirch(kind) ? 'birch' : kind];
        const leavesChanged = keys.some(key => previous[key] !== values[key]);
        if (branchChanged || leavesChanged) rebuildTrees(i);
        if (!leavesChanged) continue;
        const texture = foliageMaterials[i].simple.map!;
        const [length, width, density] = keys;
        drawFoliage(texture.image as HTMLCanvasElement, kind, values[length] / 100, values[width] / 100, values[density] / 100);
        texture.needsUpdate = true;
        shadowChanged = true;
      }
      foliageSway.value = values.foliageSway / 100;
      for (const [i, kind] of treeKinds.entries()) {
        treeWidths[i] = (kind === 'spruce' ? values.spruceWidth : kind === 'pine' ? values.pineWidth : values.birchWidth) / 100;
        treeHeights[i] = (kind === 'spruce' ? values.spruceHeight : kind === 'pine' ? values.pineHeight : values.birchHeight) / 100;
      }
      treeBatches.forEach((batches, kind) => {
        for (const { trunk, crown } of batches) {
          trunk.scale(treeWidths[kind], treeHeights[kind]);
          crown.scale(treeWidths[kind], treeHeights[kind]);
        }
      });
      for (const batches of plantChunks) batches.forEach(scalePlant);
      const stoneSize = values.stoneSize / 100;
      stones.scale(stoneSize);
      for (const boulder of boulders) boulder.scale(values.boulderSize / 100);
      for (const sector of expanded.values()) {
        sector.stones.scale(stoneSize);
        sector.plants.forEach(scalePlant);
        for (const {trunk, crown, kind} of sector.trees) {
          trunk.scale(treeWidths[kind], treeHeights[kind]);
          crown.scale(treeWidths[kind], treeHeights[kind]);
        }
      }
      mossGrowth.value = values.rockMoss / 100;
      contact.rockMossScale.value = 100 / values.mossTextureScale;
      contact.rockSoilTint.value.set(values.soilTint);
      contact.rockMossTint.value.set(values.mossTint);
      rockMat.color.set(values.stoneTint);
      for (const [i, { mat, solidMat, preview }] of plantParts.entries()) {
        mat.color.set(values[plantKeys[i][3]]);
        if (i === 3) mat.color.multiply(color.set(values.mossTint));
        solidMat.color.copy(mat.color);
        preview.color.copy(mat.color);
      }
      for (const [i, { simple, detailed, preview }] of foliageMaterials.entries()) {
        simple.color.set(i < 2 ? values.needleTint : values.leafTint);
        if (i === 1) simple.color.multiply(color.set(values.pineNeedleTint));
        detailed.color.copy(simple.color);
        preview.color.copy(simple.color);
      }
      for (const { simple, detailed, preview } of barkMaterials) {
        for (const material of [simple, detailed, preview]) material.color.set(values.barkTint);
      }
      return { shadowChanged, plantDensityChanged: plantKeys.some(([, , key]) => previous[key] !== values[key]) };
    },
    treeDensity(ratio: number) {
      density = ratio;
      for (const batches of treeBatches) {
        for (const { trunk, crown } of batches) {
          limit(trunk, ratio);
          limit(crown, ratio);
        }
      }
      for (const sector of expanded.values()) {
        for (const {trunk,crown} of sector.trees) {
          limit(trunk,ratio);
          limit(crown,ratio);
        }
      }
    },
  };
}
