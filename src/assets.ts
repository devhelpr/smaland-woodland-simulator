const vegetationDefaults = {
  branchLength: 100, branchThickness: 100, branchTiers: 100, branchesPerTier: 100, branchAngle: 0,
  spruceNeedleLength: 100, spruceNeedleWidth: 100, spruceNeedleDensity: 100,
  pineNeedleLength: 100, pineNeedleWidth: 100, pineNeedleDensity: 100, pineNeedleTint: '#ffffff',
  birchLeafLength: 100, birchLeafWidth: 100, birchLeafDensity: 100, foliageSway: 100,
  fernHeight: 100, fernWidth: 100, fernDensity: 100, fernTint: '#ffffff',
  bilberryHeight: 100, bilberryWidth: 100, bilberryDensity: 100, bilberryTint: '#ffffff',
  grassHeight: 100, grassWidth: 100, grassDensity: 100, grassTint: '#ffffff',
  mossHeight: 100, mossWidth: 100, mossTuftDensity: 100, mossTuftTint: '#ffffff',
  reedWidth: 100, reedDensity: 100, reedTint: '#ffffff',
  litterSize: 100, litterDensity: 100, litterTint: '#ffffff',
};

export const defaultAssets = {
  cloudSize: 100, cloudSoftness: 100, cloudDrift: 100, cloudVariation: 0, cloudTint: '#ffffff',
  spruceHeight: 100, spruceWidth: 100, pineHeight: 100, pineWidth: 100, birchHeight: 100, birchWidth: 100,
  needleTint: '#ffffff', leafTint: '#ffffff', barkTint: '#ffffff',
  stoneSize: 100, boulderSize: 100, stoneTint: '#ffffff', rockMoss: 100,
  mossTextureScale: 100, mossTint: '#ffffff', soilTint: '#ffffff', plantSize: 100,
  mushroomSize: 100, mushroomCap: 100, mushroomTint: '#ffffff', reedHeight: 100,
  waveSize: 100, waveStrength: 100, reflection: 100, waterTint: '#142526',
  ...vegetationDefaults,
  dockTint: '#ffffff', towerTint: '#ffffff', roofTint: '#ffffff', woodRoughness: 91,
};

export type AssetSettings = typeof defaultAssets;
type KeysFor<T> = { [K in keyof AssetSettings]: AssetSettings[K] extends T ? K : never }[keyof AssetSettings];
type RangeField = { type: 'range'; key: KeysFor<number>; label: string; min: number; max: number; unit: string };
type ColorField = { type: 'color'; key: KeysFor<string>; label: string };
type Field = (RangeField | ColorField) & { section?: string };
type Group = { id: string; label: string; fields: Field[] };

const range = (key: RangeField['key'], label: string, min: number, max: number, unit = '%'): RangeField =>
  ({ type: 'range', key, label, min, max, unit });
const tint = (key: ColorField['key'], label: string): ColorField => ({ type: 'color', key, label });
const section = (name: string, ...fields: Field[]): Field[] => fields.map((field, index) =>
  index === 0 ? { ...field, section: name } : field);

export const assetGroups: Group[] = [
  { id: 'lucht', label: 'Lucht', fields: [
    range('cloudSize', 'Wolkengrootte', 40, 220), range('cloudSoftness', 'Zachtheid wolkenrand', 25, 200),
    range('cloudDrift', 'Wolkensnelheid', 0, 250), range('cloudVariation', 'Wolkenpatroon', 0, 99, ''), tint('cloudTint', 'Wolkentint'),
  ] },
  { id: 'bomen', label: 'Bomen', fields: [
    range('spruceHeight', 'Hoogte sparren', 45, 180), range('spruceWidth', 'Breedte sparren', 45, 170),
    range('pineHeight', 'Hoogte dennen', 45, 180), range('pineWidth', 'Breedte dennen', 45, 170),
    range('birchHeight', 'Hoogte berken', 45, 180), range('birchWidth', 'Breedte berken', 45, 170),
    tint('needleTint', 'Basistint naalden'), tint('leafTint', 'Berkenblad'), tint('barkTint', 'Schors'),
  ] },
  { id: 'takken', label: 'Takken', fields: [
    range('branchLength', 'Lengte', 35, 170), range('branchThickness', 'Dikte', 30, 180),
    range('branchAngle', 'Hoek omhoog / omlaag', -35, 35, '°'),
    range('branchTiers', 'Aantal takkransen', 35, 145), range('branchesPerTier', 'Takken per krans', 40, 145),
  ] },
  { id: 'blad', label: 'Blad & naalden', fields: [
    range('foliageSway', 'Beweging in de wind', 0, 200),
    ...section('Sparren', range('spruceNeedleLength', 'Naaldlengte', 40, 200),
      range('spruceNeedleWidth', 'Naalddikte', 35, 180), range('spruceNeedleDensity', 'Naalden per twijg', 0, 170)),
    ...section('Dennen', range('pineNeedleLength', 'Naaldlengte', 40, 200),
      range('pineNeedleWidth', 'Naalddikte', 35, 180), range('pineNeedleDensity', 'Naalden per twijg', 0, 170),
      tint('pineNeedleTint', 'Extra tint dennennaalden')),
    ...section('Berken', range('birchLeafLength', 'Bladlengte', 35, 200), range('birchLeafWidth', 'Bladbreedte', 35, 180),
      range('birchLeafDensity', 'Bladeren per twijg', 0, 170)),
    ...section('Bladstrooisel in herfst', range('litterSize', 'Bladgrootte', 35, 200),
      range('litterDensity', 'Hoeveelheid blad', 0, 100), tint('litterTint', 'Tint gevallen blad')),
  ] },
  { id: 'ondergroei', label: 'Ondergroei', fields: [
    ...section('Varens', range('fernHeight', 'Hoogte', 25, 200), range('fernWidth', 'Breedte', 25, 200),
      range('fernDensity', 'Dichtheid', 0, 150), tint('fernTint', 'Tint')),
    ...section('Bosbessenstruiken', range('bilberryHeight', 'Hoogte', 25, 200), range('bilberryWidth', 'Breedte', 25, 200),
      range('bilberryDensity', 'Dichtheid', 0, 150), tint('bilberryTint', 'Tint')),
    ...section('Gras', range('grassHeight', 'Hoogte', 25, 200), range('grassWidth', 'Breedte', 25, 200),
      range('grassDensity', 'Dichtheid', 0, 150), tint('grassTint', 'Tint')),
    ...section('Mosplukken', range('mossHeight', 'Hoogte', 25, 200), range('mossWidth', 'Breedte', 25, 200),
      range('mossTuftDensity', 'Dichtheid', 0, 150), tint('mossTuftTint', 'Extra tint mosplukken')),
    ...section('Oeverriet', range('reedWidth', 'Breedte', 25, 200), range('reedDensity', 'Dichtheid', 0, 150),
      tint('reedTint', 'Tint')),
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
];

export type AssetGroup = typeof assetGroups[number];
export type AssetKey = keyof AssetSettings;
export type AssetSet = { id: string; name: string; values: AssetSettings };
export const assetVersion = 2;
export const assetSetFormat = 'smaland-assetset';
export const singleAssetFormat = 'smaland-procedural-asset';
const allFields = assetGroups.flatMap(group => group.fields);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assetName(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 60) : '';
}

export function readAssetValues(value: unknown, group?: AssetGroup, legacy = false): Partial<AssetSettings> | null {
  if (!record(value)) return null;
  const entries: [AssetKey, number | string][] = [];
  for (const field of group?.fields ?? allFields) {
    const input = value[field.key];
    if (legacy && Object.hasOwn(vegetationDefaults, field.key)) continue;
    if (field.type === 'color') {
      if (typeof input !== 'string' || !/^#[0-9a-f]{6}$/i.test(input)) return null;
      entries.push([field.key, input.toLowerCase()]);
    } else {
      if (typeof input !== 'number' || !Number.isInteger(input) || input < field.min || input > field.max) return null;
      entries.push([field.key, input]);
    }
  }
  return entries.length ? Object.fromEntries(entries) : null;
}

export function readAssetFile(value: unknown) {
  if (!record(value) || (value.version !== 1 && value.version !== assetVersion)) return null;
  const legacy = value.version === 1;
  const name = assetName(value.name);
  if (!name) return null;
  if (value.format === assetSetFormat) {
    const values = readAssetValues(value.values, undefined, legacy);
    return values ? { name, values: { ...defaultAssets, ...values }, group: undefined } : null;
  }
  if (value.format !== singleAssetFormat) return null;
  const group = assetGroups.find(candidate => candidate.id === value.category);
  if (!group) return null;
  const values = readAssetValues(value.values, group, legacy);
  return values ? { name, values, group } : null;
}

export function sameAssets(first: AssetSettings, second: AssetSettings) {
  return allFields.every(({ key }) => first[key] === second[key]);
}

export function assetFilename(name: string) {
  return name.normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'smaland-assets';
}
