import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceNoiseGLSL } from '../../world/terrain';

type LogSurfaces = { bark: THREE.Texture; barkNormal: THREE.Texture; barkRough: THREE.Texture; featherMoss: THREE.Texture };
type Section = {
  start: THREE.Vector3;
  end: THREE.Vector3;
  rootRadius: number;
  tipRadius: number;
  bend: number;
  fracture: number;
  seed: number;
  rootBroken?: boolean;
};

function timber(section: Section) {
  const { start, end, rootRadius, tipRadius, bend, fracture, seed, rootBroken = false } = section;
  const axis = new THREE.Vector3().subVectors(end, start).normalize();
  const across = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), axis).normalize();
  const binormal = new THREE.Vector3().crossVectors(axis, across);
  const rows = 22, sides = 48, ringDepth = 7;
  const center = new THREE.Vector3();
  const point = new THREE.Vector3();
  const { lerp } = THREE.MathUtils;

  function sample(t: number, angle: number, radiusRatio = 1) {
    const radius = lerp(rootRadius, tipRadius, t) * (1 + .046 * Math.sin(t * Math.PI)
      + .055 * Math.sin(angle * 3 + t * 1.4 + seed) + .032 * Math.cos(angle * 11 - t * 3)
      + .025 * Math.sin(angle * 19 + seed + t * 1.7));
    const ribs = .48 + .27 * Math.sin(3 * angle + seed) + .15 * Math.cos(11 * angle - seed)
      + .10 * Math.sin(19 * angle + seed);
    const breakAtEnd = fracture * (t ** 10 - (rootBroken ? (1 - t) ** 10 : 0));
    center.lerpVectors(start, end, t).addScaledVector(binormal, Math.sin(Math.PI * t) * bend);
    return point.copy(center)
      .addScaledVector(across, Math.cos(angle) * radius * radiusRatio)
      .addScaledVector(binormal, Math.sin(angle) * radius * radiusRatio)
      .addScaledVector(axis, breakAtEnd * (ribs * radiusRatio ** 3 - .15));
  }

  function build(endAt?: number) {
    const count = endAt === undefined ? rows : ringDepth;
    const positions: number[] = [], uv: number[] = [], indices: number[] = [];
    for (let row = 0; row <= count; row++) {
      const ratio = row / count;
      for (let side = 0; side <= sides; side++) {
        const angle = side % sides / sides * Math.PI * 2;
        const radius = endAt === undefined ? 1 : Math.max(.001, ratio);
        sample(endAt ?? ratio, angle, radius);
        positions.push(point.x, point.y, point.z);
        if (endAt === undefined) uv.push(side / sides * 1.1 + seed * .23, ratio * start.distanceTo(end) * 1.9);
        else uv.push(.5 + .5 * radius * Math.cos(angle), .5 + .5 * radius * Math.sin(angle));
        if (row === 0 || side === 0) continue;
        const a = (row - 1) * (sides + 1) + side - 1;
        const b = a + sides + 1;
        if (endAt === 0) indices.push(a, b + 1, b, a, a + 1, b + 1);
        else if (endAt === 1) indices.push(a, b, b + 1, a, b + 1, a + 1);
        else indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    const normals = mesh.attributes.normal;
    const smooth = new THREE.Vector3(), other = new THREE.Vector3();
    for (let row = 0; row <= count; row++) {
      const first = row * (sides + 1), last = first + sides;
      smooth.fromBufferAttribute(normals, first).add(other.fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, smooth.x, smooth.y, smooth.z);
      normals.setXYZ(last, smooth.x, smooth.y, smooth.z);
    }
    return mesh;
  }
  return { shell: build(), tip: build(1), base: rootBroken ? build(0) : undefined };
}

function logGeometry({ halfWidth, halfDepth, height }: { halfWidth: number; halfDepth: number; height: number }) {
  const sections = [
    timber({ start: new THREE.Vector3(-.69, .16, -.01), end: new THREE.Vector3(.67, .175, .038),
      rootRadius: .223, tipRadius: .179, bend: .04, fracture: .07, seed: 1.3, rootBroken: true }),
    timber({ start: new THREE.Vector3(-.36, .265, -.08), end: new THREE.Vector3(-.25, .385, -.137),
      rootRadius: .061, tipRadius: .038, bend: .009, fracture: .028, seed: 2.4 }),
    timber({ start: new THREE.Vector3(.34, .25, .09), end: new THREE.Vector3(.47, .359, .156),
      rootRadius: .049, tipRadius: .028, bend: -.012, fracture: .035, seed: 3.8 }),
  ];
  const shells = sections.map(({ shell }) => shell);
  const ends = sections.flatMap(({ tip, base }) => base ? [tip, base] : [tip]);
  const bark = mergeGeometries(shells)!;
  const wood = mergeGeometries(ends)!;
  const result = mergeGeometries([bark, wood], true)!;
  for (const part of [...shells, ...ends, bark, wood]) part.dispose();

  result.computeBoundingBox();
  const bounds = result.boundingBox!;
  const size = bounds.getSize(new THREE.Vector3());
  result.translate(-(bounds.min.x + size.x / 2), 0, -(bounds.min.z + size.z / 2));
  result.scale(2 * halfWidth / size.x, height / bounds.max.y, 2 * halfDepth / size.z);
  return result;
}

export function makeRunnerLog(surfaces: LogSurfaces, bounds: Parameters<typeof logGeometry>[0]) {
  const bark = new THREE.MeshStandardMaterial({
    map: surfaces.bark, normalMap: surfaces.barkNormal, roughnessMap: surfaces.barkRough,
    normalScale: new THREE.Vector2(.78, .78), roughness: 1,
  });
  bark.onBeforeCompile = shader => {
    shader.uniforms.logMoss = { value: surfaces.featherMoss };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLogPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLogPosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLogPosition;
        uniform sampler2D logMoss;
        ${surfaceNoiseGLSL}
      `)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 p = vLogPosition;
        float varied = surfaceNoise(vec2(p.x*11.0 + p.z*13.0, p.y*21.0 + p.z*7.0));
        float grit = surfaceNoise(p.xz * 88.0 + p.y * 29.0);
        float damp = 1.0 - smoothstep(.015,.19,p.y);
        vec3 dryBark = diffuseColor.rgb * vec3(1.09,1.015,.91);
        vec3 bleachedWood = vec3(.32,.204,.107) * mix(.83,1.19,grit);
        float scar = smoothstep(.69,.85,varied) * smoothstep(.10,.24,p.y);
        dryBark = mix(dryBark, bleachedWood, scar * .84);
        vec2 mossUV = vec2(p.x * 2.9 + p.y * .73, p.z * 3.9 - p.y * 1.29);
        vec3 moss = texture2D(logMoss,mossUV).rgb * vec3(1.02,1.08,.88);
        float coverage = smoothstep(.34,.71,varied*.75 + grit*.14 + damp*.23 + .20*smoothstep(.22,.40,p.y));
        diffuseColor.rgb = mix(dryBark * (1.0 - damp*.49), moss * (1.0 - damp*.26), coverage*.82);
      `);
  };

  const endgrain = new THREE.MeshStandardMaterial({ roughness: .93 });
  endgrain.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vEndGrain;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvEndGrain = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vEndGrain;
        ${surfaceNoiseGLSL}
      `)
      .replace('#include <map_fragment>', `
        vec2 p = (vEndGrain-.5)*2.0;
        float rim = length(p);
        vec2 q = p+vec2(.13,-.09);
        float a = atan(q.y,q.x);
        float r = length(q);
        float wobble = .021*sin(a*3.0+r*4.2)+.016*cos(a*7.0-r*5.0);
        float growth = (r+wobble)*20.0 + .81*sin(r*13.0) + .37*sin(r*26.0);
        float alias = min(.43, fwidth(growth));
        float lateWood = (1.0 - smoothstep(.07,.18+alias,abs(fract(growth)-.5))) * (1.0 - alias*1.4);
        float fibers = surfaceNoise(vec2(p.x*98.0+p.y*49.0,p.y*134.0));
        float weathered = surfaceNoise(p*7.0);
        vec3 heart = mix(vec3(.32,.182,.091),vec3(.46,.29,.145),weathered);
        vec3 sap = vec3(.57,.40,.22);
        vec3 wood = mix(heart,sap,smoothstep(.45,.84,rim)) * mix(.84,1.15,fibers);
        float angle = atan(p.y+.001,p.x+.001);
        float split = pow(max(0.0,cos(angle*7.0 + .55*sin(angle*3.0))),71.0)
          * smoothstep(.22,.92,rim+.24*sin(angle*4.0));
        float barkEdge = smoothstep(.90,.99,rim + .023*sin(angle*21.0) + .024*(fibers-.5));
        float wear = mix(.87,1.0,smoothstep(.05,.46,r));
        diffuseColor.rgb *= mix(wood * (1.0 - .28*lateWood - .66*split) * wear,
          vec3(.115,.075,.039)*mix(.65,1.25,fibers), barkEdge);
        float relief = .0011*lateWood + .00075*fibers - .0028*split;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 dx = dFdx(-vViewPosition);
        vec3 dy = dFdy(-vViewPosition);
        vec3 aroundX = cross(dy,normal);
        vec3 aroundY = cross(normal,dx);
        float det = dot(dx,aroundX);
        vec3 grain = sign(det) * (dFdx(relief)*aroundX + dFdy(relief)*aroundY);
        normal = normalize(max(abs(det), 1e-8)*normal - grain);
      `);
  };
  return { geometry: logGeometry(bounds), materials: [bark, endgrain] };
}
