import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { makeBloom } from './bloom';
import { gradeGLSL, type ColorGrade } from './color-grade';
import { fullscreenVertex, makeLightingMaterial, makeOcclusionMaterial, motionGLSL } from './screen-lighting';
import { makeFrameUniforms, makeMotionTracker, meanVisibility } from './shader-library';
import { jitterCount, jitterSequence, makeTemporalMaterial } from './temporal';
import type { Quality } from './weather';

export interface FrameInput {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Directional light that casts the main shadow. */
  light?: THREE.DirectionalLight;
  /** Shadow map for the light in the air. Defaults to the map of the light itself. */
  airShadow?: THREE.LightShadow;
  /** Share of the main light that the haze scatters. */
  scattering?: number;
  night?: boolean;
  time?: number;
  /** Seconds since the previous frame. */
  delta?: number;
  waterLevel?: number;
  /** Renders dependent images, such as water reflections, before the main pass. */
  prepare?: () => void;
  /** Base height and falloff of the haze. */
  hazeShape?: THREE.Vector2;
  /** Forest Run keeps the camera in place and moves the world by this distance along +z. */
  travel?: number;
  /** Small, fast particles drawn over the finished image, outside temporal filtering. */
  overlay?: Overlay;
}

export interface Overlay {
  scene: THREE.Scene;
  /** Receives the scene depth to test against, or null when the bound depth buffer holds it. */
  setDepth(depth: THREE.Texture | null): void;
}

const black = new THREE.Color(0, 0, 0);
const flat = new THREE.Vector2();

export function makePipeline(renderer: THREE.WebGLRenderer, grade: ColorGrade) {
  const supported = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const quad = new FullScreenQuad();
  const globals = makeFrameUniforms(renderer);
  const tracker = makeMotionTracker(renderer);
  const halfFloat = { type: THREE.HalfFloatType, depthBuffer: false };
  const frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, count: 2, depthTexture: new THREE.DepthTexture(1, 1) });
  const [frameColor, surface] = frame.textures;
  surface.minFilter = surface.magFilter = THREE.NearestFilter;
  const lighting = new THREE.WebGLRenderTarget(1, 1, { ...halfFloat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const lit = new THREE.WebGLRenderTarget(1, 1, { ...halfFloat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  let resolved = new THREE.WebGLRenderTarget(1, 1, halfFloat);
  let history = new THREE.WebGLRenderTarget(1, 1, halfFloat);
  // WebGL skips the draw when a shadow sampler has no depth texture, as in scenes without shadows.
  const noShadow = new THREE.DepthTexture(1, 1);
  noShadow.compareFunction = THREE.LessEqualCompare;
  noShadow.needsUpdate = true;
  const bloom = makeBloom(renderer, quad);
  const occlusion = makeOcclusionMaterial();
  const composite = makeLightingMaterial();
  const temporal = makeTemporalMaterial();
  const finish = new THREE.ShaderMaterial({
    name: 'Film finish',
    depthTest: false,
    depthWrite: false,
    vertexShader: fullscreenVertex,
    uniforms: {
      image: { value: null }, glowMap: { value: bloom.texture }, surfaceMap: { value: surface }, depthMap: { value: frame.depthTexture },
      reprojection: temporal.uniforms.reprojection, jitter: temporal.uniforms.jitter,
      size: { value: new THREE.Vector2() }, glowStrength: { value: .22 }, shutter: { value: .5 }, phase: { value: 0 }, contrast: { value: .08 },
      ...grade.uniforms,
    },
    fragmentShader: /* glsl */ `
      uniform highp sampler2D depthMap;
      ${motionGLSL}
      ${gradeGLSL}
      uniform sampler2D image, glowMap;
      uniform vec2 size;
      uniform float glowStrength, shutter, phase, contrast;
      varying vec2 vUv;

      float filmNoise(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715))));
      }

      vec3 exposedImage() {
        vec3 center = texture2D(image, vUv).rgb;
        vec2 streak = shutter > 0.0 ? motionAt(vUv, texture2D(depthMap, vUv).r) * shutter : vec2(0.0);
        float pixels = length(streak * size);
        streak *= min(1.0, size.y * .022 / max(pixels, .001));
        // Sharpening offsets the softening from temporal accumulation while the view is still.
        vec2 pixel = 1.0 / size;
        vec3 north = texture2D(image, vUv + vec2(0.0, pixel.y)).rgb, south = texture2D(image, vUv - vec2(0.0, pixel.y)).rgb;
        vec3 east = texture2D(image, vUv + vec2(pixel.x, 0.0)).rgb, west = texture2D(image, vUv - vec2(pixel.x, 0.0)).rgb;
        vec3 low = min(center, min(min(north, south), min(east, west)));
        vec3 high = max(center, max(max(north, south), max(east, west)));
        vec3 crisp = clamp(center + (center * 4.0 - north - south - east - west) * .16, low, high);
        if (pixels < .75) return crisp;

        float offset = filmNoise(gl_FragCoord.xy + phase * 3.17) - .5;
        vec3 sum = center;
        for (int i = 0; i < 8; i++) {
          sum += texture2D(image, clamp(vUv + streak * ((float(i) + .5 + offset) / 8.0 - .5), pixel, 1.0 - pixel)).rgb;
        }
        return mix(crisp, sum / 9.0, smoothstep(.75, 2.5, pixels));
      }

      void main() {
        vec3 color = exposedImage() + texture2D(glowMap, vUv).rgb * glowStrength;
        vec2 lensPoint = vUv - .5;
        color *= 1.0 - .30 * dot(lensPoint, lensPoint);
        // A gentle film contrast curve around middle grey.
        float exposed = max(dot(color, vec3(.2126, .7152, .0722)), 1e-5);
        color *= pow(exposed / .18, contrast);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = gradeColor(gl_FragColor.rgb);
        // Fine grain hides banding in the sky and mist.
        gl_FragColor.rgb += (filmNoise(gl_FragCoord.xy + phase * 7.31) - .5) * (1.6 / 255.0);
      }
    `,
  });

  const size = new THREE.Vector2();
  const viewProjection = new THREE.Matrix4(), jitteredViewProjection = new THREE.Matrix4();
  const previousViewProjection = new THREE.Matrix4();
  const drift = new THREE.Matrix4();
  const eye = new THREE.Vector3(), previousEye = new THREE.Vector3();
  const forward = new THREE.Vector3(), previousForward = new THREE.Vector3();
  const lightDirection = new THREE.Vector3(0, 1, 0);
  const sunlight = new THREE.Color();
  let enabled = false;
  let frameIndex = 0;
  let restart = true;
  let previousScene: THREE.Scene | undefined;
  let previousTravel = 0;
  let previousTime = 0;

  function draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    quad.material = material;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  function drawOverlay({ overlay, camera }: FrameInput, depth: THREE.Texture | null) {
    if (!overlay) return;
    overlay.setDepth(depth);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(overlay.scene, camera);
    renderer.autoClear = autoClear;
  }

  function setAtmosphere(input: FrameInput) {
    const { light, scattering = 1, hazeShape = flat, time = 0 } = input;
    if (light) lightDirection.subVectors(light.position, light.target.position).normalize();
    if (light) sunlight.copy(light.color).multiplyScalar(light.intensity * scattering);
    else sunlight.copy(black);
    const { values } = globals;
    (values.atmosphereSun as THREE.Vector3).copy(lightDirection);
    values.atmosphereGlow = [sunlight.r * meanVisibility, sunlight.g * meanVisibility, sunlight.b * meanVisibility];
    (values.atmosphereShape as THREE.Vector2).copy(hazeShape);
    values.forestPreviousTime = previousTime;
    previousTime = time;
  }

  function render(input: FrameInput) {
    const { scene, camera, light, airShadow = light?.shadow, night = false, waterLevel = -1000, travel = 0, delta = 1 / 60 } = input;
    setAtmosphere(input);
    if (!enabled) {
      globals.values.temporalPhase = 0;
      globals.upload();
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      drawOverlay(input, null);
      return;
    }

    scene.updateMatrixWorld();
    if (!camera.parent) camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camera.getWorldPosition(eye);
    camera.getWorldDirection(forward);
    const moved = travel - previousTravel;
    // A jump to another place has no usable history.
    restart ||= scene !== previousScene || eye.distanceToSquared(previousEye) > 4 || forward.dot(previousForward) < .6
      || Math.abs(moved) > 4;
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (restart) previousViewProjection.copy(viewProjection);

    // Shift the projection by less than a pixel, then undo it after the scene pass.
    frameIndex = frameIndex % 4096 + 1;
    const { elements } = camera.projectionMatrix;
    const offsetX = elements[8], offsetY = elements[9];
    const jitter = jitterSequence[frameIndex % jitterCount];
    temporal.uniforms.jitter.value.set(jitter.x / size.x, jitter.y / size.y);
    elements[8] -= 2 * jitter.x / size.x;
    elements[9] -= 2 * jitter.y / size.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    jitteredViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const { values } = globals;
    values.temporalPhase = frameIndex % jitterCount + 1;
    (values.motionProjection as THREE.Matrix4).copy(viewProjection);
    (values.motionPreviousProjection as THREE.Matrix4).copy(previousViewProjection);
    globals.upload();
    input.prepare?.();
    const fog = scene.fog instanceof THREE.FogExp2 ? scene.fog : undefined;
    const sunlitAir = Boolean(fog && light?.castShadow && renderer.shadowMap.enabled);
    if (sunlitAir) {
      // The volumetric pass adds the scattered sunlight, so the materials leave it out.
      values.atmosphereGlow = [0, 0, 0];
      globals.upload('atmosphereGlow');
    }
    tracker.begin(scene);
    renderer.setRenderTarget(frame);
    renderer.render(scene, camera);
    tracker.end();

    const reprojection = temporal.uniforms.reprojection.value as THREE.Matrix4;
    drift.makeTranslation(0, 0, restart ? 0 : -moved);
    reprojection.copy(previousViewProjection).multiply(drift).multiply(jitteredViewProjection.invert());

    const airMap = sunlitAir ? airShadow?.map?.depthTexture : undefined;
    for (const { uniforms } of [occlusion, composite]) {
      uniforms.depthMap.value = frame.depthTexture;
      uniforms.lens.value.set(elements[0], elements[5], elements[8], elements[9]);
      uniforms.lensDepth.value.set(elements[10], elements[14]);
      uniforms.viewRotation.value.setFromMatrix4(camera.matrixWorld);
      uniforms.eye.value.copy(eye);
      uniforms.atmosphereSun.value.copy(lightDirection);
      uniforms.atmosphereShape.value.copy(values.atmosphereShape as THREE.Vector2);
    }
    const o = occlusion.uniforms;
    o.phase.value = frameIndex % 64;
    o.lit.value = Boolean(light);
    o.lightDirection.value.copy(lightDirection).transformDirection(camera.matrixWorldInverse);
    o.sunlitAir.value = Boolean(airMap);
    o.airShadow.value = airMap ?? noShadow;
    o.airDensity.value = fog?.density ?? 0;
    if (airShadow) o.airShadowMatrix.value.copy(airShadow.matrix);
    draw(occlusion, lighting);

    const c = composite.uniforms;
    c.frame.value = frameColor;
    c.surfaceMap.value = surface;
    c.lightingMap.value = lighting.texture;
    c.haze.value.copy(fog?.color ?? black);
    c.hazeDensity.value = fog?.density ?? 0;
    c.waterLevel.value = waterLevel;
    c.sunlight.value.copy(airMap ? sunlight : black);
    draw(composite, lit);

    const t = temporal.uniforms;
    t.frame.value = lit.texture;
    t.historyMap.value = history.texture;
    t.surfaceMap.value = surface;
    t.depthMap.value = frame.depthTexture;
    t.restart.value = restart;
    draw(temporal, resolved);

    bloom.render(resolved, night);
    const f = finish.uniforms;
    f.image.value = resolved.texture;
    f.glowStrength.value = night ? .26 : .19;
    // Night scenes need all of their shadow detail to stay walkable.
    f.contrast.value = night || !light ? 0 : .08;
    // A fixed 1/120 s exposure keeps the blur length independent of the frame rate.
    f.shutter.value = restart || reducedMotion.matches ? 0 : Math.min(.5, 1 / 120 / Math.max(delta, .001));
    f.phase.value = frameIndex % 64;
    draw(finish, null);

    [resolved, history] = [history, resolved];
    elements[8] = offsetX;
    elements[9] = offsetY;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    drawOverlay(input, frame.depthTexture);
    previousViewProjection.copy(viewProjection);
    previousEye.copy(eye);
    previousForward.copy(forward);
    previousScene = scene;
    previousTravel = travel;
    restart = false;
  }

  return {
    render(input: FrameInput) {
      render(input);
      // The full pipeline grades in its last pass.
      if (!enabled) grade.apply();
    },
    setQuality(quality: Quality) {
      enabled = supported && quality !== 'low';
      const fine = quality === 'high';
      Object.assign(occlusion.defines, { SLICES: fine ? 3 : 2, CONTACT_STEPS: fine ? 12 : 8, AIR_STEPS: fine ? 32 : 20 });
      occlusion.needsUpdate = true;
    },
    resize() {
      renderer.getDrawingBufferSize(size);
      const width = enabled ? Math.max(1, size.x) : 1, height = enabled ? Math.max(1, size.y) : 1;
      size.set(width, height);
      for (const target of [frame, lit, resolved, history]) target.setSize(width, height);
      lighting.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      bloom.setSize(width, height);
      occlusion.uniforms.pixel.value.set(1 / lighting.width, 1 / lighting.height);
      composite.uniforms.halfSize.value.set(lighting.width, lighting.height);
      temporal.uniforms.size.value.copy(size);
      finish.uniforms.size.value.copy(size);
      restart = true;
    },
    restart() { restart = true; },
  };
}
