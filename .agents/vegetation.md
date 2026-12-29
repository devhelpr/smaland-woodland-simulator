# Vegetation agent

Own `src/vegetation/`.

## Implementation

- `vegetation-layout.ts` computes seeded tree and rock placements for outer sectors. `vegetation.ts` builds instances, streams sectors, and owns collision. Preserve seeds, the order of random calls in the kernel, path and landmark clearances, and the sunset sightline.
- `habitat.ts` exposes dampness, canopy shade, slope, and moss through a CPU sampler and a matching GPU texture. Keep sampling aligned for plant placement, terrain shading, and the minimap.
- `mixSpecies` in `vegetation-layout.ts` keeps Norway spruce at half of all trees. It draws from the position, so tuning the shares does not move any tree. Recount the core and outer sectors after changing placement.
- `spruce-geometry.ts` grows the Norway spruce, `pine-geometry.ts` the Scots pine and `birch-geometry.ts` the four birches, with a profile per species. Each paints an atlas with three shoots and one bough, and all three detail levels take their foliage from it. `foliage-atlas.ts` holds the shared cards, the needle painter and the mipmaps, which preserve coverage so distant crowns keep their density.
- `tree-wood.ts` builds wood geometry. `foliage-geometry.ts` builds the understory. Maintain instanced near, middle, and far tree models and keep the kernel's selection (`kernel/src/cull.rs`) aligned with the GPU fades in `vegetation-lod.ts`.
- `instance-culling.ts` draws each model once, with only the instances that are in view and in its detail range. Add models with `addModel` and patches of instances with `addSource`. Shadows still need instances outside the view, so register shadow meshes with `addCaster`. Outer sectors are built one per frame through `stream`; undergrowth is sown by `kernel/src/sow.rs` once it comes within reach.
- `forest-floor.ts` handles mushrooms, reeds, and seasonal litter. Reuse the terrain and shoreline queries for placement.
- Keep asset edits consistent across the core, streamed sectors, and isolated previews. Refresh instance bounds after scaling and dispose of superseded geometry after replacing it in all batches.

## Checks

- Compare affected species, density, and LOD transitions along the path and toward the outer forest. For size or geometry edits, compare the isolated model with the world and check collisions where relevant.
