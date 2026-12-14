# dither-maps

A TypeScript library for dithered world maps on a canvas. README.md is a short overview; the docs site (docs/, at dither-maps.m1ke.co) is the user-facing guide and API. This file covers working on the library itself.

## Skills

Read the matching skill before starting. They live in `.agents/skills/`, and `.claude/skills` is a symlink to them.

- `dither-maps-quickstart`: put a map in an app (install, a minimal React or vanilla example, checking it renders).
- `dither-maps-addons`: write something that draws on top of the map (a `MapLayer`, or a new feature in `src/features/`).
- `dither-maps-customize`: change how the map looks or behaves (style, presets, themes, camera, layer options).
- `dither-maps-debug`: find why a map is slow or keeps redrawing, from live numbers in a browser (devtools' `window.__DITHER_MAPS__`).

## Layout

```
src/
  engine.ts        DitherMap: canvas, camera (fly/fit/pan/zoom), frame loop, layer list, hit testing
  geo.ts           Mercator layout, great circles, world copies, cameraToFit (pure, tested)
  land.ts          land outlines → coverage raster (1:110m bundled, 1:50m lazy)
  style.ts         DitherStyle and the presets (quiet, hero)
  dither/          GPU renderer (one shared WebGL2 context) and CPU renderer: the same pixels; cells.ts draws in the land's grid for layers
  layers/          core primitives: ArcsLayer, PinsLayer
  features/<name>/ add-ons: flights, countries, weighted, daylight, graticule, beacons, scrim, devtools (a debugging panel). Each has an index.ts that is its public API
  interaction.ts   pointer handling: drag, wheel, hover, click; reports the pointer to the engine (map.pointer)
  fade.ts          fadeToward: linear or exponential fades, for layers
  react/           <DitherMap> and a component per layer (<Arcs>, <Flights>…), <Layer>, useMap, <Tooltip>/useTooltip/useHover  (built with "use client")
  static.ts        SVG output for OG images, no DOM
test/              vitest: core/ (engine, geo, dither, static, interaction), layers/, features/ (a file per feature), react/ (tooltip placement, hover store), helpers.ts (frame(), a stub DOM)
docs/              the docs site (Fumadocs on Next, bun run docs). It imports the library from ../src, not a package
  content/docs/    the pages (MDX); samples marked twoslash are type-checked against src/ when the site builds
  components/stories/  a demo component and a *.story.tsx per layer: the live, configurable examples
scripts/shoot.ts   headless Chromium: screenshots every docs page and checks each map drew
```

Entry points: `dither-maps` (core), `dither-maps/features`, `dither-maps/react`, `dither-maps/static`.

## Rules

- **Imports only go one way.** Core never imports from `features/`. A feature imports only from core (`../../engine`, `../../geo`, …), never from another feature. `react/` and `static.ts` may import both.
- **A new add-on is a feature**, in `src/features/<name>/` with `index.ts`, `<name>-layer.ts` and anything else it needs. Export it from `src/features/index.ts`, give it a component in `src/react/layers.tsx`, and give it a page in `docs/content/docs/layers/` with a story.
- **React is composition.** `<DitherMap>` holds layer components as children, and draw order is JSX order (hidden markers, sorted by document position). Don't add pre-built map components with fixed layers: show them as recipes in the docs instead.
- **Leave the fixes the code comments explain alone**:
  - noise anchored to the world and Bayer dots anchored to the screen (prevents flicker)
  - a whole number of noise repeats around the world (no seam at the antimeridian)
  - never reassigning an unchanged canvas size, and drawing synchronously after a resize
  - even-odd fill, skipping Antarctica, unwrapping longitudes
  - copying the shared WebGL buffer out right after shading
  - `image-rendering: pixelated` on the canvas (at a fractional devicePixelRatio the browser resamples it, and smoothing greys the dither)
- **No DOM at module top level.** Server code imports this package (`static`, and SSR of the React entry).
- **No framework coupling in core**: no theme libraries, Tailwind or Next. Colors come in as options or props.
- **Comments say why.** Name things plainly.

## Checks before calling something done

```bash
bun run test && bun run typecheck && bun run build
bunx react-doctor@latest . --yes      # if React code changed; keep it at 100
```

If docs changed, or an API the docs show: `(cd docs && bun run build)`. It type-checks every twoslash sample.

For anything visual, run `bun run docs` (in the background), then `bun run shoot http://localhost:3000 <dir>`, and look at the PNGs. Passing tests don't show that pixels are right.

To check how an app consumes the package, `bun run pack` and install `dither-maps.tgz` into a throwaway app. Don't install the folder itself.
