# Rendering agent

Own `src/rendering/`. Coordinate the settings controls in `src/ui/settings-panel.ts`.

## Implementation

- `forest-view.ts` owns the renderer, lighting, quality, and scene render passes. `sky.ts` uses Hošek–Wilkie coefficients and solar radiance. Keep the sky, lighting, fog, and water coordinated through `weather.ts` presets.
- `high-clouds.ts` draws the noctilucent and nacreous clouds and their twilight skies inside `nightRadiance`. Both are night modes; their key light, fill, and fog come from `nightLights` in `forest-view.ts`.
- `clouds.ts` ray marches volumetric clouds into a map of the sky dome, a few tiles per frame, and moves the finished maps with the wind. The view, water reflection, and environment capture sample that map through `cloudsAt`. Call `invalidate()` after changing light or shape.
- `pipeline.ts` orders the frame: water reflection, scene, screen-space lighting (`screen-lighting.ts`), composite, temporal anti-aliasing (`temporal.ts`), bloom, and a finishing pass with motion blur, tone mapping, and grading. The forest, Forest Run, and asset preview all render through it. Falling snow (`snow.ts`) is an overlay, drawn over the finished image and tested against the scene depth, because temporal filtering breaks up small, fast shapes. Low quality skips it and renders directly to the canvas.
- `volumetric-light.ts` ray marches the sunlight (or moonlight) scattered by the haze, inside the half-resolution pass of `screen-lighting.ts`. Density, transmittance, and phase function come from `atmosphereGLSL`, so the light in the air matches the haze on surfaces. `makeAirShadow` draws a separate shadow map that covers the full march; it is redrawn with the main shadow map, one frame later. Do not add shafts, glows, or orange fog on top: `mist` in `weather.ts` is haze lit by the sky, and `scattering` sets the share of direct sunlight. Low quality and water reflections use the same phase function with `meanVisibility` in place of the shadow map.
- `shader-library.ts` extends the three.js shader chunks for all materials: haze, motion vectors, the direct/indirect light split, and micro-surface detail. Custom `ShaderMaterial`s in the scene must declare `surfaceOutputGLSL` and write `surfaceTarget`. Mark groups that move with `markMoving`; still objects and camera motion are reprojected from depth. Wind reports its own motion in `applyWind`.
- `environment.ts` captures the sky as an HDR cube for image-based light. Call `invalidate()` when the sky changes. Keep materials within 16 texture units, including the environment, BRDF lookup, and shadow maps.
- Give every new material a normal and roughness map, or use `addMicroSurface` from `surface-maps.ts` when the model has no suitable texture coordinates.
- `lake.ts` uses a single, throttled reflection pass for the coplanar lake and river. Reuse `waterGLSL` from `terrain.ts` for shoreline/depth and pace reflections and cloud tiles by time instead of frames, so a high refresh rate adds no work. Retain reflection invalidation on resize, asset edits, and lighting changes.
- Preserve the WebGL 2 pipeline with ACES tone mapping, sRGB output and color maps, and linear sampling for normal and roughness maps. `color-grade.ts` grades display-encoded color in the finishing pass. At low quality it grades a copy of the framebuffer and skips the pass at neutral settings.
- Quality presets control pixel ratio, shadow maps, vegetation detail, and reflection resolution. Keep shadow invalidation for player movement and relevant asset edits. Dispose of replaced GPU resources and coordinate material shader changes with world and vegetation.

## Checks

- Check affected daylight, golden hour, night, and water views for shader errors and visual regressions. For performance work, compare frame time and draw calls at matching viewpoints and quality settings.
