---
name: dither-maps-debug
description: Find out why a dither-maps map is slow, keeps redrawing, flickers, drains battery, looks wrong after a resize, or misses hovers and clicks. Reads live numbers from the map in a browser (frames, what caused each one, what keeps it awake, each layer's cost, the pixel ratio) through the devtools layer's window.__DITHER_MAPS__ API, then narrows the cause and checks the fix with before and after numbers. Use for any performance or redraw question about a dither-maps map, before guessing from the code.
---

# Debug a dither-maps map

Measure first. The map draws only when something asks it to, and it records what asked, so most questions have a direct answer in the numbers.

You need a browser you can run JavaScript in: agent-browser (`agent-browser eval "…"`), Playwright (`page.evaluate(…)`), or Claude in Chrome. Without one, ask the user to open the page and paste the results of the snippets below from the console.

## 1. Mount devtools

Put the devtools layer on the map, in development only:

```tsx
import { DitherMap, Devtools } from 'dither-maps/react';

<DitherMap …>
  {/* … the app's layers … */}
  {process.env.NODE_ENV !== 'production' && <Devtools />}
</DitherMap>
```

Without React: `map.addLayer(new DevtoolsLayer())`, from `dither-maps/features`.

While it's mounted, the map is listed on `window.__DITHER_MAPS__`, and a small panel shows the frame rate in a corner. Remove it when you're done, unless the user wants to keep it.

## 2. Read it

Scroll the map into view first: a map that's off screen is paused and draws nothing.

```js
// which maps are on the page
__DITHER_MAPS__.maps.map((m) => ({ id: m.id, size: [m.element.clientWidth, m.element.clientHeight] }))

// what the panel shows, now
__DITHER_MAPS__.maps[0].snapshot()

// every frame over the next 3 seconds, and a summary: the main tool
__DITHER_MAPS__.maps[0].record(3000).then((r) => JSON.stringify(r.summary))
```

Each map entry has:

| Member | What it gives |
| --- | --- |
| `id`, `element` | The devtools layer's id and the map's canvas, to tell maps apart |
| `snapshot()` | `fps`, `frameMs`, `landMs`, `causes` (last second), `awake` (what asks for the next frame), `last` (latest frame: when and why), `layers` (each one's update and draw ms), `hits` |
| `record(ms)` | A promise of `{ ms, frames, summary }`. The summary has `count`, `fps`, `causes` (frames each cause asked for), `awakeAtEnd`, `slowestMs`, `averageMs`, `rebuilds`, `reshades`, and `layers` |
| `frames()` | The last 200 frames, each a `FrameReport`: `at`, `ms`, `landMs`, `rebuilt`, `reshaded`, `causes`, `awake`, `layers` |
| `history` | The panel's sparklines: `fps`, `frameMs` and `hits`, four samples a second for 15 seconds |
| `map` | The engine: `camera`, `style`, `rendererKind`, `isVisible`, `flyTo`, `setStyle`, … |

Return JSON (`JSON.stringify`) from your eval: it reads better than an object preview.

### Causes

A frame's `causes` say what asked for it: a layer's `id` (its data changed, or it's animating), or one of the engine's reasons:

- `noise`: drifting noise, every frame while `noiseSpeed > 0`
- `camera`: a flight, pan or zoom
- `resize`: the box changed size
- `visible`: the map scrolled back into view
- `style`, `background`, `home`, `layers`: something was set on the map
- `detail`: the finer coastline loaded
- `motion`: reduced motion switched
- `refresh`, `render`: those methods, called directly
- `invalidate`: `invalidate()` with no reason, from a custom layer

## 3. Run the checks

Do the ones that fit the problem. Record before you change anything, and keep the numbers.

1. **At rest.** Leave the page alone and run `record(3000)`. A map with `noiseSpeed: 0` and nothing animating should give `count: 0`. Anything else names its cause in `summary.causes` and `awakeAtEnd`.
2. **When the app re-renders.** Record while doing something in the app that shouldn't touch the map (typing in a field, hovering a list). Frames caused by `style`, `layers` or a layer's id mean the map is being handed changed props.
3. **Moving.** Record a pan or flight (`map.flyTo({ zoom: 3, centerLon: 0, centerLat: 50 })`). Camera frames lay out and shade every frame (`rebuilds` and `reshades` equal `count`): that's expected. Check `averageMs` and `slowestMs`: a frame has 16.7 ms at 60 Hz, and the map should take a small part of it.
4. **Hover and click.** `snapshot().hits` gives hit tests a second and their time. A hit test well over 1 ms, on every pointer move, is a slow `hitTest`.
5. **Off screen.** Scroll the map away: `map.isVisible` should be `false`, and a `record` should give nothing.
6. **The pixel ratio.** `map.currentLayout.dpr` (`snapshot()` doesn't include it). A fractional one (1.25, 1.75) means browser zoom or an odd display: worth knowing for blurry or shimmering pixels.

## 4. Read the symptoms

| What you see | Usual cause | Fix |
| --- | --- | --- |
| Frames forever, cause `noise` | `noiseSpeed > 0` | On purpose for a hero background. Behind content, use the `quiet` preset or `noiseSpeed: 0` |
| A layer's id in `awakeAtEnd` at rest | Its `update` returns `true` even when nothing moves | Return `true` only while animating |
| `style` frames at every app render | `mapStyle` is a new object each render with different values, or computed from changing state | Keep the style stable; derive it from the theme, not from per-render values |
| A layer's id at every app render | Its data really changes each render (new ids, recomputed coordinates, `Date.now()` inside) | Layer props are compared by content, so equal inline arrays are fine: find the value that differs |
| `resize` frames over and over | The map's box depends on its own content, or an animation resizes it | Give the box a fixed or container-driven size |
| `invalidate` frames with no layer named | A custom layer calls `map.invalidate()` | Pass its id: `map.invalidate(this.id)`, then look again |
| One layer's `drawMs` dominates | That layer redraws something expensive every frame | Cache its drawing between frames, the way `ScrimLayer` keys a canvas on its inputs |
| `landMs` high on every frame | Large map, small `pixelSize`, or `rendererKind` is `cpu` | Raise `pixelSize`, set `maxDpr: 1` for big backgrounds; `cpu` means no WebGL 2 |
| Hit tests slow | Detailed shapes tested on every move | In a custom layer, check cheap bounds first. `<Countries pickable={false}>` when its hovers aren't used |
| One `visible` frame that looks different | Not the map: a monitor or scroll effect | Compare pixels before and after; see the shimmer note in the docs' customization page |

## 5. Report

Say what you measured and how: the snippet, how long, what you did meanwhile. Give before and after numbers for the same check (`count`, `causes`, `averageMs`), and name the cause in the user's code, with its file and line.
