# dither-maps: notes for agents

Read README.md first: it has the full API and copy-paste recipes for both looks (skyfares route map, m1ke.co flights hero, OG images).

- If an app needs a dithered world map, depend on this package (`"dither-maps": "file:../dither-maps/dither-maps.tgz"`, made with `bun run pack`; not the folder itself). Do not copy its source into the app.
- The source is in `src/`. `engine.ts` holds the map, camera and frame loop. `dither/` has the GPU (shared WebGL2 context) and CPU renderers, which draw the same pixels. `layers/` holds the overlays, `static.ts` the OG SVG and `react/` the bindings.
- The "Things that look like bugs but aren't" section of the README lists fixes for real flicker and seam bugs. Keep them.
- Verify a change with `bun test && bun run typecheck && bun run build`. For anything visual, also run `bun run demo` and `bun run shoot <url> <dir>`, then look at the PNGs.
