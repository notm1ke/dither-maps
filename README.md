![dither-maps: dithered world maps for React and the canvas](.github/hero.png)

# dither-maps

![version badge](https://img.shields.io/badge/version-0.1.0-8a7be0)

dither-maps is a TypeScript library for drawing dithered world maps on a canvas.

- The land is an ordered (Bayer) dither with soft coasts and patchy noise that can drift. A WebGL2 shader draws it, and a CPU fallback draws the same pixels.
- **Layers** draw over the land: great-circle arcs, and pins with labels.
- **Features** are add-ons on top of that: planes flying routes, country highlights, "you are here" beacons, and a scrim behind text.
- The camera flies, fits bounds, pans and zooms.
- A DOM-free renderer produces SVG for Open Graph images.

The library was extracted from the maps on m1ke.co and skyfares, and reproduces both looks.

Documentation, with a live, configurable example of every layer: the `docs/` site (`bun run docs`).

## Installation

```bash
bun install dither-maps
```

React is an optional peer: only `dither-maps/react` needs it.

## Usage

```tsx
import { Arcs, Beacons, Countries, DitherMap, FitBounds, Flights, Layer, Pins, Scrim, heroHome, useMap } from 'dither-maps/react';
import { renderStaticSvg } from 'dither-maps/static';

// A map is a <DitherMap> with layers inside it. Layers draw in the order you write them, later on top.

<DitherMap
  interactive
  mapStyle="quiet"
  style={{ height: 480 }}
>
    <Arcs
        arcs={[
          {
            id: 'JFK-LHR',
            from: [-73.78, 40.64],
            to: [-0.45, 51.47]
          }
        ]}
        color="#eef3ff"
        onHover={setHovered} // the hovered arc's id, or null
        highlight={hovered ? [hovered] : null}
    />
    <Pins
        pins={[
          { id: 'JFK', label: 'JFK', lon: -73.78, lat: 40.64 },
          { id: 'LHR', label: 'LHR', lon: -0.45, lat: 51.47, shape: 'outline' },
        ]}
        ink="#eef3ff"
        halo="#0b0b0f" // the page background, so labels read over the land
    />
    <FitBounds arcs={arcs} padding={{ left: 380 }} />   // fly to fit them, avoiding a sidebar
</DitherMap>

// A hero background with pixel planes flying your routes, darkened behind the headline
<section style={{ position: 'relative', height: '100vh' }}>
    <DitherMap mapStyle="hero" background="#000" home={heroHome} style={{ position: 'absolute', inset: 0 }}>
        <Flights airports={{ SFO: [-122.38, 37.62], JFK: [-73.78, 40.64] }} routes={[{ from: 'SFO', to: 'JFK', count: 8 }]} />
        <Scrim target="[data-map-scrim]" />
    </DitherMap>
    <h1 data-map-scrim>Hello</h1>
</section>

// Countries that light up, a "you are here" beacon, your own layer, and a control that moves the camera
<DitherMap interactive style={{ height: 400 }}>
    <Countries highlight={country ? [country] : null} onHover={setCountry} />
    <Layer layer={myLayer} />                    // any MapLayer you wrote
    <Beacons beacons={[{ id: 'home', lon: 8.55, lat: 47.46, label: 'you are here' }]} />
    <HomeButton />
</DitherMap>

function HomeButton() {
    const map = useMap();                        // the engine, inside any <DitherMap>
    return <button onClick={() => map?.goHome()}>home</button>;
}

// An Open Graph image, or any static picture, as an SVG string (no DOM, works in Node)
let svg = renderStaticSvg({ width: 1200, height: 630, background: '#000', arcs: [{ from: [-122.38, 37.62], to: [-71, 42.36] }] });
```

Without React, the same pieces are classes on a canvas:

```ts
import { ArcsLayer, DitherMap, PinsLayer, attachInteraction } from 'dither-maps';

let map = new DitherMap(canvas, { style: 'quiet', layers: [new ArcsLayer(arcs), new PinsLayer(pins)] });   // sizes itself to the canvas's parent
let detach = attachInteraction(map, { onClick: (hit, at) => console.log(hit, at) });
map.fitBounds([[-74, 40.7], [-0.45, 51.47]], { padding: { left: 300 } });
```

## Layers and features

Every layer is a React component and a class. The component's props are the class's data and options. Props are compared by content, so inline arrays are fine. A layer's `ref` is its class instance, for methods like `pulse(id)`. `onHover(id)` and `onClick(id)` report the items in that layer.

| component | class | import class from | what it draws |
|---|---|---|---|
| `<Arcs>` | `ArcsLayer` | `dither-maps` | Great-circle arcs. They draw in after a camera flight, can be highlighted and recolored, and are hit by line distance. |
| `<Pins>` | `PinsLayer` | `dither-maps` | Square or outline pins. Colliding labels are dropped by priority. `pulse(id)` flashes a ring once. |
| `<Flights>` | `FlightsLayer` | `dither-maps/features` | Routes between airports. Pixel planes fly them, weighted by `√count`, with trails. Airports pulse on departure and arrival. |
| `<Countries>` | `CountriesLayer` | `dither-maps/features` | Countries lit with a denser dither on the land's own pixel grid. Highlights fade in and out. Hits return the country's name. |
| `<Weighted>` | `WeightedLayer` | `dither-maps/features` | Weighted places as warmth: the land's dots light up around them, denser where they cluster. Hits return the nearest point. |
| `<Daylight>` | `DaylightLayer` | `dither-maps/features` | Day and night, now or at `time`: the land's dots thin out on the night side past a soft dusk. Put it first. |
| `<Graticule>` | `GraticuleLayer` | `dither-maps/features` | Lines of longitude and latitude, dotted in the land's grid, with a step that follows the zoom. |
| `<Beacons>` | `BeaconsLayer` | `dither-maps/features` | "You are here" markers: a pulsing ring and a label. They fade in and out. |
| `<Scrim>` | `ScrimLayer` | `dither-maps/features` | A soft darkening behind page content (`target`, a selector) so text reads over the map. Put it last. |
| `<Layer layer={…}>` | any `MapLayer` | | Your own layer. |
| `<FitBounds>` | | | Draws nothing. Flies to fit `points` or `arcs` whenever they change, and again after a resize. |

`countryAt(lon, lat)` and `countryFocus(name)` come with the countries feature, and `subsolarPoint(time)` and `sunAltitude(sun, lon, lat)` with daylight.

To write your own layer, implement `MapLayer`: `draw(ctx, state)`, plus optionally `update`, `hitTest`, `attach` and `detach`. In React, wrap it in a component that renders `<Layer layer={…} />`. The steps are in [.agents/skills/dither-maps-addons](./.agents/skills/dither-maps-addons/SKILL.md).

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

`<DitherMap>` props (also the options of the `DitherMap` class):

| option | what it does |
|---|---|
| `home` | The resting view, and what the noise is anchored to. Pass a function `(w, h) => camera` to give phones their own view. |
| `background` | Fill under the land. `null` (default) leaves it transparent. |
| `minZoom`, `maxZoom` | Zoom limits. 1 fits the world to cover the box. |
| `renderer` | `'auto'`, `'gpu'` or `'cpu'`. |
| `detail` | Load the 1:50m coastline when zoomed in. |
| `reducedMotion` | Follows the OS by default. |

`<DitherMap>` also takes `interactive`, `camera` (fly there whenever it changes), and `onHover` / `onClick` for hits in any layer. Its `ref`, and `useMap()` inside it, give the engine (type `DitherMapInstance`), with the camera methods `flyTo`, `jumpTo`, `fitBounds`, `goHome`, `panBy`, `zoomAt` and `onCamera`. Recipes for themes, light backgrounds, chunky retro pixels and more are in [.agents/skills/dither-maps-customize](./.agents/skills/dither-maps-customize/SKILL.md).

## Heads up

- **The map fills its box.** Give `<DitherMap>` a height, or `position: absolute; inset: 0` inside a sized parent. Without React, the canvas sizes itself to its parent.
- **`dither-maps/react` is client-only** and ships with `"use client"`. You can compose `<DitherMap>` and its layers in a server component, as long as every prop is plain data. Function props (`home={heroHome}`, `onHover`, an arc's `alpha`) need a client component.
- **A layer's `id` names it in hits** (`{ layer, id }`). Two of the same kind on one map need different `id`s.
- **The Bayer dots stay fixed to the screen while the noise patches move with the world.** That's on purpose. A dot pattern that moves with a drag flips most of its pixels every frame, which is a flicker.
- **The world-atlas outlines are bundled.** The 1:110m ones are inline. The 1:50m ones are lazy chunks of about 0.5 MB each, loaded only after zooming in. The only runtime dependencies are `d3-geo` and `topojson-client`.
- **Agents working in an app that uses dither-maps** can read the skills in `node_modules/dither-maps/.agents/skills`.

## Contributing

```bash
bun run test        # vitest
bun run typecheck
bun run build
bun run docs        # the docs site at docs/ (Fumadocs), with a live story for every layer
bun run shoot http://localhost:3000 ./out   # screenshots every docs page and checks each map drew, with the docs running
bunx react-doctor@latest . --yes
bun run pack        # dither-maps.tgz, to try a build in an app before publishing ("dither-maps": "file:…/dither-maps.tgz")
```

New add-ons go in `src/features/<name>/`. See [AGENTS.md](./AGENTS.md).

## License

[MPL-2.0](./LICENSE.txt)
