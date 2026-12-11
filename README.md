# dither-maps

![version badge](https://img.shields.io/badge/version-0.1.0-8a7be0)

dither-maps is a TypeScript library for drawing dithered world maps on a canvas.

- The land is an ordered (Bayer) dither with soft coasts and patchy noise that can drift. A WebGL2 shader draws it, and a CPU fallback draws the same pixels.
- **Layers** draw over the land: great-circle arcs, and pins with labels.
- **Features** are add-ons on top of that: planes flying routes, country highlights, "you are here" beacons, and a scrim behind text.
- The camera flies, fits bounds, pans and zooms.
- A DOM-free renderer produces SVG for Open Graph images.

The library was extracted from the maps on m1ke.co and skyfares, and reproduces both looks.

## Installation

Nothing is published yet. Pack a tarball and depend on it:

```bash
cd dither-maps && bun install && bun run pack    # writes dither-maps.tgz
```

```jsonc
// your app's package.json
"dependencies": { "dither-maps": "file:../dither-maps/dither-maps.tgz" }
```

After changing the library, run `bun run pack` again, then `bun install --force` in the app.

## Usage

```tsx
import { DitherMap, ArcsLayer, PinsLayer, attachInteraction } from 'dither-maps';
import { BeaconsLayer, CountriesLayer, countryFocus } from 'dither-maps/features';
import { DitherMapView, FlightsMap, RouteMap } from 'dither-maps/react';
import { renderStaticSvg } from 'dither-maps/static';

// A route map (skyfares). It flies to fit the arcs, which draw in once it lands.
<RouteMap
    pins={[
        { id: 'JFK', label: 'JFK', lon: -73.78, lat: 40.64, role: 'origin' },
        { id: 'LHR', label: 'LHR', lon: -0.45, lat: 51.47, role: 'destination' },
    ]}
    arcs={[{ id: 'JFK-LHR', from: [-73.78, 40.64], to: [-0.45, 51.47] }]}
    colors={{ land: '#86a8ec', ink: '#eef3ff', halo: '#0b0b0f' }}
    highlight={hovered ? [hovered] : null}
    onHoverArc={setHovered}
    interactive               // drag to pan, wheel to zoom
    padding={{ left: 380 }}   // a sidebar covers this much; framing avoids it
    style={{ height: 480 }}
/>

// A hero background with pixel planes flying your routes (m1ke.co)
<FlightsMap
    airports={{ SFO: [-122.38, 37.62], JFK: [-73.78, 40.64], NRT: [140.39, 35.77] }}
    routes={[{ from: 'SFO', to: 'JFK', count: 8 }, { from: 'NRT', to: 'SFO' }]}
    scrim="[data-map-scrim]"  // darkens the map behind these elements
    style={{ position: 'absolute', inset: 0 }}
/>

// Your own composition: any layers and features, in draw order
const countries = useMemo(() => new CountriesLayer(), []);
const beacons = useMemo(() => new BeaconsLayer([{ id: 'home', lon: 8.55, lat: 47.46, label: 'you are here' }]), []);
const layers = useMemo(() => [countries, beacons], [countries, beacons]);   // keep the array stable

<DitherMapView
    ref={mapRef}                                       // the DitherMap, for flying the camera
    mapStyle={{ landColor: '#c9b8ff', pixelSize: 2 }}  // or 'quiet' | 'hero'
    home={{ zoom: 1.6, centerLon: 12, centerLat: 48 }}
    layers={layers}
    interactive
    onHover={hit => countries.set(hit?.layer === 'countries' ? [hit.id] : null)}
    onClick={hit => hit?.layer === 'countries' ? mapRef.current.fitBounds(countryFocus(hit.id)!) : mapRef.current.goHome()}
    style={{ height: 400 }}
/>

// No React: the same pieces on a canvas (it sizes itself to its parent)
let map = new DitherMap(canvas, { style: 'quiet', layers: [new ArcsLayer(arcs), new PinsLayer(pins)] });
let detach = attachInteraction(map, { onClick: (hit, at) => console.log(hit, at) });
map.fitBounds([[-74, 40.7], [-0.45, 51.47]], { padding: { left: 300 } });

// An Open Graph image, or any static picture, as an SVG string (no DOM, works in Node)
let svg = renderStaticSvg({ width: 1200, height: 630, background: '#000', arcs: [{ from: [-122.38, 37.62], to: [-71, 42.36] }] });
```

## Layers and features

Layers draw in the order given, so later ones are on top. Each one has `set(...)` for its data and `setOptions(...)` for its look. Its `id` names it in hit results (`{ layer, id }`).

| | import from | what it draws |
|---|---|---|
| `ArcsLayer` | `dither-maps` | Great-circle arcs. They draw in after a camera flight, can be highlighted and recolored, and are hit by line distance. `points(ids)` returns their points for `fitBounds`. |
| `PinsLayer` | `dither-maps` | Square or outline pins. Colliding labels are dropped by priority. `pulse(id)` flashes a ring once. |
| `FlightsLayer` | `dither-maps/features` | Routes between airports. Pixel planes fly them, weighted by `√count`, with trails. Airports pulse on departure and arrival. Planes freeze mid-flight under reduced motion. |
| `CountriesLayer` | `dither-maps/features` | Countries lit with a denser dither on the land's own pixel grid. Highlights fade in and out. Hits return the country's name. |
| `BeaconsLayer` | `dither-maps/features` | "You are here" markers: a pulsing ring and a label. They fade in and out. |
| `ScrimLayer` | `dither-maps/features` | A soft darkening behind page content so text reads over the map. Put it last. |

`countryAt(lon, lat)` and `countryFocus(name)` come with the countries feature.

To write your own, implement `MapLayer`: `draw(ctx, state)`, plus optionally `update`, `hitTest`, `attach` and `detach`. The steps are in [.agents/skills/dither-maps-addons](./.agents/skills/dither-maps-addons/SKILL.md).

## Customizing

`DitherStyle` is one flat object. Start from a preset (`'quiet'` for skyfares, `'hero'` for m1ke.co) and override what you like:

| field | what it does |
|---|---|
| `landColor`, `landAlpha` | the color and opacity of a lit pixel |
| `landDensity` | how many land pixels are lit, 0 to 1 |
| `oceanDensity` | a faint speckle on the sea (0 for none) |
| `blur` | how soft the coastline is, in dither pixels |
| `noiseAmount`, `noiseScale` | how patchy the land is, and how big the patches are |
| `noiseSpeed` | how fast the patches drift (0 holds them still; the map then costs nothing at rest) |
| `pixelSize` | CSS pixels per dither pixel |
| `bayer` | 2, 4 or 8: the dither matrix |

Map options:

| option | what it does |
|---|---|
| `home` | The resting view, and what the noise is anchored to. Pass a function `(w, h) => camera` to give phones their own view. |
| `background` | Fill under the land. `null` (default) leaves it transparent. |
| `minZoom`, `maxZoom` | Zoom limits. 1 fits the world to cover the box. |
| `renderer` | `'auto'`, `'gpu'` or `'cpu'`. |
| `detail` | Load the 1:50m coastline when zoomed in. |
| `reducedMotion` | Follows the OS by default. |

Camera methods: `flyTo`, `jumpTo`, `fitBounds`, `goHome`, `panBy`, `zoomAt` and `onCamera`. Recipes for themes, light backgrounds, chunky retro pixels and more are in [.agents/skills/dither-maps-customize](./.agents/skills/dither-maps-customize/SKILL.md).

## Heads up

- **The map sizes itself to the canvas's parent.** Give that element a height, and make the canvas `width: 100%; height: 100%`. The React components do this for you.
- **Keep layer arrays stable** (`useMemo`). A new array swaps the layers.
- **`dither-maps/react` is client-only.** It ships with `"use client"`.
- **Depend on the tarball, not the folder.** Next's Turbopack refuses a symlink that leads outside the app, and the folder brings a second copy of React.
- **The Bayer dots stay fixed to the screen while the noise patches move with the world.** That's on purpose. A dot pattern that moves with a drag flips most of its pixels every frame, which is a flicker.
- **The world-atlas outlines are bundled.** The 1:110m ones are inline. The 1:50m ones are lazy chunks of about 0.5 MB each, loaded only after zooming in. The only runtime dependencies are `d3-geo` and `topojson-client`.
- **Agents working in an app that depends on dither-maps** can read the skills in `node_modules/dither-maps/.agents/skills`.

## Contributing

```bash
bun run test        # vitest
bun run typecheck
bun run build
bun run demo        # a playground at demo/ with both presets, GPU vs CPU, every feature
bun run shoot http://localhost:5173 ./out   # headless screenshots and renderer checks, with the demo running
bunx react-doctor@latest . --yes
```

New add-ons go in `src/features/<name>/`. See [AGENTS.md](./AGENTS.md).

## License

No license has been chosen yet.
