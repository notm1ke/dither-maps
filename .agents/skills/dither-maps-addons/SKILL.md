---
name: dither-maps-addons
description: Write something that draws on top of a dither-maps map, such as markers, shapes, animated sprites, labels or regions. Use when no existing layer or feature (arcs, pins, flights, countries, weighted, daylight, graticule, beacons, scrim; devtools is for debugging) does what's needed, or when adding a new feature to the dither-maps library itself. Covers the MapLayer contract, coordinates, animation, hit testing, matching the dither grid, the src/features folder convention, and testing.
---

# Write an add-on for dither-maps

Everything drawn over the land is a **layer**: an object implementing `MapLayer`. The map calls it once per frame. A **feature** is a layer that ships with the library, in `src/features/<name>/`. In React, each layer also has a small component (`<Arcs>`, `<Flights>`…) that renders `<Layer layer={…} />` inside `<DitherMap>`.

Before writing one, check that the existing pieces can't do it with options:
- `ArcsLayer` and `PinsLayer` (`<Arcs>`, `<Pins>`) are core.
- `FlightsLayer`, `CountriesLayer`, `WeightedLayer`, `DaylightLayer`, `GraticuleLayer`, `BeaconsLayer`, `ScrimLayer` and `DevtoolsLayer` (`<Flights>`, `<Countries>`, `<Weighted>`, `<Daylight>`, `<Graticule>`, `<Beacons>`, `<Scrim>`, `<Devtools>`) are features. `<Devtools />` is a panel of live numbers, including why the map is redrawing: add it while building a layer.
- To draw in the land's own dither, use core's `ditherAmounts` (cells lit by an amount, 0 to 1) and `ditherLines` (lines as dotted or solid cells), with `cellGrid(layout, cell)` for the grid's size. Draw the canvas they return at the identity transform.

## Where it goes

- **In an app:** a file in the app (`map/my-layer.ts`) that imports types from `dither-maps`, plus a component for it if the app uses React (see "Use it in React" below).
- **In the library** (worth reusing across projects): `src/features/<name>/` containing:
  - `index.ts`, the public API (export the class, its options type and its data types)
  - `<name>-layer.ts`
  - any helpers or data it needs

  Then:
  - Add `export * from "./<name>"` to `src/features/index.ts`.
  - Add its component to `src/react/layers.tsx`, following `<Beacons>`: `useState(() => new XLayer(data, opts))`, `useOptions(layer, opts)`, `useContent(data, (d) => layer.set(d))`, a `forwardRef` exposing the layer, and `return <Layer layer={layer} onHover={onHover} onClick={onClick} />`. Export it from `src/react/index.ts`. (`react/` may import features; features never import `react/`.)
  - Add tests in `test/features/<name>.test.ts`, and a page in `docs/content/docs/layers/` with a story (a demo component in `docs/components/stories/` and a `*.story.tsx`; copy `beacons`).

  Import only from core (`../../engine`, `../../geo`, `../../color`, `../../dither/...`). Never import from another feature, and never from core into a feature.

## The contract

```ts
interface MapLayer {
	readonly id: string;                                      // names it in hit results: { layer: id, id: itemId }
	attach?(map: DitherMap): void;                            // keep the map, to call map.invalidate()
	detach?(): void;
	update?(state: FrameState): boolean | void;               // advance animation; return true to get another frame
	draw(ctx: CanvasRenderingContext2D, state: FrameState): void;
	hitTest?(x: number, y: number, state: FrameState): string | null;
}

type FrameState = {
	map: DitherMap;
	layout: Layout;     // project(lon, lat) → CSS px, unproject, width, height, dpr, scale, worldWidth
	time: number;       // seconds of animation (stands still while frozen)
	dt: number;         // seconds since the last frame (0 while frozen, and on the first frame after a pause)
	style: DitherStyle; // the land's look, for matching colors
	cell: number;       // device pixels per dither pixel
	moving: boolean;    // the camera is flying
	frozen: boolean;    // reduced motion: show the end state, don't animate
};
```

**How the frame loop works**, and what it means for you:
- The map draws only when something asks it to. When your data changes, call `this.map?.invalidate(this.id)`, or nothing redraws. The id names your layer as the frame's cause in devtools.
- Each frame it calls every layer's `update`, then every layer's `draw`, in array order (later on top).
- It keeps going while any `update` returns `true`, while the camera flies, or while the noise drifts. Return `true` only while you're actually animating. A layer that always returns `true` keeps the map rendering at 60fps forever.
- Under `frozen`, jump to the end state and return `false`.
- `draw` gets a context already scaled to **CSS pixels** (`setTransform(dpr, …)`). To place things on whole **device pixels** so they stay crisp, call `ctx.setTransform(1, 0, 0, 1, 0, 0)` and multiply by `layout.dpr`. The engine resets the transform and `globalAlpha` after each layer, but you should reset any `textAlign` or `shadow` you change.

## Coordinates

- **Inputs are `[lon, lat]`**, longitude first.
- **`layout.project(lon, lat)` returns CSS pixels.** Longitude isn't wrapped, so the result may be off-screen by a world's width.
- **Draw everything that could sit near the antimeridian in up to three copies.** Wrap the draw in `forEachWorldCopy(layout, x, margin, (x) => …)`, or loop `k` from -1 to 1 and shift by `k * layout.worldWidth`. Without this, a marker near 180° shows up only on one side.
- **For lines between places use `greatCircle(from, to)`.** It unwraps longitude so the line never jumps 360°. Project its points and draw them as one path, shifted for each world copy.
- **Hit-test in CSS pixels** relative to the map's box. To test against geography instead, use `layout.unproject(x, y)` → `[lon, lat]`. Helpers in `dither-maps`: `distanceToSegment`, `wrap180`, `mercatorY`.

## Worked example: range rings

This layer lives in the repo at `test/fixtures/range-rings-layer.ts`, with tests in `test/examples/range-rings.test.ts`, and is shown live on the docs' "Writing Your Own Layers" page. Read the file for the full code. In short:

```ts
import type { DitherMap, FrameState, MapLayer } from "dither-maps";
import { forEachWorldCopy, type LonLat } from "dither-maps";

export class RangeRingsLayer implements MapLayer {
	readonly id = "range-rings";
	private map: DitherMap | null = null;
	private rings: Array<{ id: string; center: LonLat; km: number; points: LonLat[]; grown: number }> = [];

	attach(map: DitherMap) { this.map = map; }
	detach() { this.map = null; }

	set(rings: { id: string; center: LonLat; km: number }[]) {
		// precompute geography once per data change, not per frame
		this.rings = rings.map((r) => ({ ...r, points: circle(r.center, r.km), grown: 0 }));
		this.map?.invalidate(this.id);                            // or nothing redraws; the id names the cause
	}

	update(state: FrameState) {
		let more = false;
		for (const ring of this.rings) {
			if (ring.grown >= 1) continue;
			ring.grown = state.frozen ? 1 : Math.min(1, ring.grown + state.dt / 0.6);
			if (ring.grown < 1) more = true;
		}
		return more;                                              // false once settled: the map goes idle
	}

	draw(ctx: CanvasRenderingContext2D, { layout }: FrameState) {
		for (const ring of this.rings) {
			const [cx, cy] = layout.project(...ring.center);
			forEachWorldCopy(layout, cx, layout.width, (x) => {   // the copy a world's width over, near ±180°
				ctx.beginPath();
				ring.points.forEach(([lon, lat], i) => {
					const [px, py] = layout.project(lon, lat);
					i ? ctx.lineTo(px + x - cx, py) : ctx.moveTo(px + x - cx, py);
				});
				ctx.stroke();
			});
		}
	}

	hitTest(x: number, y: number, { layout }: FrameState) {
		const [lon, lat] = layout.unproject(x, y);                // test in geography, not pixels
		return this.rings.find((r) => distanceKm(r.center, [lon, lat]) <= r.km)?.id ?? null;
	}
}
```

Without React: `new DitherMap(canvas, { layers: [new RangeRingsLayer(...)] })`, or `map.addLayer(layer)`.

## Use it in React

Wrap the class in a component that makes it once and renders `<Layer>`. `<Layer>` registers it with the enclosing `<DitherMap>`, and the layer's place in the JSX is its draw order:

```tsx
"use client";
import { useEffect, useState } from "react";
import { Layer } from "dither-maps/react";
import { RangeRingsLayer, type RangeRing } from "./range-rings-layer";

export function RangeRings({ rings, color, onClick }: { rings: RangeRing[]; color?: string; onClick?: (id: string) => void }) {
	const [layer] = useState(() => new RangeRingsLayer(rings, { color })); // once: a new object would replace the layer
	useEffect(() => layer.set(rings), [layer, rings]);                     // data changes go through the layer's own methods
	return <Layer layer={layer} onClick={onClick} />;                       // hits whose layer is this one's id come here
}

<DitherMap interactive style={{ height: 400 }}>
	<Countries />
	<RangeRings rings={rings} onClick={(id) => …} />   {/* over the countries, under the beacons */}
	<Beacons beacons={beacons} />
</DitherMap>
```

Inside any component under `<DitherMap>`, `useMap()` returns the engine (or `null` before it exists). Use it for camera moves, or for a layer that needs the map before it can work, like `ScrimLayer.track`. Put that work in an effect that depends on the map, because the engine is made anew if `renderer`, the zoom limits or `reducedMotion` change.

The docs' `RangeRings` component (`docs/components/stories/range-rings-demo.tsx`) is this exact pattern.

## Patterns from the existing features

Copy the one that's closest:
- **Fade in and out on `set()`**: `BeaconsLayer` and `CountriesLayer`. Keep a "shown" map with an amount per item. Step it with `fadeToward(from, to, dt, fade, frozen)` (from `dither-maps`) and delete it at 0.
- **Reacting to the pointer**: `FlightsLayer`'s `pointerEmphasis`. `map.pointer` is `{ x, y, amount }` (CSS pixels; `amount` eases 0 to 1 while the pointer is over the map). Ease a per-item value toward a target from the distance, in `update`.
- **Draw-in after the camera lands**: `ArcsLayer` doesn't advance while `state.moving`.
- **Moving sprites along paths**: `FlightsLayer`. It precomputes each path once per layout, then samples by distance with a binary search. Its pixel sprites are pre-rotated into 16 headings by `PixelSprites`, because rotating at draw time blurs them.
- **Matching the dither look**: `CountriesLayer.patternFor` builds a Bayer tile `bayer × cell` device pixels in size and uses it as a `CanvasPattern` drawn at an identity transform. Its origin then lines up with the land's dither grid. Reuse that approach for any area fill that should look like the land.
- **Expensive geometry**: cache it on the `layout` object's identity (`if (this.cachedFor !== state.layout) …`). A new layout means the camera or size changed. See `FlightsLayer.buildPaths`.
- **Lazy, heavy data**: dynamic `import()` inside the layer, then `map.invalidate()` once it arrives. See `loadCountryDetail`.
- **One-off events from outside**: a method like `PinsLayer.pulse(id)` that records `state.time` and calls `invalidate`.

## Performance rules

- **Allocate nothing per frame in hot loops.** Reuse scratch objects (`FlightsLayer.scratch`).
- **Skip what's off-screen** before projecting complex shapes (bounding-box test, like `drawLandCoverage`).
- **Never call `getComputedStyle` or measure the DOM in `draw` per item.** Do it once per frame at most, or cache it.
- **No DOM at module top level.** Create canvases lazily inside methods, because the package is imported on the server.

## Test it

1. **Unit tests (vitest)** need no DOM. `frame()` in `test/helpers.ts` gives a `FrameState` (the world at zoom 1 in 1200×700), and `settle(layer)` runs `update` until it stops. A layer that makes canvases needs `stubDom()` from the same file: drawing does nothing, but `painted` holds every `putImageData`, so what `ditherAmounts` painted can be read cell by cell. Copy any file in `test/features/`. Check:
   - `update` returns `true` while animating, then `false`
   - `frozen` jumps to the end state
   - `hitTest` hits inside and misses outside
   - data with unknown references is dropped
2. **Look at it.** Give it a story in the docs (see above). Run `bun run docs` in the background, then `bun run shoot http://localhost:3000 <dir> /docs/layers/<name>`, and open the PNGs. Pan across the antimeridian to check the world copies.
3. **Run the checks:** `bun run test && bun run typecheck && bun run build`. If React code changed, also run `bunx react-doctor@latest . --yes`.
