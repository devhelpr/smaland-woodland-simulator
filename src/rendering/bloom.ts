import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Quality } from './weather';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function makeBloom(renderer: THREE.WebGLRenderer) {
  const supported = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const supportedSamples: Int32Array = supported
    ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)
    : new Int32Array();
  const frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const highlights = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const horizontal = highlights.clone();
  const size = new THREE.Vector2();
  let enabled = false;

  const extract = new THREE.ShaderMaterial({
    name: 'Bloom highlights',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader,
    uniforms: {
      frame: { value: frame.texture },
      pixel: { value: new THREE.Vector2() },
      threshold: { value: 1.2 },
    },
    fragmentShader: /* glsl */ `
      uniform sampler2D frame;
      uniform vec2 pixel;
      uniform float threshold;
      varying vec2 vUv;

      vec3 highlight(vec2 offset) {
        vec3 color = texture2D(frame, vUv + offset * pixel).rgb;
        float luma = dot(color, vec3(.2126, .7152, .0722));
        float excess = max(luma - threshold, 0.0) * smoothstep(threshold, threshold + .25, luma);
        return color * min(excess, 3.0) / max(luma, .001);
      }

      void main() {
        // Threshold each sample before averaging so small glints survive the downsample.
        gl_FragColor = vec4(.25 * (highlight(vec2(-.5, -.5)) + highlight(vec2(.5, -.5))
          + highlight(vec2(-.5, .5)) + highlight(vec2(.5, .5))), 1.0);
      }
    `,
  });
  const blur = new THREE.ShaderMaterial({
    name: 'Bloom blur',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader,
    uniforms: {
      image: { value: highlights.texture },
      direction: { value: new THREE.Vector2() },
    },
    fragmentShader: /* glsl */ `
      uniform sampler2D image;
      uniform vec2 direction;
      varying vec2 vUv;

      void main() {
        // Bilinear sampling combines adjacent Gaussian taps.
        vec3 color = texture2D(image, vUv).rgb * .227027;
        vec2 inner = direction * 1.384615;
        vec2 outer = direction * 3.230769;
        color += (texture2D(image, vUv - inner).rgb + texture2D(image, vUv + inner).rgb) * .316216;
        color += (texture2D(image, vUv - outer).rgb + texture2D(image, vUv + outer).rgb) * .070270;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const composite = new THREE.ShaderMaterial({
    name: 'Bloom composite',
    depthTest: false,
    depthWrite: false,
    vertexShader,
    uniforms: {
      frame: { value: frame.texture },
      glow: { value: highlights.texture },
      strength: { value: .22 },
    },
    fragmentShader: /* glsl */ `
      uniform sampler2D frame, glow;
      uniform float strength;
      varying vec2 vUv;

      void main() {
        gl_FragColor = vec4(texture2D(frame, vUv).rgb + texture2D(glow, vUv).rgb * strength, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const quad = new FullScreenQuad(extract);

  return {
    setQuality(quality: Quality) {
      enabled = supported && quality !== 'low';
      const sampleLimit = quality === 'high' ? 4 : 2;
      const samples = enabled ? supportedSamples.find(count => count <= sampleLimit) ?? 0 : 0;
      if (frame.samples !== samples) {
        frame.dispose();
        frame.samples = samples;
      }
    },
    resize() {
      renderer.getDrawingBufferSize(size);
      frame.setSize(enabled ? Math.max(1, size.x) : 1, enabled ? Math.max(1, size.y) : 1);
      highlights.setSize(Math.ceil(frame.width / 2), Math.ceil(frame.height / 2));
      horizontal.setSize(highlights.width, highlights.height);
      extract.uniforms.pixel.value.set(1 / frame.width, 1 / frame.height);
    },
    render(scene: THREE.Scene, camera: THREE.Camera, night: boolean) {
      if (!enabled) {
        renderer.render(scene, camera);
        return;
      }

      renderer.setRenderTarget(frame);
      renderer.render(scene, camera);

      // The moon is the brightest part of the night sky, at a lower radiance than the sun.
      extract.uniforms.threshold.value = night ? .72 : 1.2;
      composite.uniforms.strength.value = night ? .30 : .22;
      renderer.setRenderTarget(highlights);
      quad.material = extract;
      quad.render(renderer);

      const radius = Math.max(3, Math.min(frame.width, frame.height) * .008);
      quad.material = blur;
      blur.uniforms.image.value = highlights.texture;
      blur.uniforms.direction.value.set(radius / frame.width, 0);
      renderer.setRenderTarget(horizontal);
      quad.render(renderer);

      blur.uniforms.image.value = horizontal.texture;
      blur.uniforms.direction.value.set(0, radius / frame.height);
      renderer.setRenderTarget(highlights);
      quad.render(renderer);

      renderer.setRenderTarget(null);
      quad.material = composite;
      quad.render(renderer);
    },
  };
}
