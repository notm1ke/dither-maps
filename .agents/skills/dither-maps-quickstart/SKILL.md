---
name: dither-maps-quickstart
description: Add a dithered world map to an app with dither-maps. Use for "add a map", "show these routes or places on a map", "a dithered world background", "an OG image with a map", or the first time dither-maps is used in a project. Covers install, the smallest working React and vanilla examples, and checking that it renders.
---

# Put a dither-maps map in an app

The goal is a map that renders, sized correctly, in as few lines as possible. Start from whichever of these is closest:

| the app wants | use |
|---|---|
| places and routes between them, maybe clickable (a trip, a search) | `<RouteMap>` from `dither-maps/react` |
| a decorative background with planes flying routes | `<FlightsMap>` from `dither-maps/react` |
| anything else, or a mix (countries, beacons, your own layer) | `<DitherMapView layers={…}>` from `dither-maps/react` |
| no React | `new DitherMap(canvas, …)` from `dither-maps` |
| a static picture (OG image, email) | `renderStaticSvg` or `staticLandPath` from `dither-maps/static` |

## 1. Install

dither-maps isn't published. Depend on a packed tarball of the library folder (usually a sibling, `../dither-maps`):

```bash
(cd ../dither-maps && bun install && bun run pack)   # writes ../dither-maps/dither-maps.tgz
```

```jsonc
"dependencies": { "dither-maps": "file:../dither-maps/dither-maps.tgz" }
```

Then install with the app's package manager. Don't use `file:../dither-maps` (the folder). Next's Turbopack rejects the symlink, and the folder's dev copy of React gives "Invalid hook call".

## 2. The smallest examples

**React, places and a route:**

```tsx
"use client";
import { RouteMap } from "dither-maps/react";

const JFK: [number, number] = [-73.78, 40.64]; // [lon, lat]: longitude first, everywhere
const LHR: [number, number] = [-0.45, 51.47];

export function TripMap() {
	return (
		<RouteMap
			pins={[
				{ id: "JFK", label: "JFK", lon: JFK[0], lat: JFK[1], role: "origin" },
				{ id: "LHR", label: "LHR", lon: LHR[0], lat: LHR[1], role: "destination" },
			]}
			arcs={[{ id: "JFK-LHR", from: JFK, to: LHR }]}
			colors={{ land: "#86a8ec", ink: "#ffffff", halo: "#000000" }}
			style={{ height: 400 }}
		/>
	);
}
```

**React, a background with planes.** Put a `data-map-scrim` on the text you want darkened behind:

```tsx
"use client";
import { FlightsMap } from "dither-maps/react";

export function Hero() {
	return (
		<section style={{ position: "relative", height: "100vh" }}>
			<FlightsMap
				airports={{ SFO: [-122.38, 37.62], JFK: [-73.78, 40.64], NRT: [140.39, 35.77] }}
				routes={[{ from: "SFO", to: "JFK", count: 5 }, { from: "NRT", to: "SFO" }]}
				style={{ position: "absolute", inset: 0 }}
			/>
			<h1 data-map-scrim style={{ position: "relative" }}>Hello</h1>
		</section>
	);
}
```

**React, your own layers:**

```tsx
"use client";
import { useMemo, useRef } from "react";
import { PinsLayer, type DitherMap } from "dither-maps";
import { CountriesLayer } from "dither-maps/features";
import { DitherMapView } from "dither-maps/react";

export function Explorer() {
	const map = useRef<DitherMap>(null);
	const countries = useMemo(() => new CountriesLayer(), []);
	const pins = useMemo(() => new PinsLayer([{ id: "home", lon: -71.06, lat: 42.36, label: "Boston" }]), []);
	const layers = useMemo(() => [countries, pins], [countries, pins]); // stable, or every render swaps the layers

	return (
		<DitherMapView
			ref={map}
			mapStyle="quiet"
			layers={layers}
			interactive
			onHover={(hit) => countries.set(hit?.layer === "countries" ? [hit.id] : null)}
			style={{ height: 420 }}
		/>
	);
}
```

**Vanilla.** The canvas's parent needs a size, and the canvas fills it:

```ts
import { ArcsLayer, DitherMap, PinsLayer, attachInteraction } from "dither-maps";

const canvas = document.querySelector("canvas")!; // style: width:100%; height:100%; display:block
const map = new DitherMap(canvas, {
	style: "quiet",
	layers: [new ArcsLayer([{ id: "a", from: [-73.78, 40.64], to: [-0.45, 51.47] }]), new PinsLayer([])],
});
const detach = attachInteraction(map, { onClick: (hit, at) => console.log(hit, at) });
// cleanup: detach(); map.destroy();
```

**OG image (Next `opengraph-image.tsx`)**: use `staticLayout`, `staticLandPath`, `staticArcPath` and `staticPlane` as `<path d>` inside `ImageResponse`. There's a full example in the README. It runs on the server with no DOM.

## 3. Things that commonly go wrong

- **The map is blank or 0×0.** The container has no height. Give the component a height or `position:absolute; inset:0` inside a sized parent.
- **"document is not defined" during SSR.** The component isn't inside a `"use client"` file, or a layer was made at module scope. Make layers inside the component (`useMemo` or `useState(() => new …)`).
- **The map flickers or resets on every render.** The `layers` array or `mapStyle` object is new each render. `useMemo` the layers. `mapStyle` is compared by value, so inline objects are fine there.
- **The map is in the wrong place.** Coordinates are `[lon, lat]`, not `[lat, lon]`.
- **Labels are unreadable.** Set `colors.halo` (RouteMap) or `halo` (PinsLayer) to the page background.

## 4. Check it

1. Build the app (`next build` or similar). It must pass, since server prerendering imports the package.
2. Open the page. You should see dithered land, not a blank box. If you can't open a browser, take a screenshot with Playwright and look at it.
3. In the console, `map.rendererKind` should be `"gpu"`. `"cpu"` means WebGL2 isn't available: it still works, just more slowly.

To change the look next, read the `dither-maps-customize` skill. To draw something new on the map, read `dither-maps-addons`.
