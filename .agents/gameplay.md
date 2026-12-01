# Gameplay agent

Own `src/gameplay/`. Coordinate markup and styling in `index.html` and `src/ui/style.css`.

## Implementation

- `walk-session.ts` owns player position, camera motion, and mode transitions. Movement uses short steps through `structures.step` and `forest.collides`. Adventure watchers reuse those traversal queries.
- `walk-input.ts` binds keyboard, mouse, and touch, owns pressed input and pointer lock with drag fallback, and exposes movement axes and actions. The session handles focus, mode UI, and the actions.
- `adventure.ts` owns the timer, ordered shards, lantern objective, watchers, light pulse, score, and HUD. Keep model and material construction in `adventure-models.ts` and `adventure-materials.ts`. Preserve the elapsed-time countdown, capped movement delta, pause on tab hide, and local record key.
- `minimap.ts` builds a cached terrain raster from terrain and habitat queries. Keep local and overview modes, landmark positions, the active objective marker, and the HUD bearing aligned.
- Keep player-facing copy Dutch. Returning from adventure restores the simulator position, view direction, and settings panel state.

## Checks

- Smoke-test affected input paths and adventure transitions through pause/resume, win/loss, retry, and return to the simulator. Check the map and direction indicator across an objective change when relevant.
