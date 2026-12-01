export const birchNames = {
  birch: 'Ruwe berk',
  birchDowny: 'Zachte berk',
  birchLaciniata: 'Ruwe berk ‘Laciniata’',
  birchErmanii: 'Ermanberk',
} as const;

export type BirchKind = keyof typeof birchNames;
export type TreeKind = 'spruce' | 'pine' | BirchKind;
export const treeKinds: readonly TreeKind[] = ['spruce', 'pine', ...Object.keys(birchNames) as BirchKind[]];

export function isBirch(kind: string): kind is BirchKind {
  return Object.hasOwn(birchNames, kind);
}
