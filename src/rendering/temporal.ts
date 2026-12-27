import * as THREE from 'three';
import { fullscreenVertex, motionGLSL } from './screen-lighting';

export const jitterCount = 16;

function halton(index: number, base: number) {
  let result = 0;
  for (let fraction = 1 / base; index > 0; index = Math.floor(index / base), fraction /= base) {
    result += fraction * (index % base);
  }
  return result;
}

/** Sub-pixel camera offsets in pixels, centered on zero. */
export const jitterSequence = Array.from({ length: jitterCount },
  (_, i) => new THREE.Vector2(halton(i + 1, 2) - .5, halton(i + 1, 3) - .5));

/** Resolves jittered frames against the reprojected history. */
export function makeTemporalMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Temporal anti-aliasing',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: fullscreenVertex,
    uniforms: {
      frame: { value: null }, historyMap: { value: null }, surfaceMap: { value: null }, depthMap: { value: null },
      reprojection: { value: new THREE.Matrix4() }, jitter: { value: new THREE.Vector2() },
      size: { value: new THREE.Vector2() }, restart: { value: true },
    },
    fragmentShader: /* glsl */ `
      ${motionGLSL}
      uniform sampler2D frame, historyMap;
      uniform highp sampler2D depthMap;
      uniform vec2 size;
      uniform bool restart;
      varying vec2 vUv;

      // Compress highlights before blending, so one bright sample cannot dominate a pixel.
      vec3 encode(vec3 color) {
        color /= 1.0 + dot(color, vec3(.2126, .7152, .0722));
        return vec3(dot(color, vec3(.25, .5, .25)), dot(color, vec3(.5, 0.0, -.5)), dot(color, vec3(-.25, .5, -.25)));
      }
      vec3 decode(vec3 color) {
        vec3 rgb = vec3(color.x + color.y - color.z, color.x + color.z, color.x - color.y - color.z);
        return max(rgb, 0.0) / max(1.0 - dot(rgb, vec3(.2126, .7152, .0722)), .002);
      }

      vec3 sampleHistory(vec2 uv) {
        // Five bilinear taps approximate a Catmull-Rom filter and preserve detail during motion.
        vec2 position = uv * size;
        vec2 center = floor(position - .5) + .5;
        vec2 f = position - center;
        vec2 w0 = f * (-.5 + f * (1.0 - .5 * f));
        vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
        vec2 w2 = f * (.5 + f * (2.0 - 1.5 * f));
        vec2 w3 = f * f * (-.5 + .5 * f);
        vec2 w12 = w1 + w2;
        vec2 p0 = (center - 1.0) / size, p12 = (center + w2 / w12) / size, p3 = (center + 2.0) / size;
        vec4 sum = vec4(texture2D(historyMap, vec2(p12.x, p0.y)).rgb, 1.0) * (w12.x * w0.y);
        sum += vec4(texture2D(historyMap, vec2(p0.x, p12.y)).rgb, 1.0) * (w0.x * w12.y);
        sum += vec4(texture2D(historyMap, p12).rgb, 1.0) * (w12.x * w12.y);
        sum += vec4(texture2D(historyMap, vec2(p3.x, p12.y)).rgb, 1.0) * (w3.x * w12.y);
        sum += vec4(texture2D(historyMap, vec2(p12.x, p3.y)).rgb, 1.0) * (w12.x * w3.y);
        return max(sum.rgb / sum.a, 0.0);
      }

      void main() {
        ivec2 cell = ivec2(gl_FragCoord.xy), limit = ivec2(size) - 1;
        vec3 current = texelFetch(frame, cell, 0).rgb;
        if (restart) {
          gl_FragColor = vec4(current, 1.0);
          return;
        }
        vec3 mean = vec3(0.0), square = vec3(0.0);
        float nearest = 2.0;
        ivec2 nearestCell = cell;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            ivec2 at = clamp(cell + ivec2(x, y), ivec2(0), limit);
            vec3 neighbor = encode(texelFetch(frame, at, 0).rgb);
            mean += neighbor;
            square += neighbor * neighbor;
            // Follow the front-most surface, so moving silhouettes stay anti-aliased.
            float depth = texelFetch(depthMap, at, 0).r;
            if (depth < nearest) {
              nearest = depth;
              nearestCell = at;
            }
          }
        }
        mean /= 9.0;
        vec3 spread = sqrt(max(square / 9.0 - mean * mean, 0.0)) * 1.25;
        vec2 motion = motionAt((vec2(nearestCell) + .5) / size, nearest);
        vec2 before = vUv - motion;
        if (any(lessThan(before, vec2(0.0))) || any(greaterThan(before, vec2(1.0)))) {
          gl_FragColor = vec4(current, 1.0);
          return;
        }

        vec3 history = encode(sampleHistory(before));
        vec3 offset = history - mean;
        vec3 excess = abs(offset) / max(spread, .0001);
        float overshoot = max(excess.x, max(excess.y, excess.z));
        if (overshoot > 1.0) history = mean + offset / overshoot;
        float speed = length(motion * size);
        float blend = mix(.07, .16, clamp(speed * .08, 0.0, 1.0));
        gl_FragColor = vec4(decode(mix(history, encode(current), blend)), 1.0);
      }
    `,
  });
}
