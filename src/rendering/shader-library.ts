import * as THREE from 'three';

/**
 * Extends the three.js shader chunks so every material shares the same atmosphere, motion vectors,
 * light separation and micro-surface detail. Import this module before the first material compiles.
 *
 * The chunks read a few frame-wide uniforms that `makeFrameUniforms` uploads once per program.
 * Second color attachment, written by opaque surfaces:
 *   xy  screen-space motion in UV units, or `staticMotion` when depth reprojection is sufficient
 *   z   share of the luminance that comes from indirect light
 *   w   share of the luminance that comes from direct light
 */
export const staticMotion = 8;

/**
 * Average share of the air between the trees that the sun reaches. Stands in for the shadow map where there is none:
 * at low quality, in water reflections, and outside the area that a shadow map covers.
 */
export const meanVisibility = .25;

/**
 * Haze with a density that falls off with height. `atmosphereGlow` is the sunlight for materials that add its
 * scattering themselves. It is zero while `volumetric-light.ts` adds that light with its shadows.
 */
export const atmosphereGLSL = /* glsl */ `
  uniform vec3 atmosphereSun, atmosphereGlow;
  // x: base height, y: falloff per metre
  uniform vec2 atmosphereShape;

  /** Density at a height, relative to the density at the base. */
  float atmosphereDensity(float height) {
    return exp(-clamp((height - atmosphereShape.x) * atmosphereShape.y, -.35, 6.0));
  }

  float atmosphereTransmittance(vec3 ray, float eyeHeight, float density) {
    float travel = length(ray);
    float mean = 1.0;
    if (atmosphereShape.y > 0.0) {
      // Integrate the exponential height profile along the view ray.
      float start = clamp((eyeHeight - atmosphereShape.x) * atmosphereShape.y, -.35, 6.0);
      float change = clamp(ray.y * atmosphereShape.y, -6.0, 6.0);
      float integral = abs(change) < .001 ? 1.0 : (1.0 - exp(-change)) / change;
      mean = clamp(exp(-start) * integral, .15, 1.42);
    }
    float thickness = travel * density * mean;
    return exp(-thickness * thickness);
  }

  float henyeyGreenstein(float alignment, float g) {
    return (1.0 - g*g) / (12.5663706 * pow(max(1.0 + g*g - 2.0*g*alignment, .0001), 1.5));
  }
  /** Share of the light that mist scatters toward the eye, per steradian. Mostly forward, with a broad base. */
  float atmospherePhase(float alignment) {
    return .7 * henyeyGreenstein(alignment, .76) + .3 * henyeyGreenstein(alignment, .2);
  }

  vec3 atmosphereInscatter(vec3 ray, vec3 haze) {
    return haze + atmosphereGlow * atmospherePhase(dot(ray, atmosphereSun) / max(length(ray), .001));
  }
`;

/** Declares the second output for a custom ShaderMaterial. Alpha zero keeps the value below a transparent surface. */
export const surfaceOutputGLSL = 'layout(location = 1) out highp vec4 surfaceTarget;';

const chunks = THREE.ShaderChunk as Record<string, string>;
const moving = '#if defined(OBJECT_MOTION) || defined(WIND_MOTION)';

function extend(name: string, extra: string) {
  chunks[name] += `\n${extra}\n`;
}

extend('common', 'uniform highp float temporalPhase;');

extend('clipping_planes_pars_vertex', /* glsl */ `
  ${moving}
    uniform highp mat4 motionProjection, motionPreviousProjection, previousModelMatrix;
    varying highp vec3 vMotionNow, vMotionBefore;
  #endif
  #ifdef MICRO_SURFACE
    varying vec3 vMicroPosition, vMicroNormal;
  #endif
`);

extend('project_vertex', /* glsl */ `
  #ifdef MICRO_SURFACE
    vMicroPosition = position;
    vMicroNormal = normal;
  #endif
  ${moving}
    vec4 motionNow = vec4(transformed, 1.0);
    vec4 motionBefore = motionNow;
    #ifdef WIND_MOTION
      motionBefore.xz += previousWindOffset;
    #endif
    #ifdef USE_SKINNING
      // Tracked skeletons keep last frame's bones in the lower half of the texture.
      ivec2 boneMapSize = textureSize(boneTexture, 0);
      if (boneMapSize.y > boneMapSize.x) {
        float shift = float(boneMapSize.x * boneMapSize.x / 4);
        vec4 rest = bindMatrix * vec4(position, 1.0);
        vec4 posed = getBoneMatrix(skinIndex.x + shift) * rest * skinWeight.x
          + getBoneMatrix(skinIndex.y + shift) * rest * skinWeight.y
          + getBoneMatrix(skinIndex.z + shift) * rest * skinWeight.z
          + getBoneMatrix(skinIndex.w + shift) * rest * skinWeight.w;
        motionBefore = vec4((bindMatrixInverse * posed).xyz, 1.0);
      }
    #endif
    #ifdef USE_INSTANCING
      motionNow = instanceMatrix * motionNow;
      motionBefore = instanceMatrix * motionBefore;
    #endif
    mat4 modelBefore = modelMatrix;
    #ifdef OBJECT_MOTION
      if (previousModelMatrix[3][3] > .5) modelBefore = previousModelMatrix;
    #endif
    vMotionNow = (motionProjection * (modelMatrix * motionNow)).xyw;
    vMotionBefore = (motionPreviousProjection * (modelBefore * motionBefore)).xyw;
  #endif
`);

extend('clipping_planes_pars_fragment', /* glsl */ `
  ${surfaceOutputGLSL}
  ${moving}
    varying highp vec3 vMotionNow, vMotionBefore;
  #endif
`);

extend('opaque_fragment', /* glsl */ `
  #if defined(OPAQUE) || defined(ALPHA_TO_COVERAGE)
    vec2 surfaceMotion = vec2(${staticMotion.toFixed(1)});
    ${moving}
      if (vMotionBefore.z > 0.0 && vMotionNow.z > 0.0) {
        surfaceMotion = (vMotionNow.xy / vMotionNow.z - vMotionBefore.xy / vMotionBefore.z) * .5;
      }
    #endif
    vec2 lightShare = vec2(0.0);
    #ifdef STANDARD
      const vec3 surfaceLuma = vec3(.2126, .7152, .0722);
      lightShare = clamp(vec2(
        dot(reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular, surfaceLuma),
        dot(reflectedLight.directDiffuse + reflectedLight.directSpecular, surfaceLuma)
      ) / max(dot(outgoingLight, surfaceLuma), .0001), 0.0, 1.0);
    #endif
    surfaceTarget = vec4(surfaceMotion, lightShare);
  #else
    surfaceTarget = vec4(0.0);
  #endif
`);

// Temporal accumulation resolves foliage edges, so use a crisp cutout instead of MSAA coverage.
extend('alphatest_fragment', /* glsl */ `
  #if defined(USE_ALPHATEST) && defined(ALPHA_TO_COVERAGE)
    if (temporalPhase > 0.0 && diffuseColor.a < .5) discard;
  #endif
`);

// Rotate the shadow filter each frame. TAA turns the pattern into a smooth penumbra.
chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment.replaceAll(
  'interleavedGradientNoise( gl_FragCoord.xy )',
  'interleavedGradientNoise( gl_FragCoord.xy + 5.588238 * temporalPhase )',
);

chunks.fog_pars_vertex = /* glsl */ `
  #ifdef USE_FOG
    varying vec3 vFogRay;
  #endif
`;
chunks.fog_vertex = /* glsl */ `
  #ifdef USE_FOG
    vFogRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;
  #endif
`;
chunks.fog_pars_fragment = /* glsl */ `
  #ifdef USE_FOG
    uniform vec3 fogColor;
    varying vec3 vFogRay;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear, fogFar;
    #endif
    ${atmosphereGLSL}
  #endif
`;
chunks.fog_fragment = /* glsl */ `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogTransmittance = atmosphereTransmittance(vFogRay, cameraPosition.y, fogDensity);
    #else
      float fogTransmittance = 1.0 - smoothstep(fogNear, fogFar, length(vFogRay));
    #endif
    vec3 fogRadiance = atmosphereInscatter(vFogRay, fogColor);
    #ifdef TONE_MAPPING
      // Without post-processing this chunk blends display values, so encode the haze to match.
      fogRadiance = linearToOutputTexel(vec4(toneMapping(fogRadiance), 1.0)).rgb;
    #endif
    gl_FragColor.rgb = mix(fogRadiance, gl_FragColor.rgb, fogTransmittance);
  #endif
`;

// Box-projected relief for models without texture coordinates. `normalScale` holds strength and frequency.
extend('normalmap_pars_fragment', /* glsl */ `
  #ifdef MICRO_SURFACE
    varying vec3 vMicroPosition, vMicroNormal;
  #endif
`);
chunks.roughnessmap_fragment += /* glsl */ `
  #ifdef MICRO_SURFACE
    vec3 microPoint = vMicroPosition * normalScale.y;
    // One fetch on the dominant axis. The detail is too fine for the seam to show, and foliage has
    // enough overdraw to make three fetches expensive. Explicit gradients keep the seam out of the mipmaps.
    vec3 microFacing = abs(vMicroNormal);
    vec3 microAcross = dFdx(microPoint), microAlong = dFdy(microPoint);
    bool microX = microFacing.x > microFacing.y && microFacing.x > microFacing.z;
    bool microY = !microX && microFacing.y > microFacing.z;
    vec3 micro = microX ? textureGrad(normalMap, microPoint.zy, microAcross.zy, microAlong.zy).rgb
      : microY ? textureGrad(normalMap, microPoint.xz, microAcross.xz, microAlong.xz).rgb
      : textureGrad(normalMap, microPoint.xy, microAcross.xy, microAlong.xy).rgb;
    float microRoughness = micro.b;
    roughnessFactor = clamp(roughnessFactor * mix(.74, 1.26, microRoughness), .05, 1.0);
  #endif
`;
chunks.normal_fragment_maps = /* glsl */ `
  #ifdef MICRO_SURFACE
  {
    vec2 slope = (micro.rg * 2.0 - 1.0) * normalScale.x;
    vec3 microGradient = microX ? vec3(0.0, slope.y, slope.x) : microY ? vec3(slope.x, 0.0, slope.y) : vec3(slope, 0.0);
    vec3 across = dFdx(-vViewPosition), along = dFdy(-vViewPosition);
    vec3 localAcross = microAcross / normalScale.y, localAlong = microAlong / normalScale.y;
    float modelScale = length(across) / max(length(localAcross), 1e-7);
    vec2 rise = vec2(dot(microGradient, localAcross), dot(microGradient, localAlong)) * modelScale;
    vec3 tangentAcross = cross(along, normal), tangentAlong = cross(normal, across);
    float area = dot(across, tangentAcross);
    vec3 tilted = abs(area) * normal - sign(area) * (rise.x * tangentAcross + rise.y * tangentAlong);
    if (dot(tilted, tilted) > 1e-20) normal = normalize(tilted);
  }
  #else
    ${chunks.normal_fragment_maps}
  #endif
`;

type UniformValue = number | THREE.Vector2 | THREE.Vector3 | THREE.Matrix4 | [number, number, number];

// The typings omit the parts of three's program wrapper used here.
type ProgramUniforms = {
  map: Record<string, unknown>;
  setValue(gl: WebGLRenderingContext | WebGL2RenderingContext, name: string, value: UniformValue): void;
};
const glProgram = (program: THREE.WebGLProgram) => (program as unknown as { program: WebGLProgram }).program;
const programUniforms = (program: THREE.WebGLProgram) => program.getUniforms() as unknown as ProgramUniforms;

/** Uploads values that all programs share, including those compiled for custom materials. */
export function makeFrameUniforms(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext();
  const values = {
    temporalPhase: 0 as UniformValue,
    motionProjection: new THREE.Matrix4() as UniformValue,
    motionPreviousProjection: new THREE.Matrix4() as UniformValue,
    forestPreviousTime: 0 as UniformValue,
    atmosphereSun: new THREE.Vector3(0, 1, 0) as UniformValue,
    atmosphereGlow: [0, 0, 0] as UniformValue,
    atmosphereShape: new THREE.Vector2() as UniformValue,
  };
  const names = Object.keys(values) as (keyof typeof values)[];
  // The compiler drops unused uniforms, so most programs need only one or two of these.
  const usedNames = new WeakMap<THREE.WebGLProgram, typeof names>();
  return {
    values,
    upload(only?: keyof typeof values) {
      for (const program of renderer.info.programs ?? []) {
        let used = usedNames.get(program);
        if (!used) {
          const { map } = programUniforms(program);
          used = names.filter(name => name in map);
          usedNames.set(program, used);
        }
        if (!used.length || (only && !used.includes(only))) continue;
        renderer.state.useProgram(glProgram(program));
        const uniforms = programUniforms(program);
        for (const name of only ? [only] : used) uniforms.setValue(gl, name, values[name]);
      }
    },
  };
}

type TrackedMesh = {
  previous: THREE.Matrix4;
  seen: number;
  bones?: { data: Float32Array; half: number };
};

/**
 * Records last frame's transforms for meshes below a group marked with `markMoving`.
 * Skinned meshes also retain their previous bones, so running legs get their own vectors.
 */
export function makeMotionTracker(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const tracked = new WeakMap<THREE.Mesh, TrackedMesh>();
  const visible: THREE.Mesh[] = [];
  const empty = new THREE.Matrix4().makeScale(0, 0, 0);
  empty.elements[15] = 0;
  let frame = 0;

  function enableMotion(material: THREE.Material) {
    if (material.transparent || material.defines?.OBJECT_MOTION !== undefined) return;
    material.defines = { ...material.defines, OBJECT_MOTION: '' };
    material.needsUpdate = true;
  }

  function track(mesh: THREE.Mesh) {
    const state: TrackedMesh = { previous: new THREE.Matrix4(), seen: -1 };
    if (mesh instanceof THREE.SkinnedMesh) {
      const { skeleton } = mesh;
      if (!skeleton.boneTexture) skeleton.computeBoneTexture();
      const size = skeleton.boneTexture!.image.width as number;
      const half = size * size * 4;
      if (skeleton.boneTexture!.image.height === size) {
        const data = new Float32Array(half * 2);
        data.set(skeleton.boneMatrices!);
        data.copyWithin(half, 0, half);
        skeleton.boneTexture!.dispose();
        skeleton.boneMatrices = data;
        skeleton.boneTexture = new THREE.DataTexture(data, size, size * 2, THREE.RGBAFormat, THREE.FloatType);
        skeleton.boneTexture.needsUpdate = true;
      }
      state.bones = { data: skeleton.boneMatrices as Float32Array, half };
    }
    const existing = mesh.onBeforeRender;
    mesh.onBeforeRender = (...args) => {
      existing.apply(mesh, args);
      const material = args[4];
      const properties = renderer.properties.get(material) as { currentProgram?: THREE.WebGLProgram };
      const program = properties.currentProgram;
      if (!program || !material.defines || material.defines.OBJECT_MOTION === undefined) return;
      const current = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
      gl.useProgram(glProgram(program));
      programUniforms(program).setValue(gl, 'previousModelMatrix', state.seen === frame - 1 ? state.previous : empty);
      gl.useProgram(current);
    };
    tracked.set(mesh, state);
    return state;
  }

  function visit(object: THREE.Object3D, moving: boolean) {
    if (!object.visible) return;
    moving ||= object.userData.moving === true;
    if (moving && object instanceof THREE.Mesh) {
      if (!tracked.has(object)) track(object);
      // Meshes can switch materials, as the watchers' eyes do.
      if (Array.isArray(object.material)) object.material.forEach(enableMotion);
      else enableMotion(object.material);
      visible.push(object);
    }
    for (const child of object.children) visit(child, moving);
  }

  return {
    begin(scene: THREE.Scene) {
      frame++;
      visible.length = 0;
      visit(scene, false);
    },
    end() {
      for (const mesh of visible) {
        const state = tracked.get(mesh)!;
        state.previous.copy(mesh.matrixWorld);
        state.seen = frame;
        // The skeleton writes the current pose to the first half on the next render.
        state.bones?.data.copyWithin(state.bones.half, 0, state.bones.half);
      }
    },
  };
}

export function markMoving<T extends THREE.Object3D>(object: T) {
  object.userData.moving = true;
  return object;
}
