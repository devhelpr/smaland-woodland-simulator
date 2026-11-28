export const defaultAssets = {
  cloudSize: 100, cloudSoftness: 100, cloudDrift: 100, cloudVariation: 0, cloudTint: '#ffffff',
  spruceHeight: 100, spruceWidth: 100, pineHeight: 100, pineWidth: 100, birchHeight: 100, birchWidth: 100,
  needleTint: '#ffffff', leafTint: '#ffffff', barkTint: '#ffffff',
  stoneSize: 100, boulderSize: 100, stoneTint: '#ffffff', rockMoss: 100,
  mossTextureScale: 100, mossTint: '#ffffff', soilTint: '#ffffff', plantSize: 100,
  mushroomSize: 100, mushroomCap: 100, mushroomTint: '#ffffff', reedHeight: 100,
  waveSize: 100, waveStrength: 100, reflection: 100, waterTint: '#142526',
  dockTint: '#ffffff', towerTint: '#ffffff', roofTint: '#ffffff', woodRoughness: 91,
};

export type AssetSettings = typeof defaultAssets;
type KeysFor<T> = { [K in keyof AssetSettings]: AssetSettings[K] extends T ? K : never }[keyof AssetSettings];
type RangeField = { type: 'range'; key: KeysFor<number>; label: string; min: number; max: number; unit: string };
type ColorField = { type: 'color'; key: KeysFor<string>; label: string };
type Field = RangeField | ColorField;
type Group = { id: string; label: string; fields: Field[] };

const range = (key: RangeField['key'], label: string, min: number, max: number, unit = '%'): RangeField =>
  ({ type: 'range', key, label, min, max, unit });
const tint = (key: ColorField['key'], label: string): ColorField => ({ type: 'color', key, label });

export const assetGroups = [
  { id: 'lucht', label: 'Lucht', fields: [
    range('cloudSize', 'Wolkengrootte', 40, 220), range('cloudSoftness', 'Zachtheid wolkenrand', 25, 200),
    range('cloudDrift', 'Wolkensnelheid', 0, 250), range('cloudVariation', 'Wolkenpatroon', 0, 99, ''), tint('cloudTint', 'Wolkentint'),
  ] },
  { id: 'bomen', label: 'Bomen', fields: [
    range('spruceHeight', 'Hoogte sparren', 45, 180), range('spruceWidth', 'Breedte sparren', 45, 170),
    range('pineHeight', 'Hoogte dennen', 45, 180), range('pineWidth', 'Breedte dennen', 45, 170),
    range('birchHeight', 'Hoogte berken', 45, 180), range('birchWidth', 'Breedte berken', 45, 170),
    tint('needleTint', 'Naalden'), tint('leafTint', 'Berkenblad'), tint('barkTint', 'Schors'),
  ] },
  { id: 'rotsen', label: 'Rotsen', fields: [
    range('stoneSize', 'Grootte stenen', 35, 155), range('boulderSize', 'Grootte zwerfkeien', 45, 155),
    range('rockMoss', 'Mosgroei op stenen', 0, 175), tint('stoneTint', 'Steen'),
  ] },
  { id: 'bosbodem', label: 'Bosbodem', fields: [
    range('mossTextureScale', 'Schaal mostextuur', 35, 230), tint('mossTint', 'Mos'), tint('soilTint', 'Bosgrond'),
    range('plantSize', 'Grootte ondergroei', 20, 220), range('mushroomSize', 'Grootte paddenstoelen', 35, 220),
    range('mushroomCap', 'Breedte paddenstoelhoed', 45, 180), tint('mushroomTint', 'Paddenstoelhoed'),
    range('reedHeight', 'Hoogte riet', 20, 200),
  ] },
  { id: 'water', label: 'Water', fields: [
    range('waveSize', 'Lengte golven', 35, 225), range('waveStrength', 'Sterkte rimpels', 0, 250),
    range('reflection', 'Weerspiegeling', 0, 125), tint('waterTint', 'Waterkleur'),
  ] },
  { id: 'houtwerk', label: 'Houtwerk', fields: [
    tint('dockTint', 'Steiger'), tint('towerTint', 'Torens'), tint('roofTint', 'Daken'),
    range('woodRoughness', 'Ruwheid hout', 25, 100),
  ] },
] satisfies Group[];

export type AssetGroup = typeof assetGroups[number];
export type AssetKey = keyof AssetSettings;
export type AssetSet = { id: string; name: string; values: AssetSettings };
export const assetSetFormat = 'smaland-assetset';
export const singleAssetFormat = 'smaland-procedural-asset';
const allFields = assetGroups.flatMap(group => group.fields);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assetName(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 60) : '';
}

export function readAssetValues(value: unknown, group?: AssetGroup): Partial<AssetSettings> | null {
  if (!record(value)) return null;
  const entries: [AssetKey, number | string][] = [];
  for (const field of group?.fields ?? allFields) {
    const input = value[field.key];
    if (field.type === 'color') {
      if (typeof input !== 'string' || !/^#[0-9a-f]{6}$/i.test(input)) return null;
      entries.push([field.key, input.toLowerCase()]);
    } else {
      if (typeof input !== 'number' || !Number.isInteger(input) || input < field.min || input > field.max) return null;
      entries.push([field.key, input]);
    }
  }
  return Object.fromEntries(entries);
}

export function readAssetFile(value: unknown) {
  if (!record(value) || value.version !== 1) return null;
  const name = assetName(value.name);
  if (!name) return null;
  if (value.format === assetSetFormat) {
    const values = readAssetValues(value.values);
    return values ? { name, values: { ...defaultAssets, ...values }, group: undefined } : null;
  }
  if (value.format !== singleAssetFormat) return null;
  const group = assetGroups.find(candidate => candidate.id === value.category);
  if (!group) return null;
  const values = readAssetValues(value.values, group);
  return values ? { name, values, group } : null;
}

export function sameAssets(first: AssetSettings, second: AssetSettings) {
  return allFields.every(({ key }) => first[key] === second[key]);
}

export function assetFilename(name: string) {
  return name.normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'smaland-assets';
}
