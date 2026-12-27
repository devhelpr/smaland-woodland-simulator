import { Box2, MathUtils, Vector2, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';

// The range stores the start and end of the blend and an optional maximum draw distance.
export type Lod = { range: Vector3; detailed: boolean; heightScaled?: boolean; outer?: Vector3 };

const referenceTreeHeight = 14;
const maximumTreeScale = 1.42;
export const treeLodScale = (height: number) => MathUtils.clamp(height / referenceTreeHeight, .56, maximumTreeScale);

export function applyVegetationLod(shader: WebGLProgramParametersWithUniforms, { range, detailed, heightScaled, outer }: Lod) {
  // The same screen-space sample selects both representations wherever their silhouettes overlap.
  shader.uniforms.lodRange = { value: range };
  if (outer) shader.uniforms.lodOuter = { value: outer };
  const declarations = `#include <common>
    flat varying float vVegetationDistance;
    uniform vec3 lodRange;
    ${outer ? 'uniform vec3 lodOuter;' : ''}
  `;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', declarations)
    .replace('#include <project_vertex>', `#include <project_vertex>
      vec3 lodRoot = (modelMatrix * instanceMatrix[3]).xyz;
      ${heightScaled ? `
        float lodHeight = length((modelMatrix * instanceMatrix[1]).xyz);
        vec3 lodCenter = lodRoot + vec3(0.0, lodHeight * .62, 0.0);
        float lodScale = clamp(lodHeight / ${referenceTreeHeight.toFixed(1)}, .56, ${maximumTreeScale})
          * clamp(projectionMatrix[1][1] / 1.60, .75, 1.0);
        vVegetationDistance = distance(cameraPosition, lodCenter) / lodScale;
      ` : 'vVegetationDistance = distance(cameraPosition.xz, lodRoot.xz);'}
      if (${detailed ? 'vVegetationDistance >= lodRange.y' : 'vVegetationDistance <= lodRange.x'}
          || (lodRange.z > 0.0 && vVegetationDistance >= lodRange.z)
          ${outer ? '|| vVegetationDistance >= lodOuter.y' : ''}) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', declarations)
    .replace('#include <alphahash_fragment>', `
      float lodBlend = smoothstep(lodRange.x, lodRange.y, vVegetationDistance);
      float lodCoverage = lodRange.z > 0.0
        ? 1.0 - smoothstep(lodRange.z - 7.0, lodRange.z, vVegetationDistance) : 1.0;
      // A new pattern each frame lets temporal anti-aliasing resolve the blend.
      uvec2 lodPixel = uvec2(gl_FragCoord.xy) + uint(temporalPhase) * uvec2(37u, 17u);
      uint lodHash = (lodPixel.x ^ (lodPixel.y * 1664525u)) * 747796405u + 2891336453u;
      lodHash = ((lodHash >> ((lodHash >> 28u) + 4u)) ^ lodHash) * 277803737u;
      float lodSample = float(((lodHash >> 22u) ^ lodHash) & 65535u) * (1.0 / 65536.0);
      if (lodSample >= lodCoverage || ${detailed ? 'lodSample < lodBlend' : 'lodSample >= lodBlend'}
        ${outer ? '|| lodSample < smoothstep(lodOuter.x, lodOuter.y, vVegetationDistance)' : ''}) discard;
      #include <alphahash_fragment>
    `);
}

export function makeLodVisibility(entries: readonly { x: number; z: number }[], range: Vector3, heightScaled = false) {
  const bounds = new Box2(), point = new Vector2();
  for (const { x, z } of entries) bounds.expandByPoint(point.set(x, z));
  // World batches are refreshed after the player has moved 2.6 metres.
  return (x: number, z: number, detailed: boolean) => !bounds.isEmpty()
    && bounds.distanceToPoint(point.set(x, z)) < (detailed ? Math.min(range.y, range.z || Infinity) * (heightScaled ? maximumTreeScale : 1) : range.z) + 3;
}
