import * as THREE from 'three';
import { configureTexture, heightAt, lake, makeTerrain, pathX, SPAWN_Z, surfaceTexture, terrainMaterial, WORLD_SIZE, type SurfaceMaps } from './terrain';
import { birchTexture, makeVegetation } from './vegetation';
import { makeSky, type SkyPalette, type SkyTuning } from './sky';
import { moonDirection } from './night-sky';
import { makeLake } from './lake';
import { makeForestFloor } from './forest-floor';
import { makeStructures } from './structures';
import { sunsetOverlook, towers } from './landmarks';
import { makeAssetEditor } from './asset-editor';
import { makeAssetPreview } from './asset-preview';
import { defaultAssets, type AssetSettings } from './assets';
import { makeColorGrade } from './color-grade';
import { makeMinimap } from './minimap';
import { makeAdventure } from './adventure';

function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const icons: Record<string, string> = {
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9.2a2.9 2.9 0 1 1 4.9 2.1c-1.4 1-2 1.2-2 2.6m0 3.2h.01"/>',
  maximize: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  minimize: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
  sliders: '<path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  sunrise: '<path d="M3 18h18M5 22h14M7 18a5 5 0 0 1 10 0M12 3v5m-8 4 2 2m12 0 2-2"/>',
  sunset: '<path d="M3 18h18M6 21h12M8 18a4 4 0 0 1 8 0M12 3v5m-2-2 2 2 2-2M5 10l2 2m12-2-2 2"/>',
  water: '<path d="M3 8c2.2 0 2.2-2 4.5-2S9.8 8 12 8s2.2-2 4.5-2S18.8 8 21 8M3 13c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2M3 18c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.2-2 4.5-2 2.3 2 4.5 2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
  flashlight: '<path d="M8 3h8v4l-2 4v9a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-9L8 7Zm0 4h8m-6 7h4"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 1 1 .9-8.9 5.5 5.5 0 0 1 10.6 1.6A3.7 3.7 0 0 1 18 18Z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  leaf: '<path d="M20 4c1 8-2.5 14-8 14a6 6 0 0 1-6-6c0-5 6.5-7.5 14-8ZM4 20l9-9"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  colors: '<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>',
  reset: '<path d="M5 10a7 7 0 1 1 2.1 7.4M5 5v5h5"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  footprints: '<path d="M4 7c0-2.5 1.1-4 2.6-4 1.6 0 2.7 1.7 2.7 3.7v2.5H4.4L4 7Zm.7 5h4.1l-.3 1.8c-.2 1-1 1.7-2 1.7s-1.7-.8-1.7-1.8L4.7 12ZM15 11c0-2.5 1.1-4 2.6-4 1.6 0 2.7 1.7 2.7 3.7v2.5h-5L15 11Zm.7 5h4.1l-.3 1.8c-.2 1-1 1.7-2 1.7s-1.7-.8-1.7-1.8l-.1-1.7Z"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 6v4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 7.5-2 6-5 3 2-6 5-3Z" fill="currentColor"/>',
  pause: '<path d="M9 5v14m6-14v14"/>',
  lantern: '<path d="M9 7V5a3 3 0 0 1 6 0v2M6 8h12M6 21h12M8 8l-1 13m9-13 1 13m-5-10v7m-2-4h4"/>',
};

function drawIcon(node: HTMLElement, name: string) {
  node.querySelector('svg')?.remove();
  node.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`);
}
document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node => drawIcon(node, node.dataset.icon!));

const app = element('app');
const canvas = element<HTMLCanvasElement>('forest');
const intro = element('intro');
const notice = element('notice');
const loading = element('forest-loading');
const loadingStage = element('loading-stage');
const loadingPercent = element('loading-percent');
const loadingProgress = element<HTMLProgressElement>('loading-progress');
const walkButton = element<HTMLButtonElement>('walk');
const adventureEntry = element<HTMLButtonElement>('adventure-entry');
const adventurePlay = element<HTMLButtonElement>('adventure-play');
const adventurePulse = element<HTMLButtonElement>('adventure-pulse');
const adventureMenu = element('adventure-menu');
const adventureExit = element('adventure-exit');
const adventureTouch = element('adventure-touch-actions');
const lakeButton = element<HTMLButtonElement>('lake-view');
const sunsetButton = element<HTMLButtonElement>('sunset-view');
const towersButton = element<HTMLButtonElement>('towers-view');
const towerDialog = element<HTMLDialogElement>('tower-dialog');
const qualitySelect = element<HTMLSelectElement>('quality');
const panel = element('panel');
const assetsPanel = element('asset-panel');
const assetsButton = element('edit-assets');
let applyAssets = (_assets: AssetSettings) => {};
let previewGroup = '';
let selectPreviewGroup = (_group: string) => {};
let closeAssetPreview = () => {};
const assetEditor = makeAssetEditor(assetsPanel, values => applyAssets(values), group => {
  previewGroup = group;
  selectPreviewGroup(group);
});
const settingsButton = element('settings');
const help = element<HTMLDialogElement>('help-dialog');
const reticle = element('reticle');
const touchControls = element('touch-controls');
const nightButton = element<HTMLButtonElement>('night-mode');
const flashlightTouch = element<HTMLButtonElement>('flashlight-touch');
const flashlightHint = element('flashlight-hint');
const coarse = matchMedia('(pointer: coarse)');

type Quality = 'low' | 'balanced' | 'high';
type Preset = 'morning' | 'day' | 'goldenHour' | 'overcast' | 'autumn';
type ColorFilter = { saturation: number; vibrance: number };
interface WeatherPreset {
  settings: SkyTuning & { sun: number; light: number; turbidity: number; fog: number; clouds: number; wind: number };
  colorFilter?: ColorFilter;
  azimuth: number;
  mist: string;
  ambient: number;
  palette: SkyPalette;
}
const weather: Record<Preset, WeatherPreset> = {
  morning: {
    settings: { sun: 29, light: 57, sunGlow: 49, upperDarkness: 60, horizonWarmth: 38, turbidity: 3, fog: 35, clouds: 51, wind: 26 },
    azimuth: 2.61, mist: '#abb8a7', ambient: 1.49,
    palette: { cloudLight: '#eae8dd', cloudShadow: '#8298ad' },
  },
  day: {
    settings: { sun: 62, light: 75, sunGlow: 60, upperDarkness: 48, horizonWarmth: 12, turbidity: 2, fog: 15, clouds: 40, wind: 34 },
    azimuth: 2.61, mist: '#c6d1bd', ambient: 1.49,
    palette: { cloudLight: '#fffcf4', cloudShadow: '#90a0b5' },
  },
  goldenHour: {
    settings: { sun: 9, light: 64, sunGlow: 55, upperDarkness: 68, horizonWarmth: 76, turbidity: 3, fog: 16, clouds: 49, wind: 19 },
    azimuth: sunsetOverlook.azimuth, mist: '#d59868', ambient: 1.26,
    palette: { cloudLight: '#f4f1eb', cloudShadow: '#596477' },
  },
  overcast: {
    settings: { sun: 46, light: 22, sunGlow: 15, upperDarkness: 15, horizonWarmth: 0, turbidity: 5, fog: 48, clouds: 90, wind: 57 },
    azimuth: 2.61, mist: '#a2ada7', ambient: 1.91,
    palette: { cloudLight: '#e1e5e7', cloudShadow: '#8997a6' },
  },
  autumn: {
    settings: { sun: 11, light: 66, sunGlow: 14, upperDarkness: 85, horizonWarmth: 82, turbidity: 3, fog: 14, clouds: 43, wind: 8 },
    colorFilter: { saturation: 144, vibrance: 48 },
    azimuth: sunsetOverlook.azimuth, mist: '#d8a378', ambient: 1.36,
    palette: { cloudLight: '#f6f2ec', cloudShadow: '#637184' },
  },
};
const defaultColorFilter: ColorFilter = { saturation: 100, vibrance: 0 };
const sharedColorFilter = { ...defaultColorFilter };
const defaults = { ...weather.morning.settings, trees: 66, moss: 75, plants: 68, ...defaultColorFilter };
type Setting = keyof typeof defaults;
const config = { ...defaults };
let preset: Preset = 'morning';
let selectedPreset: Preset | null = preset;
let nightMode = false;

const fields: { key: Setting; section: 'sky' | 'weather' | 'land' | 'color'; label: string; min: number; max: number; suffix: string }[] = [
  { key: 'sun', section: 'sky', label: 'Zonhoogte', min: 0, max: 75, suffix: '°' },
  { key: 'light', section: 'sky', label: 'Direct zonlicht', min: 0, max: 100, suffix: '%' },
  { key: 'sunGlow', section: 'sky', label: 'Zonnegloed', min: 0, max: 100, suffix: '%' },
  { key: 'upperDarkness', section: 'sky', label: 'Donkerte bovenlucht', min: 0, max: 100, suffix: '%' },
  { key: 'horizonWarmth', section: 'sky', label: 'Oranje horizon', min: 0, max: 100, suffix: '%' },
  { key: 'turbidity', section: 'sky', label: 'Luchtwaas (turbiditeit)', min: 1, max: 10, suffix: '' },
  { key: 'fog', section: 'weather', label: 'Mist', min: 0, max: 100, suffix: '%' },
  { key: 'clouds', section: 'weather', label: 'Wolken', min: 0, max: 100, suffix: '%' },
  { key: 'wind', section: 'weather', label: 'Wind', min: 0, max: 100, suffix: '%' },
  { key: 'trees', section: 'land', label: 'Boomdichtheid', min: 12, max: 100, suffix: '%' },
  { key: 'moss', section: 'land', label: 'Mosbedekking', min: 0, max: 100, suffix: '%' },
  { key: 'plants', section: 'land', label: 'Onderbegroeiing', min: 0, max: 100, suffix: '%' },
  { key: 'saturation', section: 'color', label: 'Verzadiging', min: 0, max: 200, suffix: '%' },
  { key: 'vibrance', section: 'color', label: 'Vibrance', min: -100, max: 100, suffix: '%' },
];

const inputs = new Map<Setting, { input: HTMLInputElement; output: HTMLOutputElement }>();
const presetButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-preset]')];
let apply = (_changed?: Setting) => {};
let applyQuality = () => {};
let worldReady = false;

for (const { key, section, label, min, max } of fields) {
  const row = document.createElement('div');
  row.className = 'setting';
  row.innerHTML = `<label for="setting-${key}">${label}</label><output for="setting-${key}"></output>
    <input type="range" id="setting-${key}" min="${min}" max="${max}" step="1">`;
  const input = row.querySelector('input')!;
  const output = row.querySelector('output')!;
  inputs.set(key, { input, output });
  element(`${section}-settings`).append(row);
  input.addEventListener('input', () => {
    config[key] = input.valueAsNumber;
    if (section === 'sky' || section === 'weather') selectedPreset = null;
    if (key === 'saturation' || key === 'vibrance') {
      if (weather[preset].colorFilter) selectedPreset = null;
      else sharedColorFilter[key] = config[key];
    }
    sync();
    apply(key);
  });
}

function sync() {
  for (const { key, section, min, max, suffix } of fields) {
    const { input, output } = inputs.get(key)!;
    input.disabled = nightMode && (section === 'sky' || key === 'clouds');
    input.value = String(config[key]);
    input.style.setProperty('--fill', `${(config[key] - min) * 100 / (max - min)}%`);
    output.value = `${config[key]}${suffix}`;
  }
  for (const button of presetButtons) button.setAttribute('aria-pressed', String(!nightMode && button.dataset.preset === selectedPreset));
  nightButton.setAttribute('aria-pressed', String(nightMode));
  flashlightHint.hidden = flashlightTouch.hidden = !nightMode;
  sunsetButton.hidden = nightMode || (preset !== 'goldenHour' && preset !== 'autumn') || config.sun > 24;
}
sync();

nightButton.addEventListener('click', () => {
  nightMode = !nightMode;
  sync();
  apply();
});
for (const button of presetButtons) {
  button.addEventListener('click', () => {
    nightMode = false;
    preset = button.dataset.preset as Preset;
    selectedPreset = preset;
    const { settings, colorFilter } = weather[preset];
    Object.assign(config, settings, colorFilter ?? sharedColorFilter);
    sync();
    apply();
  });
}
qualitySelect.addEventListener('change', () => applyQuality());
element('reset').addEventListener('click', () => {
  nightMode = false;
  preset = selectedPreset = 'morning';
  Object.assign(config, defaults);
  Object.assign(sharedColorFilter, defaultColorFilter);
  qualitySelect.value = 'balanced';
  sync();
  applyQuality();
  apply();
});

function showAssets(open: boolean) {
  if (open) showSettings(false);
  else {
    closeAssetPreview();
    assetEditor.close();
  }
  assetsPanel.hidden = !open;
  app.classList.toggle('editing', open);
  assetsButton.classList.toggle('active', open);
  assetsButton.setAttribute('aria-expanded', String(open));
}

assetsButton.addEventListener('click', () => showAssets(assetsPanel.hidden));
element('close-assets').addEventListener('click', () => {
  showAssets(false);
  assetsButton.focus();
});

function showSettings(open: boolean) {
  if (open) showAssets(false);
  panel.hidden = !open;
  settingsButton.classList.toggle('active', open);
  settingsButton.setAttribute('aria-expanded', String(open));
}
showSettings(innerWidth > 760 && !coarse.matches);
settingsButton.addEventListener('click', () => showSettings(panel.hidden));
element('close-settings').addEventListener('click', () => {
  showSettings(false);
  settingsButton.focus();
});

let noticeTimer = 0;
function message(value: string, disappear = true) {
  clearTimeout(noticeTimer);
  notice.textContent = value;
  notice.hidden = false;
  if (disappear) noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 4600);
}

const fullscreen = element('fullscreen');
if (!document.fullscreenEnabled) fullscreen.hidden = true;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await app.requestFullscreen();
  } catch {
    message('Volledig scherm is hier niet beschikbaar.');
  }
});
document.addEventListener('fullscreenchange', () => {
  const active = Boolean(document.fullscreenElement);
  fullscreen.title = active ? 'Volledig scherm verlaten' : 'Volledig scherm';
  fullscreen.setAttribute('aria-label', fullscreen.title);
  drawIcon(fullscreen, active ? 'minimize' : 'maximize');
});

function setLoadingProgress(value: number) {
  loadingProgress.value = value;
  loadingPercent.textContent = `${value}%`;
}

function waitForPaint() {
  return new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

async function init() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const colorGrade = makeColorGrade(renderer);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2('#aab5a5', .022);
  scene.fog = fog;
  const sunDirection = new THREE.Vector3();
  const skydome = makeSky(sunDirection);
  const ambientLight = new THREE.HemisphereLight('#e4ebd9', '#756a40', 1.26);
  const sun = new THREE.DirectionalLight('#ffdaad', 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = .1;
  sun.shadow.camera.far = 135;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -29;
  sun.shadow.camera.right = sun.shadow.camera.top = 29;
  sun.shadow.normalBias = .05;
  sun.shadow.bias = -.00017;
  const moon = new THREE.DirectionalLight('#d4e2ff', 1.05);
  moon.castShadow = true;
  moon.shadow.copy(sun.shadow);
  moon.visible = false;
  scene.add(skydome.dome, ambientLight, sun, sun.target, moon, moon.target);

  loadingStage.textContent = 'Materialen laden…';
  const materials = new THREE.LoadingManager();
  materials.onProgress = (_url, loaded, total) => setLoadingProgress(Math.round(60 * loaded / total));
  const loader = new THREE.TextureLoader(materials);
  const asset = async (name: string, color: boolean, fallback: () => THREE.Texture) => {
    try {
      return configureTexture(await loader.loadAsync(`${import.meta.env.BASE_URL}textures/${name}.webp`), color);
    } catch (error) {
      console.warn(`Materiaal ${name} kon niet worden geladen.`, error);
      return fallback();
    }
  };
  const solidMap = (rgb: [number, number, number]) => {
    const data = new THREE.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
    data.needsUpdate = true;
    return configureTexture(data, false);
  };
  const neutralNormal = () => solidMap([128, 128, 255]);
  const neutralRoughness = () => solidMap([230, 230, 230]);
  const loadSurface = async (name: string, fallback: () => THREE.Texture): Promise<SurfaceMaps> => {
    const [color, normal, roughness] = await Promise.all([
      asset(name, true, fallback),
      asset(`${name}-normal`, false, neutralNormal),
      asset(`${name}-rough`, false, neutralRoughness),
    ]);
    return { color, normal, roughness };
  };
  const [floor, moss, rock, birch, bark, barkNormal, featherMoss] = await Promise.all([
    loadSurface('floor', () => surfaceTexture('floor')),
    loadSurface('moss', () => surfaceTexture('moss')),
    loadSurface('rock', () => surfaceTexture('rock')),
    loadSurface('birch', birchTexture),
    asset('bark', true, () => surfaceTexture('floor')),
    asset('bark-normal', false, neutralNormal),
    asset('smaland-feather-moss', true, () => surfaceTexture('moss')),
  ]);
  loadingStage.textContent = 'Bomen en ondergroei opbouwen…';
  setLoadingProgress(65);
  await waitForPaint();
  const uniforms = { moss: { value: .75 }, wind: { value: .26 }, time: { value: 0 }, autumn: { value: 0 } };
  const forest = makeVegetation(uniforms, { bark, barkNormal, birch, rock, moss, floor, featherMoss });
  const forestFloor = makeForestFloor();
  loadingStage.textContent = 'Landschap opbouwen…';
  setLoadingProgress(80);
  await waitForPaint();
  const water = makeLake(uniforms, sunDirection, sun.color, true);
  const mapToggle = element<HTMLButtonElement>('minimap-toggle');
  const minimap = makeMinimap(element<HTMLCanvasElement>('minimap'), mapToggle, forest.habitat);
  const ground = terrainMaterial(uniforms, floor, moss, featherMoss, rock, forest.habitat);
  const terrain = makeTerrain(ground.material);
  const structures = makeStructures(bark,barkNormal);
  scene.add(terrain.group,forest.group,forestFloor.group,water.surface,structures.group);
  const groundSample = new THREE.Mesh(new THREE.BoxGeometry(4, .42, 4), ground.material);
  groundSample.position.set(16, 0, 11);
  let lakeSample: ReturnType<typeof makeLake> | undefined;
  const assetPreview = makeAssetPreview(app, renderer, (id, foliage) => {
    if (id === 'sky') return skydome.dome.clone();
    if (id === 'soil') return groundSample;
    if (id === 'lake') {
      if (!lakeSample) {
        lakeSample = makeLake(uniforms, sunDirection, sun.color);
        lakeSample.resize(512, 1);
      }
      lakeSample.setAssets(assetEditor.values);
      lakeSample.setLight(sun.intensity / 3.7, nightMode);
      const sample = new THREE.Group();
      sample.add(lakeSample.surface, skydome.dome.clone());
      return sample;
    }
    return forest.preview(id, foliage) ?? forestFloor.preview(id) ?? structures.preview(id);
  });
  selectPreviewGroup = assetPreview.selectGroup;
  selectPreviewGroup(previewGroup);
  closeAssetPreview = () => assetPreview.setOpen(false);
  const isolateButton = element<HTMLButtonElement>('asset-isolate');
  isolateButton.addEventListener('click', () => {
    if (walking || locking) pause();
    assetPreview.setOpen(!assetPreview.visible);
  });
  const shadowAssets = ['spruceWidth', 'spruceHeight', 'pineWidth', 'pineHeight', 'birchWidth', 'birchHeight', 'stoneSize', 'boulderSize'] as const;
  let appliedAssets = defaultAssets;
  applyAssets = assets => {
    skydome.setAssets(assets);
    ground.setAssets(assets);
    const { shadowChanged, plantDensityChanged } = forest.setAssets(assets);
    forestFloor.setAssets(assets);
    water.setAssets(assets);
    structures.setAssets(assets);
    if (plantDensityChanged || assets.spruceHeight !== appliedAssets.spruceHeight
      || assets.pineHeight !== appliedAssets.pineHeight || assets.birchHeight !== appliedAssets.birchHeight) detailDirty = true;
    if (shadowChanged || shadowAssets.some(key => assets[key] !== appliedAssets[key])) renderer.shadowMap.needsUpdate = true;
    appliedAssets = assets;
    assetPreview.refresh();
  };
  const camera = new THREE.PerspectiveCamera(64, 1, .068, 148);
  camera.rotation.order = 'YXZ';
  const flashlight = new THREE.SpotLight('#fff0d9', 235, 32, Math.PI / 7, .52, 2);
  flashlight.position.set(.13, -.15, -.14);
  flashlight.target.position.set(.13, -.15, -12);
  flashlight.visible = false;
  camera.add(flashlight, flashlight.target);
  scene.add(camera);
  function setFlashlight(active: boolean) {
    flashlight.visible = active;
    flashlightTouch.setAttribute('aria-pressed', String(active));
  }
  const player = { x: 0, z: 0, feet: 0 };
  let yaw = 0, pitch = 0, stride = 0, lookAfter = 0;
  let simulatorView: (typeof player & { yaw: number; pitch: number; settingsOpen: boolean }) | undefined;
  const adventure = makeAdventure(
    element,
    (x, z, feet) => structures.step(x, z, feet) !== null && !forest.collides(x, z, config.trees / 100),
    { rock, moss, bark, barkNormal, featherMoss },
  );
  scene.add(adventure.group);
  const forestPreview = element<HTMLButtonElement>('asset-forest-view');
  const lakePreview = element<HTMLButtonElement>('asset-lake-view');
  let walking = false, locking = false, hasWalked = false, dragMode = false, walkingWithPointerLock = false;
  mapToggle.addEventListener('click', () => {
    if (walking) canvas.focus({ preventScroll: true });
  });
  let drag: { id: number; x: number; y: number } | null = null;
  let detailDistance = 39;
  let reflectionSize = 960;
  let detailDirty = true;
  applyAssets(assetEditor.values);
  const previousDetail = new THREE.Vector3(Infinity, Infinity, Infinity);
  let previousTerrainX = Infinity, previousTerrainZ = Infinity;
  let previousShadowX = Infinity, previousShadowZ = Infinity;
  let previousBearing = -1;
  const keys = new Set<string>();
  const axis = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative));

  function moveTo(viewpoint: { x: number; z: number; yaw: number; pitch: number; feet?: number }) {
    player.x = viewpoint.x;
    player.z = viewpoint.z;
    yaw = viewpoint.yaw;
    pitch = viewpoint.pitch;
    stride = 0;
    player.feet = viewpoint.feet ?? heightAt(player.x,player.z);
    camera.position.set(player.x, player.feet + 1.69, player.z);
    camera.rotation.set(pitch, yaw, 0);
  }
  function spawn() {
    moveTo({ x: pathX(SPAWN_Z), z: SPAWN_Z, yaw: -.085, pitch: -.085 });
  }
  spawn();
  forestPreview.addEventListener('click', spawn);
  lakePreview.addEventListener('click', () => moveTo(lake.viewpoint));

  function resize() {
    const w = app.clientWidth, h = app.clientHeight;
    camera.aspect = w / Math.max(1, h);
    camera.fov = w < 650 ? 73 : 64;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    water.resize(reflectionSize, Math.max(.1, camera.aspect));
  }

  function updateShadow() {
    previousShadowX = player.x;
    previousShadowZ = player.z;
    const mood = weather[simulatorView ? 'goldenHour' : preset];
    const elevation = THREE.MathUtils.degToRad(simulatorView ? mood.settings.sun : config.sun);
    const { azimuth } = mood;
    sunDirection.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
    // Center the shadow map higher and farther into the light at low sun angles.
    const light = nightMode ? moon : sun;
    const direction = nightMode ? moonDirection : sunDirection;
    const reach = (1 - direction.y) * 23;
    light.target.position.set(player.x + direction.x * reach, 6, player.z - 7 + direction.z * reach);
    light.position.copy(light.target.position).addScaledVector(direction, 64);
    renderer.shadowMap.needsUpdate = true;
  }

  function applyLighting(mood: WeatherPreset, atmosphere: WeatherPreset['settings']) {
    skydome.setNight(nightMode);
    sun.visible = !nightMode;
    moon.visible = nightMode;
    if (nightMode) {
      sun.intensity = 0;
      ambientLight.color.set('#a0b6d6');
      ambientLight.groundColor.set('#555868');
      ambientLight.intensity = .36;
      fog.color.set('#101a2b');
      fog.density = .003 + atmosphere.fog * .00012;
      water.setLight(0, true);
      return;
    }

    setFlashlight(false);
    ambientLight.color.set('#e4ebd9');
    ambientLight.groundColor.set('#756a40');
    fog.color.set(mood.mist);
    fog.density = .005 + atmosphere.fog * .00044;
    const light = (atmosphere.light / 100) ** 1.29;
    skydome.setAtmosphere(mood.palette, atmosphere.clouds / 100, {
      sunGlow: atmosphere.sunGlow / 100,
      upperDarkness: atmosphere.upperDarkness / 100,
      horizonWarmth: atmosphere.horizonWarmth / 100,
    }, atmosphere.sun, atmosphere.turbidity, light);
    const sunlight = skydome.solarRadiance;
    const peak = Math.max(sunlight.r, sunlight.g, sunlight.b);
    sun.color.copy(sunlight).multiplyScalar(1 / Math.max(peak, .001));
    sun.intensity = 3.7 * light * peak;
    water.setLight(light * peak);
    ambientLight.intensity = mood.ambient * (.56 + .44 * THREE.MathUtils.smoothstep(atmosphere.sun, 0, 27));
  }

  apply = (changed) => {
    if (!changed || changed === 'saturation' || changed === 'vibrance') {
      colorGrade.set(config.saturation, config.vibrance);
      if (changed) return;
    }
    if (!changed || changed === 'trees') forest.treeDensity(config.trees / 100);
    if (!changed || ['moss', 'plants', 'trees'].includes(changed)) detailDirty = true;
    uniforms.moss.value = config.moss / 100;
    const mood = weather[simulatorView ? 'goldenHour' : preset];
    const atmosphere = simulatorView ? mood.settings : config;
    uniforms.wind.value = atmosphere.wind / 100;
    const autumn = preset === 'autumn';
    uniforms.autumn.value = Number(autumn);
    if (!changed || changed === 'plants') forestFloor.apply(autumn, config.plants / 100);
    applyLighting(mood, atmosphere);
    if (!changed || changed === 'sun' || changed === 'trees') updateShadow();
  };
  applyQuality = () => {
    const quality = qualitySelect.value as Quality;
    const ratio = { low: .82, balanced: 1.16, high: 1.65 }[quality];
    renderer.setPixelRatio(Math.min(devicePixelRatio, ratio));
    renderer.shadowMap.enabled = quality !== 'low';
    const shadowSize = quality === 'high' ? 3072 : 2048;
    for (const { shadow } of [sun, moon]) {
      if (shadowSize === shadow.mapSize.x) continue;
      shadow.mapSize.set(shadowSize, shadowSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    detailDistance = { low: 25, balanced: 37, high: 54 }[quality];
    reflectionSize = { low: 448, balanced: 960, high: 1408 }[quality];
    detailDirty = true;
    updateShadow();
    resize();
  };

  function walkingState(active: boolean) {
    walking = active;
    app.classList.toggle('walking', active);
    reticle.hidden = !active || coarse.matches;
    touchControls.hidden = !active || !coarse.matches;
    intro.hidden = active || Boolean(simulatorView);
    if (active) {
      if (simulatorView) adventure.showPlay(player, yaw);
      else hasWalked = true;
      showAssets(false);
      showSettings(false);
      canvas.focus({ preventScroll: true });
    } else {
      keys.clear();
      drag = null;
      if (simulatorView) adventure.showMenu();
      else walkButton.lastChild!.textContent = hasWalked ? 'Hervat wandeling' : 'Begin de wandeling';
    }
  }

  function pause() {
    locking = false;
    walkingWithPointerLock = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    walkButton.disabled = false;
    adventurePlay.disabled = false;
    walkingState(false);
    if (document.activeElement === canvas) walkButton.focus({ preventScroll: true });
  }

  function dragFallback() {
    if (!locking) return;
    locking = false;
    dragMode = true;
    walkButton.disabled = false;
    adventurePlay.disabled = false;
    walkingState(true);
    message('Sleep met de muis om rond te kijken.');
  }

  function start(event: MouseEvent) {
    if (!worldReady || walking || locking) return;
    if (event.detail === 0) {
      walkingState(true);
      return;
    }
    if (coarse.matches || dragMode || !canvas.requestPointerLock) {
      if (!coarse.matches) dragMode = true;
      walkingState(true);
      return;
    }
    locking = true;
    (simulatorView ? adventurePlay : walkButton).disabled = true;
    try {
      const promise = canvas.requestPointerLock();
      promise?.catch(dragFallback);
      window.setTimeout(dragFallback, 1400);
    } catch {
      dragFallback();
    }
  }
  walkButton.addEventListener('click', start);
  adventureEntry.addEventListener('click', () => {
    if (!worldReady || walking || locking || simulatorView) return;
    clearTimeout(noticeTimer);
    notice.hidden = true;
    simulatorView = { ...player, yaw, pitch, settingsOpen: !panel.hidden };
    showSettings(false);
    app.classList.add('adventure');
    adventureTouch.hidden = element('adventure-map-key').hidden = false;
    adventure.enter();
    intro.hidden = true;
    spawn();
    apply();
  });
  adventurePlay.addEventListener('click', event => {
    if (!worldReady || !simulatorView || walking || locking) return;
    if (adventure.phase !== 'playing') {
      spawn();
      adventure.reset();
      adventure.group.visible = true;
    }
    start(event);
  });
  adventureExit.addEventListener('click', () => {
    if (!simulatorView || walking || locking) return;
    const previousView = simulatorView;
    simulatorView = undefined;
    adventure.group.visible = false;
    app.classList.remove('adventure');
    adventureMenu.hidden = element('adventure-map-key').hidden = adventureTouch.hidden = true;
    moveTo(previousView);
    showSettings(previousView.settingsOpen);
    apply();
    intro.hidden = false;
    adventureEntry.focus({ preventScroll: true });
  });
  adventureMenu.addEventListener('keydown', event => {
    if (event.code !== 'Tab') return;
    event.preventDefault();
    (document.activeElement === adventurePlay || adventurePlay.disabled ? adventureExit : adventurePlay).focus();
  });
  lakeButton.addEventListener('click', event => {
    if (!worldReady || walking || locking) return;
    moveTo(lake.viewpoint);
    start(event);
  });
  sunsetButton.addEventListener('click', event => {
    if (!worldReady || walking || locking) return;
    const { x, z, azimuth } = sunsetOverlook;
    moveTo({ x, z, yaw: Math.atan2(-Math.sin(azimuth),-Math.cos(azimuth)), pitch: -.028 });
    start(event);
  });
  towersButton.addEventListener('click', () => {
    if (!worldReady || walking || locking) return;
    towerDialog.showModal();
    element('tower-destinations').querySelector('button')?.focus();
  });
  for (const tower of towers) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = tower.name;
    button.addEventListener('click', event => {
      towerDialog.close();
      towersButton.blur();
      if (!worldReady || walking || locking) return;
      const distance = 5.1;
      const x = tower.x + Math.sin(tower.angle) * distance;
      const z = tower.z + Math.cos(tower.angle) * distance;
      const target = heightAt(tower.x, tower.z) + tower.height;
      const pitch = Math.atan2(target - heightAt(x, z) - 1.69, distance);
      moveTo({ x, z, yaw: tower.angle, pitch });
      start(event);
    });
    element('tower-destinations').append(button);
  }
  element('stop-touch').addEventListener('click', pause);
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      if (!locking) {
        document.exitPointerLock();
        return;
      }
      dragMode = false;
      locking = false;
      walkingWithPointerLock = true;
      lookAfter = performance.now() + 110;
      walkButton.disabled = false;
      adventurePlay.disabled = false;
      walkingState(true);
    } else if (walkingWithPointerLock) pause();
  });
  document.addEventListener('pointerlockerror', dragFallback);
  element('help').addEventListener('click', () => {
    if (walking) pause();
    help.showModal();
  });
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && simulatorView && (walking || locking)) pause();
  });
  canvas.addEventListener('blur', () => keys.clear());
  window.addEventListener('resize', resize);
  coarse.addEventListener('change', () => {
    if (walking) pause();
    app.classList.toggle('touch', coarse.matches);
  });
  app.classList.toggle('touch', coarse.matches);
  const walkKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
  adventurePulse.addEventListener('pointerdown', event => event.preventDefault());
  adventurePulse.addEventListener('click', () => {
    if (walking && simulatorView) adventure.pulse(player);
  });
  flashlightTouch.addEventListener('pointerdown', event => event.preventDefault());
  flashlightTouch.addEventListener('click', () => {
    if (walking && nightMode) setFlashlight(!flashlight.visible);
  });
  window.addEventListener('keydown', event => {
    if (event.code === 'Escape' && walking && document.pointerLockElement !== canvas) { pause(); return; }
    if (!walking || event.target !== canvas || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyM' && !event.repeat) { minimap.toggleView(); return; }
    if (event.code === 'KeyF' && nightMode) {
      event.preventDefault();
      if (!event.repeat) setFlashlight(!flashlight.visible);
      return;
    }
    if (event.code === 'KeyE' && simulatorView) {
      event.preventDefault();
      if (!event.repeat) adventure.pulse(player);
      return;
    }
    if (event.code === 'KeyR' && !simulatorView) { spawn(); return; }
    if (walkKeys.has(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  function look(yawChange: number, pitchChange: number) {
    yaw -= yawChange;
    pitch = THREE.MathUtils.clamp(pitch - pitchChange, -1.43, 1.43);
  }
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas && walking && performance.now() > lookAfter) {
      look(e.movementX * .0022, e.movementY * .0022);
    }
  });
  canvas.addEventListener('pointerdown', e => {
    if (!walking || document.pointerLockElement === canvas || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    look((e.clientX - drag.x) * .0039, (e.clientY - drag.y) * .0039);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(event, e => { if (drag?.id === e.pointerId) drag = null; });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-move]')) {
    const code = button.dataset.move!;
    button.addEventListener('pointerdown', e => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      keys.add(code);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(event, () => keys.delete(code));
    }
  }

  function updateCamera(delta: number, elapsed: number) {
    if (walking) {
      look(axis('ArrowRight', 'ArrowLeft') * Math.PI / 2 * delta, axis('ArrowDown', 'ArrowUp') * 1.2 * delta);
    }
    const forward = axis('KeyW', 'KeyS');
    const side = axis('KeyD', 'KeyA');
    const active = walking && Boolean(forward || side);
    let moved = false;
    if (active) {
      const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.6 : 2.65) / Math.hypot(forward, side);
      const dx = (side * Math.cos(yaw) - forward * Math.sin(yaw)) * speed * delta;
      const dz = (-side * Math.sin(yaw) - forward * Math.cos(yaw)) * speed * delta;
      const edge = WORLD_SIZE / 2 - 2;
      const density = config.trees / 100;
      const move = (px: number, pz: number) => {
        const support = structures.step(px,pz,player.feet);
        if (support === null) return false;
        // Let the walker leave a tree if density changes while standing inside its footprint.
        if (forest.collides(px,pz,density) && !forest.collides(player.x,player.z,density)) return false;
        const changed = px !== player.x || pz !== player.z;
        player.x = px;
        player.z = pz;
        player.feet = support;
        return changed;
      };
      // Short steps keep a steep ladder traversable on slower frames and while running.
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .11));
      for (let i = 0; i < steps; i++) {
        if (dx) moved = move(THREE.MathUtils.clamp(player.x + dx / steps, -edge, edge), player.z) || moved;
        if (dz) moved = move(player.x, THREE.MathUtils.clamp(player.z + dz / steps, -edge, edge)) || moved;
      }
      if (moved) stride += speed * delta * 4.15;
    }
    const bob = moved && !matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.sin(stride) * .032 : 0;
    const eye = player.feet + 1.69 + bob;
    camera.position.set(player.x, THREE.MathUtils.damp(camera.position.y, eye, 13, delta), player.z);
    camera.rotation.set(pitch, yaw, 0);
    if (walking && simulatorView) {
      adventure.update(player, yaw, delta, elapsed);
      if (adventure.phase !== 'playing') pause();
    }
    minimap.update(player.x, player.z, yaw, adventure.marker);
    const bearing = (Math.round(-THREE.MathUtils.radToDeg(yaw)) % 360 + 360) % 360;
    if (bearing !== previousBearing) {
      previousBearing = bearing;
      element('bearing').textContent = `${['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'][Math.round(bearing / 45) % 8]} · ${bearing}°`;
      element('heading').style.transform = `rotate(${-bearing}deg)`;
    }
  }

  applyQuality();
  apply();
  loadingStage.textContent = 'Eerste beeld renderen…';
  setLoadingProgress(95);
  await waitForPaint();
  let lastTime = performance.now();
  function renderFrame(now: number) {
    if (document.hidden) { lastTime = now; return; }
    const elapsed = Math.max(0, (now - lastTime) / 1000);
    const delta = Math.min(elapsed, .05);
    lastTime = now;
    uniforms.time.value += delta;
    updateCamera(delta, elapsed);
    skydome.update(uniforms.wind.value, delta);
    if (assetPreview.visible) {
      assetPreview.render();
      colorGrade.apply();
      return;
    }
    if (Math.hypot(previousTerrainX-player.x,previousTerrainZ-player.z) > 10) {
      terrain.update(player.x,player.z);
      previousTerrainX = player.x;
      previousTerrainZ = player.z;
    }
    if (detailDirty || previousDetail.distanceToSquared(camera.position) > 2.6 ** 2) {
      forest.detail(camera.position, config.plants / 100, config.moss / 100, detailDistance);
      previousDetail.copy(camera.position);
      detailDirty = false;
    }
    if (Math.hypot(previousShadowX - player.x, previousShadowZ - player.z) > 8) updateShadow();
    renderer.render(scene, camera);
    colorGrade.apply();
  }

  renderFrame(performance.now());
  setLoadingProgress(100);
  await waitForPaint();
  worldReady = true;
  walkButton.disabled = false;
  adventureEntry.disabled = false;
  lakeButton.disabled = false;
  sunsetButton.disabled = towersButton.disabled = false;
  forestPreview.disabled = lakePreview.disabled = isolateButton.disabled = false;
  app.inert = false;
  app.removeAttribute('aria-busy');
  loading.hidden = true;
  renderer.setAnimationLoop(renderFrame);

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    pause();
    worldReady = false;
    walkButton.disabled = true;
    adventureEntry.disabled = adventurePlay.disabled = true;
    lakeButton.disabled = true;
    sunsetButton.disabled = towersButton.disabled = true;
    if (towerDialog.open) towerDialog.close();
    closeAssetPreview();
    forestPreview.disabled = lakePreview.disabled = isolateButton.disabled = true;
    message('De 3D-weergave is onderbroken. Herlaad de pagina om verder te gaan.', false);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    worldReady = true;
    walkButton.disabled = false;
    adventureEntry.disabled = adventurePlay.disabled = false;
    lakeButton.disabled = false;
    sunsetButton.disabled = towersButton.disabled = false;
    forestPreview.disabled = lakePreview.disabled = isolateButton.disabled = false;
    updateShadow();
    notice.hidden = true;
  });
}

init().catch(error => {
  console.error(error);
  app.removeAttribute('aria-busy');
  element('loading-title').textContent = 'Het bos kon niet starten';
  loadingStage.textContent = 'Herlaad de pagina of open de simulator in een browser met WebGL 2.';
  loadingProgress.hidden = loadingPercent.hidden = true;
});
