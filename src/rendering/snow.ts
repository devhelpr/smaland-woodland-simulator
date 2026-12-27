import * as THREE from 'three';
import { randomFrom } from '../world/terrain';

export function makeSnow() {
  const volume = new THREE.Vector3(32, 14, 32);
  const count = 2200;
  const random = randomFrom(9713);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions.set([random() * volume.x, random() * volume.y, random() * volume.z], i * 3);
    sizes[i] = .42 + random() ** 2 * 1.15;
    speeds[i] = .45 + random() * .85;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('flakeSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('flakeSpeed', new THREE.BufferAttribute(speeds, 1));
  const material = new THREE.PointsMaterial({ size: .064, color: '#edf4ff', transparent: true, depthWrite: false });
  const anchor = { value: new THREE.Vector3() };
  const time = { value: 0 };
  const drift = { value: new THREE.Vector2() };
  const sceneDepth = { value: null as THREE.Texture | null };
  const testDepth = { value: false };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { snowVolume: { value: volume }, snowAnchor: anchor, snowTime: time, snowDrift: drift, sceneDepth, testDepth });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float flakeSize, flakeSpeed;
        uniform vec3 snowVolume, snowAnchor;
        uniform float snowTime;
        uniform vec2 snowDrift;
        varying float vFlakeOpacity;
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float phase = position.x + position.z;
        transformed.xz += snowDrift + .22 * vec2(sin(snowTime * 1.4 + phase), cos(snowTime * 1.1 + phase));
        transformed.y -= snowTime * flakeSpeed;
        vec3 local = mod(transformed - snowAnchor + snowVolume * .5, snowVolume) - snowVolume * .5;
        transformed = snowAnchor + local;
        float distanceToEye = length(transformed - cameraPosition);
        vFlakeOpacity = smoothstep(.3, 1.3, distanceToEye) * (1.0 - smoothstep(9.0, 15.0, distanceToEye))
          * (1.0 - smoothstep(5.5, 7.0, abs(local.y)));
      `)
      .replace('gl_PointSize = size;', 'gl_PointSize = size * flakeSize;')
      .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
        // Spread a distant flake over a few pixels and dim it, so its edge stays round and it does not flicker.
        float flakePixels = gl_PointSize;
        gl_PointSize = max(flakePixels, 3.5);
        vFlakeOpacity *= flakePixels / gl_PointSize;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vFlakeOpacity;
        uniform highp sampler2D sceneDepth;
        uniform bool testDepth;
      `)
      .replace('#include <alphatest_fragment>', `
        if (testDepth && gl_FragCoord.z > texelFetch(sceneDepth, ivec2(gl_FragCoord.xy), 0).r) discard;
        float radius = length(gl_PointCoord - .5);
        diffuseColor.a *= vFlakeOpacity * .82 * (1.0 - smoothstep(.06, .5, radius));
        #include <alphatest_fragment>
      `);
  };
  const flakes = new THREE.Points(geometry, material);
  flakes.frustumCulled = false;
  flakes.visible = false;
  const layer = new THREE.Scene();
  layer.matrixWorldAutoUpdate = false;
  layer.add(flakes);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  return {
    /** Flakes are drawn over the finished image, because temporal filtering breaks up such small, fast shapes. */
    layer: {
      scene: layer,
      /** Test against this depth texture, or against the bound depth buffer when it is null. */
      setDepth(depth: THREE.Texture | null) {
        sceneDepth.value = depth;
        testDepth.value = depth !== null;
        material.depthTest = depth === null;
      },
    },
    setNight(night: boolean) {
      material.color.set(night ? '#8294b5' : '#edf4ff');
    },
    update(active: boolean, camera: THREE.Camera, delta: number, wind: number) {
      flakes.visible = active && !reducedMotion.matches;
      if (!flakes.visible) return;
      anchor.value.copy(camera.position);
      anchor.value.y += 1.8;
      time.value += delta;
      drift.value.x = (drift.value.x + delta * (.12 + wind * 1.4)) % volume.x;
      drift.value.y = (drift.value.y + delta * (.06 + wind * .55)) % volume.z;
    },
  };
}
