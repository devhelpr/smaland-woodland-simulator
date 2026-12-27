import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { onLanguageChange, t, translateMarkup, type MessageKey } from '../ui/i18n';
import { treeKinds } from '../vegetation/tree-types';

const labels = {
  spruce: 'modelSpruce', pine: 'modelPine',
  birch: 'modelBirch', birchDowny: 'modelBirchDowny', birchLaciniata: 'modelBirchLaciniata', birchErmanii: 'modelBirchErmanii',
  fern: 'modelFern', bilberry: 'modelBilberry', grass: 'grass', moss: 'modelMoss', reed: 'modelReed',
  mushroom: 'modelMushroom', litter: 'modelLitter', stone: 'modelStone', boulder: 'boulder',
  dock: 'dock', tower: 'tower', soil: 'assetForestFloor', sky: 'assetSky', lake: 'modelLake',
} satisfies Record<string, MessageKey>;
type Model = keyof typeof labels;
const trees: readonly Model[] = treeKinds;
const modelsByGroup: Record<string, readonly Model[]> = {
  lucht: ['sky'], bomen: trees, takken: trees, blad: [...trees, 'litter'],
  ondergroei: ['fern', 'bilberry', 'grass', 'moss', 'reed'], rotsen: ['stone', 'boulder'],
  bosbodem: ['soil', 'mushroom', 'reed'], water: ['lake'], houtwerk: ['dock', 'tower'],
};

export function makeAssetPreview(app: HTMLElement,
  createModel: (id: Model, foliage: boolean) => THREE.Object3D | null) {
  const stage = app.querySelector<HTMLElement>('#asset-stage')!;
  const viewport = stage.querySelector<HTMLElement>('#asset-orbit')!;
  const picker = stage.querySelector<HTMLDetailsElement>('#asset-model-picker')!;
  const summary = picker.querySelector('summary')!;
  const options = stage.querySelector('#asset-model-options')!;
  const foliage = stage.querySelector<HTMLButtonElement>('#asset-foliage')!;
  const toggle = app.querySelector<HTMLButtonElement>('#asset-isolate')!;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#252d27');
  scene.add(new THREE.HemisphereLight('#edf3ff', '#ada294', .85));
  const key = new THREE.DirectionalLight('#fff1db', 2.9);
  key.position.set(3, 7, 5);
  const fill = new THREE.DirectionalLight('#b2c6de', 1.05);
  fill.position.set(-3, 3, -5);
  scene.add(key, fill);

  const camera = new THREE.PerspectiveCamera(37, 1, .001, 1250);
  const orbit = new OrbitControls(camera, viewport);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  let group = 'lucht';
  let id: Model = 'sky';
  let visible = false;
  let showFoliage = true;
  let subject: THREE.Object3D | null = null;
  let fitPending = false;
  let boundsPending = false;
  let fittedDistance = 0;

  function replaceSubject(fit: boolean) {
    if (subject) {
      scene.remove(subject);
      subject.traverse(node => {
        if (node instanceof THREE.InstancedMesh) node.dispose();
      });
    }
    subject = visible ? createModel(id, showFoliage) : null;
    if (subject) scene.add(subject);
    fitPending ||= fit;
    boundsPending = Boolean(subject);
  }

  function frame(resetView: boolean) {
    if (!subject) return;
    const sky = id === 'sky';
    const bounds = new THREE.Box3().setFromObject(subject);
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const radius = sky ? 1 : Math.max(.01, sphere.radius);
    const cameraAngle = THREE.MathUtils.degToRad(camera.fov * .5);
    const fittingAngle = Math.atan(Math.tan(cameraAngle) * Math.min(viewport.clientWidth, viewport.clientHeight) / app.clientHeight);
    const distance = sky ? 2 : radius / Math.sin(Math.max(.03, fittingAngle)) * 1.06;
    const offset = camera.position.clone().sub(orbit.target);
    const preserveView = !resetView && fittedDistance > 0;
    const zoom = preserveView ? offset.length() / fittedDistance : 1;
    const direction = preserveView ? offset
      : sky ? new THREE.Vector3(.04, -.55, 1) : new THREE.Vector3(1, id === 'lake' ? 1.15 : .38, 1.35);
    orbit.target.copy(sphere.center);
    orbit.minDistance = sky ? .25 : radius * .11;
    orbit.maxDistance = distance * 4;
    orbit.maxPolarAngle = id === 'lake' ? Math.PI / 2 - .035 : Math.PI;
    camera.position.copy(orbit.target).addScaledVector(direction.normalize(), distance * zoom);
    fittedDistance = distance;
  }

  function selectModel(next: Model) {
    id = next;
    summary.textContent = t(labels[id]);
    foliage.hidden = !trees.includes(id);
    foliage.setAttribute('aria-pressed', String(showFoliage));
    for (const button of options.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === id));
    }
    if (visible) replaceSubject(true);
  }

  function selectGroup(next: string) {
    const choices = modelsByGroup[next];
    if (!choices || (group === next && options.childElementCount)) return;
    const previous = group;
    group = next;
    if (next === 'takken' || previous === 'takken') showFoliage = next !== 'takken';
    options.replaceChildren(...choices.map(model => {
      const button = document.createElement('button');
      button.type = 'button';
      button.value = model;
      button.dataset.i18n = labels[model];
      button.addEventListener('click', () => {
        picker.open = false;
        selectModel(model);
        summary.focus();
      });
      return button;
    }));
    translateMarkup(options);
    picker.open = false;
    selectModel(choices.includes(id) ? id : choices[0]);
  }

  function setOpen(open: boolean) {
    if (visible === open) return;
    visible = open;
    stage.hidden = !open;
    app.classList.toggle('isolating', open);
    updateToggleLabel();
    toggle.setAttribute('aria-pressed', String(open));
    picker.open = false;
    replaceSubject(open);
  }

  function updateToggleLabel() {
    toggle.textContent = t(visible ? 'returnToForest' : 'isolate');
  }
  updateToggleLabel();
  onLanguageChange(() => {
    updateToggleLabel();
    summary.textContent = t(labels[id]);
  });

  foliage.addEventListener('click', () => {
    showFoliage = !showFoliage;
    foliage.setAttribute('aria-pressed', String(showFoliage));
    replaceSubject(false);
  });
  stage.querySelector('#asset-frame')!.addEventListener('click', () => { fitPending = true; });
  viewport.addEventListener('keydown', event => {
    const step = Math.PI / 24;
    switch (event.key) {
      case 'ArrowLeft': orbit.rotateLeft(step); break;
      case 'ArrowRight': orbit.rotateLeft(-step); break;
      case 'ArrowUp': orbit.rotateUp(step); break;
      case 'ArrowDown': orbit.rotateUp(-step); break;
      case '+':
      case '=': orbit.dollyIn(.84); break;
      case '-': orbit.dollyOut(.84); break;
      default: return;
    }
    event.preventDefault();
  });
  window.addEventListener('resize', () => { if (visible) fitPending = true; });
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      summary.focus();
    }
  });

  return {
    selectGroup, setOpen,
    get visible() { return visible; },
    refresh() { if (visible) replaceSubject(false); },
    render(draw: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void) {
      const outer = app.getBoundingClientRect();
      const view = viewport.getBoundingClientRect();
      if (!outer.width || !outer.height || !view.width || !view.height) return;
      camera.setViewOffset(outer.width, outer.height,
        outer.left + outer.width * .5 - view.left - view.width * .5,
        outer.top + outer.height * .5 - view.top - view.height * .5, outer.width, outer.height);
      if (fitPending || boundsPending) {
        frame(fitPending);
        fitPending = false;
        boundsPending = false;
      }
      orbit.update();
      // Fit the depth range to the model. Screen-space lighting reconstructs positions from it.
      const range = camera.position.distanceTo(orbit.target);
      camera.near = Math.max(.001, range * .02);
      camera.far = range * 40;
      camera.updateProjectionMatrix();
      draw(scene, camera);
    },
  };
}
