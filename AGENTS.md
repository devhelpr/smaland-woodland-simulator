# Småland Woodland Simulator

This is a first-person woodland walk and adventure set in a seeded, 456 × 456 m forest inspired by Holmahult, Småland. Use the existing Three.js, TypeScript, and Vite stack.

## Development

- Run `npm ci` to install dependencies, `npm run dev` for local development, and `npm run build` for type checking and the production build.
- `src/kernel/forest-kernel.wasm` is compiled from the Rust code in `kernel/` and is checked in, so the app builds without Rust. After changing `kernel/src/`, run `npm run build:kernel` (needs the `wasm32-unknown-unknown` target) and commit the new binary.
- Preserve seeded layouts and keyboard, mouse, and touch controls unless the task changes them. Keep player-facing copy available in English and Dutch, with English as the default.
- Preserve compatibility with saved asset sets and imported JSON recipes. Keep texture credits in the README when changing assets.
- When using a whitepaper or other research publication for the simulator, add its original title, all authors, publication year, source link, and a short description of its contribution to the in-game Credits dialog in `index.html`. Localize the contribution in English and Dutch.
- Build after code changes. For visible or interactive changes, smoke-test the affected flow in a browser and report any checks you could not run.

## Feature folders

- Put new or changed feature logic in the folder that owns the behavior. When a change spans folders, update the owner and connect it through the existing module interfaces.
- Keep `src/main.ts` focused on startup, module wiring, and the frame loop.
- Use the matching agent brief for focused work. Coordinate changes to `src/main.ts`, `index.html`, and `src/ui/style.css` when work overlaps.

| Folder | Responsibility | Agent brief |
| --- | --- | --- |
| `src/world/` | World assembly, terrain, waterways, landmarks, and traversal geometry | [World](.agents/world.md) |
| `src/vegetation/` | Seeded placement, procedural plants, instancing, and detail levels | [Vegetation](.agents/vegetation.md) |
| `kernel/`, `src/kernel/` | WebAssembly kernel for terrain queries, seeded sowing, and instance culling, with its TypeScript interface | [World](.agents/world.md) and [Vegetation](.agents/vegetation.md) |
| `src/rendering/` | Renderer, lighting, atmosphere, water shaders, and quality settings | [Rendering](.agents/rendering.md) |
| `src/gameplay/` | Input, movement, minimap, and adventure mode | [Gameplay](.agents/gameplay.md) |
| `src/assets/` | Live editing, model previews, saved sets, and JSON recipes | [Asset editor](.agents/asset-editor.md) |
| `src/ui/` | Settings controls, shared panels, icons, and CSS | Coordinate with the affected feature |
