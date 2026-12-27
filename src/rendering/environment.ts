import * as THREE from 'three';

type Backdrop = { zenith: string; horizon: string; ground: string; softbox?: number };

/**
 * Image-based lighting from an HDR capture of the physical sky. The cube holds linear, half-float radiance
 * and excludes the solar disk, which the directional light already covers. PMREM prefilters it per roughness.
 */
export function makeEnvironment(renderer: THREE.WebGLRenderer, dome: THREE.Mesh, setCapture: (active: boolean) => void) {
  const generator = new THREE.PMREMGenerator(renderer);
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, depthBuffer: false });
  const cubeCamera = new THREE.CubeCamera(.1, 10, cube);
  const scene = new THREE.Scene();
  let filtered: THREE.WebGLRenderTarget | null = null;
  let pending = true;
  let sinceCapture = Infinity;

  function filterCube(target: THREE.WebGLRenderTarget | null) {
    return generator.fromCubemap(cube.texture, target);
  }

  return {
    invalidate() { pending = true; },
    /** Captures at most eight times per second while a slider moves. */
    update(delta: number) {
      sinceCapture += delta;
      if (!pending || sinceCapture < .12) return filtered!.texture;
      pending = false;
      sinceCapture = 0;
      const parent = dome.parent;
      scene.add(dome);
      setCapture(true);
      cubeCamera.update(renderer, scene);
      setCapture(false);
      scene.remove(dome);
      parent?.add(dome);
      filtered = filterCube(filtered);
      return filtered.texture;
    },
    /** A fixed environment for scenes that do not follow the weather settings. */
    backdrop({ zenith, horizon, ground, softbox = 0 }: Backdrop) {
      const material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          zenith: { value: new THREE.Color(zenith) }, horizon: { value: new THREE.Color(horizon) },
          ground: { value: new THREE.Color(ground) }, softbox: { value: softbox },
        },
        vertexShader: /* glsl */ `
          varying vec3 ray;
          void main() {
            ray = position;
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 zenith, horizon, ground;
          uniform float softbox;
          varying vec3 ray;
          void main() {
            vec3 d = normalize(ray);
            vec3 color = mix(horizon, zenith, smoothstep(0.0, .8, d.y));
            color = mix(color, ground, smoothstep(.04, -.12, d.y));
            // A broad overhead panel gives glossy surfaces a readable highlight.
            color += softbox * smoothstep(.72, .94, dot(d, normalize(vec3(.35, .8, .5))));
            gl_FragColor = vec4(color, 1.0);
          }
        `,
      });
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material);
      shell.frustumCulled = false;
      const studio = new THREE.Scene();
      studio.add(shell);
      cubeCamera.update(renderer, studio);
      shell.geometry.dispose();
      material.dispose();
      return filterCube(null).texture;
    },
  };
}
