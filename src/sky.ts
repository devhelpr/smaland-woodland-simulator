import * as THREE from 'three';
import type { AssetSettings } from './assets';
import { surfaceNoiseGLSL } from './terrain';

export interface SkyPalette {
  horizon: string;
  zenith: string;
  glow: string;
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
  const uniforms = {
    cloudScale: { value: 1 }, cloudFeather: { value: 1 }, cloudVariant: { value: 0 },
    cloudTint: { value: new THREE.Color() },
    sunDirection: { value: sunDirection },
    sunGlow: { value: .5 },
    upperDarkness: { value: .6 },
    horizonWarmth: { value: .4 },
    cloudCover: { value: .4 },
    cloudOffset: { value: new THREE.Vector2() },
    horizon: { value: new THREE.Color() },
    zenith: { value: new THREE.Color() },
    glow: { value: new THREE.Color() },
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
      uniform float sunGlow, upperDarkness, horizonWarmth, cloudCover;
      uniform vec2 cloudOffset;
      uniform float cloudScale, cloudFeather, cloudVariant;
      uniform vec3 cloudTint;
      uniform vec3 horizon, zenith, glow, cloudLight, cloudShadow;
      ${surfaceNoiseGLSL}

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

      void main() {
        vec3 ray = normalize(skyDirection);
        float height = max(ray.y, 0.0);
        float sunAlignment = clamp(dot(ray, sunDirection), 0.0, 1.0);
        float dusk = 1.0 - smoothstep(.055, .42, sunDirection.y);
        float light = pow(sunGlow, .8);
        float towardSun = pow(sunAlignment, 4.0);
        float falloff = mix(2.4, 10.0, upperDarkness);
        float skyHeight = (1.0 - exp(-height * falloff)) / (1.0 - exp(-falloff));
        vec3 upperSky = zenith * mix(1.08, .30, upperDarkness);
        vec3 horizonColor = horizon * mix(vec3(1.0), vec3(.77,.87,1.04), dusk * (1.0-towardSun));
        vec3 orange = vec3(.86, .233, .046);
        float warmBand = horizonWarmth * exp(-height * 8.5) * mix(.65, 1.0, dusk) * (.58 + .42*towardSun);
        vec3 skyColor = mix(horizonColor, upperSky, skyHeight);
        skyColor = mix(skyColor, orange, warmBand);
        skyColor *= mix(1.0, .64, smoothstep(0.0, .68, max(-ray.y, 0.0)));

        // Low-angle light adds a warm band and falls off toward the cooler upper sky.
        float horizonGlow = exp(-height*6.8);
        float sunsetBand = exp(-abs(height-sunDirection.y*.59)*9.6);
        vec3 sunlight = mix(glow, glow*vec3(1.0,.86,.54), dusk*.58);
        float sunHaze = pow(sunAlignment, 9.0) * (.24 + .76*horizonGlow);
        skyColor += sunlight * light * (dusk * sunsetBand * (.05 + .32*towardSun)
          + sunHaze * (.27 + .34*dusk) + pow(sunAlignment, 360.0)*.65);

        float solarDistance = sqrt(max(0.0, 2.0*(1.0-sunAlignment)));
        float radius = mix(.0067,.0115,dusk);
        float edge = clamp(fwidth(solarDistance)*.77, .00045, .002);
        float disk = (1.0 - smoothstep(radius-edge, radius+edge, solarDistance)) * smoothstep(.0,.015,height);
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
          vec3 ambientCloud = mix(cloudShadow, cloudShadow*.84, dusk) * cloudTint;
          vec3 litCloud = mix(cloudLight, cloudLight*vec3(1.10,.94,.76), dusk*light) * cloudTint;
          float irradiance = edgeLight * (1.0 - mix(.49,.70,dusk)*thickness) * (.42 + .58*light);
          vec3 cloudColor = mix(ambientCloud, litCloud, irradiance);
          cloudColor = mix(cloudColor, orange, warmBand * .28);
          float rim = (1.0-thickness)*(1.0-thickness) * (.26 + .74*edgeLight);
          cloudColor += sunlight * light * (sunHaze*.69 + dusk*towardSun*.38) * rim;
          cloudColor = mix(skyColor, cloudColor, smoothstep(.012,mix(.23,.16,dusk),height));
          float cloudOpacity = cloud * horizonFade;
          skyColor = mix(skyColor, cloudColor, cloudOpacity);
          transmission -= cloudOpacity * (.50 + .50*thickness);

          vec2 upperLayer = skyPoint * 1.29 + cloudOffset*.54 + shift + vec2(17.2,3.1);
          float wisps = smoothstep(.60,.77,cloudNoise(upperLayer)) * (1.0-cloud);
          skyColor = mix(skyColor, mix(ambientCloud,litCloud,.78), wisps * horizonFade * min(.19, cloudCover));
        }

        vec3 solarColor = mix(vec3(1.0,.96,.85), vec3(1.0,.63,.25), dusk);
        skyColor += solarColor * disk * light * transmission * 5.0;
        gl_FragColor = vec4(skyColor, 1.0);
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
    setAssets(assets: AssetSettings) {
      cloudDrift = assets.cloudDrift / 100;
      uniforms.cloudScale.value = 100 / assets.cloudSize;
      uniforms.cloudFeather.value = assets.cloudSoftness / 100;
      uniforms.cloudVariant.value = assets.cloudVariation;
      uniforms.cloudTint.value.set(assets.cloudTint);
    },
    setAtmosphere(palette: SkyPalette, cloudCover: number, tuning: SkyTuning) {
      uniforms.cloudCover.value = cloudCover;
      uniforms.sunGlow.value = tuning.sunGlow;
      uniforms.upperDarkness.value = tuning.upperDarkness;
      uniforms.horizonWarmth.value = tuning.horizonWarmth;
      uniforms.horizon.value.set(palette.horizon);
      uniforms.zenith.value.set(palette.zenith);
      uniforms.glow.value.set(palette.glow);
      uniforms.cloudLight.value.set(palette.cloudLight);
      uniforms.cloudShadow.value.set(palette.cloudShadow);
    },
    update(wind: number, delta: number) {
      uniforms.cloudOffset.value.x += delta * wind * cloudDrift * .053;
      uniforms.cloudOffset.value.y += delta * wind * cloudDrift * .019;
    },
  };
}
