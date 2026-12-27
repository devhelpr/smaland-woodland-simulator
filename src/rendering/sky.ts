import * as THREE from 'three';
import type { AssetSettings } from '../assets/settings';
import { surfaceNoiseGLSL } from '../world/terrain';
import { surfaceOutputGLSL } from './shader-library';
import { cloudMapGLSL, makeClouds } from './clouds';
import { auroraDefaults, auroraGLSL, type AuroraTuning } from './aurora';
import { afterglowDirection, highCloudDefaults, highCloudGLSL, type HighCloudTuning } from './high-clouds';
import { moonDirection, nightSkyGLSL } from './night-sky';
import { apparentSolarElevation, calculateSkyCoefficients, sampleSolarRadiance, solarRadius } from './sky-radiance';
import type { Quality, SkyMode } from './weather';

export interface SkyPalette {
  cloudLight: string;
  cloudShadow: string;
}

export interface SkyTuning {
  sunGlow: number;
  upperDarkness: number;
  horizonWarmth: number;
}

export function makeSky(renderer: THREE.WebGLRenderer, sunDirection: THREE.Vector3) {
  const clouds = makeClouds(renderer, sunDirection);
  const cloudTint = new THREE.Color(1, 1, 1);
  let cloudDrift = 1;
  let mode: SkyMode = 'day';
  let highClouds: HighCloudTuning = { ...highCloudDefaults };
  let auroraSpeed = auroraDefaults.auroraSpeed / 100;
  const uniforms = {
    ...clouds.uniforms,
    cloudScale: { value: 1 }, cloudVariant: { value: 0 },
    cloudTint: { value: cloudTint },
    sunDirection: { value: sunDirection },
    moonDirection: { value: moonDirection },
    night: { value: false },
    showAurora: { value: false },
    auroraTime: { value: 0 },
    auroraBrightness: { value: auroraDefaults.auroraBrightness / 100 },
    auroraWidth: { value: auroraDefaults.auroraWidth / 100 },
    auroraRays: { value: auroraDefaults.auroraRays / 100 },
    auroraViolet: { value: auroraDefaults.auroraViolet / 100 },
    showNoctilucent: { value: false },
    showNacreous: { value: false },
    highCloudTime: { value: 0 },
    highCloudBrightness: { value: 1 },
    noctilucentRipples: { value: highCloudDefaults.noctilucentRipples / 100 },
    nacreousIridescence: { value: highCloudDefaults.nacreousIridescence / 100 },
    afterglowDirection: { value: afterglowDirection },
    sunGlow: { value: .5 },
    upperDarkness: { value: .6 },
    horizonWarmth: { value: .4 },
    cloudCover: { value: .4 },
    cloudOffset: { value: new THREE.Vector2() },
    skyCoefficients: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) },
    solarRadiance: { value: new THREE.Color() },
    solarDisk: { value: new THREE.Vector2() },
    directLight: { value: 0 },
    capture: { value: false },
    captureLight: { value: new THREE.Color() },
    cloudLight: { value: new THREE.Color() },
    cloudShadow: { value: new THREE.Color() },
  };
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 skyDirection;

      void main() {
        skyDirection = position;
        vec4 clipPosition = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clipPosition.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      ${surfaceOutputGLSL}
      varying vec3 skyDirection;
      uniform bool capture;
      uniform vec3 captureLight;
      uniform vec3 sunDirection;
      uniform bool night;
      uniform float sunGlow, upperDarkness, horizonWarmth, cloudCover, directLight;
      uniform vec2 cloudOffset, solarDisk;
      uniform float cloudScale, cloudVariant;
      uniform vec3 cloudTint;
      uniform vec3 skyCoefficients[10], solarRadiance, cloudLight, cloudShadow;
      ${surfaceNoiseGLSL}
      ${auroraGLSL}
      ${cloudMapGLSL}

      float cloudNoise(vec2 p) {
        mat2 twist = mat2(.84, -.54, .54, .84);
        float detail = 0.0;
        float amplitude = .53;
        for (int i = 0; i < 5; i++) {
          detail += amplitude * surfaceNoise(p);
          p = twist * p * 2.07 + vec2(14.1, 5.3);
          amplitude *= .48;
        }
        return detail;
      }

      ${highCloudGLSL}
      ${nightSkyGLSL}

      vec2 cloudCoordinates(vec3 ray) {
        // Stereographic projection preserves the local proportions of shapes on the sky dome.
        return ray.xz / (1.0 + ray.y) * (9.2 * cloudScale);
      }

      vec3 skyRadiance(float height, float sunAlignment) {
        float gamma = acos(sunAlignment);
        float rayleigh = sunAlignment * sunAlignment;
        vec3 asymmetry = skyCoefficients[8];
        vec3 mie = (1.0 + rayleigh) /
          pow(max(vec3(.0001), 1.0 + asymmetry*asymmetry - 2.0*asymmetry*sunAlignment), vec3(1.5));
        vec3 horizon = 1.0 + skyCoefficients[0] * exp(skyCoefficients[1] / (height + .01));
        vec3 scattering = skyCoefficients[2] + skyCoefficients[3] * exp(skyCoefficients[4] * gamma)
          + skyCoefficients[5] * rayleigh + skyCoefficients[6] * mie + skyCoefficients[7] * sqrt(height);
        return max(vec3(0.0), horizon * scattering * skyCoefficients[9]);
      }

      vec3 dayRadiance(vec3 ray) {
        float height = max(ray.y, 0.0);
        float sunAlignment = clamp(dot(ray, sunDirection), -1.0, 1.0);
        float dusk = 1.0 - smoothstep(.055, .42, sunDirection.y);
        float light = pow(sunGlow, .8);
        float towardSun = max(sunAlignment, 0.0);
        float warmBand = horizonWarmth * exp(-height * 7.5) * mix(.48, 1.0, dusk) * (.42 + .58*towardSun);
        vec3 horizonTint = mix(vec3(1.0), vec3(1.06, .69, .38), warmBand);
        vec3 skyColor = skyRadiance(height, sunAlignment) * .038;
        // Fit the wide radiance range into the forest exposure while preserving chromaticity.
        skyColor /= 1.0 + dot(skyColor, vec3(.2126, .7152, .0722)) * .90;
        skyColor *= horizonTint * (1.0 - upperDarkness * .62 * smoothstep(.04, .70, height));
        skyColor *= mix(1.0, .42, smoothstep(0.0, .68, max(-ray.y, 0.0)));

        vec2 sunBearing = normalize(sunDirection.xz) * cos(solarDisk.x);
        vec3 apparentSun = vec3(sunBearing.x, sin(solarDisk.x), sunBearing.y);
        vec3 delta = ray - apparentSun;
        delta.y /= solarDisk.y;
        float solarDistance = length(delta);
        float radius = ${solarRadius.toFixed(8)};
        float edge = clamp(fwidth(solarDistance)*.7, .0001, .003);
        float disk = (1.0 - smoothstep(radius-edge, radius+edge, solarDistance)) * step(0.0, ray.y);
        float limb = sqrt(max(0.0, 1.0 - pow(solarDistance / radius, 2.0)));
        float halo = pow(max(dot(ray, apparentSun), 0.0), 480.0);
        skyColor += solarRadiance * light * halo * .16;
        float transmission = 1.0;

        if (height > .012 && cloudCover > 0.0) {
          float horizonFade = smoothstep(.012, mix(.20,.108,dusk), height);
          vec4 clouds = cloudsAt(ray);

          // Thin ice clouds above the volumetric layer.
          vec2 upperLayer = cloudCoordinates(ray) * 1.29 + cloudOffset*.54 + cloudVariant * vec2(.433,.237) + vec2(17.2,3.1);
          float wisps = smoothstep(.60,.77,cloudNoise(upperLayer));
          vec3 wispColor = mix(cloudShadow * .6, cloudLight * (.33 + solarRadiance * directLight * 1.22), .78) * cloudTint;
          skyColor = mix(skyColor, wispColor, wisps * horizonFade * min(.19, cloudCover));

          // Distant clouds fade into the color of the air in front of them.
          vec3 cloudColor = clouds.rgb * mix(vec3(1.0), horizonTint, .46);
          cloudColor = mix(skyColor * clouds.a, cloudColor, smoothstep(.012,mix(.23,.16,dusk),height));
          skyColor = mix(skyColor, skyColor * (1.0 - clouds.a) + cloudColor, horizonFade);
          transmission -= clouds.a * horizonFade;
        }

        if (!capture) skyColor += solarRadiance * disk * light * transmission * mix(4.0, 8.0, limb);
        return skyColor;
      }

      // Surround image-based light with the tree line and forest floor.
      vec3 forestSurround(vec3 ray, vec3 sky) {
        vec2 bearing = normalize(ray.xz + vec2(.0001, 0.0));
        float treeline = .10 + .20 * surfaceNoise(bearing * 5.0 + 20.0);
        float cover = .86 * (1.0 - smoothstep(treeline, treeline + .30, ray.y));
        vec3 trees = captureLight * vec3(.052, .064, .034);
        vec3 floorLight = captureLight * vec3(.088, .078, .048);
        return mix(sky, mix(floorLight, trees, smoothstep(-.12, .12, ray.y)), ray.y < 0.0 ? 1.0 : cover);
      }

      void main() {
        vec3 ray = normalize(skyDirection);
        vec3 radiance = night ? nightRadiance(ray) : dayRadiance(ray);
        if (capture) radiance = forestSurround(ray, radiance);
        gl_FragColor = vec4(radiance, 1.0);
        surfaceTarget = vec4(0.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMaterial);
  // Render after the forest so the depth buffer masks the cloud shader under opaque geometry.
  dome.renderOrder = 1000;
  dome.frustumCulled = false;

  let sunHeight = 1;
  function lightClouds() {
    const { solarRadiance, directLight, cloudLight, cloudShadow, cloudCover } = uniforms;
    clouds.settings.cover = cloudCover.value;
    // A closed cloud deck glows evenly from above. A low sun leaves the bright sky as the main source.
    const deck = THREE.MathUtils.smoothstep(cloudCover.value, .6, .9);
    const dusk = 1 - THREE.MathUtils.smoothstep(sunHeight, .1, .72);
    const fill = 1.15 + .7 * deck + 1.25 * dusk;
    clouds.settings.sunlight.copy(cloudLight.value).multiply(cloudTint).multiply(solarRadiance.value).multiplyScalar(directLight.value * 1.5);
    clouds.settings.skylight.copy(cloudShadow.value).multiply(cloudTint).multiplyScalar(fill);
    // The palette does not follow the sun slider, so cap the light that a low sun can leave in the sky.
    const { r, g, b } = clouds.settings.skylight;
    const limit = .14 + .62 * THREE.MathUtils.smoothstep(sunHeight, 0, .4);
    clouds.settings.skylight.multiplyScalar(Math.min(1, limit / Math.max(.2126 * r + .7152 * g + .0722 * b, .001)));
    clouds.invalidate();
  }

  function tuneHighClouds() {
    uniforms.highCloudBrightness.value = (mode === 'nacreous' ? highClouds.nacreousBrightness : highClouds.noctilucentBrightness) / 100;
    uniforms.noctilucentRipples.value = highClouds.noctilucentRipples / 100;
    uniforms.nacreousIridescence.value = highClouds.nacreousIridescence / 100;
  }

  return {
    dome,
    /** Omits the solar and lunar disks while the image-based light is captured. */
    setCapture(active: boolean) { uniforms.capture.value = active; },
    solarRadiance: uniforms.solarRadiance.value,
    setMode(next: SkyMode) {
      mode = next;
      uniforms.night.value = mode !== 'day';
      uniforms.showAurora.value = mode === 'aurora';
      uniforms.showNoctilucent.value = mode === 'noctilucent';
      uniforms.showNacreous.value = mode === 'nacreous';
      tuneHighClouds();
      if (mode !== 'day') uniforms.captureLight.value.set('#a0b6d6').multiplyScalar(mode === 'nacreous' ? .22 : .09);
    },
    setHighClouds(tuning: HighCloudTuning) {
      highClouds = tuning;
      tuneHighClouds();
    },
    setAurora(tuning: AuroraTuning) {
      uniforms.auroraBrightness.value = tuning.auroraBrightness / 100;
      uniforms.auroraWidth.value = tuning.auroraWidth / 100;
      uniforms.auroraRays.value = tuning.auroraRays / 100;
      uniforms.auroraViolet.value = tuning.auroraViolet / 100;
      auroraSpeed = tuning.auroraSpeed / 100;
    },
    setAssets(assets: AssetSettings) {
      cloudDrift = assets.cloudDrift / 100;
      uniforms.cloudScale.value = 100 / assets.cloudSize;
      uniforms.cloudVariant.value = assets.cloudVariation;
      cloudTint.set(assets.cloudTint);
      clouds.settings.scale = uniforms.cloudScale.value;
      clouds.settings.feather = assets.cloudSoftness / 100;
      clouds.settings.variant = assets.cloudVariation;
      lightClouds();
    },
    setAtmosphere(palette: SkyPalette, cloudCover: number, tuning: SkyTuning, elevation: number, turbidity: number, directLight: number) {
      calculateSkyCoefficients(uniforms.skyCoefficients.value, elevation, turbidity);
      sampleSolarRadiance(uniforms.solarRadiance.value, elevation, turbidity);
      const radius = THREE.MathUtils.radToDeg(solarRadius);
      const upper = apparentSolarElevation(elevation + radius);
      const lower = apparentSolarElevation(elevation - radius);
      uniforms.solarDisk.value.set(THREE.MathUtils.degToRad((upper + lower) * .5), (upper - lower) / (2 * radius));
      uniforms.directLight.value = directLight;
      sunHeight = Math.sin(THREE.MathUtils.degToRad(elevation));
      uniforms.captureLight.value.copy(uniforms.solarRadiance.value).multiplyScalar(directLight * .8).addScalar(.55);
      uniforms.cloudCover.value = cloudCover;
      uniforms.sunGlow.value = tuning.sunGlow;
      uniforms.upperDarkness.value = tuning.upperDarkness;
      uniforms.horizonWarmth.value = tuning.horizonWarmth;
      uniforms.cloudLight.value.set(palette.cloudLight);
      uniforms.cloudShadow.value.set(palette.cloudShadow);
      lightClouds();
    },
    setQuality(quality: Quality) { clouds.setQuality(quality); },
    /** Returns true when the clouds have changed enough to refresh reflections and image-based light. */
    update(wind: number, delta: number) {
      if (uniforms.showAurora.value) uniforms.auroraTime.value += delta * auroraSpeed;
      if (mode === 'noctilucent') uniforms.highCloudTime.value += delta * highClouds.noctilucentSpeed / 100;
      if (mode === 'nacreous') uniforms.highCloudTime.value += delta * highClouds.nacreousSpeed / 100;
      uniforms.cloudOffset.value.x += delta * wind * cloudDrift * .053;
      uniforms.cloudOffset.value.y += delta * wind * cloudDrift * .019;
      if (uniforms.night.value) return false;
      // Wind moves the volumetric layer in meters.
      return clouds.update(delta * wind * cloudDrift * 17, delta * wind * cloudDrift * 6, delta);
    },
  };
}
