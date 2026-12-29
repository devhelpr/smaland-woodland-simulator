import * as THREE from 'three';

/** Distance in metres over which sunlight in the air is ray marched. */
export const airReach = 95;
/** Tallest crowns above the forest floor, and lowest ground below it, relative to the player. */
const canopy = 24, hollow = 8;
/** Farthest trees that can shade the air in view. The forest keeps its sectors loaded to about this range. */
const casterReach = 135;

/**
 * Single scattering of the main light along the view ray. Needs `atmosphereGLSL`.
 * Returns the scattered share of the sunlight, before the phase function: the integral of
 * density x transmittance to the eye x visibility of the sun.
 */
export const volumetricLightGLSL = /* glsl */ `
  uniform highp sampler2DShadow airShadow;
  uniform highp mat4 airShadowMatrix;
  uniform float airDensity;

  float sunVisibility(vec3 point) {
    vec3 lookup = (airShadowMatrix * vec4(point, 1.0)).xyz;
    vec3 margin = min(lookup, 1.0 - lookup);
    float covered = smoothstep(0.0, .04, min(margin.x, margin.y)) * step(0.0, margin.z);
    return covered > 0.0 ? mix(MEAN_VISIBILITY, texture(airShadow, lookup), covered) : MEAN_VISIBILITY;
  }

  float scatteredSunlight(vec3 eye, vec3 ray, float offset) {
    float range = length(ray);
    vec3 direction = ray / max(range, .0001);
    range = min(range, AIR_REACH);
    float sum = 0.0, start = 0.0;
    for (int i = 0; i < AIR_STEPS; i++) {
      // Shorter steps near the eye, where shafts are widest on screen.
      float end = range * pow(float(i + 1) / float(AIR_STEPS), 1.5);
      float travel = mix(start, end, offset);
      vec3 point = eye + direction * travel;
      float fade = 1.0 - smoothstep(.75, 1.0, travel / AIR_REACH);
      sum += (end - start) * fade * airDensity * atmosphereDensity(point.y)
        * atmosphereTransmittance(direction * travel, eye.y, airDensity) * sunVisibility(point);
      start = end;
    }
    return sum;
  }
`;

/**
 * Shadow map for the air. It covers everything within `airReach`, which is far more than the detailed map for surfaces.
 * It is drawn outside the scene's own lights, so materials do not spend a texture unit on it.
 */
export function makeAirShadow(renderer: THREE.WebGLRenderer) {
  const light = new THREE.DirectionalLight();
  // Hidden lights keep their transforms, but do not make the stage below draw a shadow map of its own.
  light.visible = false;
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  const { shadow } = light;
  // three.js can only draw shadow maps during a render call, so a minimal scene supplies one.
  const stage = new THREE.Scene();
  const target = new THREE.WebGLRenderTarget(1, 1);
  const trigger = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  trigger.frustumCulled = false;
  stage.add(light, light.target, trigger);
  let casters: THREE.Scene | undefined;
  trigger.onBeforeRender = (_renderer, _scene, camera) => {
    if (!casters) return;
    const { shadowMap } = renderer;
    const pending = shadowMap.needsUpdate;
    shadowMap.needsUpdate = true;
    // The typings omit this method.
    (shadowMap as unknown as { render(lights: THREE.Light[], scene: THREE.Scene, camera: THREE.Camera): void })
      .render([light], casters, camera);
    shadowMap.needsUpdate = pending;
  };

  return {
    shadow,
    /** Fits the map around the player for a light in the given direction. */
    aim(center: THREE.Vector3, direction: THREE.Vector3) {
      const rise = Math.max(direction.y, .02), level = Math.sqrt(1 - rise * rise);
      const { camera } = shadow;
      camera.left = -airReach;
      camera.right = airReach;
      // Seen from a low sun the forest is a thin band, which gives the crowns most of the resolution.
      camera.top = airReach * rise + canopy * level;
      camera.bottom = -airReach * rise - hollow * level;
      const towardSun = Math.min(casterReach, airReach + (canopy + hollow) * level / rise) * level + canopy * rise;
      camera.near = 0;
      camera.far = towardSun + airReach * level + hollow * rise + 1;
      camera.updateProjectionMatrix();
      light.target.position.copy(center);
      light.position.copy(center).addScaledVector(direction, towardSun);
    },
    render(scene: THREE.Scene, camera: THREE.Camera) {
      casters = scene;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(stage, camera);
      renderer.setRenderTarget(previous);
      casters = undefined;
    },
  };
}
