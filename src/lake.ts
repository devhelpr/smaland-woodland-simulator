import * as THREE from 'three';
import type { AssetSettings } from './assets';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lake, riverBounds, surfaceNoiseGLSL, waterGLSL, type MaterialSettings } from './terrain';

const waterShader = {
  name: 'ForestLake',
  uniforms: {
    ...THREE.UniformsLib.fog,
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    color: { value: new THREE.Color() },
    lakeTime: { value: 0 },
    lakeWind: { value: 0 },
    sunDirection: { value: new THREE.Vector3() },
    sunTint: { value: new THREE.Color() },
    sunStrength: { value: 0 },
    waveScale: { value: 1 }, waveStrength: { value: 1 }, reflectivity: { value: 1 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflection;
    varying vec3 vLakePosition;
    #include <fog_pars_vertex>

    void main() {
      vReflection = textureMatrix * vec4(position, 1.0);
      vLakePosition = (modelMatrix * vec4(position, 1.0)).xyz;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 color, sunDirection, sunTint;
    uniform float lakeTime, lakeWind, sunStrength, waveScale, waveStrength, reflectivity;
    varying vec4 vReflection;
    varying vec3 vLakePosition;
    #include <fog_pars_fragment>
    ${waterGLSL}
    ${surfaceNoiseGLSL}

    void main() {
      vec2 p = vLakePosition.xz;
      float depth = waterDepth(p);
      if (depth <= 0.0) discard;
      float deepWater = smoothstep(.10, .75, depth);
      vec3 viewDirection = normalize(cameraPosition - vLakePosition);

      float travel = lakeTime * (.44 + lakeWind * 1.7);
      vec2 wavePoint = p * waveScale;
      vec2 ripple = vec2(
        sin(dot(wavePoint, vec2(.93, 1.8)) + travel) + .43*sin(dot(wavePoint, vec2(-3.2, 2.5)) - travel*1.41),
        cos(dot(wavePoint, vec2(1.76, -.73)) + travel*.74) + .57*sin(dot(wavePoint, vec2(2.4, 4.7)) + travel*1.13)
      );
      float amplitude = (.002 + lakeWind*.016) * (.44 + .56*deepWater) * waveStrength;
      vec3 normal = normalize(vec3(ripple.x*amplitude, 1.0, ripple.y*amplitude));
      float facing = max(dot(viewDirection, normal), 0.0);
      float fresnel = .031 + .969*pow(1.0 - facing, 4.6);
      vec2 reflectedUV = vReflection.xy / vReflection.w + ripple * amplitude * .082;
      vec3 reflectedScene = texture2D(tDiffuse, clamp(reflectedUV, .001, .999)).rgb;

      // Fade in the reflection and let the actual lakebed show through the first centimeters of water.
      float sediment = surfaceNoise(p * 3.4);
      float shoreline = smoothstep(.001, .105 + sediment*.052, depth);
      float opticalDepth = depth / max(.32, facing);
      float absorbed = 1.0 - exp(-opticalDepth * (2.7 + sediment*.95));
      float reflected = shoreline * min(.98, reflectivity * mix(.13, .94, smoothstep(.03, .88, fresnel)));
      float tinted = absorbed * (1.0 - reflected);
      float opacity = reflected + tinted;
      vec3 waterTint = mix(vec3(.064,.058,.036), color, deepWater);
      vec3 waterColor = (reflectedScene * reflected + waterTint * tinted) / max(opacity, .0001);
      vec3 halfDirection = normalize(sunDirection + viewDirection);
      float glint = pow(max(dot(normal, halfDirection), 0.0), 650.0);
      waterColor += sunTint * glint * sunStrength * .33 * shoreline;
      float lowSun = 1.0 - smoothstep(.08,.34,sunDirection.y);
      float highlight = smoothstep(.36,1.18,dot(reflectedScene,vec3(.21,.72,.07)));
      float shimmer = .36 + .64 * smoothstep(.23,.86,surfaceNoise(p*vec2(12.8,6.3) + vec2(travel*.64,-travel*.38)));
      waterColor += sunTint*vec3(1.0,.84,.58) * glint * shimmer * highlight * reflectivity * lowSun * sunStrength * shoreline * .47;

      gl_FragColor = vec4(waterColor, opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
};

export function makeLake(settings: MaterialSettings, sunDirection: THREE.Vector3, sunTint: THREE.Color, includeRiver = false) {
  const lakePlane = new THREE.PlaneGeometry(lake.radiusX * 2.42, lake.radiusZ * 2.42);
  let geometry: THREE.BufferGeometry = lakePlane;
  if (includeRiver) {
    // Coplanar water shares a single reflection pass.
    const { left, right, north, south } = riverBounds;
    const riverPlane = new THREE.PlaneGeometry(right - left, south - north)
      .translate((right + left) * .5 - lake.x, lake.z - (north + south) * .5, 0);
    geometry = mergeGeometries([lakePlane, riverPlane])!;
    lakePlane.dispose();
    riverPlane.dispose();
  }
  const surface = new Reflector(geometry, {
    shader: waterShader,
    color: 0x142526,
    textureWidth: 704,
    textureHeight: 448,
    multisample: 0,
    clipBias: .0002,
  });
  surface.position.set(lake.x, lake.level, lake.z);
  surface.rotation.x = -Math.PI / 2;
  surface.renderOrder = 510;
  const material = surface.material as THREE.ShaderMaterial;
  material.fog = true;
  material.transparent = true;
  material.depthWrite = false;
  Object.assign(material.uniforms, { lakeTime: settings.time, lakeWind: settings.wind, sunDirection: { value: sunDirection }, sunTint: { value: sunTint } });

  const renderReflection = surface.onBeforeRender;
  const lastPosition = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lastOrientation = new THREE.Quaternion();
  let lastRender = -Infinity;

  surface.onBeforeRender = (renderer, scene, camera, geometry, mat, group) => {
    const now = settings.time.value;
    const moved = lastPosition.distanceToSquared(camera.position) > .0025 || lastOrientation.angleTo(camera.quaternion) > .006;
    if (!moved && now - lastRender < .09) return;
    renderReflection.call(surface, renderer, scene, camera, geometry, mat, group);
    lastPosition.copy(camera.position);
    lastOrientation.copy(camera.quaternion);
    lastRender = now;
  };

  return {
    surface,
    setAssets(assets: AssetSettings) {
      material.uniforms.waveScale.value = 100 / assets.waveSize;
      material.uniforms.waveStrength.value = assets.waveStrength / 100;
      material.uniforms.reflectivity.value = assets.reflection / 100;
      material.uniforms.color.value.set(assets.waterTint);
      lastRender = -Infinity;
    },
    setLight(strength: number) {
      material.uniforms.sunStrength.value = strength;
      lastRender = -Infinity;
    },
    resize(size: number, aspect: number) {
      const width = Math.round(size * Math.min(1, aspect));
      const height = Math.round(size / Math.max(1, aspect));
      const target = surface.getRenderTarget();
      target.samples = size >= 900 ? 2 : 0;
      target.setSize(width, height);
      lastRender = -Infinity;
    },
  };
}
