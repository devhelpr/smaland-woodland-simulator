import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Grades display-encoded RGB after tone mapping. */
export const gradeGLSL = /* glsl */ `
  uniform float saturation, vibrance;

  vec3 gradeColor(vec3 color) {
    float luma = dot(color, vec3(.2126, .7152, .0722));
    float high = max(color.r, max(color.g, color.b));
    float low = min(color.r, min(color.g, color.b));
    float chroma = (high - low) / max(high, .001);
    float gain = max(0.0, 1.0 + vibrance * (1.0 - chroma));
    // Limit the selective boost to the available RGB range at this luma.
    float headroom = min((1.0 - luma) / max(high - luma, .0001),
                       luma / max(luma - low, .0001));
    gain = min(gain, max(1.0, headroom));
    return clamp(vec3(luma) + (color - luma) * gain * saturation, 0.0, 1.0);
  }
`;

export type ColorGrade = ReturnType<typeof makeColorGrade>;

export function makeColorGrade(renderer: THREE.WebGLRenderer) {
  const size = new THREE.Vector2();
  const uniforms = { saturation: { value: 1 }, vibrance: { value: 0 } };
  const image = { value: null as THREE.FramebufferTexture | null };
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { ...uniforms, frame: image },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D frame;
      varying vec2 vUv;
      ${gradeGLSL}

      void main() {
        // The copied framebuffer already contains tone-mapped, display-encoded RGB.
        gl_FragColor = vec4(gradeColor(texture2D(frame, vUv).rgb), 1.0);
      }
    `,
  }));

  return {
    uniforms,
    set(saturation: number, vibrance: number) {
      uniforms.saturation.value = saturation / 100;
      uniforms.vibrance.value = vibrance / 100;
    },
    apply() {
      if (uniforms.saturation.value === 1 && uniforms.vibrance.value === 0) return;
      renderer.getDrawingBufferSize(size);
      if (size.x < 1 || size.y < 1) return;
      let frame = image.value;
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) {
        frame?.dispose();
        frame = new THREE.FramebufferTexture(size.x, size.y);
        image.value = frame;
      }
      renderer.copyFramebufferToTexture(frame);
      quad.render(renderer);
    },
  };
}
