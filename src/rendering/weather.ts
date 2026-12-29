import { sunsetOverlook } from '../world/landmarks';
import { auroraDefaults } from './aurora';
import { highCloudDefaults } from './high-clouds';
import type { SkyPalette, SkyTuning } from './sky';

export type Quality = 'low' | 'balanced' | 'high';
export type Preset = 'morning' | 'day' | 'goldenHour' | 'overcast' | 'autumn';
export type SkyMode = 'day' | 'clearNight' | 'aurora' | 'noctilucent' | 'nacreous';
export type NightMode = Exclude<SkyMode, 'day'>;
type ColorFilter = { saturation: number; vibrance: number };
export interface WeatherPreset {
  settings: SkyTuning & { sun: number; light: number; turbidity: number; fog: number; clouds: number; wind: number };
  colorFilter?: ColorFilter;
  azimuth: number;
  /** Haze lit by the sky. */
  mist: string;
  /** Direct sunlight scattered by the haze, relative to clear droplets. Lower where `mist` already looks sunlit. */
  scattering: number;
  ambient: number;
  palette: SkyPalette;
}
export const weather: Record<Preset, WeatherPreset> = {
  morning: {
    settings: { sun: 29, light: 57, sunGlow: 49, upperDarkness: 60, horizonWarmth: 38, turbidity: 3, fog: 35, clouds: 51, wind: 26 },
    azimuth: 2.61, mist: '#abb8a7', scattering: .45, ambient: 1.49,
    palette: { cloudLight: '#eae8dd', cloudShadow: '#8298ad' },
  },
  day: {
    settings: { sun: 62, light: 75, sunGlow: 60, upperDarkness: 48, horizonWarmth: 12, turbidity: 2, fog: 15, clouds: 40, wind: 34 },
    azimuth: 2.61, mist: '#c6d1bd', scattering: .25, ambient: 1.49,
    palette: { cloudLight: '#fffcf4', cloudShadow: '#90a0b5' },
  },
  goldenHour: {
    settings: { sun: 9, light: 64, sunGlow: 55, upperDarkness: 68, horizonWarmth: 76, turbidity: 3, fog: 16, clouds: 49, wind: 19 },
    azimuth: sunsetOverlook.azimuth, mist: '#827d86', scattering: 1, ambient: 1.26,
    palette: { cloudLight: '#f4f1eb', cloudShadow: '#596477' },
  },
  overcast: {
    settings: { sun: 46, light: 22, sunGlow: 15, upperDarkness: 15, horizonWarmth: 0, turbidity: 5, fog: 48, clouds: 90, wind: 57 },
    azimuth: 2.61, mist: '#a2ada7', scattering: .5, ambient: 1.91,
    palette: { cloudLight: '#e1e5e7', cloudShadow: '#8997a6' },
  },
  autumn: {
    settings: { sun: 11, light: 66, sunGlow: 14, upperDarkness: 85, horizonWarmth: 82, turbidity: 3, fog: 14, clouds: 43, wind: 8 },
    colorFilter: { saturation: 144, vibrance: 48 },
    azimuth: sunsetOverlook.azimuth, mist: '#8b8486', scattering: 1, ambient: 1.36,
    palette: { cloudLight: '#f6f2ec', cloudShadow: '#637184' },
  },
};
export const defaultColorFilter: ColorFilter = { saturation: 100, vibrance: 0 };
export const defaults = { ...weather.morning.settings, trees: 66, moss: 75, plants: 68, ...defaultColorFilter, ...auroraDefaults, ...highCloudDefaults };
export type Setting = keyof typeof defaults;

export type EnvironmentSettings = {
  readonly config: typeof defaults;
  readonly preset: Preset;
  readonly nightMode: boolean;
  readonly skyMode: SkyMode;
};
