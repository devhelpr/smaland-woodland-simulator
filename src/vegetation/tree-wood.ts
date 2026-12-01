import * as THREE from 'three';

export type Curve = (t: number) => THREE.Vector3;

export function makeTreeWood() {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const frame = new THREE.Quaternion();
  const { lerp } = THREE.MathUtils;

  function sweep(point: Curve, radius: (t: number) => number, sections: number, sides: number,
    tint: (t: number) => readonly number[], barkRepeat: number, phase = 0) {
    const center = Array.from({ length: sections + 1 }, (_, i) => point(i / sections));
    let previousTangent: THREE.Vector3 | undefined, distance = 0;
    const across = new THREE.Vector3();
    const first = positions.length / 3;
    for (let row = 0; row <= sections; row++) {
      const t = row / sections;
      const tangent = point(Math.min(1, t + .005)).sub(point(Math.max(0, t - .005))).normalize();
      if (previousTangent) {
        across.applyQuaternion(frame.setFromUnitVectors(previousTangent, tangent));
        distance += center[row].distanceTo(center[row - 1]);
      } else {
        const up = Math.abs(tangent.y) > .86 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
        across.crossVectors(up, tangent).normalize();
      }
      const binormal = tangent.clone().cross(across).normalize();
      const ringRadius = radius(t);
      const shade = tint(t);
      const taper = row === sections
        ? (radius(t - 1 / sections) - ringRadius) / Math.max(.00001, center[row].distanceTo(center[row - 1]))
        : (ringRadius - radius(t + 1 / sections)) / Math.max(.00001, center[row].distanceTo(center[row + 1]));
      for (let side = 0; side <= sides; side++) {
        const turn = (side % sides) / sides * Math.PI * 2;
        const outward = across.clone().multiplyScalar(Math.cos(turn)).addScaledVector(binormal, Math.sin(turn));
        const vertex = center[row].clone().addScaledVector(outward, ringRadius);
        const normal = outward.addScaledVector(tangent, THREE.MathUtils.clamp(taper, -.8, .8)).normalize();
        positions.push(vertex.x, vertex.y, vertex.z);
        normals.push(normal.x, normal.y, normal.z);
        colors.push(shade[0], shade[1], shade[2]);
        uv.push(side / sides, phase + distance * barkRepeat);

        if (row === 0 || side === 0) continue;
        const lower = first + (row - 1) * (sides + 1) + side - 1;
        const upper = lower + sides + 1;
        indices.push(lower, lower + 1, upper, lower + 1, upper + 1, upper);
      }
      previousTangent = tangent;
    }
    // Seal the cut tip. Branch roots start inside their parent.
    const last = first + sections * (sides + 1);
    for (let side = 1; side < sides - 1; side++) indices.push(last, last + side, last + side + 1);
  }

  return {
    sweep,
    branch(point: Curve, root: number, tip: number, sections: number, sides: number,
      tint: (t: number) => readonly number[], repeat: number, phase = 0) {
      sweep(point, t => lerp(root, tip, t ** .65) * (1 + .45 * (1 - t) ** 6), sections, sides, tint, repeat, phase);
    },
    finish() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(indices);
      return geometry;
    },
  };
}
