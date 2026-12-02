import type { MessageKey } from '../ui/i18n';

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

const branchDefaults = {
  branchStart: 0, branchStack: 100, branchAttachJitter: 100, branchEmbed: 100,
  branchRotation: 0, branchWhorlAngle: 113, branchGap: 0, branchYawJitter: 20, branchPitchNatural: 100,
  branchCurve: 0, branchTaper: 14, branchForks: 1, branchForkStart: 52, branchForkLength: 44,
  branchForkAngle: 40, branchForkRise: 12,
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
  ...branchDefaults,
  dockTint: '#ffffff', towerTint: '#ffffff', roofTint: '#ffffff', woodRoughness: 91,
};

export type AssetSettings = typeof defaultAssets;
type KeysFor<T> = { [K in keyof AssetSettings]: AssetSettings[K] extends T ? K : never }[keyof AssetSettings];
type RangeField = { type: 'range'; key: KeysFor<number>; label: MessageKey; min: number; max: number; unit: string };
type ColorField = { type: 'color'; key: KeysFor<string>; label: MessageKey };
type Field = (RangeField | ColorField) & { section?: MessageKey };
type Group = { id: string; label: MessageKey; fields: Field[] };

const range = (key: RangeField['key'], label: MessageKey, min: number, max: number, unit = '%'): RangeField =>
  ({ type: 'range', key, label, min, max, unit });
const tint = (key: ColorField['key'], label: MessageKey): ColorField => ({ type: 'color', key, label });
const section = (name: MessageKey, ...fields: Field[]): Field[] => fields.map((field, index) =>
  index === 0 ? { ...field, section: name } : field);

export const placementScaleLimits = {
  treeHeight: [45, 180], treeWidth: [45, 170], stoneSize: [35, 155], boulderSize: [45, 155],
} as const;

export const assetGroups: Group[] = [
  { id: 'lucht', label: 'assetSky', fields: [
    range('cloudSize', 'assetCloudSize', 40, 220), range('cloudSoftness', 'assetCloudSoftness', 25, 200),
    range('cloudDrift', 'assetCloudDrift', 0, 250), range('cloudVariation', 'assetCloudVariation', 0, 99, ''), tint('cloudTint', 'assetCloudTint'),
  ] },
  { id: 'bomen', label: 'assetTrees', fields: [
    range('spruceHeight', 'assetSpruceHeight', ...placementScaleLimits.treeHeight), range('spruceWidth', 'assetSpruceWidth', ...placementScaleLimits.treeWidth),
    range('pineHeight', 'assetPineHeight', ...placementScaleLimits.treeHeight), range('pineWidth', 'assetPineWidth', ...placementScaleLimits.treeWidth),
    range('birchHeight', 'assetBirchHeight', ...placementScaleLimits.treeHeight), range('birchWidth', 'assetBirchWidth', ...placementScaleLimits.treeWidth),
    tint('needleTint', 'assetNeedleTint'), tint('leafTint', 'assetLeafTint'), tint('barkTint', 'assetBarkTint'),
  ] },
  { id: 'takken', label: 'assetBranches', fields: [
    ...section('branchAttachment',
      range('branchStart', 'assetBranchStart', -30, 24),
      range('branchStack', 'assetBranchStack', 35, 125),
      range('branchAttachJitter', 'assetBranchAttachJitter', 0, 200),
      range('branchEmbed', 'assetBranchEmbed', 10, 100),
      range('branchTiers', 'assetBranchTiers', 35, 145),
      range('branchesPerTier', 'assetBranchesPerTier', 40, 145)),
    ...section('branchAngles',
      range('branchAngle', 'assetBranchAngle', -35, 35, '°'),
      range('branchPitchNatural', 'assetBranchPitchNatural', 0, 150),
      range('branchRotation', 'assetBranchRotation', 0, 360, '°'),
      range('branchWhorlAngle', 'assetBranchWhorlAngle', 0, 360, '°'),
      range('branchGap', 'assetBranchGap', 0, 180, '°'),
      range('branchYawJitter', 'assetBranchYawJitter', 0, 55, '°')),
    ...section('mainBranch',
      range('branchLength', 'assetBranchLength', 35, 170), range('branchThickness', 'assetBranchThickness', 30, 180),
      range('branchCurve', 'assetBranchCurve', -40, 45),
      range('branchTaper', 'assetBranchTaper', 7, 85)),
    ...section('sideBranches',
      range('branchForks', 'assetBranchForks', 0, 4, ''),
      range('branchForkStart', 'assetBranchForkStart', 20, 80),
      range('branchForkLength', 'assetBranchForkLength', 18, 75),
      range('branchForkAngle', 'assetBranchForkAngle', 5, 85, '°'),
      range('branchForkRise', 'assetBranchForkRise', -50, 55, '°')),
  ] },
  { id: 'blad', label: 'assetFoliage', fields: [
    range('foliageSway', 'assetFoliageSway', 0, 200),
    ...section('spruces', range('spruceNeedleLength', 'assetNeedleLength', 40, 200),
      range('spruceNeedleWidth', 'assetNeedleThickness', 35, 180), range('spruceNeedleDensity', 'assetNeedleDensity', 0, 170)),
    ...section('pines', range('pineNeedleLength', 'assetNeedleLength', 40, 200),
      range('pineNeedleWidth', 'assetNeedleThickness', 35, 180), range('pineNeedleDensity', 'assetNeedleDensity', 0, 170),
      tint('pineNeedleTint', 'assetPineNeedleTint')),
    ...section('birches', range('birchLeafLength', 'assetBirchLeafLength', 35, 200), range('birchLeafWidth', 'assetBirchLeafWidth', 35, 180),
      range('birchLeafDensity', 'assetBirchLeafDensity', 0, 170)),
    ...section('autumnLitter', range('litterSize', 'assetLitterSize', 35, 200),
      range('litterDensity', 'assetLitterDensity', 0, 100), tint('litterTint', 'assetLitterTint')),
  ] },
  { id: 'ondergroei', label: 'assetUndergrowth', fields: [
    ...section('ferns', range('fernHeight', 'assetHeight', 25, 200), range('fernWidth', 'assetWidth', 25, 200),
      range('fernDensity', 'assetDensity', 0, 150), tint('fernTint', 'assetTint')),
    ...section('bilberries', range('bilberryHeight', 'assetHeight', 25, 200), range('bilberryWidth', 'assetWidth', 25, 200),
      range('bilberryDensity', 'assetDensity', 0, 150), tint('bilberryTint', 'assetTint')),
    ...section('grass', range('grassHeight', 'assetHeight', 25, 200), range('grassWidth', 'assetWidth', 25, 200),
      range('grassDensity', 'assetDensity', 0, 150), tint('grassTint', 'assetTint')),
    ...section('mossTufts', range('mossHeight', 'assetHeight', 25, 200), range('mossWidth', 'assetWidth', 25, 200),
      range('mossTuftDensity', 'assetDensity', 0, 150), tint('mossTuftTint', 'assetMossTuftTint')),
    ...section('reeds', range('reedWidth', 'assetWidth', 25, 200), range('reedDensity', 'assetDensity', 0, 150),
      tint('reedTint', 'assetTint')),
  ] },
  { id: 'rotsen', label: 'assetRocks', fields: [
    range('stoneSize', 'assetStoneSize', ...placementScaleLimits.stoneSize), range('boulderSize', 'assetBoulderSize', ...placementScaleLimits.boulderSize),
    range('rockMoss', 'assetRockMoss', 0, 175), tint('stoneTint', 'assetStoneTint'),
  ] },
  { id: 'bosbodem', label: 'assetForestFloor', fields: [
    range('mossTextureScale', 'assetMossTextureScale', 35, 230), tint('mossTint', 'assetMossTint'), tint('soilTint', 'assetSoilTint'),
    range('plantSize', 'assetPlantSize', 20, 220), range('mushroomSize', 'assetMushroomSize', 35, 220),
    range('mushroomCap', 'assetMushroomCap', 45, 180), tint('mushroomTint', 'assetMushroomTint'),
    range('reedHeight', 'assetReedHeight', 20, 200),
  ] },
  { id: 'water', label: 'water', fields: [
    range('waveSize', 'assetWaveSize', 35, 225), range('waveStrength', 'assetWaveStrength', 0, 250),
    range('reflection', 'assetReflection', 0, 125), tint('waterTint', 'assetWaterTint'),
  ] },
  { id: 'houtwerk', label: 'assetWoodwork', fields: [
    tint('dockTint', 'dock'), tint('towerTint', 'assetTowerTint'), tint('roofTint', 'assetRoofTint'),
    range('woodRoughness', 'assetWoodRoughness', 25, 100),
  ] },
];

export type AssetGroup = typeof assetGroups[number];
export type AssetKey = keyof AssetSettings;
export type AssetSet = { id: string; name: string; values: AssetSettings };
export const assetVersion = 3;
export const branchGeometryKeys = [
  'branchLength', 'branchThickness', 'branchTiers', 'branchesPerTier', 'branchAngle',
  ...Object.keys(branchDefaults) as (keyof typeof branchDefaults)[],
] as const;
export const foliageGeometryKeys = {
  spruce: ['spruceNeedleLength', 'spruceNeedleWidth', 'spruceNeedleDensity'],
  pine: ['pineNeedleLength', 'pineNeedleWidth', 'pineNeedleDensity'],
  birch: ['birchLeafLength', 'birchLeafWidth', 'birchLeafDensity'],
} as const;
export const treeGeometryKeys = new Set<AssetKey>([...branchGeometryKeys, ...Object.values(foliageGeometryKeys).flat()]);
export const assetSetFormat = 'smaland-assetset';
export const singleAssetFormat = 'smaland-procedural-asset';
const allFields = assetGroups.flatMap(group => group.fields);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assetName(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 60) : '';
}

export function readAssetValues(value: unknown, group?: AssetGroup, version = assetVersion): Partial<AssetSettings> | null {
  if (!record(value)) return null;
  const entries: [AssetKey, number | string][] = [];
  for (const field of group?.fields ?? allFields) {
    const input = value[field.key];
    if ((version === 1 && Object.hasOwn(vegetationDefaults, field.key)) ||
        (version < 3 && Object.hasOwn(branchDefaults, field.key))) continue;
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

export function isAssetVersion(value: unknown): value is number {
  return value === 1 || value === 2 || value === assetVersion;
}

export function readAssetFile(value: unknown) {
  if (!record(value) || !isAssetVersion(value.version)) return null;
  const name = assetName(value.name);
  if (!name) return null;
  if (value.format === assetSetFormat) {
    const values = readAssetValues(value.values, undefined, value.version);
    return values ? { name, values: { ...defaultAssets, ...values }, group: undefined } : null;
  }
  if (value.format !== singleAssetFormat) return null;
  const group = assetGroups.find(candidate => candidate.id === value.category);
  if (!group) return null;
  const values = readAssetValues(value.values, group, value.version);
  return values ? { name, values, group } : null;
}

export function sameAssets(first: AssetSettings, second: AssetSettings) {
  return allFields.every(({ key }) => first[key] === second[key]);
}

export function assetFilename(name: string) {
  return name.normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'smaland-assets';
}
