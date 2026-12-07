import * as THREE from 'three';
import type { LoadingProgress } from '../ui/shell';
import { createWorld } from '../world/create-world';
import { auroraDefaults } from './aurora';
import { makeBloom } from './bloom';
import { makeColorGrade } from './color-grade';
import { moonDirection } from './night-sky';
import { makeSky } from './sky';
import { makeSnow } from './snow';
import { weather, type EnvironmentSettings, type Quality, type Setting, type SkyMode, type WeatherPreset } from './weather';

type Position = { x: number; z: number };

export async function makeForestView(app: HTMLElement, canvas: HTMLCanvasElement,
  progress: LoadingProgress, waitForPaint: () => Promise<void>) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const colorGrade = makeColorGrade(renderer);
  const bloom = makeBloom(renderer);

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

  const camera = new THREE.PerspectiveCamera(64, 1, .068, 148);
  camera.rotation.order = 'YXZ';

  const world = await createWorld(sunDirection, sun.color, progress, waitForPaint);
  const { uniforms, forest, forestFloor, terrain, structures, water } = world;
  const snow = makeSnow();
  scene.add(terrain.group, forest.group, forestFloor.group, water.surface, structures.group, snow.flakes, camera);

  let detailDistance = 39;
  let reflectionSize = 960;
  let detailDirty = true;
  const previousDetail = new THREE.Vector3(Infinity, Infinity, Infinity);
  let previousTerrainX = Infinity, previousTerrainZ = Infinity;
  let previousShadowX = Infinity, previousShadowZ = Infinity;

  function resize() {
    const w = app.clientWidth, h = app.clientHeight;
    camera.aspect = w / Math.max(1, h);
    camera.fov = w < 650 ? 73 : 64;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    bloom.resize();
    water.resize(reflectionSize, Math.max(.1, camera.aspect));
  }

  function updateShadow(player: Position, { config, preset, nightMode }: EnvironmentSettings, inAdventure: boolean) {
    previousShadowX = player.x;
    previousShadowZ = player.z;
    const mood = weather[inAdventure ? 'goldenHour' : preset];
    const elevation = THREE.MathUtils.degToRad(inAdventure ? mood.settings.sun : config.sun);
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

  function applyLighting(mood: WeatherPreset, atmosphere: WeatherPreset['settings'], skyMode: SkyMode) {
    const nightMode = skyMode !== 'day';
    const aurora = skyMode === 'aurora';
    skydome.setMode(skyMode);
    snow.setNight(nightMode);
    sun.visible = !nightMode;
    moon.visible = nightMode;
    if (nightMode) {
      sun.intensity = 0;
      ambientLight.color.set(aurora ? '#94c6ca' : '#a0b6d6');
      ambientLight.groundColor.set('#555868');
      ambientLight.intensity = .36;
      fog.color.set('#101a2b');
      fog.density = .003 + atmosphere.fog * .00012;
      water.setLight(0, true);
      return;
    }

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

  function applyEnvironment(settings: EnvironmentSettings, player: Position, inAdventure: boolean, changed?: Setting) {
    const { config, preset, skyMode } = settings;
    if (!changed || changed in auroraDefaults) {
      skydome.setAurora(config);
      if (changed) {
        water.invalidateReflection();
        return;
      }
    }
    if (!changed || changed === 'saturation' || changed === 'vibrance') {
      colorGrade.set(config.saturation, config.vibrance);
      if (changed) return;
    }
    if (!changed || changed === 'trees') forest.treeDensity(config.trees / 100);
    if (!changed || ['moss', 'plants', 'trees'].includes(changed)) detailDirty = true;
    uniforms.moss.value = config.moss / 100;
    const mood = weather[inAdventure ? 'goldenHour' : preset];
    const atmosphere = inAdventure ? mood.settings : config;
    uniforms.wind.value = atmosphere.wind / 100;
    const autumn = preset === 'autumn';
    uniforms.autumn.value = Number(autumn);
    if (!changed || changed === 'plants') forestFloor.apply(autumn, config.plants / 100);
    applyLighting(mood, atmosphere, skyMode);
    if (!changed || changed === 'sun' || changed === 'trees') updateShadow(player, settings, inAdventure);
  }

  function applyQuality(quality: Quality, settings: EnvironmentSettings, player: Position, inAdventure: boolean) {
    const ratio = { low: .82, balanced: 1.16, high: 1.65 }[quality];
    renderer.setPixelRatio(Math.min(devicePixelRatio, ratio));
    bloom.setQuality(quality);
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
    updateShadow(player, settings, inAdventure);
    resize();
  }

  function invalidateAssets({ shadowChanged, detailChanged }: ReturnType<typeof forest.setAssets>) {
    if (detailChanged) detailDirty = true;
    if (shadowChanged) renderer.shadowMap.needsUpdate = true;
  }

  function advanceTime(delta: number) {
    uniforms.time.value += delta;
  }

  function setWinter(enabled: boolean) {
    uniforms.snow.value = Number(enabled);
    forestFloor.setWinter(enabled);
    water.invalidateReflection();
  }

  function render(delta: number, player: Position, settings: EnvironmentSettings, inAdventure: boolean, preview?: () => void) {
    skydome.update(uniforms.wind.value, delta);
    if (preview) {
      preview();
      colorGrade.apply();
      return;
    }
    if (Math.hypot(previousTerrainX-player.x,previousTerrainZ-player.z) > 10) {
      terrain.update(player.x, player.z);
      previousTerrainX = player.x;
      previousTerrainZ = player.z;
    }
    if (detailDirty || previousDetail.distanceToSquared(camera.position) > 2.6 ** 2) {
      forest.detail(camera.position, settings.config.plants / 100, settings.config.moss / 100, detailDistance);
      previousDetail.copy(camera.position);
      detailDirty = false;
    }
    if (Math.hypot(previousShadowX - player.x, previousShadowZ - player.z) > 8) updateShadow(player, settings, inAdventure);
    snow.update(uniforms.snow.value > 0, camera, delta, uniforms.wind.value);
    bloom.render(scene, camera, settings.nightMode);
    colorGrade.apply();
  }

  function renderRunner({ scene, camera: runnerCamera }: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) {
    if (runnerCamera.aspect !== camera.aspect || runnerCamera.fov !== camera.fov) {
      runnerCamera.aspect = camera.aspect;
      runnerCamera.fov = camera.fov;
      runnerCamera.updateProjectionMatrix();
    }
    renderer.shadowMap.needsUpdate = true;
    bloom.render(scene, runnerCamera, false);
    colorGrade.apply();
  }

  return {
    renderer, scene, camera, world, skydome, sunDirection, sun,
    resize, updateShadow, applyEnvironment, applyQuality, invalidateAssets, advanceTime, setWinter, render, renderRunner,
  };
}
