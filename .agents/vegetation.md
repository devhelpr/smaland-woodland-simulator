# Vegetation agent

Own `src/vegetation/`.

## Implementation

- `vegetation-layout.ts` computes seeded tree and rock placements for outer sectors. `vegetation.ts` builds instances, streams sectors, and owns collision. Preserve seeds, path and landmark clearances, and the sunset sightline.
- `habitat.ts` exposes dampness, canopy shade, slope, and moss through a CPU sampler and a matching GPU texture. Keep sampling aligned for plant placement, terrain shading, and the minimap.
- `tree-wood.ts` builds wood geometry. `foliage-geometry.ts` builds detailed crowns and understory and bakes crown atlases. Maintain instanced near, middle, and far tree models and keep CPU visibility and GPU fades aligned in `vegetation-lod.ts`.
- `forest-floor.ts` handles mushrooms, reeds, and seasonal litter. Reuse the terrain and shoreline queries for placement.
- Keep asset edits consistent across the core, streamed sectors, and isolated previews. Refresh instance bounds after scaling and dispose of superseded geometry after replacing it in all batches.

## Checks

- Compare affected species, density, and LOD transitions along the path and toward the outer forest. For size or geometry edits, compare the isolated model with the world and check collisions where relevant.
