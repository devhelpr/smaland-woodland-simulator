import { MathUtils } from 'three';
import type { EnvironmentTheme } from '../ui/environment-theme';
import type { Habitat } from '../vegetation/habitat';
import { dock, erratics, towers } from '../world/landmarks';
import { bridge, heightAt, noise, pathDistance, waterRatio, WORLD_SIZE } from '../world/terrain';
import type { AdventureMarker } from './adventure/adventure';

const halfWorld = WORLD_SIZE / 2;
const rasterSize = 608;
const spacing = WORLD_SIZE / rasterSize;
const { clamp, lerp, smoothstep } = MathUtils;

type RGB = readonly [number, number, number];
type MapPalette = { land: RGB; trail: RGB; water: RGB; snow: RGB };
const palettes: Record<EnvironmentTheme, MapPalette> = {
  morning: { land: [44, 65, 43], trail: [205, 179, 119], water: [38, 100, 127], snow: [196, 209, 210] },
  day: { land: [49, 80, 46], trail: [224, 201, 143], water: [35, 115, 145], snow: [211, 221, 225] },
  goldenHour: { land: [88, 65, 42], trail: [239, 191, 131], water: [58, 90, 119], snow: [222, 198, 180] },
  overcast: { land: [53, 65, 61], trail: [186, 175, 148], water: [54, 91, 109], snow: [181, 196, 206] },
  autumn: { land: [106, 65, 39], trail: [241, 191, 121], water: [48, 86, 118], snow: [216, 189, 169] },
  night: { land: [26, 43, 61], trail: [154, 171, 194], water: [43, 84, 150], snow: [117, 145, 180] },
  aurora: { land: [22, 53, 52], trail: [157, 191, 176], water: [45, 80, 150], snow: [125, 171, 170] },
  noctilucent: { land: [27, 48, 66], trail: [160, 184, 200], water: [48, 98, 152], snow: [122, 156, 186] },
  nacreous: { land: [55, 50, 71], trail: [213, 184, 188], water: [78, 88, 146], snow: [172, 162, 190] },
};
const snowTrail: RGB = [57, 47, 40];
const shallowTint: RGB = [39, 29, 28];
const landmarkColor = '#f5cc89';
const rockColor = '#d2d6cc';
const bridgeColor = '#fae4ba';
const objectiveColor = '#fff1a1';
const markerOutline = '#18211c';

function terrainRaster(habitat: Habitat) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = rasterSize;
  const context = canvas.getContext('2d')!;
  const raster = context.createImageData(rasterSize, rasterSize);
  const heights = new Float32Array(rasterSize * rasterSize);
  const landDetail = new Float32Array(rasterSize * rasterSize * 3);
  const trailCover = new Float32Array(rasterSize * rasterSize);
  const waterCover = new Float32Array(rasterSize * rasterSize);
  const shallows = new Float32Array(rasterSize * rasterSize);
  const coordinate = (pixel: number) => (pixel + .5) * spacing - halfWorld;

  for (let row = 0; row < rasterSize; row++) {
    for (let col = 0; col < rasterSize; col++) {
      heights[row * rasterSize + col] = heightAt(coordinate(col), coordinate(row));
    }
  }

  for (let row = 0; row < rasterSize; row++) {
    for (let col = 0; col < rasterSize; col++) {
      const index = row * rasterSize + col;
      const x = coordinate(col), z = coordinate(row);
      const y = heights[index];
      const shore = waterRatio(x, z);
      const shade = heights[row * rasterSize + Math.max(0, col - 1)]
        - heights[Math.max(0, row - 1) * rasterSize + col];
      const { damp, shade: canopy, slope } = habitat.sample(x, z);
      const grain = noise(x * .21, z * .21) * 3;
      const altitude = clamp(y / 29, 0, 1);
      const relief = clamp(shade * 17, -21, 22) + altitude * 29 + grain;
      const contour = y > 2 && Math.abs(y - Math.round(y / 5) * 5) < .18 ? 8 : 0;
      const clearing = (1 - smoothstep(shore, 1.06, 1.43)) * 22 - canopy * 12;
      const detail = relief + clearing - contour;
      landDetail[index * 3] = landDetail[index * 3 + 2] = detail + slope * 24;
      landDetail[index * 3 + 1] = detail + damp * 11;
      trailCover[index] = 1 - smoothstep(pathDistance(x, z), .52, 1.45);
      waterCover[index] = 1 - smoothstep(shore, .97, 1.045);
      shallows[index] = smoothstep(shore, .50, 1.02);
      raster.data[index * 4 + 3] = 255;
    }
  }

  function recolor(land: RGB, trail: RGB, water: RGB, snow: boolean) {
    const reliefScale = snow ? .55 : 1;
    for (let index = 0; index < trailCover.length; index++) {
      for (let channel = 0; channel < 3; channel++) {
        const ground = land[channel] + landDetail[index * 3 + channel] * reliefScale;
        const depth = water[channel] + shallows[index] * shallowTint[channel];
        raster.data[index * 4 + channel] = lerp(lerp(ground, trail[channel], trailCover[index]), depth, waterCover[index]);
      }
    }
    context.putImageData(raster, 0, 0);
  }

  return { canvas, recolor };
}

export function makeMinimap(canvas: HTMLCanvasElement, toggle: HTMLButtonElement, habitat: Habitat) {
  const raster = terrainRaster(habitat);
  const context = canvas.getContext('2d')!;
  const size = 200;
  context.scale(canvas.width / size, canvas.height / size);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  let overview = false;
  let previousX = Infinity, previousZ = Infinity, previousYaw = Infinity;
  let previousMarker: AdventureMarker | undefined;
  const map = canvas.closest<HTMLElement>('.minimap')!;
  let currentTheme: EnvironmentTheme | undefined;
  let currentSnow = false;

  function setTheme(theme: EnvironmentTheme, snow: boolean) {
    if (theme === currentTheme && snow === currentSnow) return;
    currentTheme = theme;
    currentSnow = snow;
    const palette = palettes[theme];
    const trail = snow ? snowTrail : palette.trail;
    raster.recolor(snow ? palette.snow : palette.land, trail, palette.water, snow);
    map.style.setProperty('--map-trail', `rgb(${trail.join(' ')})`);
    map.style.setProperty('--map-water', `rgb(${palette.water.join(' ')})`);
    previousX = Infinity;
  }

  function toggleView() {
    overview = !overview;
    toggle.setAttribute('aria-pressed', String(overview));
    previousX = Infinity;
  }
  toggle.addEventListener('click', toggleView);

  function update(x: number, z: number, yaw: number, target?: AdventureMarker) {
    if (x === previousX && z === previousZ && yaw === previousYaw && target === previousMarker) return;
    previousX = x;
    previousZ = z;
    previousYaw = yaw;
    previousMarker = target;

    const span = overview ? WORLD_SIZE : 144;
    const origin = (position: number) => clamp(position - span / 2, -halfWorld, halfWorld - span);
    const left = origin(x), top = origin(z);
    const mapX = (worldX: number) => (worldX - left) * size / span;
    const mapZ = (worldZ: number) => (worldZ - top) * size / span;
    context.drawImage(raster.canvas, (left + halfWorld) / spacing, (top + halfWorld) / spacing, span / spacing, span / spacing, 0, 0, size, size);

    function mark(worldX: number, worldZ: number, symbol: string, color: string, fontSize: number) {
      const px = mapX(worldX), pz = mapZ(worldZ);
      if (px < 0 || px > size || pz < 0 || pz > size) return;
      context.font = `bold ${fontSize}px system-ui`;
      context.strokeStyle = markerOutline;
      context.lineWidth = 3;
      context.strokeText(symbol, px, pz);
      context.fillStyle = color;
      context.fillText(symbol, px, pz);
    }
    for (const rock of erratics) mark(rock.x, rock.z, '◆', rockColor, 8);
    for (const tower of towers) mark(tower.x, tower.z, '▲', landmarkColor, 13);
    mark(dock.x + dock.length / 2, dock.z, '■', landmarkColor, 11);
    mark(bridge.x, bridge.z, '▥', bridgeColor, 13);
    if (target) mark(target.x, target.z, target.symbol, objectiveColor, 20);

    context.save();
    context.translate(clamp(mapX(x), 8, size - 8), clamp(mapZ(z), 8, size - 8));
    context.rotate(-yaw);
    context.beginPath();
    context.moveTo(0, -8);
    context.lineTo(5.3, 5.5);
    context.lineTo(0, 3.2);
    context.lineTo(-5.3, 5.5);
    context.closePath();
    context.fillStyle = '#f7f9c9';
    context.strokeStyle = markerOutline;
    context.lineWidth = 2.7;
    context.stroke();
    context.fill();
    context.restore();
  }

  return { update, toggleView, setTheme };
}
