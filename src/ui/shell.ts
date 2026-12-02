import { element } from './dom';
import { drawIcon } from './icons';
import { onLanguageChange, t, type MessageKey } from './i18n';

export type LoadingProgress = (value: number, stage?: MessageKey) => void;

export function makeShell(app: HTMLElement) {
  const notice = element('notice');
  const loading = element('forest-loading');
  const loadingTitle = element('loading-title');
  const loadingStage = element('loading-stage');
  const loadingPercent = element('loading-percent');
  const loadingProgress = element<HTMLProgressElement>('loading-progress');

  let noticeTimer = 0;
  let noticeKey: MessageKey | undefined;
  let stageKey: MessageKey = 'loadingSetup';
  let titleKey: MessageKey = 'loadingTitle';

  function message(key: MessageKey, disappear = true) {
    clearTimeout(noticeTimer);
    noticeKey = key;
    notice.textContent = t(key);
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
      message('fullscreenUnavailable');
    }
  });
  function updateFullscreenLabel() {
    fullscreen.title = t(document.fullscreenElement ? 'exitFullscreen' : 'fullscreen');
    fullscreen.setAttribute('aria-label', fullscreen.title);
  }

  document.addEventListener('fullscreenchange', () => {
    updateFullscreenLabel();
    drawIcon(fullscreen, document.fullscreenElement ? 'minimize' : 'maximize');
  });

  function updateLanguage() {
    updateFullscreenLabel();
    loadingTitle.textContent = t(titleKey);
    loadingStage.textContent = t(stageKey);
    if (!notice.hidden && noticeKey) notice.textContent = t(noticeKey);
  }
  updateLanguage();
  onLanguageChange(updateLanguage);

  function hideNotice() {
    clearTimeout(noticeTimer);
    notice.hidden = true;
  }

  const progress: LoadingProgress = (value, stage) => {
    if (stage !== undefined) {
      stageKey = stage;
      loadingStage.textContent = t(stageKey);
    }
    loadingProgress.value = value;
    loadingPercent.textContent = `${value}%`;
  };

  function finishLoading() {
    app.inert = false;
    app.removeAttribute('aria-busy');
    loading.hidden = true;
  }

  function failLoading() {
    app.removeAttribute('aria-busy');
    titleKey = 'loadingFailed';
    stageKey = 'loadingRecovery';
    updateLanguage();
    loadingProgress.hidden = loadingPercent.hidden = true;
  }

  return { message, hideNotice, progress, finishLoading, failLoading };
}

export function bindPanels(app: HTMLElement, coarse: MediaQueryList, closeAssets: () => void, pauseWalk: () => void) {
  const panel = element('panel');
  const assetsPanel = element('asset-panel');
  const assetsButton = element('edit-assets');
  const settingsButton = element('settings');
  const creditsButton = element('open-credits');
  const creditsDialog = element<HTMLDialogElement>('credits-dialog');

  creditsButton.addEventListener('click', () => {
    pauseWalk();
    creditsDialog.showModal();
  });
  creditsDialog.addEventListener('close', () => creditsButton.focus({ preventScroll: true }));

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
