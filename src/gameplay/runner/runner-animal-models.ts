import * as THREE from 'three';

const species = {
  moose: { coat: '#654632', dark: '#382b26', light: '#b7a08a', leg: 1.09, width: .43, length: 1.1, neck: .69, head: .39, tail: .19 },
  deer: { coat: '#ac663d', dark: '#573528', light: '#dfbf9a', leg: .78, width: .28, length: .73, neck: .54, head: .25, tail: .20 },
  fox: { coat: '#cf572a', dark: '#442921', light: '#f3d9b7', leg: .32, width: .18, length: .41, neck: .23, head: .19, tail: .52 },
  boar: { coat: '#635048', dark: '#332a28', light: '#baa48b', leg: .36, width: .32, length: .74, neck: .24, head: .31, tail: .16 },
};

export type AnimalKind = keyof typeof species;

export function makeAnimalModels() {
  const oval = new THREE.SphereGeometry(1, 10, 7);
  const tapered = new THREE.CylinderGeometry(.64, 1, 1, 7);
  const point = new THREE.ConeGeometry(1, 1, 5);
  const eye = new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: .48 });
  const up = new THREE.Vector3(0, 1, 0);
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const shadowSize = 32;
  const pixels = new Uint8Array(shadowSize * shadowSize * 4);
  for (let i = 0; i < shadowSize * shadowSize; i++) {
    const x = 2 * (i % shadowSize + .5) / shadowSize - 1;
    const y = 2 * (Math.floor(i / shadowSize) + .5) / shadowSize - 1;
    pixels[i * 4 + 3] = 128 * (1 - THREE.MathUtils.smoothstep(Math.hypot(x, y), .15, 1));
  }
  const shade = new THREE.DataTexture(pixels, shadowSize, shadowSize);
  shade.magFilter = shade.minFilter = THREE.LinearFilter;
  shade.needsUpdate = true;
  const shadow = new THREE.MeshBasicMaterial({ map: shade, transparent: true, opacity: .63, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);


  function fur(color: string) {
    let material = materials.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color, roughness: .94 });
      materials.set(color, material);
    }
    return material;
  }

  function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }

  function spur(parent: THREE.Object3D, material: THREE.Material, start: number[], end: number[], width: number) {
    const a = new THREE.Vector3().fromArray(start);
    const b = new THREE.Vector3().fromArray(end);
    const center = a.clone().lerp(b, .5);
    const mesh = part(parent, tapered, material, center.x, center.y, center.z, width, a.distanceTo(b), width);
    mesh.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
  }

  return function makeModel(kind: AnimalKind) {
    const shape = species[kind];
    const { leg, width, length, neck, head, tail } = shape;
    const coat = fur(shape.coat), dark = fur(shape.dark), light = fur(shape.light);
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    part(root, shadowPlane, shadow, 0, .11, 0, width * 3.9, 1, length * 2.4);

    const back = leg + width * .67;
    part(body, oval, coat, 0, back, -.04, width, width * .99, length * .82);
    part(body, oval, coat, 0, back + width * .09, length * .40, width * .97, width * 1.08, length * .48);
    part(body, oval, kind === 'fox' ? light : coat, 0, back - width * .33, length * .52,
      width * .68, width * .63, length * .42);
    part(body, oval, kind === 'deer' ? light : coat, 0, back, -length * .64,
      width * .78, width * .75, length * .28);

    const tailJoint = new THREE.Group();
    tailJoint.position.set(0, back + width * .25, -length * .77);
    body.add(tailJoint);
    part(tailJoint, oval, coat, 0, .018, -tail * .47, width * .48, width * .49, tail * .65);
    const tip = part(tailJoint, oval, light, 0, .025, -tail * .91, width * .34, width * .35, tail * .30);
    tip.visible = kind === 'fox' || kind === 'deer';
    tailJoint.rotation.x = kind === 'fox' ? -.22 : -.57;

    const neckJoint = new THREE.Group();
    neckJoint.position.set(0, back + width * .27, length * .54);
    body.add(neckJoint);
    part(neckJoint, oval, coat, 0, neck * .30, neck * .15, width * .77, neck * .74, width * .82).rotation.x = .33;
    if (kind === 'moose') part(neckJoint, oval, dark, 0, -.10, neck * .49, .10, .22, .09);
    const skull = new THREE.Group();
    skull.position.set(0, neck * .81, neck * .34);
    neckJoint.add(skull);
    part(skull, oval, coat, 0, 0, 0, head * .62, head * .65, head);
    const muzzleLength = kind === 'moose' ? .92 : .72;
    part(skull, oval, kind === 'fox' || kind === 'deer' ? light : coat, 0, -head * .27, head * .67,
      head * .50, head * .38, head * muzzleLength);
    part(skull, oval, dark, 0, -head * .20, head * (muzzleLength + .55), head * .31, head * .23, head * .16);

    for (const side of [-1, 1]) {
      part(skull, oval, eye, side * head * .53, head * .16, head * .39, .027, .031, .031);
      const earHeight = kind === 'fox' ? 1.22 : 1;
      const ear = part(skull, point, coat, side * head * .52, head * .73, -head * .24,
        head * .39, head * earHeight, head * .31);
      ear.rotation.z = -side * .42;
      part(ear, point, dark, 0, -.10, .45, .55, .61, .46);
      if (kind === 'deer') {
        spur(skull, light, [side * .087, .13, -.09], [side * .22, .39, -.19], .028);
        spur(skull, light, [side * .17, .27, -.14], [side * .17, .39, -.015], .017);
        spur(skull, light, [side * .21, .37, -.17], [side * .26, .48, -.21], .015);
      }
      if (kind === 'moose') {
        spur(skull, light, [side * .13, .11, -.10], [side * .42, .28, -.17], .050);
        part(skull, oval, light, side * .50, .36, -.20, .24, .12, .20).rotation.z = side * .32;
        for (const z of [-.35, -.20, -.055]) {
          spur(skull, light, [side * .51, .37, z], [side * .67, .57, z], .034);
        }
      }
      if (kind === 'boar') {
        spur(skull, light, [side * .13, -.15, .29], [side * .16, -.045, .34], .031);
      }
    }

    const legs = [-1, 1].flatMap(side => [-1, 1].map(end => {
      const hip = new THREE.Group();
      hip.position.set(side * width * .64, leg + width * .20, end * length * .49);
      body.add(hip);
      const thigh = leg * .50;
      const shin = leg * .52;
      part(hip, oval, coat, 0, -thigh * .35, 0, width * .32, thigh * .66, width * .32);
      const knee = new THREE.Group();
      knee.position.y = -thigh;
      hip.add(knee);
      part(knee, tapered, dark, 0, -shin * .47, 0, width * .15, shin, width * .16).rotation.z = Math.PI;
      part(knee, oval, dark, 0, -shin, width * .13, width * .20, width * .16, width * .28);
      return { hip, knee, side, end };
    }));

    function pose(gait: number, effort: number, alert: boolean) {
      body.position.y = -.028 + .050 * effort * (Math.sin(gait * 2) - 1);
      neckJoint.rotation.x = alert ? .21 + effort * .22 : -.04;
      neckJoint.rotation.z = alert ? 0 : .055 * Math.sin(gait * .25);
      tailJoint.rotation.y = Math.sin(gait * .61) * (kind === 'fox' ? .31 : .12);
      for (const { hip, knee, side, end } of legs) {
        const stride = Math.sin(gait + (side === end ? 0 : Math.PI));
        hip.rotation.x = stride * effort * .67;
        knee.rotation.x = -Math.max(0, stride) * effort * .95;
      }
    }
    return { root, pose };
  };
}
