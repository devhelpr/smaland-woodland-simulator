import { makeWorldEditor } from './assets/world-editor';
import { makeWalkSession } from './gameplay/walk-session';
import { makeForestView } from './rendering/forest-view';
import type { Quality, Setting } from './rendering/weather';
import { element } from './ui/dom';
import { applyEnvironmentTheme, environmentTheme } from './ui/environment-theme';
import { bindLanguageToggle } from './ui/i18n';
import { mountIcons } from './ui/icons';
import { makeSettingsPanel } from './ui/settings-panel';
import { bindPanels, makeShell, waitForPaint } from './ui/shell';

mountIcons();
bindLanguageToggle();
const app = element('app');
const canvas = element<HTMLCanvasElement>('forest');
const shell = makeShell(app);

async function startSimulator() {
  const coarse = matchMedia('(pointer: coarse)');
  const view = await makeForestView(app, canvas, shell.progress, waitForPaint);
  const settings = makeSettingsPanel(applySettings, applyQuality, view.setWinter);
  const assets = makeWorldEditor(app, view, () => settings.nightMode, () => session.pauseIfActive());
  const panels = bindPanels(app, coarse, assets.close, () => session.pauseIfActive());
  const session = makeWalkSession({
    app, canvas, coarse, scene: view.scene, camera: view.camera, world: view.world,
    settings, panels, message: shell.message, hideNotice: shell.hideNotice, onModeChange: applySettings,
  });

  function applySettings(changed?: Setting) {
    if (!settings.nightMode && changed !== 'saturation' && changed !== 'vibrance') session.setFlashlight(false);
    view.applyEnvironment(settings, session.player, session.inAdventure, changed);
    const theme = environmentTheme(settings, session.inAdventure);
    applyEnvironmentTheme(app, theme, settings.winter);
    session.setMapTheme(theme, settings.winter);
  }

  function applyQuality(quality: Quality) {
    view.applyQuality(quality, settings, session.player, session.inAdventure);
  }

  function setReady(ready: boolean) {
    session.setReady(ready);
    assets.setReady(ready);
  }

  window.addEventListener('resize', view.resize);
  applyQuality(settings.quality);
  applySettings();
  shell.progress(95, 'loadingFirstFrame');
  await waitForPaint();

  let lastTime = performance.now();
  function renderFrame(now: number) {
    if (document.hidden) { lastTime = now; return; }
    const elapsed = Math.max(0, (now - lastTime) / 1000);
    const delta = Math.min(elapsed, .05);
    lastTime = now;
    view.advanceTime(delta);
    session.update(delta, elapsed);
    const runner = session.runnerView;
    if (runner) view.renderRunner(runner, delta);
    else view.render(delta, session.player, settings, session.inAdventure, assets.preview.visible ? assets.preview.render : undefined);
  }

  renderFrame(performance.now());
  shell.progress(100);
  await waitForPaint();
  setReady(true);
  shell.finishLoading();
  view.renderer.setAnimationLoop(renderFrame);

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    session.pause();
    setReady(false);
    assets.preview.setOpen(false);
    shell.message('contextLost', false);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    setReady(true);
    view.updateShadow(session.player, settings, session.inAdventure);
    shell.hideNotice();
  });
}

startSimulator().catch(error => {
  console.error(error);
  shell.failLoading();
});
