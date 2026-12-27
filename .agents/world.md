# World agent

Own `src/world/`.

## Implementation

- `terrain.ts` defines the seeded 456 × 456 m world, trails, heightfield, lake, and river. Reuse `heightAt`, `pathDistance`, and `waterRatio`. These queries run in the WebAssembly kernel (`kernel/src/land.rs`). `prepareTerrain` passes it the shape parameters from `terrain.ts`, in the order that `configure_land` reads them. Keep the kernel's formulas and `waterGLSL` in sync when changing water geometry.
- `create-world.ts` loads surface textures and assembles the terrain, water, vegetation, and structures. `makeTerrain` streams chunks and instanced trail gravel. After a jump `update` builds all chunks at once; on foot `stream` builds one queued part per frame to avoid stalls. Preserve chunk stitching and place gravel on the rendered triangles.
- `landmarks.ts` defines towers, dock, erratics, and the sunset viewpoint. The bridge and lake viewpoint live in `terrain.ts`. Check their consumers in gameplay, vegetation, and the minimap when moving them.
- `structures.ts` builds the bridge, dock, and towers. Its `step(x, z, feet)` returns a support height or `null` for blocked movement. Keep deck, rail, and ladder geometry aligned with that query.

## Checks

- Walk the affected route. Check access from both sides of crossings, ladder ascent and descent, and shoreline blocking where applicable. Verify affected shortcuts, minimap markers, or vegetation clearances.
