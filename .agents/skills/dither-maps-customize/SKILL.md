---
name: dither-maps-customize
description: Change how a dither-maps map looks or behaves, such as colors, light/dark themes, pixel size and dither pattern, drifting noise, the starting view and zoom limits, a phone-specific view, layer and feature options (arcs, pins, planes, highlights), sprites, or performance. Use when asked to restyle, theme, tune or match a design with a dither-maps map, before reaching for a custom layer.
---

# Customize a dither-maps map

Most changes are options, not code. Work from the outside in, then check visually (see the end).

1. **The land:** `DitherStyle`.
2. **The view:** the map options.
3. **What's drawn on top:** each layer's options.

## 1. The land: `DitherStyle`

Pass a preset name, or a partial object. On the first render a partial object is merged over the quiet preset; later changes are merged over the current style. It's applied live: `map.setStyle({...})` or a new `mapStyle` prop. Inline objects are fine because the prop is compared by value.

| field | range | what it does | turn it… |
|---|---|---|---|
| `landColor` | hex | color of a lit pixel | match the brand; on a light page, use a darker color |
| `landAlpha` | 0–1 | opacity of a lit pixel | down to sit quietly behind content (0.25–0.35), up to stand out (0.5–0.7) |
| `landDensity` | 0–1 | share of land pixels lit | 0.5 is a classic checker; 0.65+ reads as solid land |
| `oceanDensity` | 0–1 | faint speckle on the sea | 0 for a clean sea. 0.05–0.08 adds texture with `bayer: 2`, but with `bayer: 4` or `8` it turns into a regular grid of dots, so leave it at 0 there |
| `blur` | 0–12 | coast softness, in dither pixels | 0 for crisp outlines; 1.5 is the default soft coast |
| `noiseAmount` | 0–1 | how patchy the land is | 0 for even; 0.55 is the default cloudy patches |
| `noiseScale` | 0.3–3 | patch size (bigger number, smaller patches) | |
| `noiseSpeed` | 0–1 | how fast the patches drift | **0 means the map costs nothing at rest.** 0.2–0.35 is a slow living drift; above that it's busy |
| `pixelSize` | 1–6 | CSS px per dither pixel | 1 is fine and retina-sharp; 2 is the quiet default; 3–4 is chunky retro |
| `bayer` | 2, 4, 8 | dither matrix size | 2 gives checkers; 4 and 8 give more tones and a "printed" look |

Presets:
- `QUIET_STYLE` (`"quiet"`): blue-gray, alpha 0.28, pixel 2, still.
- `HERO_STYLE` (`"hero"`): lavender, alpha 0.55, pixel 1, drifting, sea speckle.

Copy one and edit it to make your own: `{ ...HERO_STYLE, landColor: "#7dd3fc" }`.

**Recipes** (try them in the style story on the docs' Customization page):

```ts
// a light page (#f6f5f1): dark land, low alpha, white halo on labels
{ landColor: "#4a5d86", landAlpha: 0.38, landDensity: 0.5, pixelSize: 2 }
// with <Arcs color="#1d2333" /> and <Pins ink="#1d2333" halo="#f6f5f1" />

// chunky retro terminal on a near-black page
{ landColor: "#7dff9b", landAlpha: 0.7, landDensity: 0.6, oceanDensity: 0, pixelSize: 4, bayer: 4, blur: 1, noiseAmount: 0.35, noiseSpeed: 0.2 }

// calm, flat, still: a backdrop that never moves
{ noiseAmount: 0.15, noiseSpeed: 0, landAlpha: 0.25 }

// vivid and drifting, for a hero
"hero"   // with background: "#000000"
```

**Light and dark themes.** The library has no theme dependency. Pass colors per theme yourself:

```tsx
const { resolvedTheme } = useTheme(); // next-themes, or your own
const dark = resolvedTheme !== "light";
const ink = dark ? "#eef3ff" : "#1d2333";
<DitherMap mapStyle={{ landColor: dark ? "#86a8ec" : "#4a5d86", landAlpha: dark ? 0.3 : 0.38 }}>
	<Arcs arcs={arcs} color={ink} />
	<Pins pins={pins} ink={ink} halo={dark ? "#0b0b0f" : "#f6f5f1"} />
</DitherMap>
```

`halo` should be the page background. It outlines pins and labels so they read over the land.

## 2. The view: map options

These are props on `<DitherMap>` (from `dither-maps/react`), and options of the `DitherMap` engine class (from `dither-maps`).

- **`home`** is the resting view: `{ zoom, centerLon, centerLat }`.
  - Zoom 1 fits the whole world to cover the box. 2 is twice as close.
  - The noise is anchored to it.
  - For a different view on phones, pass a function: `(w, h) => w / h < 0.9 ? { zoom: 1.35, centerLon: -97, centerLat: 50 } : { zoom: 1, centerLon: 0, centerLat: 41 }`. That's `heroHome`, exported from `dither-maps/react`.
- **`minZoom` / `maxZoom`** default to 1 and 40. Raise `minZoom` to keep people inside a region. `minZoom: "home"` goes no further out than the home view.
- **`wrap`**: `true` (default) pans round the world forever. `{ margin: 20 }` stops 20° past the date line, and `camera.centerLon` is then left unwrapped (it can read 195).
- **`homeSnap`**: `true` (or a number, default 0.25) pulls the center home near the minimum zoom, so zooming all the way out lands on the home view.
- **`padding`**: `{ top, right, bottom, left }`, space other content covers. `fitBounds` and `wrap` keep clear of it. `<Scrim padding>` keeps it to the scrim's content.
- **`background`**: `null` (default) is transparent, so the page shows through. Set a color for an opaque map (the scrim's color should match it).
- **`renderer`**: `"auto"` (default), `"gpu"` or `"cpu"`. Use `"cpu"` only to test the fallback; it draws the same pixels.
- **`detail`**: set it to `false` to never load the 1:50m coastline (about 0.5 MB). Useful when the map is never zoomed in. `"idle"` fetches it early, at idle.
- **`freezeOnCpu`**: without WebGL 2, hold still as under reduced motion.
- **`interactive`**: `true`, or options: `smoothing` (wheel zoom eases at that rate), `pinchSpeed`, `pointerTypes` (leave out `"touch"` so phones scroll past), `enabled` (a function or a media query), `ignore(x, y)`, `cursor` (a function of the hit), `keepHoverWhileDragging`, `trackPointer` (`window` when content covers the map), `rehover` (re-test what's under a still pointer as things move).
- Other props go on the map's `<div>` (`aria-hidden`, `data-*`).
- **`reducedMotion`**: `"auto"` follows the OS. `true` freezes everything: no drift, planes still, flights jump.
- **`maxDpr`** defaults to 2. Use 1 for big, cheap backgrounds.

**Tooltips.** Put `<Tooltip layer="pins">{(hit) => …}</Tooltip>` inside the map: it follows the pointer, flips at the window's edges, and hides while dragging. Restyle it with `unstyled` and a `className`, or swap it for your own element with `useTooltip()` (attach its `ref`, show it when `visible`). `useHover()` gives just what's hovered. No tooltip on touch; pass `interactive={{ rehover: true }}` for one that changes when something moves under a still pointer.

**Moving the camera.** In React the simplest way is a `<FitBounds points={…} arcs={…} padding={…} />` child: it refits when what it's given changes. For anything else, get the engine with `useMap()` (inside the map) or the map's `ref`, then:

```ts
map.flyTo({ zoom: 4, centerLon: -0.1, centerLat: 51.5 });   // eases, pulling back on long trips
map.flyTo(camera, { easing: "smooth", rate: 4 });            // an exponential approach instead; `at: { x, y }` places the center
map.fitBounds(points, { padding: { left: 380 }, margin: 60, maxZoom: 8 });
map.fitBounds(points, { fill: 0.8, ifNeeded: { minFill: 0.4 } });  // fill 80% of the padded box, unless already well in view
map.fitBounds([place], { singleZoom: "keep", ifNeeded: true });     // bring a lone place into view, keeping the zoom
map.jumpTo(camera);  // no animation
map.goHome();
map.onCamera((c) => …);  // follow the camera, e.g. into the URL
```

`padding` is space covered by your UI (a sidebar). Framing centers on what's left.

`<DitherMap camera={…}>` flies there whenever the prop changes.

## 3. What's drawn on top: layer options

In React, these are props on the layer's component (`<Arcs width={2} drawIn={0} />`). They're applied live and compared by content. Each class has `setOptions({...})`, and its constructor takes the same object. A component's `ref` is its class instance.

- **`<Arcs>` / `ArcsLayer`**:
  - `color`, `width`, `activeWidth`
  - `drawIn` (seconds; 0 for instant), `waitForCamera`, `hitTolerance`
  - `alpha(arc, highlighted)`, a function for full control of dimming
  - per arc: `color` and `weight` (busier arcs are drawn stronger)
  - `highlight` and `highlightColors` props (`setHighlight(ids, colors)` on the class)
- **`<Pins>` / `PinsLayer`**:
  - `ink`, `halo` (`null` for none), `font`, `labels`, `pulseSeconds`, `hitTolerance`
  - per pin: `shape`, `size`, `alpha`, `priority` (the lower number wins a label collision), `color`
- **`<Flights>` / `FlightsLayer`** (class in `dither-maps/features`):
  - `planeCount`, `planeSpeed` (px/s), `planeScale`, `planeColor`, `trailLength`
  - `routeColor`, `routeAlpha`, `activeRouteAlpha`
  - `airportMarkers: { color, size } | false`
  - `sprite`: rows of `#` and `.`, nose up, about 9×9. A ship, a train, a bird…
  - `pace`, `onDepart`, `onArrive`
  - `highlight` (route ids `FROM-TO`; the rest `dim`, these `glow`), `highlightRate`, `routeLook`; `routesOf(airport)` and `setHighlight(ids, { glow })` on the class
  - `pointerEmphasis: { reach, slow, nudge, ring, routeGlow }` (planes near the pointer slow, ring and step aside), `planeLook`
  - `planeHitRadius` (0, off, by default) and `planeHits: "route" | "plane"`

- **`<Countries>` / `CountriesLayer`**: `highlight` (names, or a strength per name), `color` (defaults to the land's), `density` (0.85), `alpha`, `fade` (seconds, `{ in, out }`, or rates with `curve: "exp"`), `pickable`, `detail` (`"idle"` prefetches).
- **`<Beacons>` / `BeaconsLayer`**: `color`, `ringColor`, `size`, `reach`, `period`, `fade`, `font`, `labelShadow`.
- **`<Scrim>` / `ScrimLayer`**: `color` (defaults to the map's `background`), `strength`, `blur`, `pad`, `padding` (keep the map's padding to the area right of the content). `target` is a selector for what it darkens behind (`track(selector)` on the class).

A custom sprite:

```tsx
const BOAT = [
	"....#....",
	"...###...",
	"..#####..",
	"..#####..",
	"#########",
	".#######.",
];
<Flights airports={ports} routes={lanes} sprite={BOAT} />
```

Your own land outlines (any TopoJSON with a `land` object): `setLandTopology(topology)` for the coarse set, `setLandTopology(topology, true)` for the detail set. Call it before creating maps.

## Performance knobs

These are in order of impact:
1. `noiseSpeed: 0`. With nothing animating, the map draws only when something changes.
2. A bigger `pixelSize`: cost scales with the pixel count.
3. `maxDpr: 1`.
4. Fewer planes.
5. `detail: false`.
6. `freezeOnCpu: true`, for weak machines without WebGL 2.

Maps off-screen pause on their own, and all maps share one WebGL context, so a page of many small maps is fine.

To see what a map costs and why it keeps drawing, add `<Devtools />` inside it (from `dither-maps/react`) for a panel of live numbers: fps, frame time, the causes of each frame, each layer's time.

## Check it visually

Don't tune blind. In the library repo, try the style in the docs: `bun run docs` in the background, open `/docs/customization`, and set the values in its story's controls, or take screenshots with `bun run shoot http://localhost:3000 <dir> /docs/customization`. In an app, screenshot the page.

Check it:
- on the real page background
- at the real size
- at dpr 1 and 2
- under reduced motion

If no option does it, write a layer instead (the `dither-maps-addons` skill).
