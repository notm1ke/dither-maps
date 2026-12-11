# dither-maps

Dithered world maps on a canvas, extracted from m1ke.co (the flight-map hero) and skyfares (the route map).

- Land is an ordered (Bayer) dither with soft coasts and patchy, optionally drifting noise. It is drawn by a WebGL2 shader, and a CPU fallback draws the same pixels.
- Layers go over the land: great-circle arcs, pins with labels, pixel planes flying routes, country highlights, and a text scrim.
- The camera flies between views (with a zoom-out dip), fits bounds, and supports drag/wheel with hit testing.
- A static SVG renderer with no DOM handles OG images.

The map draws only while something moves and pauses when scrolled out of view. Every map on a page shares one WebGL context.

```
dither-maps          core: DitherMap, layers, geo helpers, dither renderers (no framework)
dither-maps/react    <DitherMapView>, <RouteMap>, <FlightsMap>   ("use client")
dither-maps/static   SVG paths / documents for OG images (works in plain Node)
```

## Install (local)

Nothing is published. Pack a tarball here and depend on it:

```sh
cd ../dither-maps && bun install && bun run pack      # builds and writes dither-maps.tgz
```

```jsonc
// package.json of the app
"dependencies": { "dither-maps": "file:../dither-maps/dither-maps.tgz" }
```

After a change here, run `bun run pack` again, then `bun install --force` (or bump the version) in the app.

Don't depend on the folder itself (`file:../dither-maps`). Next's Turbopack refuses the symlink because it leads outside the app, and the folder brings its own dev copy of React, which gives two Reacts.

The only runtime dependencies are `d3-geo` and `topojson-client`. The world-atlas outlines are bundled in: the 1:110m outlines inline, and the 1:50m ones as lazy chunks (about 0.5 MB each) loaded only once the map zooms in.

## Recipes

### A route map (skyfares)

```tsx
import { RouteMap } from "dither-maps/react";

<RouteMap
  pins={[
    { id: "JFK", label: "JFK", lon: -73.78, lat: 40.64, role: "origin", arcs: ["JFK-IST"] },
    { id: "IST", label: "IST", lon: 28.81, lat: 40.98, role: "stop", arcs: ["JFK-IST", "IST-SIN"] },
    { id: "SIN", label: "SIN", lon: 103.99, lat: 1.36, role: "destination", arcs: ["IST-SIN"] },
  ]}
  arcs={[
    { id: "JFK-IST", from: [-73.78, 40.64], to: [28.81, 40.98] },
    { id: "IST-SIN", from: [28.81, 40.98], to: [103.99, 1.36] },
  ]}
  colors={{ land: dark ? "#86a8ec" : "#6d92d6", ink: "#eef3ff" /* halo: page bg, read from <body> if omitted */ }}
  highlight={hovered ? [hovered] : null}
  onHoverArc={setHovered}
  onClickArc={select}
  focus={selectedLegIds}             // frame just these arcs
  padding={{ left: 380 }}            // a floating sidebar covers this much; framing avoids it
  interactive                        // drag + wheel
  className="h-[480px]"
/>
```

Behavior carried over from skyfares:
- One pin leaves the camera alone. A route makes it fly to fit, and the arcs draw in once it lands. Removing the route flies back home.
- Origin pins are solid squares and destinations are outlines. Stops are smaller and dim unless one of their arcs is highlighted.
- When labels collide, they are ranked: ends first, then busier stops.

### A hero background with planes (m1ke.co)

```tsx
import { FlightsMap } from "dither-maps/react";

<FlightsMap
  airports={{ SFO: [-122.38, 37.62], JFK: [-73.78, 40.64], NRT: [140.39, 35.77] }}  // [lon, lat] or {lon, lat}
  routes={[{ from: "SFO", to: "JFK", count: 8 }, { from: "NRT", to: "SFO", count: 2 }]}
  flights={{ planeCount: 6, planeColor: "#f3eeff", routeColor: "#b19eef" }}
  scrim="[data-map-scrim]"   // darken the map behind these elements (default)
  className="absolute inset-x-0 top-0 h-[100lvh]"
/>
<h1 data-map-scrim>…</h1>
```

Defaults reproduce m1ke.co:
- the `hero` preset on black
- North America as the home view on a portrait screen (`heroHome`)
- six planes with trails
- airports that pulse when a plane leaves or lands
- planes frozen mid-flight under `prefers-reduced-motion`

The component takes no pointer events.

### Anything else: compose layers

```tsx
import { ArcsLayer, CountriesLayer, PinsLayer, countryFocus } from "dither-maps";
import { DitherMapView } from "dither-maps/react";

const countries = useMemo(() => new CountriesLayer(), []);
const layers = useMemo(() => [countries], [countries]);   // keep stable

<DitherMapView
  ref={mapRef}                                  // the DitherMap
  mapStyle={{ landColor: "#c9b8ff", pixelSize: 2 }}   // or "quiet" | "hero"
  home={{ zoom: 1.6, centerLon: 12, centerLat: 48 }}
  layers={layers}
  interactive
  onHover={(hit) => countries.set(hit?.layer === "countries" ? [hit.id] : null)}
  onClick={(hit) => hit?.layer === "countries" ? mapRef.current.fitBounds(countryFocus(hit.id)!) : mapRef.current.goHome()}
  style={{ height: 400 }}
/>
```

Without React, use the same pieces:

```ts
import { DitherMap, ArcsLayer, PinsLayer, attachInteraction } from "dither-maps";

const map = new DitherMap(canvas, { style: "quiet", layers: [new ArcsLayer(arcs), new PinsLayer(pins)] });
// sizes itself to canvas.parentElement (give that a size; make the canvas 100% × 100%)
const detach = attachInteraction(map, { onClick: (hit, at) => … });
map.fitBounds([[-74, 40.7], [-0.45, 51.47]], { padding: { left: 300 } });
// later: detach(); map.destroy();
```

### OG image (Next.js)

```tsx
// app/opengraph-image.tsx
import { ImageResponse } from "next/og";
import { staticArcPath, staticLandPath, staticLayout, staticPlane } from "dither-maps/static";

export default function Image() {
  const layout = staticLayout(1200, 630);                // camera defaults to m1ke.co's: { zoom: 1, centerLon: 0, centerLat: 41 }
  const plane = staticPlane(layout, [-122.38, 37.62], [-71.0, 42.36], 0.5);
  return new ImageResponse(
    <div style={{ display: "flex", width: 1200, height: 630, background: "#000" }}>
      <svg width={1200} height={630} style={{ position: "absolute" }}>
        <path d={staticLandPath(layout)} fill="#b19eef" fillOpacity={0.55} />
        <path d={staticArcPath(layout, [-122.38, 37.62], [-71.0, 42.36])} stroke="#b19eef" strokeOpacity={0.25} fill="none" />
        {plane && <path d={plane.flown} stroke="#b19eef" strokeOpacity={0.7} fill="none" />}
        {plane && <path d={plane.plane} fill="#f3eeff" />}
      </svg>
    </div>,
  );
}
```

`renderStaticSvg({ width, height, arcs, planes, pins, … })` returns a whole SVG string if you just want a file.

## API

### `new DitherMap(canvas, options)`

| option | default | |
|---|---|---|
| `style` | `"quiet"` | a preset name or `Partial<DitherStyle>` (merged over quiet) |
| `home` | `{ zoom: 1, centerLon: 10, centerLat: 30 }` | the resting view and the noise's anchor. Can be `(w, h) => Camera` for a portrait view. |
| `background` | `null` (transparent) | fill under the land |
| `renderer` | `"auto"` | `"gpu"` / `"cpu"` |
| `minZoom` / `maxZoom` | 1 / 40 | zoom 1 fits the world to cover the box |
| `detail` | `true` | load 1:50m coasts when zoomed in |
| `reducedMotion` | `"auto"` | frozen: noise and planes stop, flights jump |
| `container` | canvas's parent | the element it sizes to, with a ResizeObserver; `false` to call `resize(w, h, dpr)` yourself |
| `maxDpr` | 2 | |
| `layers` | `[]` | |

- **Camera methods:** `flyTo(camera, { duration })`, `jumpTo`, `fitBounds(lonLats, { padding, margin, maxZoom })`, `goHome`, `panBy(dx, dy)`, `zoomAt(x, y, factor)`, `onCamera(fn)`, `camera`, `home`, `setHome`.
- **Everything else:** `setStyle`, `setBackground`, `addLayer`, `removeLayer`, `setLayers`, `hitTest(x, y) → { layer, id }`, `project(lon, lat)`, `unproject(x, y)`, `invalidate()`, `refresh()`, `setFrozen`, `rendererKind`, `destroy()`.

`DitherStyle` fields:

| field | meaning |
|---|---|
| `landColor` | color of the land pixels |
| `landAlpha` | opacity of the land pixels |
| `landDensity` | how many land pixels are lit |
| `oceanDensity` | sea speckle |
| `blur` | coast softness, in dither px |
| `noiseAmount` | how patchy |
| `noiseScale` | patch size |
| `noiseSpeed` | drift; 0 stops it |
| `pixelSize` | CSS px per dither pixel |
| `bayer` | 2, 4 or 8 |

Presets: `QUIET_STYLE` (skyfares) and `HERO_STYLE` (m1ke.co).

### Layers

Each layer has `set(…)`, `setOptions(…)`, and an `id` that names it in hit results. They draw in array order.

- **`ArcsLayer(arcs, opts)`**
  - Arc fields: `{ id, from, to, weight?, color? }`.
  - Methods: `setHighlight(ids, colors)`, `points(ids?)` (for `fitBounds`).
  - Arcs draw in after the camera lands. They are hit by line distance.
- **`PinsLayer(pins, opts)`**
  - Pin fields: `{ id, lon, lat, label?, shape: "square"|"outline", size, alpha, priority, beacon?, color? }`.
  - Options: `ink`, `halo`, `font`.
  - `pulse(id)` flashes a ring once. `beacon: true` pulses forever, as a "you are here" marker.
- **`FlightsLayer(airports, routes, opts)`**
  - Planes pick routes weighted by `√count`.
  - Options:
    - `planeCount`, `planeSpeed`, `planeScale`, `planeColor`, `trailLength`
    - `sprite` (rows of `#`/`.`)
    - `routeColor`, `routeAlpha`, `activeRouteAlpha`
    - `airports: { color, size } | false`
    - `pace(plane, i, dt)` sets each plane's speed. Slowing the one under the cursor is the classic use.
    - `onDepart` and `onArrive` callbacks.
  - Hits are reported as `airport:KEY` or `route:FROM-TO`.
- **`CountriesLayer(opts)`**
  - `set(names | { name: amount })` lights countries. Highlights fade in and out.
  - The fill uses the land's own dither grid at a higher `density`.
  - Hits return the world-atlas country name ("United States of America", "Dominican Rep.").
  - Helpers: `countryAt(lon, lat)`, `countryFocus(name, extraPoints)`.
- **`ScrimLayer(opts)`**
  - Methods: `track(selector | elements)` or `setRects(rects)`.
  - Put it last so it dims everything under the content.

To write your own layer, implement `MapLayer`:
- `draw(ctx, state)` draws in CSS px. `state` holds `layout`, `time`, `dt`, `style`, `cell`, `moving` and `frozen`.
- `update(state)` returns `true` to request another frame.
- `hitTest(x, y, state)` returns an id or `null`.
- `attach(map)` stores the map so the layer can call `map.invalidate()` when its data changes.

`layout.project(lon, lat)` gives CSS pixels. Longitude isn't wrapped. To draw something over the antimeridian, use `forEachWorldCopy(layout, x, margin, draw)` or shift by `layout.worldWidth`.

## Things that look like bugs but aren't

- **Bayer dots stay fixed to the screen while the noise patches stay fixed to the world.** A 2-cell dot pattern that moves with a drag flips most of its pixels every frame, which reads as flicker. The anchor is the `home` camera.
- **The noise repeats a whole number of times around the world.** That keeps a seam off the antimeridian.
- **Each map copies its shaded pixels out of the shared WebGL canvas straight away.** All maps share that one context.
- **A resize draws synchronously.** A resized canvas is blank until it is next drawn. An unchanged size is never reassigned, because that also clears the canvas.
- **Land uses an even-odd fill**, so lakes are holes. Antarctica is skipped. Rings over the antimeridian are unwrapped.

## Developing

```sh
bun test          # geo, dither math, static svg
bun run typecheck
bun run build
bun run demo      # vite playground at demo/: both presets, GPU vs CPU, countries, static svg
bun run shoot http://localhost:5173 /tmp/out   # headless screenshots + renderer/pixel checks (with the demo running)
```
