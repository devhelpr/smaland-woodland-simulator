# Asset editor agent

Own `src/assets/`. Coordinate field consumers in world, rendering, and vegetation.

## Implementation

- `settings.ts` defines defaults, field bounds, category IDs, recipe validation, and the tree geometry keys. When adding fields, wire the model and keep older full sets readable with defaults.
- `asset-editor.ts` reads legacy `smaland.asset-editor.v1` data and writes the draft and each named set to separate keys. Reset keeps saved sets. Full `smaland-assetset` imports create a named set. Category `smaland-procedural-asset` imports merge validated fields into the draft.
- `world-editor.ts` connects the editor and preview to the live models and hands invalidation to the renderer. Tree geometry sliders update the isolated model during a drag and rebuild the forest on commit.
- `asset-preview.ts` renders isolated models with the shared renderer and orbit controls. Keep the category-to-model mapping, foliage toggle, and view framing in sync with the model factories. Dispose of preview instances while preserving shared geometry and materials.
- `asset-scales.ts` scales from original instance matrices and recomputes bounds across the full batch, including instances hidden by density.

## Checks

- For schema or editor changes, check live edits, save/reload, reset, and full/category import and export, including an older recipe. For preview changes, check model switching, foliage, orbit, zoom, and return to the forest.
