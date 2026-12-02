import * as THREE from 'three';
import type { AssetSettings } from '../assets/settings';
import { surfaceNoiseGLSL } from '../world/terrain';
import { auroraDefaults, auroraGLSL, type AuroraTuning } from './aurora';
import { moonDirection, nightSkyGLSL } from './night-sky';
import { apparentSolarElevation, calculateSkyCoefficients, sampleSolarRadiance, solarRadius } from './sky-radiance';
import type { SkyMode } from './weather';

export interface SkyPalette {
  cloudLight: string;
  cloudShadow: string;
}

export interface SkyTuning {
  sunGlow: number;
  upperDarkness: number;
  horizonWarmth: number;
}

export function makeSky(sunDirection: THREE.Vector3) {
  let cloudDrift = 1;
  let auroraSpeed = auroraDefaults.auroraSpeed / 100;
  const uniforms = {
    cloudScale: { value: 1 }, cloudFeather: { value: 1 }, cloudVariant: { value: 0 },
    cloudTint: { value: new THREE.Color() },
    sunDirection: { value: sunDirection },
    moonDirection: { value: moonDirection },
    night: { value: false },
    showAurora: { value: false },
    auroraTime: { value: 0 },
    auroraBrightness: { value: auroraDefaults.auroraBrightness / 100 },
    auroraWidth: { value: auroraDefaults.auroraWidth / 100 },
    auroraRays: { value: auroraDefaults.auroraRays / 100 },
    auroraViolet: { value: auroraDefaults.auroraViolet / 100 },
    sunGlow: { value: .5 },
    upperDarkness: { value: .6 },
    horizonWarmth: { value: .4 },
    cloudCover: { value: .4 },
    cloudOffset: { value: new THREE.Vector2() },
    skyCoefficients: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) },
    solarRadiance: { value: new THREE.Color() },
    solarDisk: { value: new THREE.Vector2() },
    directLight: { value: 0 },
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
      varying vec3 skyDirection;
      uniform vec3 sunDirection;
      uniform bool night;
      uniform float sunGlow, upperDarkness, horizonWarmth, cloudCover, directLight;
      uniform vec2 cloudOffset, solarDisk;
      uniform float cloudScale, cloudFeather, cloudVariant;
      uniform vec3 cloudTint;
      uniform vec3 skyCoefficients[10], solarRadiance, cloudLight, cloudShadow;
      ${surfaceNoiseGLSL}
      ${auroraGLSL}
      ${nightSkyGLSL}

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

      vec2 cloudCoordinates(vec3 ray) {
        // Stereographic projection preserves the local proportions of shapes on the sky dome.
        return ray.xz / (1.0 + ray.y) * (9.2 * cloudScale);
      }

      float cloudDensity(vec2 p) {
        return cloudNoise(p) + (surfaceNoise(p*4.9)-.5)*.061;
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
          vec2 skyPoint = cloudCoordinates(ray);
          vec2 shift = cloudVariant * vec2(.433,.237);
          vec2 p = skyPoint + cloudOffset + shift + vec2(2.8,4.1);
          vec2 warp = vec2(surfaceNoise(p * .55), surfaceNoise(p * .55 + vec2(13.1, 7.2)));
          p += (warp - .5) * .58;
          float density = cloudDensity(p);
          float cutoff = mix(.81, .26, cloudCover);
          float cloud = smoothstep(cutoff - .016*cloudFeather, cutoff + .054*cloudFeather, density);
          float horizonFade = smoothstep(.012, mix(.20,.108,dusk), height);
          vec3 lightRay = normalize(ray + (sunDirection - vec3(0.0,.24*dusk,0.0))*.09);
          float shadow = cloudDensity(p + cloudCoordinates(lightRay) - skyPoint);
          float edgeLight = clamp(.55 + (density - shadow) * 6.4, .0, 1.0);
          float thickness = smoothstep(cutoff-.012, cutoff + .19, density);
          vec3 ambientCloud = cloudShadow * mix(.43, .81, 1.0-dusk) * cloudTint;
          vec3 litCloud = cloudLight * cloudTint * (.33 + solarRadiance * directLight * 1.22);
          float irradiance = edgeLight * (1.0 - mix(.40,.57,dusk)*thickness);
          vec3 cloudColor = mix(ambientCloud, litCloud, irradiance);
          cloudColor *= mix(vec3(1.0), horizonTint, .46);
          float rim = (1.0-thickness)*(1.0-thickness) * (.26 + .74*edgeLight);
          cloudColor += solarRadiance * directLight * (.38*halo + .19*dusk*pow(towardSun, 6.0)) * rim;
          cloudColor = mix(skyColor, cloudColor, smoothstep(.012,mix(.23,.16,dusk),height));
          float cloudOpacity = cloud * horizonFade;
          skyColor = mix(skyColor, cloudColor, cloudOpacity);
          transmission -= cloudOpacity * (.50 + .50*thickness);

          vec2 upperLayer = skyPoint * 1.29 + cloudOffset*.54 + shift + vec2(17.2,3.1);
          float wisps = smoothstep(.60,.77,cloudNoise(upperLayer)) * (1.0-cloud);
          skyColor = mix(skyColor, mix(ambientCloud,litCloud,.78), wisps * horizonFade * min(.19, cloudCover));
        }

        skyColor += solarRadiance * disk * light * transmission * mix(4.0, 8.0, limb);
        return skyColor;
      }

      void main() {
        vec3 ray = normalize(skyDirection);
        gl_FragColor = vec4(night ? nightRadiance(ray) : dayRadiance(ray), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMaterial);
  // Render after the forest so the depth buffer masks the cloud shader under opaque geometry.
  dome.renderOrder = 1000;
  dome.frustumCulled = false;

  return {
    dome,
    solarRadiance: uniforms.solarRadiance.value,
    setMode(mode: SkyMode) {
      uniforms.night.value = mode !== 'day';
      uniforms.showAurora.value = mode === 'aurora';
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
      uniforms.cloudFeather.value = assets.cloudSoftness / 100;
      uniforms.cloudVariant.value = assets.cloudVariation;
      uniforms.cloudTint.value.set(assets.cloudTint);
    },
    setAtmosphere(palette: SkyPalette, cloudCover: number, tuning: SkyTuning, elevation: number, turbidity: number, directLight: number) {
      calculateSkyCoefficients(uniforms.skyCoefficients.value, elevation, turbidity);
      sampleSolarRadiance(uniforms.solarRadiance.value, elevation, turbidity);
      const radius = THREE.MathUtils.radToDeg(solarRadius);
      const upper = apparentSolarElevation(elevation + radius);
      const lower = apparentSolarElevation(elevation - radius);
      uniforms.solarDisk.value.set(THREE.MathUtils.degToRad((upper + lower) * .5), (upper - lower) / (2 * radius));
      uniforms.directLight.value = directLight;
      uniforms.cloudCover.value = cloudCover;
      uniforms.sunGlow.value = tuning.sunGlow;
      uniforms.upperDarkness.value = tuning.upperDarkness;
      uniforms.horizonWarmth.value = tuning.horizonWarmth;
      uniforms.cloudLight.value.set(palette.cloudLight);
      uniforms.cloudShadow.value.set(palette.cloudShadow);
    },
    update(wind: number, delta: number) {
      if (uniforms.showAurora.value) uniforms.auroraTime.value += delta * auroraSpeed;
      uniforms.cloudOffset.value.x += delta * wind * cloudDrift * .053;
      uniforms.cloudOffset.value.y += delta * wind * cloudDrift * .019;
    },
  };
}
