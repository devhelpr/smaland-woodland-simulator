import * as THREE from 'three';
import { moonDirection } from '../rendering/night-sky';
import type { EnvironmentSettings, SkyMode } from '../rendering/weather';
import { element } from '../ui/dom';
import { onLanguageChange, setLabel, t, type MessageKey } from '../ui/i18n';
import type { bindPanels } from '../ui/shell';
import type { createWorld } from '../world/create-world';
import { towers } from '../world/landmarks';
import { heightAt, lake, pathX, SPAWN_Z, WORLD_SIZE } from '../world/terrain';
import { makeAdventure } from './adventure/adventure';
import { makeMinimap } from './minimap';
import { makeRunner } from './runner/runner';
import { makeWalkInput, type WalkAction } from './walk-input';

type WalkSessionOptions = {
  app: HTMLElement;
  canvas: HTMLCanvasElement;
  coarse: MediaQueryList;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  world: Pick<Awaited<ReturnType<typeof createWorld>>, 'forest' | 'structures' | 'adventureSurfaces' | 'trailSurfaces'>;
  settings: Pick<EnvironmentSettings, 'nightMode' | 'config'> & { setSkyMode: (mode: SkyMode) => void };
  panels: ReturnType<typeof bindPanels>;
  message: (key: MessageKey) => void;
  hideNotice: () => void;
  onModeChange: () => void;
};

export function makeWalkSession({
  app, canvas, coarse, camera, scene, world, settings, panels, message, hideNotice, onModeChange,
}: WalkSessionOptions) {
  const { forest, structures, adventureSurfaces } = world;
  const intro = element('intro');
  const walkButton = element<HTMLButtonElement>('walk');
  const adventureEntry = element<HTMLButtonElement>('adventure-entry');
  const adventurePlay = element<HTMLButtonElement>('adventure-play');
  const adventurePulse = element<HTMLButtonElement>('adventure-pulse');
  const adventureMenu = element('adventure-menu');
  const adventureExit = element('adventure-exit');
  const adventureTouch = element('adventure-touch-actions');
  const runnerEntry = element<HTMLButtonElement>('runner-entry');
  const lakeButton = element<HTMLButtonElement>('lake-view');
  const moonButton = element<HTMLButtonElement>('moon-view');
  const towersButton = element<HTMLButtonElement>('towers-view');
  const towerDialog = element<HTMLDialogElement>('tower-dialog');
  const help = element<HTMLDialogElement>('help-dialog');
  const reticle = element('reticle');
  const touchControls = element('touch-controls');
  const flashlightTouch = element<HTMLButtonElement>('flashlight-touch');
  const mapToggle = element<HTMLButtonElement>('minimap-toggle');
  const minimap = makeMinimap(element<HTMLCanvasElement>('minimap'), mapToggle, forest.habitat);
  let worldReady = false;

  const flashlight = new THREE.SpotLight('#fff0d9', 235, 32, Math.PI / 7, .52, 2);
  flashlight.position.set(.13, -.15, -.14);
  flashlight.target.position.set(.13, -.15, -12);
  flashlight.visible = false;
  camera.add(flashlight, flashlight.target);
  function setFlashlight(active: boolean) {
    flashlight.visible = active;
    flashlightTouch.setAttribute('aria-pressed', String(active));
  }
  const player = { x: 0, z: 0, feet: 0 };
  let yaw = 0, pitch = 0, stride = 0;
  let simulatorView: (typeof player & { yaw: number; pitch: number; settingsOpen: boolean }) | undefined;
  const adventure = makeAdventure(
    element,
    (x, z, feet) => structures.step(x, z, feet) !== null && !forest.collides(x, z, settings.config.trees / 100),
    adventureSurfaces,
  );
  scene.add(adventure.group);
  let runnerSettingsOpen = false;
  const runner = makeRunner(app, canvas, world, () => {
    intro.hidden = false;
    panels.showSettings(runnerSettingsOpen);
    runnerEntry.focus({ preventScroll: true });
  });
  const forestPreview = element<HTMLButtonElement>('asset-forest-view');
  const lakePreview = element<HTMLButtonElement>('asset-lake-view');
  let hasWalked = false;
  mapToggle.addEventListener('click', () => {
    if (input.walking) canvas.focus({ preventScroll: true });
  });
  const bearingText = element('bearing');
  const directions = ['compassNorth', 'compassNortheast', 'compassEast', 'compassSoutheast',
    'compassSouth', 'compassSouthwest', 'compassWest', 'compassNorthwest'] as const;
  let previousBearing = -1;

  function updateBearingLabel(bearing: number) {
    const direction = directions[Math.round(bearing / 45) % directions.length];
    bearingText.textContent = `${t(direction)} · ${bearing}°`;
  }

  function updateWalkLabel() {
    setLabel(walkButton, t(hasWalked ? 'resumeWalk' : 'beginWalk'));
  }

  updateWalkLabel();
  onLanguageChange(() => {
    updateWalkLabel();
    updateBearingLabel(previousBearing);
  });

  function moveTo(viewpoint: { x: number; z: number; yaw: number; pitch: number; feet?: number }) {
    player.x = viewpoint.x;
    player.z = viewpoint.z;
    yaw = viewpoint.yaw;
    pitch = viewpoint.pitch;
    stride = 0;
    player.feet = viewpoint.feet ?? heightAt(player.x,player.z);
    camera.position.set(player.x, player.feet + 1.69, player.z);
    camera.rotation.set(pitch, yaw, 0);
  }
  function spawn() {
    moveTo({ x: pathX(SPAWN_Z), z: SPAWN_Z, yaw: -.085, pitch: -.085 });
  }
  spawn();
  forestPreview.addEventListener('click', spawn);
  lakePreview.addEventListener('click', () => moveTo(lake.viewpoint));

  function walkingState(active: boolean) {
    app.classList.toggle('walking', active);
    reticle.hidden = !active || coarse.matches;
    touchControls.hidden = !active || !coarse.matches;
    intro.hidden = active || Boolean(simulatorView);
    if (active) {
      if (simulatorView) adventure.showPlay(player, yaw);
      else hasWalked = true;
      panels.showAssets(false);
      panels.showSettings(false);
      canvas.focus({ preventScroll: true });
    } else {
      if (simulatorView) adventure.showMenu();
      else updateWalkLabel();
      if (document.activeElement === canvas) walkButton.focus({ preventScroll: true });
    }
  }

  function look(yawChange: number, pitchChange: number) {
    yaw -= yawChange;
    pitch = THREE.MathUtils.clamp(pitch - pitchChange, -1.43, 1.43);
  }

  function runWalkAction(action: WalkAction, repeat: boolean) {
    switch (action) {
      case 'map':
        if (!repeat) minimap.toggleView();
        return false;
      case 'flashlight':
        if (!settings.nightMode) return false;
        if (!repeat) setFlashlight(!flashlight.visible);
        return true;
      case 'pulse':
        if (!simulatorView) return false;
        if (!repeat) adventure.pulse(player);
        return true;
      case 'reset':
        if (!simulatorView) spawn();
        return false;
    }
  }

  const input = makeWalkInput({
    canvas, coarse, look,
    moveButtons: document.querySelectorAll<HTMLButtonElement>('[data-move]'),
    onWalkingChange: walkingState,
    onLockingChange(active) {
      if (active) (simulatorView ? adventurePlay : walkButton).disabled = true;
      else walkButton.disabled = adventurePlay.disabled = false;
    },
    onDragFallback: () => message('mouseDrag'),
    onAction: runWalkAction,
  });
  function pause() {
    if (runner.active) runner.pause();
    else input.pause();
  }
  function start(event: MouseEvent) {
    if (worldReady) input.start(event);
  }
  walkButton.addEventListener('click', start);
  runnerEntry.addEventListener('click', () => {
    if (!worldReady || input.walking || input.locking || simulatorView || runner.active) return;
    hideNotice();
    runnerSettingsOpen = panels.settingsOpen;
    panels.showAssets(false);
    panels.showSettings(false);
    intro.hidden = true;
    runner.enter();
  });
  adventureEntry.addEventListener('click', () => {
    if (!worldReady || input.walking || input.locking || simulatorView) return;
    hideNotice();
    simulatorView = { ...player, yaw, pitch, settingsOpen: panels.settingsOpen };
    panels.showSettings(false);
    app.classList.add('adventure');
    adventureTouch.hidden = element('adventure-map-key').hidden = false;
    adventure.enter();
    intro.hidden = true;
    spawn();
    onModeChange();
  });
  adventurePlay.addEventListener('click', event => {
    if (!worldReady || !simulatorView || input.walking || input.locking) return;
    if (adventure.phase !== 'playing') {
      spawn();
      adventure.begin();
    }
    start(event);
  });
  adventureExit.addEventListener('click', () => {
    if (!simulatorView || input.walking || input.locking) return;
    const previousView = simulatorView;
    simulatorView = undefined;
    adventure.leave();
    app.classList.remove('adventure');
    element('adventure-map-key').hidden = adventureTouch.hidden = true;
    moveTo(previousView);
    panels.showSettings(previousView.settingsOpen);
    onModeChange();
    intro.hidden = false;
    adventureEntry.focus({ preventScroll: true });
  });
  adventureMenu.addEventListener('keydown', event => {
    if (event.code !== 'Tab') return;
    event.preventDefault();
    const buttons = [...adventureMenu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const current = buttons.findIndex(button => button === document.activeElement);
    const step = event.shiftKey ? -1 : 1;
    buttons[(current + step + buttons.length) % buttons.length]?.focus();
  });
  lakeButton.addEventListener('click', event => {
    if (!worldReady || input.walking || input.locking) return;
    moveTo(lake.viewpoint);
    start(event);
  });
  moonButton.addEventListener('click', event => {
    if (!worldReady || input.walking || input.locking) return;
    const horizontal = Math.hypot(moonDirection.x, moonDirection.z);
    const distance = 21;
    const x = lake.x - distance * moonDirection.x / horizontal;
    const z = lake.z - distance * moonDirection.z / horizontal;
    const feet = heightAt(x, z);
    const moonElevation = Math.atan2(moonDirection.y, horizontal);
    const lakeElevation = Math.atan2(lake.level - feet - 1.69, distance);
    moveTo({
      x, z, feet,
      yaw: Math.atan2(-moonDirection.x, -moonDirection.z),
      pitch: (moonElevation + lakeElevation) / 2,
    });
    settings.setSkyMode('clearNight');
    start(event);
  });
  towersButton.addEventListener('click', () => {
    if (!worldReady || input.walking || input.locking) return;
    towerDialog.showModal();
    element('tower-destinations').querySelector('button')?.focus();
  });
  for (const tower of towers) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = t(tower.label);
    onLanguageChange(() => { button.textContent = t(tower.label); });
    button.addEventListener('click', event => {
      towerDialog.close();
      towersButton.blur();
      if (!worldReady || input.walking || input.locking) return;
      const distance = 5.1;
      const x = tower.x + Math.sin(tower.angle) * distance;
      const z = tower.z + Math.cos(tower.angle) * distance;
      const target = heightAt(tower.x, tower.z) + tower.height;
      const pitch = Math.atan2(target - heightAt(x, z) - 1.69, distance);
      moveTo({ x, z, yaw: tower.angle, pitch });
      start(event);
    });
    element('tower-destinations').append(button);
  }
  element('stop-touch').addEventListener('click', pause);
  element('help').addEventListener('click', () => {
    if (input.walking) pause();
    help.showModal();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && simulatorView && (input.walking || input.locking)) pause();
  });
  coarse.addEventListener('change', () => {
    if (input.walking || runner.active) pause();
    app.classList.toggle('touch', coarse.matches);
  });
  app.classList.toggle('touch', coarse.matches);
  for (const [button, action] of [[adventurePulse, 'pulse'], [flashlightTouch, 'flashlight']] as const) {
    button.addEventListener('pointerdown', event => event.preventDefault());
    button.addEventListener('click', () => {
      if (input.walking) runWalkAction(action, false);
    });
  }

  function updateCamera(delta: number, elapsed: number) {
    if (runner.active) {
      runner.update(delta);
      return;
    }
    if (input.walking) {
      look(input.turn * Math.PI / 2 * delta, input.tilt * 1.2 * delta);
    }
    const forward = input.forward;
    const side = input.side;
    const active = input.walking && Boolean(forward || side);
    let moved = false;
    if (active) {
      const speed = (input.sprinting ? 5.6 : 2.65) / Math.hypot(forward, side);
      const dx = (side * Math.cos(yaw) - forward * Math.sin(yaw)) * speed * delta;
      const dz = (-side * Math.sin(yaw) - forward * Math.cos(yaw)) * speed * delta;
      const edge = WORLD_SIZE / 2 - 2;
      const density = settings.config.trees / 100;
      const move = (px: number, pz: number) => {
        const support = structures.step(px,pz,player.feet);
        if (support === null) return false;
        // Let the walker leave a tree if density changes while standing inside its footprint.
        if (forest.collides(px,pz,density) && !forest.collides(player.x,player.z,density)) return false;
        const changed = px !== player.x || pz !== player.z;
        player.x = px;
        player.z = pz;
        player.feet = support;
        return changed;
      };
      // Short steps keep a steep ladder traversable on slower frames and while running.
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .11));
      for (let i = 0; i < steps; i++) {
        if (dx) moved = move(THREE.MathUtils.clamp(player.x + dx / steps, -edge, edge), player.z) || moved;
        if (dz) moved = move(player.x, THREE.MathUtils.clamp(player.z + dz / steps, -edge, edge)) || moved;
      }
      if (moved) stride += speed * delta * 4.15;
    }
    const bob = moved && !matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.sin(stride) * .032 : 0;
    const eye = player.feet + 1.69 + bob;
    camera.position.set(player.x, THREE.MathUtils.damp(camera.position.y, eye, 13, delta), player.z);
    camera.rotation.set(pitch, yaw, 0);
    if (input.walking && simulatorView) {
      adventure.update(player, yaw, delta, elapsed);
      if (adventure.phase !== 'playing') pause();
    }
    minimap.update(player.x, player.z, yaw, adventure.marker);
    const bearing = (Math.round(-THREE.MathUtils.radToDeg(yaw)) % 360 + 360) % 360;
    if (bearing !== previousBearing) {
      previousBearing = bearing;
      updateBearingLabel(bearing);
      element('heading').style.transform = `rotate(${-bearing}deg)`;
    }
  }


  function setReady(ready: boolean) {
    worldReady = ready;
    runner.setReady(ready);
    runnerEntry.disabled = !ready;
    walkButton.disabled = adventureEntry.disabled = adventurePlay.disabled = !ready;
    lakeButton.disabled = moonButton.disabled = towersButton.disabled = !ready;
    forestPreview.disabled = lakePreview.disabled = !ready;
    if (!ready && towerDialog.open) towerDialog.close();
  }

  return {
    player, setReady, setFlashlight, pause, update: updateCamera, setMapTheme: minimap.setTheme,
    get runnerView() { return runner.view; },
    get inAdventure() { return Boolean(simulatorView); },
    pauseIfActive() {
      if (input.walking || input.locking || runner.active) pause();
    },
  };
}
