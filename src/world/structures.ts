import * as THREE from 'three';
import type { AssetSettings } from '../assets/settings';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dock, towers } from './landmarks';
import { bridge, heightAt, lake, noise, randomFrom, snowReliefGLSL, surfaceNoiseGLSL, waterRatio } from './terrain';

const stepLimit = .43;
const deckWidth = .94;
const deckDepth = .87;
const ladderWidth = .34;
const ladderTop = .75;
const ladderEnd = 2.0;

function treatedTimber() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const warp = x + 2.0 * noise(x * .035, y * .008);
      const band = noise(warp * .32, y * .012) * 18 + noise(warp * .086, y * .006) * 25;
      const grain = 171 + band + noise(x * .69, y * .054) * 8;
      const index = (y * canvas.width + x) * 4;
      pixels.data[index] = grain + 1;
      pixels.data[index + 1] = grain + 12;
      pixels.data[index + 2] = grain - 29;
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const rng = randomFrom(8103);
  for (let i = 0; i < 6; i++) {
    const x = 11 + rng() * 106, y = 18 + rng() * 470;
    const width = 1.7 + rng() * 2.6, height = width * (2 + rng());
    ctx.fillStyle = '#514c4166';
    ctx.beginPath();
    ctx.ellipse(x, y, width * .65, height * .60, -.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#655d4d47';
    for (const scale of [1, 1.45, 1.9]) {
      ctx.beginPath();
      ctx.ellipse(x, y, width * scale, height * scale, -.08, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addSnowMaterial(material: THREE.MeshStandardMaterial, snow: { value: number }) {
  material.onBeforeCompile = shader => {
    shader.uniforms.structureSnow = snow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 snowProfile;
        varying float vSnowUp;
        varying vec2 vSnowProfile;
        varying vec2 vSnowPlankUV, vSnowWorldXZ;
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSnowProfile = snowProfile;
        vSnowUp = normalize(mat3(modelMatrix) * normal).y;
        vSnowPlankUV = uv;
        vSnowWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float structureSnow;
        varying float vSnowUp;
        varying vec2 vSnowProfile;
        varying vec2 vSnowPlankUV, vSnowWorldXZ;
        ${surfaceNoiseGLSL}
        ${snowReliefGLSL}
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float snowCover = 0.0;
        vec2 snowSlope = vec2(0.0);
        if (structureSnow > 0.0) {
          vec2 crustUV = vSnowWorldXZ * 15.0;
          vec2 grainUV = vSnowWorldXZ * 72.0;
          float crustDetail = 1.0 - smoothstep(.27, 1.15, length(fwidth(crustUV)));
          float grainDetail = 1.0 - smoothstep(.27, 1.15, length(fwidth(grainUV)));
          if (vSnowProfile.x > 0.0 && vSnowUp > -.18) {
            vec3 crust = snowRelief(crustUV);
            vec3 grain = snowRelief(grainUV);
            float drift = surfaceNoise(vSnowWorldXZ * 2.2);
            vec2 seam = min(vSnowPlankUV, 1.0 - vSnowPlankUV);
            float edge = min(seam.x, seam.y);
            float inset = smoothstep(.004, .09, edge + (crust.z - .5) * .028 * crustDetail);
            float deposition = vSnowProfile.x + .32 * (drift - .5) - .36 * (1.0 - inset);
            float top = smoothstep(.30, .67, deposition) * smoothstep(.42, .94, vSnowUp);
            // A thin, uneven lip remains visible below the top edge of exposed boards.
            float lipDepth = mix(.008, .030, drift * .55 + crust.z * .45);
            float lip = (1.0 - smoothstep(.002, lipDepth, vSnowProfile.y))
              * smoothstep(.51, .90, vSnowProfile.x) * smoothstep(-.18, .0, vSnowUp)
              * (1.0 - smoothstep(.15, .55, vSnowUp));
            snowCover = structureSnow * max(top, lip);
            vec3 powder = vec3(.79, .84, .90) * (.93 + .07 * drift + .055 * (crust.z - .5) * crustDetail);
            diffuseColor.rgb = mix(diffuseColor.rgb, powder, snowCover);
            snowSlope = crust.xy * .18 * crustDetail + grain.xy * .13 * grainDetail;
          }
        }
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .81, snowCover);
      `)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - snowCover;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (snowCover > 0.0) {
          vec3 relief = mat3(viewMatrix) * vec3(snowSlope.x, 0.0, snowSlope.y);
          normal = normalize(mix(normal, normalize(nonPerturbedNormal - relief), snowCover));
        }
      `);
  };
}

export function makeStructures(wood: THREE.Texture, woodNormal: THREE.Texture, snow: { value: number }) {
  const group = new THREE.Group();
  const dockWood = new THREE.MeshStandardMaterial({
    map: wood, normalMap: woodNormal, normalScale: new THREE.Vector2(.28, .28),
    vertexColors: true, roughness: .91,
  });
  const towerWood = new THREE.MeshStandardMaterial({ map: treatedTimber(), vertexColors: true, roughness: .91 });
  const topWood = towerWood.clone();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .91, metalness: .08 });
  for (const material of [dockWood, towerWood, topWood, metal]) addSnowMaterial(material, snow);
  const brown = new THREE.Color('#c7bbae');
  const pale = new THREE.Color('#e0d9ca');
  const charcoal = new THREE.Color('#514d45');
  const rng = randomFrom(1731);

  function builder(parent: THREE.Group, woodMaterial: THREE.Material, trimMaterial = metal) {
    const boards: THREE.BufferGeometry[] = [], trim: THREE.BufferGeometry[] = [];
    type Finish = { tilt?: number; accent?: boolean; snow?: number };
    const add = (geo: THREE.BufferGeometry, tone: THREE.Color, { accent = false, snow = 0 }: Finish) => {
      const shade = tone.clone().multiplyScalar(.80+rng()*.29);
      const colors: number[] = [];
      const { position } = geo.attributes;
      const snowProfile = new Float32Array(position.count * 2);
      geo.computeBoundingBox();
      const top = geo.boundingBox!.max.y;
      for (let i = 0; i < position.count; i++) {
        colors.push(shade.r,shade.g,shade.b);
        snowProfile[i * 2] = snow;
        snowProfile[i * 2 + 1] = top - position.getY(i);
      }
      geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geo.setAttribute('snowProfile', new THREE.BufferAttribute(snowProfile, 2));
      (accent ? trim : boards).push(geo);
    };
    const box = (x: number,y: number,z: number,sx: number,sy: number,sz: number, color = brown, finish: Finish = {}) => {
      const geo = new THREE.BoxGeometry(sx,sy,sz);
      if (finish.tilt) geo.rotateZ(finish.tilt);
      add(geo.translate(x,y,z),color,finish);
    };
    const beam = (a: THREE.Vector3,b: THREE.Vector3,sx: number,sz: number,color = brown, finish: Finish = {}) => {
      const direction = b.clone().sub(a);
      const geo = new THREE.BoxGeometry(sx,direction.length(),sz);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize()));
      const center = a.clone().lerp(b,.5);
      add(geo.translate(center.x,center.y,center.z),color,finish);
    };
    const finish = () => {
      for (const [parts,material] of [[boards,woodMaterial],[trim,trimMaterial]] as const) {
        if (!parts.length) continue;
        const mesh = new THREE.Mesh(mergeGeometries(parts)!,material);
        for (const part of parts) part.dispose();
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
      }
    };
    return { box,beam,finish };
  }

  const flatDockHeight = lake.level + dock.rise;
  const dockLandHeight = Math.max(flatDockHeight,heightAt(dock.x,dock.z)+.05);
  const dockRamp = 1.65;
  const dockHeight = (x: number) => THREE.MathUtils.lerp(dockLandHeight,flatDockHeight,THREE.MathUtils.clamp((x-dock.x)/dockRamp,0,1));
  const dockGroup = new THREE.Group();
  group.add(dockGroup);
  const pier = builder(dockGroup, dockWood);
  const planks = 45;
  const plankSize = dock.length/planks;
  for (let i = 0; i < planks; i++) {
    const x = dock.x + (i+.5)*plankSize, y = dockHeight(x);
    const angle = i*plankSize < dockRamp ? Math.atan2(flatDockHeight-dockLandHeight,dockRamp) : 0;
    pier.box(x,y-.043,dock.z,plankSize-.008,.085,dock.width,pale,{ tilt: angle, snow: .88 });
    if (i%4 === 0) {
      for (const sign of [-1,1]) pier.box(x,y+.002,dock.z + sign*.50,.019,.009,.022,charcoal,{ accent: true, snow: .56 });
    }
  }
  for (const side of [-1,1]) {
    const z = dock.z+side*dock.width*.38;
    const offset = new THREE.Vector3(dock.x,dockLandHeight-.14,z);
    const flat = new THREE.Vector3(dock.x+dockRamp,flatDockHeight-.14,z);
    pier.beam(offset,flat,.13,.16);
    pier.beam(flat,new THREE.Vector3(dock.x+dock.length,flatDockHeight-.14,z),.13,.16);
    for (const at of [.9,2.75,5.20,8.17]) {
      const x = dock.x+at, base = heightAt(x,z)-.30, top = dockHeight(x)+.15;
      pier.box(x,(top+base)/2,z,.17,top-base,.18,brown,{ snow: .93 });
      pier.box(x,top-.13,z,.184,.045,.192,charcoal,{ accent: true, snow: .61 });
    }
  }
  pier.finish();

  const views = towers.map(site => {
    const building = new THREE.Group();
    building.position.set(site.x, heightAt(site.x, site.z), site.z);
    building.rotation.y = site.angle;
    group.add(building);
    const frame = builder(building, towerWood, topWood);
    const sawnWood = new THREE.Color('#ded9bb');
    const braceWood = new THREE.Color('#cbc5a0');
    const ladderWood = new THREE.Color('#e2d7a9');
    const floor = site.height;
    const rim = floor + 1.13;
    const c = Math.cos(site.angle), s = Math.sin(site.angle);
    const baseAt = (x: number, z: number) => heightAt(site.x + c*x + s*z, site.z - s*x + c*z) - building.position.y;
    const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const post = (sx: number, sz: number, at: number) => point(
      sx * THREE.MathUtils.lerp(1.12, .69, at / rim),
      at,
      sz * THREE.MathUtils.lerp(1.02, .64, at / rim),
    );

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const foot = post(sx, sz, 0);
        foot.y = baseAt(foot.x, foot.z) - .23;
        frame.beam(foot, post(sx, sz, rim + .055), .125, .145, sawnWood, { snow: .92 });
      }
      for (const sz of [-1, 1]) {
        const low = post(sx, sz, .18);
        low.y += baseAt(low.x, low.z);
        frame.beam(low, post(sx, -sz, floor - .14), .095, .058, braceWood);
      }
    }
    for (const side of [-1, 1]) {
      const low = post(side, -1, .19);
      low.y += baseAt(low.x, low.z);
      frame.beam(low, post(-side, -1, floor - .14), .10, .06, braceWood);
    }

    const deckBoards = 10;
    const spacing = 2 * deckDepth / deckBoards;
    for (let i = 0; i < deckBoards; i++) {
      const z = -deckDepth + (i + .5) * spacing;
      frame.beam(point(-deckWidth, floor - .032, z), point(deckWidth, floor - .032, z), .064, spacing - .012, sawnWood, { snow: .88 });
    }

    for (const y of [floor - .095, floor + .56, rim]) {
      const atRim = y === rim;
      const halfX = Math.abs(post(1, 1, y).x) + .085;
      const halfZ = Math.abs(post(1, 1, y).z) + .08;
      const height = y < floor ? .19 : .125;
      // Wide perimeter boards, with the rear opening for the ladder.
      const rail = (x0: number, z0: number, x1: number, z1: number) => {
        const horizontal = z0 === z1;
        frame.beam(point(x0, y, z0), point(x1, y, z1), horizontal ? height : .072, horizontal ? .072 : height,
          sawnWood, { accent: atRim, snow: atRim ? .95 : y > floor ? .55 : 0 });
      };
      rail(-halfX, -halfZ, halfX, -halfZ);
      rail(-halfX, -halfZ, -halfX, halfZ);
      rail(halfX, -halfZ, halfX, halfZ);
      if (y < floor) rail(-halfX, halfZ, halfX, halfZ);
      else {
        rail(-halfX, halfZ, -.35, halfZ);
        rail(.35, halfZ, halfX, halfZ);
      }
    }

    const bottom = baseAt(0, ladderEnd);
    const ladderHeight = (z: number) => THREE.MathUtils.lerp(floor, bottom,
      THREE.MathUtils.clamp((z - ladderTop) / (ladderEnd - ladderTop), 0, 1));
    for (const side of [-1, 1]) {
      const x = side * ladderWidth;
      frame.beam(point(x, baseAt(x, ladderEnd) - .12, ladderEnd), point(x, floor + .40, ladderTop - .25), .086, .087, ladderWood);
    }
    const rungCount = Math.ceil((floor - bottom) / .265);
    for (let i = 1; i <= rungCount; i++) {
      const t = i / (rungCount + 1);
      const y = THREE.MathUtils.lerp(bottom - .04, floor + .03, t);
      const z = THREE.MathUtils.lerp(ladderEnd, ladderTop - .04, t);
      frame.beam(point(-ladderWidth, y, z), point(ladderWidth, y, z), .085, .064, braceWood, { snow: .51 });
    }
    frame.finish();

    const toLocal = (x: number, z: number) => ({ x: c*(x-site.x)-s*(z-site.z), z: s*(x-site.x)+c*(z-site.z) });
    return { building, site, floor, ladderHeight, toLocal, base: building.position.y };
  });

  const bridgeHeight = lake.level + bridge.rise;
  const bridgeStart = bridge.z - bridge.length / 2;
  const bridgeEnd = bridge.z + bridge.length / 2;
  const footbridge = builder(group, towerWood);
  const bridgeBoards = 25;
  for (let i = 0; i < bridgeBoards; i++) {
    const spacing = bridge.length / bridgeBoards;
    const z = bridgeStart + (i + .5) * spacing;
    footbridge.box(bridge.x, bridgeHeight - .045, z, bridge.width, .09, spacing - .008, pale, { snow: .86 });
  }
  for (const side of [-1, 1]) {
    const x = bridge.x + side * (bridge.width / 2 - .08);
    const railStart = bridgeStart + .40, railEnd = bridgeEnd - .40;
    const railHeight = bridgeHeight + .84;
    footbridge.box(x, bridgeHeight - .16, bridge.z, .17, .23, bridge.length);
    for (const z of [railStart, bridge.z, railEnd]) {
      const base = z === bridge.z ? bridgeHeight - .24 : heightAt(x, z) - .24;
      footbridge.box(x, (base + railHeight) / 2, z, .14, railHeight - base, .14, brown, { snow: .90 });
    }
    footbridge.box(x, railHeight, bridge.z, .13, .10, railEnd - railStart + .14, pale, { snow: .95 });
    footbridge.box(x, bridgeHeight + .41, bridge.z, .09, .09, railEnd - railStart, pale, { snow: .57 });
  }
  footbridge.finish();

  function step(x: number,z: number,feet: number): number | null {
    const ground = heightAt(x,z);
    const onPier = x >= dock.x && x <= dock.x+dock.length && Math.abs(z-dock.z) <= dock.width*.50-.07;
    if (onPier && dockHeight(x) <= feet+stepLimit) return Math.max(ground,dockHeight(x));
    const bridgeOffset = Math.abs(x - bridge.x);
    if (z >= bridgeStart && z <= bridgeEnd && bridgeOffset <= bridge.width / 2 + .04) {
      const atRail = z >= bridgeStart + .33 && z <= bridgeEnd - .33 && bridgeOffset > bridge.width / 2 - .18;
      if (atRail) return null;
      if (bridgeOffset < bridge.width / 2 - .10 && bridgeHeight <= feet + stepLimit) {
        return Math.max(ground, bridgeHeight);
      }
    }
    if (waterRatio(x,z) < 1.012) return null;
    for (const tower of views) {
      if (Math.hypot(x-tower.site.x, z-tower.site.z) > ladderEnd + 1) continue;
      const p = tower.toLocal(x, z);
      const floor = tower.base + tower.floor;
      const width = Math.abs(p.x);
      const inLadderOpening = width < ladderWidth + .04;
      if (p.z >= ladderTop && p.z <= ladderEnd && width < ladderWidth + .19) {
        const tread = tower.base + tower.ladderHeight(p.z);
        if (inLadderOpening) return tread <= feet + stepLimit ? Math.max(ground, tread) : null;
        if (feet > tread - .27) return null;
      }
      if (width < deckWidth + .18 && Math.abs(p.z) < deckDepth + .18 && feet >= floor - .35) {
        if (width > deckWidth - .17 || p.z < -deckDepth + .17 || (p.z > deckDepth - .16 && !inLadderOpening)) return null;
        return Math.max(ground, floor);
      }
    }
    return ground <= feet+stepLimit ? ground : null;
  }

  return {
    group, step,
    preview(id: string) {
      if (id === 'dock') return dockGroup.clone();
      if (id === 'tower') return views[0].building.clone();
      return null;
    },
    setAssets(assets: AssetSettings) {
      dockWood.color.set(assets.dockTint);
      towerWood.color.set(assets.towerTint);
      topWood.color.set(assets.roofTint).multiply(towerWood.color);
      towerWood.roughness = topWood.roughness = dockWood.roughness = assets.woodRoughness / 100;
    },
  };
}
