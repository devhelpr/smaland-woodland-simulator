import * as THREE from 'three';
import { addMicroSurface, roughnessFromColor } from '../../rendering/surface-maps';
import { randomFrom, type SurfaceMaps } from '../../world/terrain';

export type AdventureSurfaces = {
  rock: SurfaceMaps;
  moss: SurfaceMaps;
  bark: THREE.Texture;
  barkNormal: THREE.Texture;
  barkRough: THREE.Texture;
  featherMoss: THREE.Texture;
};

function paintedTexture(paint: (context: CanvasRenderingContext2D, random: () => number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d')!;
  paint(context, randomFrom(731));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export function makeAdventureMaterials(surfaces: AdventureSurfaces) {
  const { rock, moss, bark, barkNormal, barkRough, featherMoss } = surfaces;
  const stone = new THREE.MeshStandardMaterial({
    map: rock.color, normalMap: rock.normal, roughnessMap: rock.roughness, roughness: .98,
    color: '#a5a3a0', normalScale: new THREE.Vector2(.85, .85),
  });
  const mossy = new THREE.MeshStandardMaterial({
    map: featherMoss, normalMap: moss.normal, roughnessMap: moss.roughness, roughness: 1,
    color: '#bdc99a', normalScale: new THREE.Vector2(.9, .9),
  });
  const wood = new THREE.MeshStandardMaterial({
    map: bark, normalMap: barkNormal, roughnessMap: barkRough, color: '#a49b91', roughness: 1,
    normalScale: new THREE.Vector2(1.15, 1.15),
  });
  const splitWood = new THREE.MeshStandardMaterial({
    map: bark, normalMap: barkNormal, roughnessMap: barkRough, color: '#c9a47e', roughness: .95,
  });

  const patina = paintedTexture((ctx, random) => {
    const color = ctx.createLinearGradient(0, 0, 0, 256);
    color.addColorStop(0, '#d8a65d');
    color.addColorStop(.23, '#aa7745');
    color.addColorStop(.68, '#756347');
    color.addColorStop(1, '#b48a53');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 42; i++) {
      const x = random() * 256, y = random() * 256, radius = 5 + random() * 21;
      for (const center of [x - 256, x, x + 256]) {
        const patch = ctx.createRadialGradient(center, y, 0, center, y, radius);
        patch.addColorStop(0, i % 3 ? '#557966b0' : '#2e4a3d9c');
        patch.addColorStop(1, '#55796600');
        ctx.fillStyle = patch;
        ctx.fillRect(center - radius, y - radius, radius * 2, radius * 2);
      }
    }
    for (let i = 0; i < 1700; i++) {
      const x = random() * 256, y = random() * 256;
      const width = 1 + random() * 10, height = .5 + random() * 3;
      const tone = random();
      ctx.fillStyle = tone < .42 ? '#3e694d42' : tone < .67 ? '#15180f3e' : '#f7d7873d';
      ctx.fillRect(x, y, width, height);
      ctx.fillRect(x - 256, y, width, height);
    }
  });
  const patinaRough = roughnessFromColor(patina, .5, 1);
  const brass = new THREE.MeshStandardMaterial({
    map: patina, bumpMap: patina, bumpScale: .01, roughnessMap: patinaRough, metalness: .72, roughness: .62,
  });
  const trim = new THREE.MeshStandardMaterial({
    map: patina, roughnessMap: patinaRough, color: '#ffe1a3', metalness: .78, roughness: .5,
  });
  addMicroSurface(trim, 'pores', 5, .25);
  const smoke = paintedTexture((ctx, random) => {
    const color = ctx.createLinearGradient(0, 0, 0, 256);
    color.addColorStop(0, '#c9e9eb');
    color.addColorStop(.22, '#617876');
    color.addColorStop(.65, '#91a5a0');
    color.addColorStop(1, '#3b4a43');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 135; i++) {
      ctx.fillStyle = i % 3 ? '#d0f1dc1a' : '#2c382c28';
      ctx.fillRect(random() * 256, random() * 256, 1 + random() * 3, 3 + random() * 44);
    }
  });
  const glass = new THREE.MeshStandardMaterial({
    map: smoke, color: '#b7cfba', transparent: true, opacity: .35, depthWrite: false,
    roughness: .14, metalness: 0, side: THREE.DoubleSide,
  });
  addMicroSurface(glass, 'pores', 2, .12);

  const striations = paintedTexture((ctx, random) => {
    const color = ctx.createLinearGradient(0, 0, 0, 256);
    color.addColorStop(0, '#ffffff');
    color.addColorStop(.18, '#bcc3c5');
    color.addColorStop(.55, '#67747d');
    color.addColorStop(.77, '#dfe7e7');
    color.addColorStop(1, '#51626b');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 460; i++) {
      ctx.fillStyle = i % 4 ? '#edf6f42c' : '#22343a52';
      ctx.fillRect(random() * 256, random() * 256, .5 + random() * 3, 5 + random() * 78);
    }
    for (let i = 0; i < 15; i++) {
      const y = random() * 256;
      ctx.strokeStyle = i % 2 ? '#f2f5e775' : '#203d4b82';
      ctx.lineWidth = i % 3 === 0 ? 2 : .7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(81, y - 9);
      ctx.lineTo(135, y + 3);
      ctx.lineTo(256, y - 19);
      ctx.stroke();
    }
  });

  const striationsRough = roughnessFromColor(striations, .55, 1);
  function mineral(color: string, intensity: number) {
    return new THREE.MeshStandardMaterial({
      color, map: striations, emissive: color, emissiveMap: striations, emissiveIntensity: intensity,
      bumpMap: striations, bumpScale: .005, roughnessMap: striationsRough, roughness: .38, metalness: .14, vertexColors: true,
    });
  }
  const liveLight = mineral('#ffb744', 1.65);
  const deadLight = mineral('#694238', .025);
  return { stone, mossy, wood, splitWood, brass, trim, glass, mineral, liveLight, deadLight };
}
