import * as THREE from 'three';
import { surfaceNoiseGLSL } from './terrain';

export interface SkyPalette {
  horizon: string;
  zenith: string;
  glow: string;
  cloudLight: string;
  cloudShadow: string;
}

export function makeSky(sunDirection: THREE.Vector3) {
  const uniforms = {
    sunDirection: { value: sunDirection },
    sunStrength: { value: .7 },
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
        vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = clipPosition.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 skyDirection;
      uniform vec3 sunDirection;
      uniform float sunStrength, cloudCover;
      uniform vec2 cloudOffset;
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

      void main() {
        vec3 ray = normalize(skyDirection);
        float height = max(ray.y, 0.0);
        float sunAlignment = max(dot(ray, sunDirection), 0.0);
        float daylight = smoothstep(.0, .62, sqrt(height));
        vec3 skyColor = mix(horizon, zenith, daylight);
        skyColor = mix(skyColor, horizon * .64, smoothstep(0.0, .68, max(-ray.y, 0.0)));

        float sunHaze = pow(sunAlignment, 8.0) * (.49 + .51 * (1.0 - height));
        skyColor += glow * sunStrength * sunHaze * .47;
        float disk = smoothstep(.99973, .99992, sunAlignment);
        float corona = pow(sunAlignment, 460.0);
        skyColor += glow * sunStrength * (disk * 12.0 + corona * .95);

        // Intersect the view ray with a horizontal cloud layer, fading it into the horizon haze.
        if (height > .012 && cloudCover > 0.0) {
          vec2 p = ray.xz * (2.2 / (height + .18)) + cloudOffset;
          vec2 warp = vec2(surfaceNoise(p * .55), surfaceNoise(p * .55 + vec2(13.1, 7.2)));
          p += (warp - .5) * 1.45;
          float density = cloudNoise(p);
          float cutoff = mix(.76, .28, pow(cloudCover, .75));
          float cloud = smoothstep(cutoff - .045, cutoff + .085, density);
          float horizonFade = smoothstep(.012, .22, height);
          float shadow = cloudNoise(p + sunDirection.xz * .28);
          float edgeLight = clamp(.6 + (density - shadow) * 7.0, .0, 1.0);
          float thickness = smoothstep(cutoff + .01, cutoff + .34, density);
          vec3 cloudColor = mix(cloudShadow, cloudLight, edgeLight * (1.0 - .63 * thickness));
          cloudColor += glow * sunStrength * sunHaze * (.13 + .52 * edgeLight) * (1.0 - thickness);
          cloudColor = mix(horizon, cloudColor, smoothstep(.012, .33, height));
          skyColor = mix(skyColor, cloudColor, cloud * horizonFade);

          vec2 upperLayer = p * vec2(.48, 1.72) - cloudOffset * .35 + vec2(17.2, 3.1);
          float wisps = smoothstep(.59, .78, cloudNoise(upperLayer)) * (1.0 - cloud);
          skyColor = mix(skyColor, cloudLight, wisps * horizonFade * min(.25, cloudCover));
        }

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
    setAtmosphere(palette: SkyPalette, cloudCover: number, sunStrength: number) {
      uniforms.cloudCover.value = cloudCover;
      uniforms.sunStrength.value = sunStrength;
      uniforms.horizon.value.set(palette.horizon);
      uniforms.zenith.value.set(palette.zenith);
      uniforms.glow.value.set(palette.glow);
      uniforms.cloudLight.value.set(palette.cloudLight);
      uniforms.cloudShadow.value.set(palette.cloudShadow);
    },
    update(position: THREE.Vector3, wind: number, delta: number) {
      dome.position.copy(position);
      uniforms.cloudOffset.value.x += delta * wind * .053;
      uniforms.cloudOffset.value.y += delta * wind * .019;
    },
  };
}
