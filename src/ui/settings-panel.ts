import { defaults, defaultColorFilter, weather, type Preset, type Quality, type Setting, type SkyMode } from '../rendering/weather';
import { element } from './dom';
import { translateMarkup, type MessageKey } from './i18n';

const fields: { key: Setting; section: 'sky' | 'weather' | 'land' | 'color' | 'aurora'; label: MessageKey; min: number; max: number; suffix: string }[] = [
  { key: 'auroraBrightness', section: 'aurora', label: 'settingAuroraBrightness', min: 0, max: 150, suffix: '%' },
  { key: 'auroraWidth', section: 'aurora', label: 'settingAuroraWidth', min: 50, max: 150, suffix: '%' },
  { key: 'auroraRays', section: 'aurora', label: 'settingAuroraRays', min: 0, max: 100, suffix: '%' },
  { key: 'auroraViolet', section: 'aurora', label: 'settingAuroraViolet', min: 0, max: 100, suffix: '%' },
  { key: 'auroraSpeed', section: 'aurora', label: 'settingAuroraSpeed', min: 0, max: 200, suffix: '%' },
  { key: 'sun', section: 'sky', label: 'settingSun', min: 0, max: 75, suffix: '°' },
  { key: 'light', section: 'sky', label: 'settingLight', min: 0, max: 100, suffix: '%' },
  { key: 'sunGlow', section: 'sky', label: 'settingSunGlow', min: 0, max: 100, suffix: '%' },
  { key: 'upperDarkness', section: 'sky', label: 'settingUpperDarkness', min: 0, max: 100, suffix: '%' },
  { key: 'horizonWarmth', section: 'sky', label: 'settingHorizonWarmth', min: 0, max: 100, suffix: '%' },
  { key: 'turbidity', section: 'sky', label: 'settingTurbidity', min: 1, max: 10, suffix: '' },
  { key: 'fog', section: 'weather', label: 'settingFog', min: 0, max: 100, suffix: '%' },
  { key: 'clouds', section: 'weather', label: 'settingClouds', min: 0, max: 100, suffix: '%' },
  { key: 'wind', section: 'weather', label: 'settingWind', min: 0, max: 100, suffix: '%' },
  { key: 'trees', section: 'land', label: 'settingTrees', min: 12, max: 100, suffix: '%' },
  { key: 'moss', section: 'land', label: 'settingMoss', min: 0, max: 100, suffix: '%' },
  { key: 'plants', section: 'land', label: 'settingPlants', min: 0, max: 100, suffix: '%' },
  { key: 'saturation', section: 'color', label: 'settingSaturation', min: 0, max: 200, suffix: '%' },
  { key: 'vibrance', section: 'color', label: 'settingVibrance', min: -100, max: 100, suffix: '%' },
];

export function makeSettingsPanel(onChange: (changed?: Setting) => void, onQualityChange: (quality: Quality) => void,
  onWinterChange: (enabled: boolean) => void) {
  const qualitySelect = element<HTMLSelectElement>('quality');
  const nightButton = element<HTMLButtonElement>('night-mode');
  const auroraButton = element<HTMLButtonElement>('aurora-mode');
  const auroraControls = element('aurora-controls');
  const winterButton = element<HTMLButtonElement>('winter-snow');
  const flashlightHint = element('flashlight-hint');
  const flashlightTouch = element('flashlight-touch');
  const sunsetButton = element<HTMLButtonElement>('sunset-view');
  const sharedColorFilter = { ...defaultColorFilter };
  const config = { ...defaults };
  let preset: Preset = 'morning';
  let selectedPreset: Preset | null = preset;
  let skyMode: SkyMode = 'day';
  let winter = false;

  function setWinter(enabled: boolean) {
    if (winter === enabled) return;
    winter = enabled;
    winterButton.setAttribute('aria-pressed', String(winter));
    onWinterChange(winter);
  }

  const inputs = new Map<Setting, { input: HTMLInputElement; output: HTMLOutputElement }>();
  const presetButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-preset]')];

  for (const { key, section, label, min, max } of fields) {
    const row = document.createElement('div');
    row.className = 'setting';
    row.innerHTML = `<label for="setting-${key}" data-i18n="${label}"></label><output for="setting-${key}"></output>
      <input type="range" id="setting-${key}" min="${min}" max="${max}" step="1">`;
    const input = row.querySelector('input')!;
    const output = row.querySelector('output')!;
    inputs.set(key, { input, output });
    translateMarkup(row);
    element(`${section}-settings`).append(row);
    input.addEventListener('input', () => {
      config[key] = input.valueAsNumber;
      if (section === 'sky' || section === 'weather') selectedPreset = null;
      if (key === 'saturation' || key === 'vibrance') {
        if (weather[preset].colorFilter) selectedPreset = null;
        else sharedColorFilter[key] = config[key];
      }
      sync();
      onChange(key);
    });
  }

  function sync() {
    const nightMode = skyMode !== 'day';
    for (const { key, section, min, max, suffix } of fields) {
      const { input, output } = inputs.get(key)!;
      input.disabled = nightMode && (section === 'sky' || key === 'clouds');
      input.value = String(config[key]);
      input.style.setProperty('--fill', `${(config[key] - min) * 100 / (max - min)}%`);
      output.value = `${config[key]}${suffix}`;
    }
    for (const button of presetButtons) button.setAttribute('aria-pressed', String(!nightMode && button.dataset.preset === selectedPreset));
    nightButton.setAttribute('aria-pressed', String(skyMode === 'clearNight'));
    auroraButton.setAttribute('aria-pressed', String(skyMode === 'aurora'));
    auroraControls.hidden = skyMode !== 'aurora';
    flashlightHint.hidden = flashlightTouch.hidden = !nightMode;
    sunsetButton.hidden = nightMode || (preset !== 'goldenHour' && preset !== 'autumn') || config.sun > 24;
  }
  sync();

  function toggleNight(mode: Exclude<SkyMode, 'day'>) {
    skyMode = skyMode === mode ? 'day' : mode;
    sync();
    onChange();
  }
  nightButton.addEventListener('click', () => toggleNight('clearNight'));
  auroraButton.addEventListener('click', () => toggleNight('aurora'));
  winterButton.addEventListener('click', () => {
    setWinter(!winter);
    onChange();
  });
  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      skyMode = 'day';
      preset = button.dataset.preset as Preset;
      selectedPreset = preset;
      const { settings, colorFilter } = weather[preset];
      Object.assign(config, settings, colorFilter ?? sharedColorFilter);
      sync();
      onChange();
    });
  }
  qualitySelect.addEventListener('change', () => onQualityChange(qualitySelect.value as Quality));
  element('reset').addEventListener('click', () => {
    skyMode = 'day';
    setWinter(false);
    preset = selectedPreset = 'morning';
    Object.assign(config, defaults);
    Object.assign(sharedColorFilter, defaultColorFilter);
    qualitySelect.value = 'balanced';
    sync();
    onQualityChange(qualitySelect.value as Quality);
    onChange();
  });

  return {
    config,
    get preset() { return preset; },
    get nightMode() { return skyMode !== 'day'; },
    get skyMode() { return skyMode; },
    get winter() { return winter; },
    get quality() { return qualitySelect.value as Quality; },
  };
}
