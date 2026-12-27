import * as THREE from 'three';
import type { RunnerView } from '../../rendering/forest-view';
import { element } from '../../ui/dom';
import { onLanguageChange, t, type MessageKey } from '../../ui/i18n';
import type { AnimalModelFactory } from './runner-animal-models';
import { makeRunnerTrail, type RunnerCollision, type TrackWarning } from './runner-trail';
import { runnerSpeed } from './runner-course';
import { laneOffset, trailHeight, trailX } from './runner-trail-shape';
import { animalNames, type WildlifeWarning } from './runner-wildlife';

type Phase = 'off' | 'ready' | 'running' | 'paused' | 'crashed';
const distanceRecordKey = 'smaland.runner.bestDistance';
const scoreRecordKey = 'smaland.runner.bestScore';
const slideTime = .76;
const menuCopy = {
  ready: ['runnerTitle', 'runnerStart'],
  paused: ['runnerPaused', 'runnerResume'],
  crashed: ['runnerCrashed', 'runnerRetry'],
} satisfies Record<'ready' | 'paused' | 'crashed', [MessageKey, MessageKey]>;
const crashReasons = {
  log: 'runnerHitLog', boulder: 'runnerHitBoulder', branch: 'runnerHitBranch',
  moose: 'runnerHitMoose', deer: 'runnerHitDeer', fox: 'runnerHitFox', boar: 'runnerHitBoar',
} satisfies Record<RunnerCollision, MessageKey>;
type Action = 'left' | 'right' | 'jump' | 'duck';
const keys = new Map<string, Action>([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['Space', 'jump'], ['ArrowUp', 'jump'], ['KeyW', 'jump'],
  ['ArrowDown', 'duck'], ['KeyS', 'duck'],
]);

function loadRecord(recordKey: string) {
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
  const scoreLabel = element('runner-score');
  const comboLabel = element('runner-combo');
  const finalScore = element('runner-final-score');
  const scoreRecordLabel = element('runner-score-record');
  const finalDistance = element('runner-final-distance');
  const finalBest = element('runner-final-best');
  const pauseButton = element('runner-pause');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const camera = new THREE.PerspectiveCamera(64, 1, .068, 110);
  camera.rotation.order = 'YXZ';
  let loadingModels: Promise<AnimalModelFactory | undefined> | undefined;
  let trail: ReturnType<typeof makeRunnerTrail> | undefined;
  let view: RunnerView | undefined;
  let phase: Phase = 'off';
  let distanceRecord = loadRecord(distanceRecordKey);
  let scoreRecord = loadRecord(scoreRecordKey);
  let ready = false;
  let distance = 0, lane = 0, offset = 0, jump = 0, jumpVelocity = 0;
  let slideLeft = 0, crouch = 0;
  let amberScore = 0, streak = 0;
  let shownMeters = -1, shownScore = -1, shownMultiplier = -1;
  let crashCause: MessageKey | undefined;
  let warning: WildlifeWarning | TrackWarning | undefined;

  function showWarning(next: WildlifeWarning | TrackWarning | undefined, refresh = false) {
    if (warning === next && !refresh) return;
    warning = next;
    warningLabel.hidden = !warning;
    warningLabel.textContent = typeof warning === 'string' ? t(warning)
      : warning ? t(warning.direction, { animal: t(animalNames[warning.kind]) }) : '';
  }

  function meters(value: number) {
    return t('runnerMeters', { distance: Math.floor(value).toLocaleString(document.documentElement.lang) });
  }

  function score() {
    return Math.floor(distance) + amberScore;
  }

  function multiplier() {
    return 1 + Math.min(4, Math.floor(streak / 3));
  }

  function formatScore(value: number) {
    return value.toLocaleString(document.documentElement.lang);
  }

  function showStats(force = false) {
    const currentMeters = Math.floor(distance);
    const currentScore = score();
    const currentMultiplier = multiplier();
    if (force || shownMeters !== currentMeters) distanceLabel.textContent = meters(currentMeters);
    if (force || shownScore !== currentScore) scoreLabel.textContent = formatScore(currentScore);
    if (force || shownMultiplier !== currentMultiplier) {
      comboLabel.textContent = `×${currentMultiplier}`;
      comboLabel.classList.toggle('scoring', currentMultiplier > 1);
    }
    shownMeters = currentMeters;
    shownScore = currentScore;
    shownMultiplier = currentMultiplier;
  }

  function saveRecord(key: string, previous: number, current: number) {
    if (current <= previous) return previous;
    try { localStorage.setItem(key, String(current)); } catch { /* Keep the record for this session. */ }
    return current;
  }

  function saveRecords() {
    distanceRecord = saveRecord(distanceRecordKey, distanceRecord, Math.floor(distance));
    scoreRecord = saveRecord(scoreRecordKey, scoreRecord, score());
  }

  function moveCamera() {
    const x = trailX(distance) + offset;
    const eye = 1.69 + jump - .97 * crouch + (reducedMotion.matches ? 0 : .028 * Math.sin(distance * 5));
    camera.position.set(x, trailHeight(distance, offset) + eye, 0);
    camera.rotation.set(-.095, Math.atan2(trailX(distance) - trailX(distance + 7), 7), 0);
  }

  function reset() {
    distance = lane = offset = jump = jumpVelocity = slideLeft = crouch = amberScore = streak = 0;
    crashCause = undefined;
    showWarning(undefined);
    trail?.reset(!reducedMotion.matches);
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
    element('runner-final-score-stat').hidden = phase === 'ready';
    finalDistance.textContent = meters(distance);
    finalBest.textContent = meters(distanceRecord);
    finalScore.textContent = formatScore(score());
    scoreRecordLabel.textContent = formatScore(scoreRecord);
    showStats(true);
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
        view = { scene: trail.scene, camera, sun: trail.sun, get travel() { return distance; } };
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
    saveRecords();
    showMenu('paused');
  }

  function leave() {
    if (phase === 'off' || phase === 'running') return;
    phase = 'off';
    menu.close();
    app.classList.remove('runner');
    onExit();
  }

  function act(action: Action) {
    if (phase !== 'running') return;
    if (action === 'left' || action === 'right') {
      lane = THREE.MathUtils.clamp(lane + (action === 'left' ? -1 : 1), -1, 1);
      return;
    }
    if (jump !== 0 || jumpVelocity !== 0 || slideLeft > 0) return;
    if (action === 'duck') slideLeft = slideTime;
    else if (crouch < .15) jumpVelocity = 5.65;
  }

  function update(delta: number) {
    if (phase !== 'running' || !trail) return;
    // Keep collision checks close together even when the frame rate drops.
    const steps = Math.max(1, Math.ceil(delta / .015));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      distance += runnerSpeed(distance) * step;
      slideLeft = Math.max(0, slideLeft - step);
      crouch += THREE.MathUtils.clamp((slideLeft > 0 ? 1 : 0) - crouch, -step * 8, step * 14);
      offset += THREE.MathUtils.clamp(laneOffset(lane) - offset, -9 * step, 9 * step);
      if (jump > 0 || jumpVelocity > 0) {
        jump = Math.max(0, jump + jumpVelocity * step);
        jumpVelocity = jump > 0 ? jumpVelocity - 16.5 * step : 0;
      }
      const x = trailX(distance) + offset;
      const collision = trail.collision(distance, x, jump, 1.77 + jump - crouch * .97);
      if (collision) {
        crashCause = crashReasons[collision];
        saveRecords();
        showMenu('crashed');
        break;
      }
      const pickup = trail.amberAt(distance, x, .66 + jump - crouch * .21);
      if (pickup === 'collected') {
        streak++;
        amberScore += 25 * multiplier();
      } else if (pickup === 'missed') streak = 0;
    }
    trail.update(distance, !reducedMotion.matches);
    showWarning(trail.trackWarning(distance) ?? trail.warning(distance));
    moveCamera();
    showStats();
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
    const action = keys.get(event.code);
    if (!action) return;
    event.preventDefault();
    if (!event.repeat) act(action);
  });
  for (const action of ['left', 'right', 'jump', 'duck'] as const) {
    element(`runner-${action}`).addEventListener('click', () => act(action));
  }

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
