# Rendering agent

Own `src/rendering/`. Coordinate the settings controls in `src/ui/settings-panel.ts`.

## Implementation

- `forest-view.ts` owns the renderer, lighting, quality, and scene render passes. `sky.ts` uses Hošek–Wilkie coefficients and solar radiance. Keep the sky, lighting, fog, and water coordinated through `weather.ts` presets.
- `lake.ts` uses a single, throttled reflection pass for the coplanar lake and river. Reuse `waterGLSL` from `terrain.ts` for shoreline/depth and retain reflection invalidation on resize, asset edits, and lighting changes.
- Preserve the WebGL 2 pipeline with ACES tone mapping, sRGB output and color maps, and linear sampling for normal and roughness maps. `color-grade.ts` runs on the display-encoded framebuffer for both the world and the asset preview and skips the pass at neutral settings.
- Quality presets control pixel ratio, shadow maps, vegetation detail, and reflection resolution. Keep shadow invalidation for player movement and relevant asset edits. Dispose of replaced GPU resources and coordinate material shader changes with world and vegetation.

## Checks

- Check affected daylight, golden hour, night, and water views for shader errors and visual regressions. For performance work, compare frame time and draw calls at matching viewpoints and quality settings.
