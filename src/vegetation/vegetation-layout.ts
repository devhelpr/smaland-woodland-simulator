import { erratics, sunsetOverlook, towers } from '../world/landmarks';
import { heightAt, moisture, noise, pathDistance, randomFrom, waterRatio, WORLD_SIZE } from '../world/terrain';
import { treeKinds } from './tree-types';

export type Specimen = { x: number; z: number; y: number; size: number; width: number; rotation: number; tone: number; rank: number };

const TAU = Math.PI * 2;
// Shares of the spruce sites that grow another species.
const pineShare = .18, birchShare = .14;
export const sectorSize = 36;
const boundary = WORLD_SIZE / 2;
export const sectorIndex = (position: number) => Math.floor(position / sectorSize);
export const isOuterSector = (ix: number, iz: number) =>
  !(ix >= -2 && ix < 2 && iz >= -2 && iz < 2) &&
  ix >= sectorIndex(-boundary) && iz >= sectorIndex(-boundary) &&
  ix <= sectorIndex(boundary) && iz <= sectorIndex(boundary);
export const keepClear = (x: number, z: number) => towers.some(t => (t.x - x)**2 + (t.z - z)**2 < 42)
  || erratics.some(r => (r.x - x)**2 + (r.z - z)**2 < (r.size*r.width*.76)**2)
  || (sunsetOverlook.x-x)**2 + (sunsetOverlook.z-z)**2 < 9;
const sunsetEast = Math.sin(sunsetOverlook.azimuth), sunsetSouth = Math.cos(sunsetOverlook.azimuth);
export const sunSightline = (x: number, z: number) => {
  const dx = x - sunsetOverlook.x, dz = z - sunsetOverlook.z;
  const distance = dx*sunsetEast + dz*sunsetSouth;
  const sideways = dx*sunsetSouth - dz*sunsetEast;
  return distance > -2 && distance < 116 && Math.abs(sideways) < 2.4 + distance*.025;
};

export function birchAt(x: number, z: number) {
  const seed = Math.imul(Math.floor(x * 4096), 407521) ^ Math.imul(Math.floor(z * 4096), 535361);
  const roll = randomFrom(seed)();
  const wet = moisture(x, z) > .58 || waterRatio(x, z) < 1.29;
  if (roll < (wet ? .48 : .20)) return treeKinds.indexOf('birchDowny');
  if (roll > .91) return treeKinds.indexOf('birchLaciniata');
  if (roll > .84 && !wet) return treeKinds.indexOf('birchErmanii');
  return treeKinds.indexOf('birch');
}

/** Hands part of the spruce sites to pine and birch, so spruces make up half of the forest. */
export function mixSpecies(x: number, z: number, kind: number) {
  if (kind !== 0) return kind;
  // Draw from the position, so changing the mix keeps every tree in place.
  const seed = Math.imul(Math.floor(x * 4096), 715827) ^ Math.imul(Math.floor(z * 4096), 268439);
  const roll = randomFrom(seed)();
  return roll < pineShare ? 1 : roll < pineShare + birchShare ? birchAt(x, z) : 0;
}

export function treeSize(kind: number, size: number) {
  const species = treeKinds[kind];
  return size * (species === 'birchDowny' ? .88 : species === 'birchErmanii' ? .93 : 1);
}

export function makeSectorLayout(ix: number, iz: number) {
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
      if (px >= maxX || pz >= maxZ || pathDistance(px,pz) < 1.8 || waterRatio(px,pz) < 1.08 || keepClear(px,pz) || sunSightline(px,pz) || local() > .74+grove*.23) continue;
      const variety = local(), kind = mixSpecies(px, pz, variety < .115 ? birchAt(px, pz) : variety < .29-grove*.10 ? 1 : 0);
      const size = local() < .18 ? 2+local()*5 : 9+local()*11+grove*1.8;
      const tree = make(px,pz,treeSize(kind, size),local(),.76+local()*.34);
      specimens[kind].push(tree);
    }
  }
  for (let i = 0; i < 29; i++) {
    const x = minX + local()*(maxX-minX), z = minZ + local()*(maxZ-minZ);
    if (pathDistance(x,z) < 1.5 || waterRatio(x,z) < 1.014 || keepClear(x,z)) continue;
    const size = .08+local()**3*2.0;
    const stone = make(x,z,size,0,1.12+local()*.65);
    stones.push({ ...stone, y: heightAt(x, z) });
  }
  return { minX, maxX, minZ, maxZ, specimens, stones };
}
