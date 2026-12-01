import { element } from './dom';
import { drawIcon } from './icons';

export function makeShell(app: HTMLElement) {
  const notice = element('notice');
  const loading = element('forest-loading');
  const loadingStage = element('loading-stage');
  const loadingPercent = element('loading-percent');
  const loadingProgress = element<HTMLProgressElement>('loading-progress');

  let noticeTimer = 0;
  function message(value: string, disappear = true) {
    clearTimeout(noticeTimer);
    notice.textContent = value;
    notice.hidden = false;
    if (disappear) noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 4600);
  }

  const fullscreen = element('fullscreen');
  if (!document.fullscreenEnabled) fullscreen.hidden = true;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await app.requestFullscreen();
    } catch {
      message('Volledig scherm is hier niet beschikbaar.');
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreen.title = active ? 'Volledig scherm verlaten' : 'Volledig scherm';
    fullscreen.setAttribute('aria-label', fullscreen.title);
    drawIcon(fullscreen, active ? 'minimize' : 'maximize');
  });

  function hideNotice() {
    clearTimeout(noticeTimer);
    notice.hidden = true;
  }

  function progress(value: number, stage?: string) {
    if (stage !== undefined) loadingStage.textContent = stage;
    loadingProgress.value = value;
    loadingPercent.textContent = `${value}%`;
  }

  function finishLoading() {
    app.inert = false;
    app.removeAttribute('aria-busy');
    loading.hidden = true;
  }

  function failLoading() {
    app.removeAttribute('aria-busy');
    element('loading-title').textContent = 'Het bos kon niet starten';
    loadingStage.textContent = 'Herlaad de pagina of open de simulator in een browser met WebGL 2.';
    loadingProgress.hidden = loadingPercent.hidden = true;
  }

  return { message, hideNotice, progress, finishLoading, failLoading };
}

export function bindPanels(app: HTMLElement, coarse: MediaQueryList, closeAssets: () => void) {
  const panel = element('panel');
  const assetsPanel = element('asset-panel');
  const assetsButton = element('edit-assets');
  const settingsButton = element('settings');

  function showAssets(open: boolean) {
    if (open) showSettings(false);
    else closeAssets();
    assetsPanel.hidden = !open;
    app.classList.toggle('editing', open);
    assetsButton.classList.toggle('active', open);
    assetsButton.setAttribute('aria-expanded', String(open));
  }

  assetsButton.addEventListener('click', () => showAssets(assetsPanel.hidden));
  element('close-assets').addEventListener('click', () => {
    showAssets(false);
    assetsButton.focus();
  });

  function showSettings(open: boolean) {
    if (open) showAssets(false);
    panel.hidden = !open;
    settingsButton.classList.toggle('active', open);
    settingsButton.setAttribute('aria-expanded', String(open));
  }
  showSettings(innerWidth > 760 && !coarse.matches);
  settingsButton.addEventListener('click', () => showSettings(panel.hidden));
  element('close-settings').addEventListener('click', () => {
    showSettings(false);
    settingsButton.focus();
  });

  return {
    showAssets, showSettings,
    get settingsOpen() { return !panel.hidden; },
  };
}

export function waitForPaint() {
  return new Promise<void>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}
