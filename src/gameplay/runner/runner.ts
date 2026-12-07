import * as THREE from 'three';
import { element } from '../../ui/dom';
import { onLanguageChange, t, type MessageKey } from '../../ui/i18n';
import type { AnimalModelFactory } from './runner-animal-models';
import { makeRunnerTrail, type RunnerCollision } from './runner-trail';
import { laneOffset, trailHeight, trailX } from './runner-trail-shape';
import { animalNames, type WildlifeWarning } from './runner-wildlife';

type Phase = 'off' | 'ready' | 'running' | 'paused' | 'crashed';
const recordKey = 'smaland.runner.bestDistance';
const menuCopy = {
  ready: ['runnerTitle', 'runnerStart'],
  paused: ['runnerPaused', 'runnerResume'],
  crashed: ['runnerCrashed', 'runnerRetry'],
} satisfies Record<'ready' | 'paused' | 'crashed', [MessageKey, MessageKey]>;
const crashReasons = {
  log: 'runnerHitLog', boulder: 'runnerHitBoulder',
  moose: 'runnerHitMoose', deer: 'runnerHitDeer', fox: 'runnerHitFox', boar: 'runnerHitBoar',
} satisfies Record<RunnerCollision, MessageKey>;
const keys = new Map([
  ['ArrowLeft', -1], ['KeyA', -1], ['ArrowRight', 1], ['KeyD', 1],
  ['Space', 0], ['ArrowUp', 0], ['KeyW', 0],
]);

function loadRecord() {
  try {
    const value = Number(localStorage.getItem(recordKey));
    if (Number.isSafeInteger(value) && value >= 0) return value;
  } catch { /* Use an in-memory record when storage is unavailable. */ }
  return 0;
}

export function makeRunner(app: HTMLElement, canvas: HTMLCanvasElement, world: Parameters<typeof makeRunnerTrail>[0],
  onExit: () => void) {
  const menu = element<HTMLDialogElement>('runner-menu');
  const title = element('runner-title');
  const description = element('runner-description');
  const crashLabel = element('runner-crash-cause');
  const warningLabel = element('runner-warning');
  const play = element<HTMLButtonElement>('runner-play');
  const exit = element<HTMLButtonElement>('runner-exit');
  const hud = element('runner-hud');
  const controls = element('runner-controls');
  const distanceLabel = element('runner-distance');
  const bestLabel = element('runner-best');
  const finalDistance = element('runner-final-distance');
  const finalBest = element('runner-final-best');
  const pauseButton = element('runner-pause');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const camera = new THREE.PerspectiveCamera(64, 1, .068, 110);
  camera.rotation.order = 'YXZ';
  let loadingModels: Promise<AnimalModelFactory | undefined> | undefined;
  let trail: ReturnType<typeof makeRunnerTrail> | undefined;
  let view: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | undefined;
  let phase: Phase = 'off';
  let record = loadRecord();
  let ready = false;
  let distance = 0, lane = 0, offset = 0, jump = 0, jumpVelocity = 0;
  let shownMeters = -1;
  let crashCause: MessageKey | undefined;
  let warning: WildlifeWarning | undefined;

  function showWarning(next: WildlifeWarning | undefined, refresh = false) {
    if (warning === next && !refresh) return;
    warning = next;
    warningLabel.hidden = !warning;
    warningLabel.textContent = warning ? t(warning.direction, { animal: t(animalNames[warning.kind]) }) : '';
  }

  function meters(value: number) {
    return t('runnerMeters', { distance: Math.floor(value).toLocaleString(document.documentElement.lang) });
  }

  function showDistance() {
    const current = Math.floor(distance);
    if (shownMeters === current) return;
    shownMeters = current;
    distanceLabel.textContent = meters(current);
  }

  function saveRecord() {
    const current = Math.floor(distance);
    if (current <= record) return;
    record = current;
    try { localStorage.setItem(recordKey, String(record)); } catch { /* Keep the record for this session. */ }
  }

  function moveCamera() {
    const x = trailX(distance) + offset;
    const eye = 1.69 + jump + (reducedMotion.matches ? 0 : .028 * Math.sin(distance * 5));
    camera.position.set(x, trailHeight(distance, offset) + eye, 0);
    camera.rotation.set(-.095, Math.atan2(trailX(distance) - trailX(distance + 7), 7), 0);
  }

  function reset() {
    distance = lane = offset = jump = jumpVelocity = 0;
    crashCause = undefined;
    showWarning(undefined);
    trail?.update(distance);
    moveCamera();
  }

  function refreshCopy() {
    if (phase === 'ready' || phase === 'paused' || phase === 'crashed') {
      const [heading, action] = menuCopy[phase];
      title.textContent = t(heading);
      play.textContent = t(trail ? action : 'runnerLoadingWildlife');
    }
    play.disabled = !ready || !trail;
    description.hidden = phase === 'crashed';
    crashLabel.hidden = phase !== 'crashed' || !crashCause;
    crashLabel.textContent = crashCause ? t(crashCause) : '';
    showWarning(warning, true);
    element('runner-final-distance-stat').hidden = phase === 'ready';
    finalDistance.textContent = meters(distance);
    bestLabel.textContent = finalBest.textContent = meters(record);
    shownMeters = -1;
    showDistance();
  }

  function showMenu(next: 'ready' | 'paused' | 'crashed') {
    phase = next;
    hud.hidden = controls.hidden = true;
    refreshCopy();
    if (!menu.open) menu.showModal();
    (play.disabled ? exit : play).focus({ preventScroll: true });
  }

  function enter() {
    if (!ready || phase !== 'off') return;
    app.classList.add('runner');
    reset();
    showMenu('ready');
    if (!trail) {
      loadingModels ??= import('./runner-animal-models').then(({ loadAnimalModels }) => loadAnimalModels()).catch(() => undefined);
      void loadingModels.then(models => {
        if (phase !== 'ready' || trail) return;
        trail = makeRunnerTrail(world, models);
        view = { scene: trail.scene, camera };
        reset();
        refreshCopy();
      });
    }
  }

  function start() {
    if (!ready || !trail || (phase !== 'ready' && phase !== 'paused' && phase !== 'crashed')) return;
    if (phase !== 'paused') reset();
    phase = 'running';
    refreshCopy();
    menu.close();
    hud.hidden = controls.hidden = false;
    canvas.focus({ preventScroll: true });
  }

  function pause() {
    if (phase !== 'running') return;
    saveRecord();
    showMenu('paused');
  }

  function leave() {
    if (phase === 'off' || phase === 'running') return;
    phase = 'off';
    menu.close();
    app.classList.remove('runner');
    onExit();
  }

  function act(direction: number) {
    if (phase !== 'running') return;
    if (direction) {
      lane = THREE.MathUtils.clamp(lane + direction, -1, 1);
    } else if (jump === 0 && jumpVelocity === 0) {
      jumpVelocity = 5.65;
    }
  }

  function update(delta: number) {
    if (phase !== 'running' || !trail) return;
    // Keep collision checks close together even when the frame rate drops.
    const steps = Math.max(1, Math.ceil(delta / .015));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      const speed = Math.min(14, 6.8 + distance * .019);
      distance += speed * step;
      offset += THREE.MathUtils.clamp(laneOffset(lane) - offset, -9 * step, 9 * step);
      if (jump > 0 || jumpVelocity > 0) {
        jump = Math.max(0, jump + jumpVelocity * step);
        jumpVelocity = jump > 0 ? jumpVelocity - 16.5 * step : 0;
      }
      const collision = trail.collision(distance, trailX(distance) + offset, jump);
      if (collision) {
        crashCause = crashReasons[collision];
        saveRecord();
        showMenu('crashed');
        break;
      }
    }
    trail.update(distance);
    showWarning(trail.warning(distance));
    moveCamera();
    showDistance();
  }

  onLanguageChange(refreshCopy);
  play.addEventListener('click', start);
  exit.addEventListener('click', leave);
  pauseButton.addEventListener('click', pause);
  menu.addEventListener('keydown', event => {
    if (event.code === 'Escape' && event.repeat) event.preventDefault();
  });
  menu.addEventListener('cancel', event => {
    event.preventDefault();
    if (phase === 'paused' && ready) start();
    else leave();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('keydown', event => {
    if (phase !== 'running' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) pause();
      return;
    }
    // Let keyboard activation reach a focussed HUD button.
    if (event.target instanceof HTMLButtonElement && event.code === 'Space') return;
    const direction = keys.get(event.code);
    if (direction === undefined) return;
    event.preventDefault();
    if (!event.repeat) act(direction);
  });
  element('runner-left').addEventListener('click', () => act(-1));
  element('runner-right').addEventListener('click', () => act(1));
  element('runner-jump').addEventListener('click', () => act(0));

  return {
    enter, pause, update,
    setReady(value: boolean) {
      ready = value;
      play.disabled = !value || !trail;
      if (!value) pause();
    },
    get active() { return phase !== 'off'; },
    get view() { return phase === 'off' ? undefined : view; },
  };
}
