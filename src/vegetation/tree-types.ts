const birchKinds = ['birch', 'birchDowny', 'birchLaciniata', 'birchErmanii'] as const;

export type BirchKind = typeof birchKinds[number];
export type TreeKind = 'spruce' | 'pine' | BirchKind;
export const treeKinds: readonly TreeKind[] = ['spruce', 'pine', ...birchKinds];

export function isBirch(kind: string): kind is BirchKind {
  return birchKinds.some(birch => birch === kind);
}
