import { MathUtils } from 'three';
import type { Habitat } from '../vegetation/habitat';
import { dock, erratics, towers } from '../world/landmarks';
import { bridge, heightAt, noise, pathDistance, waterRatio, WORLD_SIZE } from '../world/terrain';
import type { AdventureMarker } from './adventure/adventure';

const halfWorld = WORLD_SIZE / 2;
const rasterSize = 608;
const spacing = WORLD_SIZE / rasterSize;
const { clamp, lerp, smoothstep } = MathUtils;

function terrainRaster(habitat: Habitat) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = rasterSize;
  const context = canvas.getContext('2d')!;
  const raster = context.createImageData(rasterSize, rasterSize);
  const heights = new Float32Array(rasterSize * rasterSize);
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
      const trail = 1 - smoothstep(pathDistance(x, z), .52, 1.45);
      const water = 1 - smoothstep(shore, .97, 1.045);
      const shallow = smoothstep(shore, .50, 1.02);
      const i = index * 4;
      raster.data[i] = lerp(lerp(44 + relief + clearing + slope * 24 - contour, 205, trail), 38 + shallow * 39, water);
      raster.data[i + 1] = lerp(lerp(65 + relief + clearing + damp * 11 - contour, 179, trail), 100 + shallow * 29, water);
      raster.data[i + 2] = lerp(lerp(43 + relief + clearing + slope * 24 - contour, 119, trail), 127 + shallow * 28, water);
      raster.data[i + 3] = 255;
    }
  }
  context.putImageData(raster, 0, 0);
  return canvas;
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
    context.drawImage(raster, (left + halfWorld) / spacing, (top + halfWorld) / spacing, span / spacing, span / spacing, 0, 0, size, size);

    function mark(worldX: number, worldZ: number, symbol: string, color: string, fontSize: number) {
      const px = mapX(worldX), pz = mapZ(worldZ);
      if (px < 0 || px > size || pz < 0 || pz > size) return;
      context.font = `bold ${fontSize}px system-ui`;
      context.strokeStyle = '#18211c';
      context.lineWidth = 3;
      context.strokeText(symbol, px, pz);
      context.fillStyle = color;
      context.fillText(symbol, px, pz);
    }
    for (const rock of erratics) mark(rock.x, rock.z, '◆', '#d2d6cc', 8);
    for (const tower of towers) mark(tower.x, tower.z, '▲', '#f5cc89', 13);
    mark(dock.x + dock.length / 2, dock.z, '■', '#f5cc89', 11);
    mark(bridge.x, bridge.z, '▥', '#fae4ba', 13);
    if (target) mark(target.x, target.z, target.symbol, '#fff1a1', 20);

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
    context.strokeStyle = '#202a1d';
    context.lineWidth = 2.7;
    context.stroke();
    context.fill();
    context.restore();
  }

  return { update, toggleView };
}
