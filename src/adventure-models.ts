import * as THREE from 'three';

export function makeAdventureModels() {
  const group = new THREE.Group();
  group.visible = false;

  const stone = new THREE.MeshStandardMaterial({ color: '#414a47', roughness: .94, flatShading: true });
  const brass = new THREE.MeshStandardMaterial({ color: '#b78142', metalness: .57, roughness: .38 });
  const bark = new THREE.MeshStandardMaterial({ color: '#24252a', roughness: .92, flatShading: true });
  const liveLight = new THREE.MeshBasicMaterial({ color: '#ffc36b', toneMapped: false });
  const deadLight = new THREE.MeshBasicMaterial({ color: '#3c3933' });

  function mesh(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }

  const beacon = new THREE.Group();
  group.add(beacon);
  mesh(beacon, new THREE.CylinderGeometry(.51, .69, .23, 7), stone, 0, .12, 0);
  mesh(beacon, new THREE.CylinderGeometry(.29, .39, .72, 6), stone, 0, .50, 0);
  mesh(beacon, new THREE.CylinderGeometry(.39, .29, .13, 6), brass, 0, .89, 0);
  const flame = mesh(beacon, new THREE.OctahedronGeometry(.23), deadLight, 0, 1.14, 0);
  flame.scale.y = 1.5;
  mesh(beacon, new THREE.ConeGeometry(.42, .28, 6), brass, 0, 1.54, 0);
  for (let i = 0; i < 6; i++) {
    const angle = i / 6 * Math.PI * 2;
    mesh(beacon, new THREE.CylinderGeometry(.017, .023, .52, 5), brass,
      Math.cos(angle) * .31, 1.17, Math.sin(angle) * .31);
  }

  function makeShard(color: string) {
    const root = new THREE.Group();
    group.add(root);
    const pedestal = mesh(root, new THREE.DodecahedronGeometry(.52, 0), stone, 0, .27, 0);
    pedestal.scale.set(1, .62, .87);
    const core = new THREE.Group();
    root.add(core);
    const glow = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.3, roughness: .26, flatShading: true });
    const crystal = mesh(core, new THREE.OctahedronGeometry(.26), glow, 0, 0, 0);
    crystal.scale.y = 2;
    for (let i = 0; i < 5; i++) {
      const angle = i / 5 * Math.PI * 2;
      const spark = mesh(core, new THREE.OctahedronGeometry(.043 + i * .005), glow,
        Math.cos(angle) * .58, (i % 3 - 1) * .28, Math.sin(angle) * .58);
      spark.rotation.z = angle;
    }
    return { root, core };
  }

  const bodyGeometry = new THREE.IcosahedronGeometry(.6, 0);
  const headGeometry = new THREE.IcosahedronGeometry(.36, 0);
  const branchGeometry = new THREE.ConeGeometry(.095, .71, 5);
  const eyeGeometry = new THREE.OctahedronGeometry(.064);
  const calmEyes = new THREE.MeshBasicMaterial({ color: '#bd9bdc', toneMapped: false });
  const attackEyes = new THREE.MeshBasicMaterial({ color: '#ff826c', toneMapped: false });
  const stunnedEyes = new THREE.MeshBasicMaterial({ color: '#fff3b9', toneMapped: false });

  function makeWatcher() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    group.add(root);
    mesh(body, bodyGeometry, bark, 0, .70, 0).scale.set(1.04, 1.3, .70);
    mesh(body, headGeometry, bark, 0, 1.34, .10).scale.set(1.15, 1.12, .98);
    const eyes = [-.14, .14].map(x => mesh(body, eyeGeometry, calmEyes, x, 1.38, .386));
    for (const side of [-1, 1]) {
      const horn = mesh(body, branchGeometry, bark, side * .26, 1.71, .04);
      horn.rotation.z = -side * .48;
      const twig = mesh(body, branchGeometry, bark, side * .46, 1.78, .02);
      twig.rotation.z = -side * 1.02;
      twig.scale.setScalar(.6);
      const arm = mesh(body, branchGeometry, bark, side * .53, .66, .08);
      arm.rotation.z = side * 2.47;
      arm.scale.set(1.35, 1.32, 1.35);
      mesh(body, branchGeometry, bark, side * .20, .29, 0).rotation.z = Math.PI;
    }
    return {
      root, body,
      setEyes(state: 'calm' | 'attack' | 'stunned') {
        const material = state === 'attack' ? attackEyes : state === 'stunned' ? stunnedEyes : calmEyes;
        for (const eye of eyes) eye.material = material;
      },
    };
  }

  const light = new THREE.PointLight('#ffc36b', 17, 7, 2);
  group.add(light);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(.87, 1, 48),
    new THREE.MeshBasicMaterial({ color: '#ffd483', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  group.add(ring);
  return { group, beacon, flame, liveLight, deadLight, makeShard, makeWatcher, light, ring };
}
