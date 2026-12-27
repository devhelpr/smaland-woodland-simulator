import * as THREE from 'three';
import type { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { fullscreenVertex } from './screen-lighting';

const levels = 5;

function pass(name: string, uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending) {
  return new THREE.ShaderMaterial({
    name, uniforms, vertexShader: fullscreenVertex, fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false, transparent: blending !== THREE.NoBlending, blending,
  });
}

/** Bloom from a chain of half-size images. Each level widens the glow without extra samples. */
export function makeBloom(renderer: THREE.WebGLRenderer, quad: FullScreenQuad) {
  const chain = Array.from({ length: levels },
    () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  const extract = pass('Bloom highlights', {
    image: { value: null }, pixel: { value: new THREE.Vector2() }, threshold: { value: 1.2 },
  }, /* glsl */ `
    uniform sampler2D image;
    uniform vec2 pixel;
    uniform float threshold;
    varying vec2 vUv;

    vec4 highlight(vec2 offset) {
      vec3 color = texture2D(image, vUv + offset * pixel).rgb;
      float luma = dot(color, vec3(.2126, .7152, .0722));
      float excess = max(luma - threshold, 0.0) * smoothstep(threshold, threshold + .25, luma);
      color *= min(excess, 3.0) / max(luma, .001);
      // Weight by inverse luminance to keep single bright pixels from flickering.
      float weight = 1.0 / (1.0 + min(excess, 3.0));
      return vec4(color * weight, weight);
    }

    void main() {
      vec4 sum = highlight(vec2(-.5, -.5)) + highlight(vec2(.5, -.5)) + highlight(vec2(-.5, .5)) + highlight(vec2(.5, .5));
      gl_FragColor = vec4(sum.rgb / sum.a, 1.0);
    }
  `);
  const shrink = pass('Bloom downsample', {
    image: { value: null }, pixel: { value: new THREE.Vector2() },
  }, /* glsl */ `
    uniform sampler2D image;
    uniform vec2 pixel;
    varying vec2 vUv;
    void main() {
      vec3 color = texture2D(image, vUv).rgb * .5;
      color += .125 * (texture2D(image, vUv + pixel).rgb + texture2D(image, vUv - pixel).rgb
        + texture2D(image, vUv + vec2(pixel.x, -pixel.y)).rgb + texture2D(image, vUv + vec2(-pixel.x, pixel.y)).rgb);
      gl_FragColor = vec4(color, 1.0);
    }
  `);
  const grow = pass('Bloom upsample', {
    image: { value: null }, pixel: { value: new THREE.Vector2() },
  }, /* glsl */ `
    uniform sampler2D image;
    uniform vec2 pixel;
    varying vec2 vUv;
    void main() {
      vec2 wide = pixel * 2.0;
      vec3 color = texture2D(image, vUv + pixel).rgb + texture2D(image, vUv - pixel).rgb
        + texture2D(image, vUv + vec2(pixel.x, -pixel.y)).rgb + texture2D(image, vUv + vec2(-pixel.x, pixel.y)).rgb;
      color = color * 2.0 + texture2D(image, vUv + vec2(wide.x, 0.0)).rgb + texture2D(image, vUv - vec2(wide.x, 0.0)).rgb
        + texture2D(image, vUv + vec2(0.0, wide.y)).rgb + texture2D(image, vUv - vec2(0.0, wide.y)).rgb;
      gl_FragColor = vec4(color / 12.0 * .72, 1.0);
    }
  `, THREE.AdditiveBlending);

  function draw(material: THREE.ShaderMaterial, source: THREE.Texture, width: number, height: number, target: THREE.WebGLRenderTarget) {
    material.uniforms.image.value = source;
    material.uniforms.pixel.value.set(1 / width, 1 / height);
    quad.material = material;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  return {
    texture: chain[0].texture,
    setSize(width: number, height: number) {
      for (const target of chain) {
        width = Math.max(1, Math.ceil(width / 2));
        height = Math.max(1, Math.ceil(height / 2));
        target.setSize(width, height);
      }
    },
    render(source: THREE.WebGLRenderTarget, night: boolean) {
      // The moon is the brightest part of the night sky, at a lower radiance than the sun.
      extract.uniforms.threshold.value = night ? .72 : 1.2;
      draw(extract, source.texture, source.width, source.height, chain[0]);
      for (let i = 1; i < levels; i++) {
        draw(shrink, chain[i - 1].texture, chain[i - 1].width, chain[i - 1].height, chain[i]);
      }
      const { autoClear } = renderer;
      renderer.autoClear = false;
      for (let i = levels - 1; i > 0; i--) {
        draw(grow, chain[i].texture, chain[i].width, chain[i].height, chain[i - 1]);
      }
      renderer.autoClear = autoClear;
    },
  };
}
