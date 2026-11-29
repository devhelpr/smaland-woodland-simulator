import { Box2, Vector2, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';

// The range stores the start and end of the blend and an optional maximum draw distance.
export type Lod = { range: Vector3; detailed: boolean };

export function applyVegetationLod(shader: WebGLProgramParametersWithUniforms, { range, detailed }: Lod) {
  // The same screen-space sample selects both representations wherever their silhouettes overlap.
  shader.uniforms.lodRange = { value: range };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nflat varying float vVegetationDistance; uniform vec3 lodRange;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      vec3 lodRoot = (modelMatrix * instanceMatrix[3]).xyz;
      vVegetationDistance = distance(cameraPosition.xz, lodRoot.xz);
      if (${detailed ? 'vVegetationDistance >= lodRange.y' : 'vVegetationDistance <= lodRange.x'}
          || (lodRange.z > 0.0 && vVegetationDistance >= lodRange.z)) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nflat varying float vVegetationDistance; uniform vec3 lodRange;')
    .replace('#include <alphahash_fragment>', `
      float lodBlend = smoothstep(lodRange.x, lodRange.y, vVegetationDistance);
      float lodCoverage = lodRange.z > 0.0
        ? 1.0 - smoothstep(lodRange.z - 7.0, lodRange.z, vVegetationDistance) : 1.0;
      uvec2 lodPixel = uvec2(gl_FragCoord.xy);
      uint lodHash = (lodPixel.x ^ (lodPixel.y * 1664525u)) * 747796405u + 2891336453u;
      lodHash = ((lodHash >> ((lodHash >> 28u) + 4u)) ^ lodHash) * 277803737u;
      float lodSample = float(((lodHash >> 22u) ^ lodHash) & 65535u) * (1.0 / 65536.0);
      if (lodSample >= lodCoverage || ${detailed ? 'lodSample < lodBlend' : 'lodSample >= lodBlend'}) discard;
      #include <alphahash_fragment>
    `);
}

export function makeLodVisibility(entries: readonly { x: number; z: number }[], range: Vector3) {
  const bounds = new Box2(), point = new Vector2();
  for (const { x, z } of entries) bounds.expandByPoint(point.set(x, z));
  // World batches are refreshed after the player has moved 2.6 metres.
  return (x: number, z: number, detailed: boolean) => !bounds.isEmpty()
    && bounds.distanceToPoint(point.set(x, z)) < (detailed ? Math.min(range.y, range.z || Infinity) : range.z) + 3;
}
