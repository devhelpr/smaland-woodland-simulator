import * as THREE from 'three';
import type { AssetSettings } from '../assets/settings';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lake, riverBounds, surfaceNoiseGLSL, waterGLSL, type MaterialSettings } from '../world/terrain';
import { surfaceOutputGLSL } from './shader-library';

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
    sunStrength: { value: 0 }, waterLight: { value: 1 },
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
    ${surfaceOutputGLSL}
    uniform sampler2D tDiffuse;
    uniform vec3 color, sunDirection, sunTint;
    uniform float lakeTime, lakeWind, sunStrength, waterLight, waveScale, waveStrength, reflectivity;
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
      // Schlick's approximation for water, with an index of refraction of 1.333. Waves too small
      // to resolve widen the view angle a little at grazing incidence.
      float fresnel = .0204 + .9796 * pow(1.0 - max(facing, amplitude * 1.6), 5.0);
      vec2 reflectedUV = vReflection.xy / vReflection.w + ripple * amplitude * .082;
      vec3 reflectedScene = texture2D(tDiffuse, clamp(reflectedUV, .001, .999)).rgb;

      // Fade in the reflection and let the actual lakebed show through the first centimeters of water.
      float sediment = surfaceNoise(p * 3.4);
      float shoreline = smoothstep(.001, .105 + sediment*.052, depth);
      float opticalDepth = depth / max(.32, facing);
      float absorbed = 1.0 - exp(-opticalDepth * (2.7 + sediment*.95));
      float reflected = shoreline * min(.98, reflectivity * fresnel);
      float tinted = absorbed * (1.0 - reflected);
      float opacity = reflected + tinted;
      vec3 waterTint = mix(vec3(.064,.058,.036), color, deepWater);
      vec3 waterColor = (reflectedScene * reflected + waterTint * waterLight * tinted) / max(opacity, .0001);
      vec3 halfDirection = normalize(sunDirection + viewDirection);
      float halfCosine = max(dot(normal, halfDirection), .001);
      float slopeSquared = (1.0 - halfCosine*halfCosine) / (halfCosine*halfCosine);
      float slopeVariance = .001 + amplitude * .16;
      float glint = exp(-max(slopeSquared, 0.0) / slopeVariance);
      float solarFresnel = .0204 + .9796 * pow(1.0 - clamp(dot(viewDirection, halfDirection), 0.0, 1.0), 5.0);
      waterColor += sunTint * sunStrength * solarFresnel * glint * shoreline * 1.35;

      gl_FragColor = vec4(waterColor, opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      surfaceTarget = vec4(0.0);
    }
  `,
};

/** Longest reuse of a reflection while the camera moves. Independent of the display's refresh rate. */
const reuseSeconds = 1 / 45;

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

  let prepared = false;

  function updateReflection(...args: Parameters<typeof renderReflection>) {
    const camera = args[2];
    const now = settings.time.value;
    const distanceSquared = lastPosition.distanceToSquared(camera.position);
    const angle = lastOrientation.angleTo(camera.quaternion);
    if (distanceSquared <= .0025 && angle <= .006 && now - lastRender < .09) return;
    // The texture matrix keeps the previous image in place on the water, so small moves can reuse it for a few frames.
    if (now - lastRender < reuseSeconds && distanceSquared < .02 && angle < .045) return;
    renderReflection.apply(surface, args);
    lastPosition.copy(camera.position);
    lastOrientation.copy(camera.quaternion);
    lastRender = now;
  }

  surface.onBeforeRender = (...args) => {
    if (!prepared) updateReflection(...args);
    prepared = false;
  };

  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();

  function inView(camera: THREE.PerspectiveCamera) {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    return frustum.setFromProjectionMatrix(viewProjection).intersectsObject(surface);
  }

  return {
    surface, inView,
    /** Renders the mirror image ahead of the main pass. Switching targets inside that pass is slow on tiled GPUs. */
    prepareReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      prepared = inView(camera);
      if (prepared) updateReflection(renderer, scene, camera, surface.geometry, material, new THREE.Group());
    },
    invalidateReflection() { lastRender = -Infinity; },
    setAssets(assets: AssetSettings) {
      material.uniforms.waveScale.value = 100 / assets.waveSize;
      material.uniforms.waveStrength.value = assets.waveStrength / 100;
      material.uniforms.reflectivity.value = assets.reflection / 100;
      material.uniforms.color.value.set(assets.waterTint);
      lastRender = -Infinity;
    },
    setLight(strength: number, night = false) {
      material.uniforms.sunStrength.value = strength;
      material.uniforms.waterLight.value = night ? .10 : 1;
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
