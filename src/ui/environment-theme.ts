import { weather, type EnvironmentSettings } from '../rendering/weather';

export type EnvironmentTheme = 'morning' | 'day' | 'goldenHour' | 'overcast' | 'autumn' | 'night' | 'aurora';

export function environmentTheme(settings: EnvironmentSettings, inAdventure: boolean): EnvironmentTheme {
  if (settings.skyMode === 'aurora') return 'aurora';
  if (settings.skyMode === 'clearNight') return 'night';

  const { sun, light, horizonWarmth, clouds } = inAdventure ? weather.goldenHour.settings : settings.config;
  if (clouds >= 75 && light <= 40) return 'overcast';
  if (settings.preset === 'autumn') return 'autumn';
  if (sun <= 22 && horizonWarmth >= 45) return 'goldenHour';
  if (sun >= 44 && light >= 50) return 'day';
  return 'morning';
}

export function applyEnvironmentTheme(app: HTMLElement, theme: EnvironmentTheme, snow: boolean) {
  app.dataset.theme = theme;
  app.toggleAttribute('data-snow', snow);
}
