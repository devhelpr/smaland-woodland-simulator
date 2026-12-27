import * as THREE from 'three';
import { atmosphereGLSL, staticMotion } from './shader-library';

export const fullscreenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const depthGLSL = /* glsl */ `
  uniform highp sampler2D depthMap;
  // Terms of the jittered projection: scale xy, offset xy.
  uniform vec4 lens;
  // Depth terms [2][2] and [3][2].
  uniform vec2 lensDepth;

  float viewDepth(float depth) {
    return lensDepth.y / (depth * 2.0 - 1.0 + lensDepth.x);
  }
  vec3 viewPoint(vec2 uv, float distanceToEye) {
    return vec3((uv * 2.0 - 1.0 + lens.zw) * distanceToEye / lens.xy, -distanceToEye);
  }
  vec3 viewPointAt(vec2 uv) {
    return viewPoint(uv, viewDepth(textureLod(depthMap, uv, 0.0).r));
  }
`;

export const motionGLSL = /* glsl */ `
  uniform sampler2D surfaceMap;
  uniform highp mat4 reprojection;
  uniform vec2 jitter;

  vec2 motionAt(vec2 uv, float depth) {
    vec2 stored = texture2D(surfaceMap, uv).xy;
    if (depth < 1.0 && stored.x < ${(staticMotion / 2).toFixed(1)}) return stored;
    vec4 before = reprojection * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
    if (before.w <= 0.0) return vec2(0.0);
    return uv - jitter - (before.xy / before.w * .5 + .5);
  }
`;

/**
 * Half-resolution pass with three lighting terms and linear depth:
 *   r  ground-truth ambient occlusion
 *   g  contact shadow, marched toward the main light through the depth buffer
 *   b  lit fraction of the air in front of the surface, read from the shadow map
 */
export function makeOcclusionMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Screen-space lighting',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: fullscreenVertex,
    uniforms: {
      depthMap: { value: null }, lens: { value: new THREE.Vector4() }, lensDepth: { value: new THREE.Vector2() },
      pixel: { value: new THREE.Vector2() }, phase: { value: 0 },
      lightDirection: { value: new THREE.Vector3() },
      lit: { value: false }, shafts: { value: false },
      viewToWorld: { value: new THREE.Matrix4() }, shadowMatrix: { value: new THREE.Matrix4() },
      shadowMap: { value: null },
    },
    defines: { SLICES: 2, STEPS: 4, CONTACT_STEPS: 8, SHAFT_STEPS: 8 },
    fragmentShader: /* glsl */ `
      ${depthGLSL}
      uniform vec2 pixel;
      uniform float phase;
      uniform vec3 lightDirection;
      uniform bool lit, shafts;
      uniform highp mat4 viewToWorld, shadowMatrix;
      uniform highp sampler2DShadow shadowMap;
      varying vec2 vUv;
      const float PI_HALF = 1.5707963;

      float gradientNoise(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715))));
      }

      vec3 surfaceNormal(vec3 center) {
        // The nearer neighbor on each axis stays on the same surface at silhouettes.
        vec3 right = viewPointAt(vUv + vec2(pixel.x, 0.0)) - center;
        vec3 left = center - viewPointAt(vUv - vec2(pixel.x, 0.0));
        vec3 up = viewPointAt(vUv + vec2(0.0, pixel.y)) - center;
        vec3 down = center - viewPointAt(vUv - vec2(0.0, pixel.y));
        vec3 across = abs(right.z) < abs(left.z) ? right : left;
        vec3 along = abs(up.z) < abs(down.z) ? up : down;
        vec3 normal = cross(across, along);
        float size = dot(normal, normal);
        return size > 0.0 ? normal * inversesqrt(size) : normalize(-center);
      }

      float ambientVisibility(vec3 center, vec3 normal, float turn, float offset) {
        const float reach = .85;
        vec3 toEye = normalize(-center);
        float radius = min(reach * lens.y * .5 / -center.z, .16);
        if (radius < pixel.y * 1.5) return 1.0;
        float aspect = pixel.x / pixel.y;
        float visibility = 0.0;
        for (int slice = 0; slice < SLICES; slice++) {
          float angle = (float(slice) + turn) * 3.14159265 / float(SLICES);
          vec2 direction = vec2(cos(angle), sin(angle));
          vec3 sliceDirection = vec3(direction, 0.0);
          vec3 orthogonal = sliceDirection - dot(sliceDirection, toEye) * toEye;
          vec3 axis = normalize(cross(orthogonal, toEye));
          vec3 projected = normal - axis * dot(normal, axis);
          float projectedLength = max(length(projected), .0001);
          float cosine = clamp(dot(projected, toEye) / projectedLength, 0.0, 1.0);
          float tilt = sign(dot(orthogonal, projected)) * acos(cosine);
          vec2 low = vec2(cos(tilt + PI_HALF), cos(tilt - PI_HALF));
          vec2 horizon = low;
          for (int i = 0; i < STEPS; i++) {
            float s = (float(i) + offset) / float(STEPS);
            vec2 delta = direction * vec2(aspect, 1.0) * max(s * s * radius, pixel.y * (float(i) + 1.0));
            for (int side = 0; side < 2; side++) {
              vec2 uv = vUv + (side == 0 ? delta : -delta);
              if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
              vec3 toSample = viewPointAt(uv) - center;
              float range = length(toSample);
              float weight = clamp(2.0 - 2.0 * range / reach, 0.0, 1.0);
              float height = dot(toSample, toEye) / max(range, .0001);
              if (side == 0) horizon.x = max(horizon.x, mix(low.x, height, weight));
              else horizon.y = max(horizon.y, mix(low.y, height, weight));
            }
          }
          float h0 = -acos(clamp(horizon.y, -1.0, 1.0));
          float h1 = acos(clamp(horizon.x, -1.0, 1.0));
          float sine = sin(tilt);
          visibility += projectedLength * .25 * (2.0 * cosine + 2.0 * (h0 + h1) * sine
            - cos(2.0 * h0 - tilt) - cos(2.0 * h1 - tilt));
        }
        return clamp(visibility / float(SLICES), 0.0, 1.0);
      }

      float contactVisibility(vec3 center, vec3 normal, float offset) {
        if (dot(normal, lightDirection) <= 0.0) return 1.0;
        float range = -center.z;
        float reach = clamp(.16 + range * .025, .16, .75);
        vec3 start = center + normal * (.004 + range * .0025);
        float shade = 0.0;
        for (int i = 0; i < CONTACT_STEPS; i++) {
          float travel = (float(i) + offset) / float(CONTACT_STEPS);
          vec3 point = start + lightDirection * reach * travel;
          if (point.z > -.05) break;
          vec2 uv = ((point.xy * lens.xy / -point.z) - lens.zw) * .5 + .5;
          if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
          float behind = -point.z - viewDepth(textureLod(depthMap, uv, 0.0).r);
          if (behind > .003 + range * .0015 && behind < .09 + range * .012) {
            shade = max(shade, 1.0 - travel * travel);
          }
        }
        return 1.0 - shade * (1.0 - smoothstep(18.0, 34.0, range));
      }

      float litAir(vec3 center, float offset) {
        const float reach = 38.0;
        vec3 ray = center * min(1.0, reach / length(center));
        float light = 0.0, total = 0.0;
        for (int i = 0; i < SHAFT_STEPS; i++) {
          float travel = (float(i) + offset) / float(SHAFT_STEPS);
          vec4 world = viewToWorld * vec4(ray * travel, 1.0);
          vec3 lookup = (shadowMatrix * world).xyz;
          bool inside = all(greaterThan(lookup, vec3(0.0))) && all(lessThan(lookup, vec3(1.0)));
          float weight = 1.0 - .55 * travel;
          light += weight * (inside ? texture(shadowMap, lookup) : .55);
          total += weight;
        }
        return light / total;
      }

      void main() {
        float depth = textureLod(depthMap, vUv, 0.0).r;
        float range = viewDepth(min(depth, .9999999));
        vec3 center = viewPoint(vUv, range);
        vec2 cell = gl_FragCoord.xy + 5.588238 * phase;
        float turn = gradientNoise(cell);
        float offset = fract(turn * 1.618034 + phase * .754877);
        float ambient = 1.0, contact = 1.0;
        if (depth < 1.0) {
          vec3 normal = surfaceNormal(center);
          ambient = mix(ambientVisibility(center, normal, turn, offset), 1.0, smoothstep(45.0, 80.0, range));
          if (lit) contact = contactVisibility(center, normal, offset);
        }
        gl_FragColor = vec4(ambient, contact, shafts ? litAir(center, offset) : 0.0, min(range, 6.0e4));
      }
    `,
  });
}

/** Applies occlusion to its own light component, below the haze, and adds the light shafts. */
export function makeLightingMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Lighting composite',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: fullscreenVertex,
    uniforms: {
      frame: { value: null }, surfaceMap: { value: null }, lightingMap: { value: null },
      depthMap: { value: null }, lens: { value: new THREE.Vector4() }, lensDepth: { value: new THREE.Vector2() },
      halfSize: { value: new THREE.Vector2() },
      viewRotation: { value: new THREE.Matrix3() }, eye: { value: new THREE.Vector3() },
      haze: { value: new THREE.Color() }, hazeDensity: { value: 0 }, waterLevel: { value: -1000 },
      shaftLight: { value: new THREE.Color() },
      atmosphereSun: { value: new THREE.Vector3() }, atmosphereGlow: { value: new THREE.Vector3() },
      atmosphereShape: { value: new THREE.Vector2() },
    },
    fragmentShader: /* glsl */ `
      ${depthGLSL}
      ${atmosphereGLSL}
      uniform sampler2D frame, surfaceMap;
      uniform highp sampler2D lightingMap;
      uniform vec2 halfSize;
      uniform mat3 viewRotation;
      uniform vec3 eye, haze, shaftLight;
      uniform float hazeDensity, waterLevel;
      varying vec2 vUv;

      vec3 lightingTerms(float range) {
        // Joint bilateral upsample: depth keeps the terms on their own surface.
        ivec2 center = ivec2(vUv * halfSize);
        ivec2 limit = ivec2(halfSize) - 1;
        vec3 sum = vec3(0.0);
        float total = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec4 terms = texelFetch(lightingMap, clamp(center + ivec2(x, y), ivec2(0), limit), 0);
            float weight = (x == 0 ? 1.0 : .6) * (y == 0 ? 1.0 : .6)
              / (.02 + abs(terms.a - range) / (range * .02 + .01));
            sum += terms.rgb * weight;
            total += weight;
          }
        }
        return sum / total;
      }

      void main() {
        vec3 color = texture2D(frame, vUv).rgb;
        float depth = textureLod(depthMap, vUv, 0.0).r;
        float range = viewDepth(min(depth, .9999999));
        vec3 terms = lightingTerms(range);
        vec3 ray = viewRotation * viewPoint(vUv, range);
        if (depth < 1.0) {
          vec2 share = texture2D(surfaceMap, vUv).zw;
          float dimmed = share.x * (1.0 - terms.r) + share.y * (1.0 - terms.g);
          // The depth below a water surface belongs to the lakebed, not to the visible reflection.
          dimmed *= smoothstep(-.14, .02, eye.y + ray.y - waterLevel);
          float transmittance = hazeDensity > 0.0 ? atmosphereTransmittance(ray, eye.y, hazeDensity) : 1.0;
          vec3 air = hazeDensity > 0.0 ? atmosphereInscatter(ray, haze) * (1.0 - transmittance) : vec3(0.0);
          color -= max(color - air, 0.0) * clamp(dimmed, 0.0, 1.0);
        }
        float alignment = dot(normalize(ray), atmosphereSun);
        float lobe = .03 + .97 * pow(.2116 / max(1.2916 - 1.08 * alignment, .2116), 1.5);
        color += shaftLight * lobe * terms.b * terms.b * (1.0 - exp(-min(range, 38.0) * .045));
        gl_FragColor = vec4(max(color, 0.0), 1.0);
      }
    `,
  });
}
