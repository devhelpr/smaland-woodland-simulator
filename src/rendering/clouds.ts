import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { fullscreenVertex } from './screen-lighting';
import type { Quality } from './weather';

/** Heights in meters. The small planet radius keeps the layer from stretching to the true horizon. */
const layerGLSL = /* glsl */ `
  const float cloudBase = 1400.0, cloudTop = 2800.0, planetRadius = 600000.0;

  float shellDistance(float rise, float height) {
    float along = planetRadius * rise;
    return sqrt(along * along + 2.0 * planetRadius * height + height * height) - along;
  }
`;

/**
 * Reads the finished maps. The map is a stereographic view of the sky dome, with the horizon on the unit circle.
 * Each map moves with the wind from the moment of its capture, and the newer one fades in over the older one.
 */
export const cloudMapGLSL = /* glsl */ `
  ${layerGLSL}
  uniform sampler2D cloudBefore, cloudAfter;
  uniform vec2 cloudShiftBefore, cloudShiftAfter;
  uniform float cloudFade;

  vec2 cloudMapPoint(vec3 ray) {
    return ray.xz / (1.0 + max(ray.y, 0.0)) * .49 + .5;
  }
  /** Premultiplied radiance and opacity. */
  vec4 cloudsAt(vec3 ray) {
    vec3 point = ray * shellDistance(ray.y, 2000.0);
    vec4 before = texture2D(cloudBefore, cloudMapPoint(normalize(point + vec3(cloudShiftBefore.x, 0.0, cloudShiftBefore.y))));
    vec4 after = texture2D(cloudAfter, cloudMapPoint(normalize(point + vec3(cloudShiftAfter.x, 0.0, cloudShiftAfter.y))));
    return mix(before, after, cloudFade);
  }
`;

const noiseShader = /* glsl */ `
  uniform float slice;
  uniform bool detail;
  varying vec2 vUv;

  vec3 hash(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453);
  }
  // Both noises repeat after the given number of cells, so the volume tiles.
  float billow(vec3 p, float cells) {
    p *= cells;
    vec3 cell = floor(p), f = p - cell;
    float nearest = 1.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 offset = vec3(x, y, z);
      vec3 delta = offset + hash(mod(cell + offset, cells)) - f;
      nearest = min(nearest, dot(delta, delta));
    }
    return 1.0 - sqrt(nearest);
  }
  float billows(vec3 p, float cells) {
    return billow(p, cells) * .625 + billow(p, cells * 2.0) * .25 + billow(p, cells * 4.0) * .125;
  }
  float gradientNoise(vec3 p, float cells) {
    p *= cells;
    vec3 cell = floor(p), f = p - cell;
    vec3 blend = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float corner[8];
    for (int i = 0; i < 8; i++) {
      vec3 offset = vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
      corner[i] = dot(normalize(hash(mod(cell + offset, cells)) - .5), f - offset);
    }
    vec4 near = mix(vec4(corner[0], corner[2], corner[4], corner[6]), vec4(corner[1], corner[3], corner[5], corner[7]), blend.x);
    vec2 pair = mix(near.xz, near.yw, blend.y);
    return mix(pair.x, pair.y, blend.z);
  }
  float gradientLayers(vec3 p, float cells) {
    float sum = 0.0, strength = .55;
    for (int i = 0; i < 4; i++) {
      sum += gradientNoise(p, cells) * strength;
      cells *= 2.0;
      strength *= .5;
    }
    return clamp(.5 + sum, 0.0, 1.0);
  }

  void main() {
    vec3 p = vec3(vUv, slice);
    if (detail) {
      gl_FragColor = vec4(billows(p, 4.0), 0.0, 0.0, 1.0);
      return;
    }
    // Billows swell the gradient noise into rounded, connected shapes.
    float swell = billows(p, 4.0);
    float body = clamp((gradientLayers(p, 4.0) - (swell - 1.0)) / (2.0 - swell), 0.0, 1.0);
    gl_FragColor = vec4(body, billows(p, 9.0), gradientLayers(p + .37, 3.0), 1.0);
  }
`;

const marchShader = /* glsl */ `
  ${layerGLSL}
  uniform highp sampler3D shapeNoise, detailNoise;
  uniform sampler2D earlier;
  uniform vec3 sunDirection, sunlight, skylight;
  uniform vec2 drift, earlierShift;
  uniform float cover, scale, feather, variant, phase, keep;
  varying vec2 vUv;

  float remap(float value, float low, float high) {
    return clamp((value - low) / max(high - low, .0001), 0.0, 1.0);
  }
  float heightAt(vec3 p) {
    // Distance above the curved ground, as a fraction of the layer.
    float altitude = p.y + dot(p.xz, p.xz) / (2.0 * planetRadius);
    return (altitude - cloudBase) / (cloudTop - cloudBase);
  }

  float density(vec3 p, bool fine) {
    float height = heightAt(p);
    if (height <= 0.0 || height >= 1.0) return 0.0;
    vec3 q = vec3(p.xz + drift, p.y * 1.25).xzy * scale;
    q.xz += variant * vec2(1733.0, 947.0);
    float region = texture(shapeNoise, vec3(q.xz / 8500.0, .31).xzy).b;
    float amount = clamp(cover + (region - .5) * 2.6 * (1.0 - cover * .62), 0.0, 1.0);
    if (amount <= 0.0) return 0.0;
    // Fuller patches tower higher. All of them share a flat base.
    float ceiling = mix(.30, 1.0, amount * amount);
    float profile = smoothstep(0.0, .07, height) * (1.0 - smoothstep(ceiling * .35, ceiling, height));
    vec2 shape = texture(shapeNoise, q / 3600.0).rg;
    float body = clamp(shape.r + (shape.g - .5) * .50, 0.0, 1.0) * profile;
    float threshold = 1.0 - amount * .82, width = .30 * feather;
    if (!fine) return remap(body, threshold, threshold + width);
    if (body + .16 <= threshold) return 0.0;
    // Push the surface in and out with small billows. Near the base the air tears them into wisps.
    float curl = texture(detailNoise, q / 1500.0).r * .62 + texture(detailNoise, q.zxy / 430.0).r * .38;
    float relief = mix(1.0 - curl, curl, clamp(height * 6.0, 0.0, 1.0)) - .55;
    return remap(body + relief * .52 * profile, threshold, threshold + width) * mix(.6, 1.0, height);
  }

  float lobe(float cosine, float g) {
    return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosine, 1.5);
  }

  /** Broad changes in thickness give the underside of a closed deck its relief. */
  float overhead(vec3 p) {
    vec2 q = (p.xz + drift) * scale / 5200.0;
    return 1.0 + cover * 1.5 * (texture(shapeNoise, vec3(q, .72).xzy).b - .5);
  }

  float opticalDepth(vec3 p) {
    float sum = 0.0, reach = 0.0, stride = 38.0;
    for (int i = 0; i < 6; i++) {
      sum += density(p + sunDirection * (reach + stride * .5), i < 2) * stride;
      reach += stride;
      stride *= 1.85;
    }
    return sum;
  }

  vec4 march(vec3 ray) {
    const float extinction = .034;
    float start = shellDistance(ray.y, cloudBase), end = shellDistance(ray.y, cloudTop);
    float stride = (end - start) / float(STEPS);
    // Shift the samples per texel and per capture. Accumulation turns the result into a smooth gradient.
    float offset = fract(52.9829189 * fract(dot(gl_FragCoord.xy + phase * 5.588238, vec2(.06711056, .00583715))));
    float cosine = dot(ray, sunDirection);
    // Repeated scattering lets light travel deeper and evens out its direction.
    vec3 directional = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float spread = exp2(-float(i));
      directional[i] = mix(lobe(cosine, .72 * spread), lobe(cosine, -.22 * spread), .45) * pow(.58, float(i));
    }
    directional.x = min(directional.x, 5.0);
    vec3 light = vec3(0.0);
    float visible = 1.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = ray * (start + (float(i) + offset) * stride);
      float amount = density(p, true);
      if (amount <= 0.0) continue;
      float depth = opticalDepth(p) * extinction;
      float sun = dot(directional, exp(-depth * vec3(1.0, .36, .10)));
      float height = clamp(heightAt(p), 0.0, 1.0);
      vec3 source = sunlight * sun + skylight * mix(.62, 1.0, sqrt(height))
        * (1.0 - .32 * density(p + vec3(0.0, 210.0, 0.0), false)) * overhead(p);
      // Integrate over the step analytically, so brightness does not depend on the step length.
      float passed = exp(-amount * extinction * stride);
      light += visible * source * (1.0 - passed);
      visible *= passed;
      if (visible < .008) {
        visible = 0.0;
        break;
      }
    }
    return vec4(light, 1.0 - visible);
  }

  void main() {
    vec2 disk = (vUv - .5) / .49;
    float square = dot(disk, disk);
    if (square > 1.02 || cover <= 0.0) {
      gl_FragColor = vec4(0.0);
      return;
    }
    vec3 ray = vec3(2.0 * disk.x, max(1.0 - square, 0.0), 2.0 * disk.y) / (1.0 + square);
    vec4 clouds = march(ray);
    if (keep > 0.0) {
      vec3 point = normalize(ray * shellDistance(ray.y, 2000.0) + vec3(earlierShift.x, 0.0, earlierShift.y));
      clouds = mix(clouds, texture2D(earlier, point.xz / (1.0 + max(point.y, 0.0)) * .49 + .5), keep);
    }
    gl_FragColor = clouds;
  }
`;

interface CloudMap {
  target: THREE.WebGLRenderTarget;
  /** Wind offset at the start of the capture. */
  drift: THREE.Vector2;
}

/** The sky map is drawn in tiles. A full map takes this many frames, or `urgentFrames` after a settings change. */
const tilesPerSide = 8;
const urgentFrames = 4;
/** Keeps the cloud cost per second, and the pace at which maps blend, independent of the display's refresh rate. */
const tilesPerSecond = 60;

/**
 * Volumetric clouds, ray marched into a map of the sky dome. The view, the water reflection and the image-based
 * light all sample the same map, so the cost does not depend on the screen size or on the number of views.
 */
export function makeClouds(renderer: THREE.WebGLRenderer, sunDirection: THREE.Vector3) {
  const quad = new FullScreenQuad();
  const drift = new THREE.Vector2();
  const settings = { cover: 0, scale: 1, feather: 1, variant: 0, sunlight: new THREE.Color(), skylight: new THREE.Color() };
  const uniforms = {
    cloudBefore: { value: null as THREE.Texture | null }, cloudAfter: { value: null as THREE.Texture | null },
    cloudShiftBefore: { value: new THREE.Vector2() }, cloudShiftAfter: { value: new THREE.Vector2() },
    cloudFade: { value: 1 },
  };

  function makeVolume(size: number, detail: boolean) {
    const volume = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false });
    const { texture } = volume;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
    const material = new THREE.ShaderMaterial({
      name: 'Cloud noise', depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { slice: { value: 0 }, detail: { value: detail } },
      vertexShader: fullscreenVertex, fragmentShader: noiseShader,
    });
    quad.material = material;
    for (let layer = 0; layer < size; layer++) {
      material.uniforms.slice.value = (layer + .5) / size;
      renderer.setRenderTarget(volume, layer);
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
    material.dispose();
    return texture;
  }

  const material = new THREE.ShaderMaterial({
    name: 'Volumetric clouds', depthTest: false, depthWrite: false, toneMapped: false,
    defines: { STEPS: 88 },
    uniforms: {
      shapeNoise: { value: makeVolume(128, false) }, detailNoise: { value: makeVolume(64, true) },
      earlier: { value: null }, earlierShift: { value: new THREE.Vector2() }, keep: { value: 0 },
      sunDirection: { value: new THREE.Vector3() }, sunlight: { value: new THREE.Color() }, skylight: { value: new THREE.Color() },
      drift: { value: new THREE.Vector2() }, cover: { value: 0 }, scale: { value: 1 }, feather: { value: 1 },
      variant: { value: 0 }, phase: { value: 0 },
    },
    vertexShader: fullscreenVertex, fragmentShader: marchShader,
  });

  const makeMap = (): CloudMap => ({
    target: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
    drift: new THREE.Vector2(),
  });
  let before = makeMap(), after = makeMap(), next = makeMap();
  let size = 1536;
  let tile = 0;
  let owed = 0;
  let captures = 0;
  /** No finished map exists yet. */
  let empty = true;
  let changed = true;
  let urgent = false;

  function begin() {
    tile = 0;
    urgent = changed;
    changed = false;
    // Freeze the inputs, so all tiles of one map agree.
    const u = material.uniforms;
    u.cover.value = settings.cover;
    u.scale.value = settings.scale;
    u.feather.value = settings.feather;
    u.variant.value = settings.variant;
    u.sunlight.value.copy(settings.sunlight);
    u.skylight.value.copy(settings.skylight);
    u.sunDirection.value.copy(sunDirection);
    u.drift.value.copy(drift);
    u.phase.value = captures++ % 64;
    u.earlier.value = after.target.texture;
    u.earlierShift.value.subVectors(drift, after.drift);
    u.keep.value = urgent || empty ? 0 : .62;
    next.drift.copy(drift);
    if (next.target.width !== size) next.target.setSize(size, size);
  }

  function drawTiles(count: number) {
    const { target } = next;
    const width = size / tilesPerSide;
    quad.material = material;
    target.scissorTest = true;
    for (const end = Math.min(tile + count, tilesPerSide ** 2); tile < end; tile++) {
      target.scissor.set(tile % tilesPerSide * width, Math.floor(tile / tilesPerSide) * width, width, width);
      renderer.setRenderTarget(target);
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
  }

  return {
    uniforms,
    settings,
    /** Redraws the clouds within a few frames, after a change in light or shape. */
    invalidate() { changed = true; },
    setQuality(quality: Quality) {
      const wanted = { low: 1024, balanced: 1536, high: 2048 }[quality];
      const steps = { low: 56, balanced: 88, high: 112 }[quality];
      if (wanted === size && steps === material.defines.STEPS) return;
      size = wanted;
      material.defines.STEPS = steps;
      material.needsUpdate = true;
      // Restart at the new size. The finished maps stay visible until then.
      tile = 0;
      changed = true;
    },
    /** Returns true when changed light or shapes have become visible. */
    update(windX: number, windZ: number, delta: number) {
      drift.x += windX;
      drift.y += windZ;
      if (tile === 0) begin();
      const total = tilesPerSide ** 2;
      const hurried = urgent;
      owed = Math.min(owed + delta * tilesPerSecond, 2);
      const routine = Math.floor(owed);
      owed -= routine;
      drawTiles(empty ? total : urgent ? total / urgentFrames : routine);
      let settled = false;
      if (tile === total) {
        [before, after, next] = [after, next, before];
        // Skip the fade after a change, because the older map shows the previous settings.
        settled = urgent;
        uniforms.cloudBefore.value = (urgent ? after : before).target.texture;
        uniforms.cloudAfter.value = after.target.texture;
        if (urgent) before.drift.copy(after.drift);
        urgent = empty = false;
        tile = 0;
      } else if (changed && !urgent) {
        // Abandon a routine map as soon as its inputs are out of date.
        tile = 0;
        return false;
      }
      if (!hurried || settled) uniforms.cloudFade.value = tile / total;
      uniforms.cloudShiftBefore.value.subVectors(drift, before.drift);
      uniforms.cloudShiftAfter.value.subVectors(drift, after.drift);
      return settled;
    },
  };
}
