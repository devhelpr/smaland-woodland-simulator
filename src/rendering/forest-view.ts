import * as THREE from 'three';
import type { LoadingProgress } from '../ui/shell';
import { createWorld } from '../world/create-world';
import { heightAt, lake } from '../world/terrain';
import { auroraDefaults } from './aurora';
import { makeColorGrade } from './color-grade';
import { makeEnvironment } from './environment';
import { moonDirection } from './night-sky';
import { afterglowDirection, highCloudDefaults } from './high-clouds';
import { makePipeline } from './pipeline';
import { makeSky } from './sky';
import { makeSnow } from './snow';
import { makeAirShadow } from './volumetric-light';
import { weather, type EnvironmentSettings, type NightMode, type Quality, type Setting, type SkyMode, type WeatherPreset } from './weather';

/** Full direct sunlight. The remaining light arrives through the environment map. */
export const sunStrength = 4.3;

interface NightLight {
  /** Moonlight, or the brightest part of the twilight sky. */
  key: string; strength: number; direction: THREE.Vector3;
  fill: string; fillStrength: number; environment: number;
  fog: string;
}
const moonlight: NightLight = {
  key: '#d4e2ff', strength: 1.05, direction: moonDirection,
  // The sky supplies part of the fill as image-based light. Starlight alone is too dim to walk by.
  fill: '#a0b6d6', fillStrength: .37, environment: 1.6,
  fog: '#101a2b',
};
const nightLights: Record<NightMode, NightLight> = {
  clearNight: moonlight,
  aurora: { ...moonlight, fill: '#94c6ca', environment: 2 },
  noctilucent: { ...moonlight, key: '#a8cdf0', strength: .85, fill: '#8fb2d8', fillStrength: .55, environment: 2, fog: '#152438' },
  nacreous: {
    key: '#ffc3a6', strength: .7, direction: afterglowDirection,
    fill: '#a8b8d4', fillStrength: .5, environment: 1.5,
    fog: '#303c50',
  },
};
type Position = { x: number; z: number };
export type RunnerView = {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; sun: THREE.DirectionalLight; readonly travel: number;
};

export async function makeForestView(app: HTMLElement, canvas: HTMLCanvasElement,
  progress: LoadingProgress, waitForPaint: () => Promise<void>) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const exposure = 1.22;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const colorGrade = makeColorGrade(renderer);
  const pipeline = makePipeline(renderer, colorGrade);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2('#aab5a5', .022);
  scene.fog = fog;
  const sunDirection = new THREE.Vector3();
  const skydome = makeSky(renderer, sunDirection);
  const environment = makeEnvironment(renderer, skydome.dome, skydome.setCapture);
  const runnerEnvironment = environment.backdrop({ zenith: '#b9cbd6', horizon: '#93a08c', ground: '#35311f' });
  const studioEnvironment = environment.backdrop({ zenith: '#aeb8c4', horizon: '#8b8d88', ground: '#4b4740', softbox: 1.6 });
  // Mist gathers above the water and in low ground.
  const hazeShape = new THREE.Vector2(lake.level, .055);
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
  const airShadow = makeAirShadow(renderer);
  const airCenter = new THREE.Vector3();
  let airShadowDirty = true;
  scene.add(skydome.dome, ambientLight, sun, sun.target, moon, moon.target);

  const camera = new THREE.PerspectiveCamera(64, 1, .068, 148);
  camera.rotation.order = 'YXZ';

  const world = await createWorld(sunDirection, sun.color, progress, waitForPaint);
  const { uniforms, culling, forest, forestFloor, terrain, structures, water } = world;
  const snow = makeSnow();
  scene.add(terrain.group, forest.group, forestFloor.group, water.surface, structures.group, camera);

  const imageSize = new THREE.Vector2();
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
    pipeline.resize();
    water.resize(reflectionSize, Math.max(.1, camera.aspect));
  }

  function updateShadow(player: Position, { config, preset, skyMode }: EnvironmentSettings, inAdventure: boolean) {
    previousShadowX = player.x;
    previousShadowZ = player.z;
    const mood = weather[inAdventure ? 'goldenHour' : preset];
    const elevation = THREE.MathUtils.degToRad(inAdventure ? mood.settings.sun : config.sun);
    const { azimuth } = mood;
    sunDirection.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
    // Center the shadow map higher and farther into the light at low sun angles.
    const light = skyMode === 'day' ? sun : moon;
    const direction = skyMode === 'day' ? sunDirection : nightLights[skyMode].direction;
    const reach = (1 - direction.y) * 23;
    light.target.position.set(player.x + direction.x * reach, 6, player.z - 7 + direction.z * reach);
    light.position.copy(light.target.position).addScaledVector(direction, 64);
    renderer.shadowMap.needsUpdate = true;
    airShadow.aim(airCenter.set(player.x, heightAt(player.x, player.z), player.z), direction);
    airShadowDirty = true;
  }

  function applyLighting(mood: WeatherPreset, atmosphere: WeatherPreset['settings'], skyMode: SkyMode) {
    environment.invalidate();
    const nightMode = skyMode !== 'day';
    skydome.setMode(skyMode);
    snow.setNight(nightMode);
    sun.visible = !nightMode;
    moon.visible = nightMode;
    if (skyMode !== 'day') {
      const night = nightLights[skyMode];
      sun.intensity = 0;
      moon.color.set(night.key);
      moon.intensity = night.strength;
      ambientLight.color.set(night.fill);
      ambientLight.groundColor.set('#555868');
      ambientLight.intensity = night.fillStrength;
      scene.environmentIntensity = night.environment;
      fog.color.set(night.fog);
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
    sun.intensity = sunStrength * light * peak;
    water.setLight(light * peak);
    const fill = mood.ambient * (.56 + .44 * THREE.MathUtils.smoothstep(atmosphere.sun, 0, 27));
    // Keep a small hemisphere term for light that bounces between the trees.
    ambientLight.intensity = fill * THREE.MathUtils.lerp(.46, .22, THREE.MathUtils.smoothstep(atmosphere.sun, 6, 29));
    // A low sun leaves most of the sky dim, so expose the environment for the shaded forest floor.
    scene.environmentIntensity = fill * THREE.MathUtils.lerp(2.1, .78, THREE.MathUtils.smoothstep(atmosphere.sun, 6, 29));
  }

  function applyEnvironment(settings: EnvironmentSettings, player: Position, inAdventure: boolean, changed?: Setting) {
    const { config, preset, skyMode } = settings;
    if (!changed || changed in auroraDefaults || changed in highCloudDefaults) {
      skydome.setAurora(config);
      skydome.setHighClouds(config);
      if (changed) {
        environment.invalidate();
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
    // Temporal accumulation adds sub-pixel detail, so the upper levels need fewer shaded pixels than MSAA did.
    const ratio = { low: .82, balanced: 1.04, high: 1.44 }[quality];
    renderer.setPixelRatio(Math.min(devicePixelRatio, ratio));
    pipeline.setQuality(quality);
    skydome.setQuality(quality);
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
    if (shadowChanged) renderer.shadowMap.needsUpdate = airShadowDirty = true;
  }

  function advanceTime(delta: number) {
    uniforms.time.value += delta;
  }

  function setWinter(enabled: boolean) {
    uniforms.snow.value = Number(enabled);
    forestFloor.setWinter(enabled);
    water.invalidateReflection();
  }

  function render(delta: number, player: Position, settings: EnvironmentSettings, inAdventure: boolean,
    preview?: (draw: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void) => void) {
    if (skydome.update(uniforms.wind.value, delta)) {
      environment.invalidate();
      water.invalidateReflection();
    }
    renderer.toneMappingExposure = exposure;
    if (preview) {
      preview((previewScene, previewCamera) => {
        previewScene.environment = studioEnvironment;
        previewScene.environmentIntensity = .8;
        pipeline.render({ scene: previewScene, camera: previewCamera, delta, time: uniforms.time.value });
      });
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
    terrain.stream();
    forest.stream();
    if (Math.hypot(previousShadowX - player.x, previousShadowZ - player.z) > 8) updateShadow(player, settings, inAdventure);
    snow.update(uniforms.snow.value > 0, camera, delta, uniforms.wind.value);
    scene.environment = environment.update(delta);
    // Sunlit snow reflects several times more light than the forest floor. Expose for it, or its relief clips to white.
    if (sun.visible) {
      renderer.toneMappingExposure /= 1 + 1.25 * uniforms.snow.value * sun.intensity / sunStrength * Math.max(sunDirection.y, 0);
    }
    camera.updateWorldMatrix(true, false);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    culling.update(camera, renderer.getDrawingBufferSize(imageSize).y, water.inView(camera) ? lake.level : null);
    // Draw the two shadow maps in separate frames to spread the work.
    const drawAirShadow = airShadowDirty && renderer.shadowMap.enabled && !renderer.shadowMap.needsUpdate;
    culling.castShadows(renderer.shadowMap.enabled && (renderer.shadowMap.needsUpdate || drawAirShadow));
    pipeline.render({
      scene, camera, delta, light: settings.nightMode ? moon : sun, airShadow: airShadow.shadow,
      scattering: settings.nightMode ? .5 : weather[inAdventure ? 'goldenHour' : settings.preset].scattering,
      night: settings.nightMode, time: uniforms.time.value, waterLevel: lake.level, hazeShape, overlay: snow.layer,
      prepare() {
        if (drawAirShadow) {
          airShadow.render(scene, camera);
          airShadowDirty = false;
        }
        water.prepareReflection(renderer, scene, camera);
      },
    });
    culling.castShadows(false);
  }

  function renderRunner({ scene, camera: runnerCamera, sun: light, travel }: RunnerView, delta: number) {
    if (runnerCamera.aspect !== camera.aspect || runnerCamera.fov !== camera.fov) {
      runnerCamera.aspect = camera.aspect;
      runnerCamera.fov = camera.fov;
      runnerCamera.updateProjectionMatrix();
    }
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMappingExposure = exposure;
    scene.environment = runnerEnvironment;
    scene.environmentIntensity = .62;
    pipeline.render({ scene, camera: runnerCamera, delta, light, scattering: .3, travel });
  }

  return {
    renderer, scene, camera, world, skydome, sunDirection, sun,
    resize, updateShadow, applyEnvironment, applyQuality, invalidateAssets, advanceTime, setWinter, render, renderRunner,
  };
}
