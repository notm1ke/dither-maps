---
name: dither-maps-quickstart
description: Add a dithered world map to an app with dither-maps. Use for "add a map", "show these routes or places on a map", "a dithered world background", "an OG image with a map", or the first time dither-maps is used in a project. Covers install, the smallest working React and vanilla examples, and checking that it renders.
---

# Put a dither-maps map in an app

The goal is a map that renders, sized correctly, in as few lines as possible.

In React, a map is a `<DitherMap>` with layer components inside it. Layers draw in the order they're written, later on top:

| the app wants | children of `<DitherMap>` (all from `dither-maps/react`) |
|---|---|
| places and routes between them (a trip, a search) | `<Arcs>`, `<Pins>`, `<FitBounds>` |
| a decorative background with planes flying routes | `<Flights>`, `<Scrim>` |
| countries that light up on hover or click | `<Countries>` |
| a "you are here" marker | `<Beacons>` |
| something none of these draw | `<Layer layer={…}>` (see the `dither-maps-addons` skill) |

Without React, use `new DitherMap(canvas, { layers: [...] })` from `dither-maps` with the layer classes. For a static picture (OG image, email), use `renderStaticSvg` or `staticLandPath` from `dither-maps/static`.

## 1. Install

```bash
bun install dither-maps
```

## 2. The smallest examples

**Places and a route:**

```tsx
"use client";
import { Arcs, DitherMap, FitBounds, Pins } from "dither-maps/react";

const JFK: [number, number] = [-73.78, 40.64]; // [lon, lat]: longitude first, everywhere
const LHR: [number, number] = [-0.45, 51.47];
const arcs = [{ id: "JFK-LHR", from: JFK, to: LHR }];

export function TripMap() {
	return (
		<DitherMap mapStyle={{ landColor: "#86a8ec" }} style={{ height: 400 }}>
			<Arcs arcs={arcs} color="#ffffff" />
			<Pins
				pins={[
					{ id: "JFK", label: "JFK", lon: JFK[0], lat: JFK[1] },
					{ id: "LHR", label: "LHR", lon: LHR[0], lat: LHR[1], shape: "outline" },
				]}
				ink="#ffffff"
				halo="#000000"
			/>
			<FitBounds arcs={arcs} />
		</DitherMap>
	);
}
```

Hover and click are per layer. Add `interactive` to the map to allow drag and zoom:

```tsx
const [hovered, setHovered] = useState<string | null>(null);
<DitherMap interactive …>
	<Arcs arcs={arcs} highlight={hovered ? [hovered] : null} onHover={setHovered} onClick={(id) => open(id)} />
```

**A background with planes.** Put `data-map-scrim` on the text that should be darkened behind:

```tsx
"use client";
import { DitherMap, Flights, Scrim, heroHome } from "dither-maps/react";

export function Hero() {
	return (
		<section style={{ position: "relative", height: "100vh" }}>
			<DitherMap mapStyle="hero" background="#000000" home={heroHome} style={{ position: "absolute", inset: 0 }}>
				<Flights
					airports={{ SFO: [-122.38, 37.62], JFK: [-73.78, 40.64], NRT: [140.39, 35.77] }}
					routes={[{ from: "SFO", to: "JFK", count: 5 }, { from: "NRT", to: "SFO" }]}
				/>
				<Scrim target="[data-map-scrim]" />
			</DitherMap>
			<h1 data-map-scrim style={{ position: "relative" }}>Hello</h1>
		</section>
	);
}
```

**Countries, a beacon, and a button that moves the camera.** `useMap()` works anywhere inside `<DitherMap>`. The map's `ref` gives the same engine:

```tsx
"use client";
import { useState } from "react";
import { countryFocus } from "dither-maps/features";
import { Beacons, Countries, DitherMap, useMap } from "dither-maps/react";

function HomeButton() {
	const map = useMap();
	return <button style={{ position: "absolute", top: 8, right: 8 }} onClick={() => map?.goHome()}>home</button>;
}

function ClickToZoom() {
	const map = useMap();
	const [country, setCountry] = useState<string | null>(null);
	return (
		<Countries
			highlight={country ? [country] : null}
			onHover={setCountry}
			onClick={(name) => map?.fitBounds(countryFocus(name) ?? [], { margin: 40 })}
		/>
	);
}

export function Explorer() {
	return (
		<DitherMap interactive style={{ height: 420 }}>
			<ClickToZoom />
			<Beacons beacons={[{ id: "home", lon: -71.06, lat: 42.36, label: "you are here" }]} />
			<HomeButton />
		</DitherMap>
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

**OG image (Next `opengraph-image.tsx`)**: put `staticLayout`, `staticLandPath`, `staticArcPath` and `staticPlane` in `<path d>` elements inside `ImageResponse`. It runs on the server with no DOM.

## 3. Things that commonly go wrong

- **The map is blank or 0×0.** `<DitherMap>` has no height. Give it one, or `position:absolute; inset:0` inside a sized parent.
- **"Functions cannot be passed directly to Client Components".** A server component passed a function prop: `home={heroHome}`, `onHover`, `onClick`, or an arc's `alpha`. Move that part into a `"use client"` file. Plain data props are fine from the server.
- **"a layer must be inside \<DitherMap\>".** A layer component was rendered outside a map.
- **The map is in the wrong place.** Coordinates are `[lon, lat]`, not `[lat, lon]`.
- **Labels are unreadable.** Set `halo` on `<Pins>` to the page background.
- **A hover reports the wrong layer.** Two layers of the same kind share a default `id`. Give one an `id` prop (the console warns about this).
- **Constructing layers.** With React you don't construct layers. If you do (for `<Layer>`), use `useState(() => new MyLayer())`, never `new MyLayer()` on every render.

## 4. Check it

1. Build the app (`next build` or similar). It must pass, since server prerendering imports the package.
2. Open the page. You should see dithered land, not a blank box. If you can't open a browser, take a screenshot with Playwright and look at it.
3. In the console, the engine's `rendererKind` should be `"gpu"`. `"cpu"` means WebGL2 isn't available: it still works, just more slowly. The engine's `layers` lists the layers in draw order.

To change the look next, read the `dither-maps-customize` skill. To draw something new on the map, read `dither-maps-addons`.
