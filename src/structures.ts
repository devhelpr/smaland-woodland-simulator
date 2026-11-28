import * as THREE from 'three';
import type { AssetSettings } from './assets';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dock, towerApproach, towers } from './landmarks';
import { heightAt, lake, lakeRatio, randomFrom } from './terrain';

const stepLimit = .43;
const stairWidth = .58;
const deckEdge = 1.22;

export function makeStructures(wood: THREE.Texture, woodNormal: THREE.Texture) {
  const group = new THREE.Group();
  const timber = new THREE.MeshStandardMaterial({
    map: wood, normalMap: woodNormal, normalScale: new THREE.Vector2(.28,.28),
    vertexColors: true, roughness: .91,
  });
  const dockWood = timber.clone();
  const roof = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .91, metalness: .08,
  });
  const brown = new THREE.Color('#c7bbae');
  const pale = new THREE.Color('#e0d9ca');
  const charcoal = new THREE.Color('#514d45');
  const rng = randomFrom(1731);

  function builder(parent: THREE.Group, woodMaterial = timber) {
    const boards: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [];
    const add = (geo: THREE.BufferGeometry, tone: THREE.Color, steel = false) => {
      const shade = tone.clone().multiplyScalar(.80+rng()*.29);
      const colors: number[] = [];
      for (let i = 0; i < geo.attributes.position.count; i++) colors.push(shade.r,shade.g,shade.b);
      geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      (steel ? metal : boards).push(geo);
    };
    const box = (x: number,y: number,z: number,sx: number,sy: number,sz: number, color = brown, tilt = 0, steel = false) => {
      const geo = new THREE.BoxGeometry(sx,sy,sz);
      if (tilt) geo.rotateZ(tilt);
      add(geo.translate(x,y,z),color,steel);
    };
    const beam = (a: THREE.Vector3,b: THREE.Vector3,sx: number,sz: number,color = brown) => {
      const direction = b.clone().sub(a);
      const geo = new THREE.BoxGeometry(sx,direction.length(),sz);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize()));
      const center = a.clone().lerp(b,.5);
      add(geo.translate(center.x,center.y,center.z),color);
    };
    const finish = () => {
      for (const [parts,material] of [[boards,woodMaterial],[metal,roof]] as const) {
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
    pier.box(x,y-.043,dock.z,plankSize-.008,.085,dock.width,pale,angle);
    if (i%4 === 0) {
      for (const sign of [-1,1]) pier.box(x,y+.002,dock.z + sign*.50,.019,.009,.022,charcoal,0,true);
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
      pier.box(x,(top+base)/2,z,.17,top-base,.18);
      pier.box(x,top-.13,z,.184,.045,.192,charcoal,0,true);
    }
  }
  pier.finish();

  const views = towers.map(site => {
    const building = new THREE.Group();
    building.position.set(site.x,heightAt(site.x,site.z),site.z);
    building.rotation.y = site.angle;
    group.add(building);
    const frame = builder(building);
    const floor = site.height;
    const localToWorld = (x: number,z: number) => ({
      x: site.x + Math.cos(site.angle)*x + Math.sin(site.angle)*z,
      z: site.z - Math.sin(site.angle)*x + Math.cos(site.angle)*z,
    });
    const baseAt = (x: number,z: number) => {
      const p = localToWorld(x,z);
      return heightAt(p.x,p.z)-building.position.y;
    };

    for (const sx of [-1,1]) {
      for (const sz of [-1,1]) {
        const x = sx*1.33, z = sz*1.36;
        frame.beam(new THREE.Vector3(x,baseAt(x,z)-.30,z),new THREE.Vector3(sx*1.045,floor-.08,sz*1.045),.19,.19);
        frame.box(sx*1.045,floor+1.03,sz*1.045,.14,2.15,.14);
      }
      const under = Math.max(baseAt(sx*1.2,1.19),baseAt(sx*1.2,-1.19))+.38;
      frame.beam(new THREE.Vector3(sx*1.2,under,-1.25),new THREE.Vector3(sx*1.045,floor-.46,1.07),.09,.12);
      frame.beam(new THREE.Vector3(sx*1.2,under,1.25),new THREE.Vector3(sx*1.045,floor-.46,-1.07),.09,.12);
      frame.box(sx*1.02,floor-.19,0,.15,.22,2.55);
    }
    frame.beam(new THREE.Vector3(-1.19,baseAt(-1.19,-1.21)+.45,-1.22),new THREE.Vector3(1.05,floor-.35,-1.05),.10,.11);
    frame.beam(new THREE.Vector3(1.19,baseAt(1.19,-1.21)+.45,-1.22),new THREE.Vector3(-1.05,floor-.35,-1.05),.10,.11);
    for (let i = 0; i < 12; i++) frame.box(0,floor-.065,-1.126+i*.204,2.52,.13,.196,pale);

    // Open sight lines below the eaves, with horizontal weathered cladding on the sheltered models.
    for (const side of [-1,1]) {
      for (let i = 0; i < 5; i++) {
        const y = floor+.14+i*.168;
        frame.box(side*1.16,y,0,.085,.159,2.43);
        frame.box(side*.895,y,1.19,.57,.159,.085);
        if (site.enclosed) frame.box(0,y+.84,-1.19,2.43,.159,.085);
      }
    }
    for (let i = 0; i < 5; i++) frame.box(0,floor+.14+i*.168,-1.19,2.43,.159,.085);
    for (const side of [-1,1]) {
      frame.box(side*.67,floor+2.02,0,1.57,.11,2.91,charcoal,-side*.23,true);
      for (let i=0;i<11;i++) frame.box(side*.67,floor+2.083,-1.345+i*.269,1.57,.022,.021,charcoal,-side*.23,true);
    }
    frame.box(0,floor+2.23,0,.22,.075,2.98,charcoal,0,true);

    const stairTop = 1.20, stairEnd = towerApproach;
    const bottom = baseAt(0,stairEnd);
    const count = Math.ceil((floor-bottom)/.203);
    const run = (stairEnd-stairTop)/count;
    const rise = (floor-bottom)/count;
    const stairHeight = (z: number) => floor - Math.floor(THREE.MathUtils.clamp((z-stairTop)/run,0,count))*rise;
    for (let i = 0; i < count; i++) {
      frame.box(0,floor-i*rise-.063,stairTop+(i+.5)*run,1.19,.126,run-.008,pale);
    }
    for (const side of [-1,1]) {
      const x = side*.605;
      frame.beam(new THREE.Vector3(x,bottom-.11,stairEnd),new THREE.Vector3(x,floor-.16,stairTop),.12,.16);
      frame.beam(new THREE.Vector3(x,bottom+.76,stairEnd),new THREE.Vector3(x,floor+.82,stairTop),.08,.09);
      for (let i = 0; i <= 3; i++) {
        const z = THREE.MathUtils.lerp(stairTop,stairEnd,i/3);
        frame.box(x,stairHeight(z)+.35,z,.083,.84,.083);
      }
    }
    frame.finish();

    const toLocal = (x: number,z: number) => ({
      x: Math.cos(site.angle)*(x-site.x)-Math.sin(site.angle)*(z-site.z),
      z: Math.sin(site.angle)*(x-site.x)+Math.cos(site.angle)*(z-site.z),
    });
    return { building,site,floor,stairTop,stairEnd,stairHeight,toLocal,base: building.position.y };
  });

  function step(x: number,z: number,feet: number): number | null {
    const ground = heightAt(x,z);
    const onPier = x >= dock.x && x <= dock.x+dock.length && Math.abs(z-dock.z) <= dock.width*.50-.07;
    if (onPier && dockHeight(x) <= feet+stepLimit) return Math.max(ground,dockHeight(x));
    if (lakeRatio(x,z) < 1.012) return null;
    for (const tower of views) {
      if (Math.hypot(x-tower.site.x,z-tower.site.z) > towerApproach+1) continue;
      const p = tower.toLocal(x,z);
      const floor = tower.base+tower.floor;
      const xDistance = Math.abs(p.x);
      if (p.z >= tower.stairTop && p.z <= tower.stairEnd+.01) {
        const tread = tower.base+tower.stairHeight(p.z);
        if (xDistance < stairWidth-.10 && tread <= feet+stepLimit) return Math.max(ground,tread);
        if (xDistance >= stairWidth-.10 && xDistance < stairWidth+.18 && feet > tread-.29) return null;
      }
      if (xDistance < deckEdge+.14 && p.z > -deckEdge-.13 && p.z < tower.stairTop+.17 && feet >= floor-.34) {
        if (xDistance > deckEdge-.18 || p.z < -deckEdge+.18 || (p.z > tower.stairTop-.16 && xDistance >= stairWidth-.10)) return null;
        return Math.max(ground,floor);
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
      timber.color.set(assets.towerTint);
      roof.color.set(assets.roofTint);
      timber.roughness = dockWood.roughness = assets.woodRoughness / 100;
    },
  };
}
