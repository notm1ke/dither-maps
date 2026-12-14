import { forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { FitOptions } from "../engine";
import { greatCircle, type LonLat } from "../geo";
import { ArcsLayer, type Arc, type ArcsOptions } from "../layers/arcs";
import { PinsLayer, type Pin, type PinsOptions } from "../layers/pins";
import { BeaconsLayer, type Beacon, type BeaconsOptions } from "../features/beacons";
import { CountriesLayer, type CountriesOptions } from "../features/countries";
import { FlightsLayer, type Airports, type FlightsOptions, type Route } from "../features/flights";
import { GraticuleLayer, type GraticuleOptions } from "../features/graticule";
import { WeightedLayer, type WeightedOptions, type WeightedPoint } from "../features/weighted";
import { DaylightLayer, type DaylightOptions } from "../features/daylight";
import { ScrimLayer, type ScrimOptions } from "../features/scrim";
import { DevtoolsLayer, type DevtoolsOptions } from "../features/devtools";
import { MapContext, useMap } from "./context";
import { Layer, type LayerProps } from "./layer";
import { useLatest } from "./use-latest";

type Handlers = Omit<LayerProps, "layer">;

/** Inline arrays and objects are new on every render: compare them by content. Functions only count by presence. */
const contentKey = (value: unknown) => JSON.stringify(value, (_key, v) => (typeof v === "function" ? "ƒ" : v));

/** Runs `apply` when `value` changes by content, not by identity. */
const useContent = <T,>(value: T, apply: (value: T) => void) => {
	const latest = useLatest({ value, apply });
	const key = contentKey(value);
	useEffect(() => {
		latest.current.apply(latest.current.value);
	}, [latest, key]);
};

type AnyFunction = (...args: unknown[]) => unknown;

/**
 * Keeps a layer's options in step with its props. Function options (an arc's `alpha`, a plane's `pace`) are wrapped so
 * the layer always calls the latest one without the options being reapplied every render.
 */
const useOptions = <O extends object>(layer: { setOptions(opts: Partial<O>): void }, opts: O) => {
	const latest = useLatest(opts as Record<string, unknown>);
	// the options given last time, so one taken away can be sent as `undefined`: the layer puts its default back
	const given = useRef(new Set<string>());
	useContent(opts as Record<string, unknown>, (current) => {
		const next: Record<string, unknown> = {};
		const now = new Set<string>();
		for (const [name, value] of Object.entries(current)) {
			// the id is fixed when the layer is made
			if (name === "id" || value === undefined) continue;
			now.add(name);
			next[name] = typeof value === "function" ? (...args: unknown[]) => (latest.current[name] as AnyFunction | undefined)?.(...args) : value;
		}
		for (const name of given.current) if (!now.has(name)) next[name] = undefined;
		given.current = now;
		layer.setOptions(next as Partial<O>);
	});
};

export type ArcsProps = Omit<ArcsOptions, "id"> &
	Handlers & {
		arcs: Arc[];
		/** dim every arc but these; `null` shows them evenly */
		highlight?: string[] | null;
		/** colors for some highlighted arcs, by arc id */
		highlightColors?: Record<string, string> | null;
		/** names the layer in hits; fixed once mounted. Default `"arcs"`. */
		id?: string;
	};

/** Great-circle arcs that draw in once the camera lands. The ref is the `ArcsLayer`. */
export const Arcs = forwardRef<ArcsLayer, ArcsProps>(function Arcs({ arcs, highlight = null, highlightColors = null, onHover, onClick, ...opts }, ref) {
	const [layer] = useState(() => new ArcsLayer(arcs, opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	useContent(arcs, (arcs) => layer.set(arcs));
	useContent([highlight, highlightColors] as const, ([ids, colors]) => layer.setHighlight(ids, colors));
	return <Layer layer={layer} onHover={onHover} onClick={onClick} />;
});

export type PinsProps = Omit<PinsOptions, "id"> &
	Handlers & {
		pins: Pin[];
		/** names the layer in hits; fixed once mounted. Default `"pins"`. */
		id?: string;
	};

/** Square pins with labels that make way for each other. The ref is the `PinsLayer` (for `pulse(id)`). */
export const Pins = forwardRef<PinsLayer, PinsProps>(function Pins({ pins, onHover, onClick, ...opts }, ref) {
	const [layer] = useState(() => new PinsLayer(pins, opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	useContent(pins, (pins) => layer.set(pins));
	return <Layer layer={layer} onHover={onHover} onClick={onClick} />;
});

export type FlightsProps = Omit<FlightsOptions, "id"> &
	Handlers & {
		airports: Airports;
		routes: Route[];
		/** names the layer in hits; fixed once mounted. Default `"flights"`. */
		id?: string;
	};

/** Pixel planes flying a network of routes. The ref is the `FlightsLayer`. */
export const Flights = forwardRef<FlightsLayer, FlightsProps>(function Flights({ airports, routes, onHover, onClick, ...opts }, ref) {
	const [layer] = useState(() => new FlightsLayer(airports, routes, opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	useContent([airports, routes] as const, ([airports, routes]) => layer.set(airports, routes));
	return <Layer layer={layer} onHover={onHover} onClick={onClick} />;
});

export type CountriesProps = Omit<CountriesOptions, "id"> &
	Handlers & {
		/** the lit countries by name, or a strength (0 to 1) per name; `null` for none */
		highlight?: string[] | Record<string, number> | null;
		/** names the layer in hits; fixed once mounted. Default `"countries"`. */
		id?: string;
	};

/** Countries lit in the land's own dither. Hovering names the country under the pointer. The ref is the `CountriesLayer`. */
export const Countries = forwardRef<CountriesLayer, CountriesProps>(function Countries({ highlight = null, onHover, onClick, ...opts }, ref) {
	const [layer] = useState(() => new CountriesLayer(opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	useContent(highlight, (highlight) => layer.set(highlight));
	return <Layer layer={layer} onHover={onHover} onClick={onClick} />;
});

export type BeaconsProps = Omit<BeaconsOptions, "id"> &
	Handlers & {
		beacons: Beacon[];
		/** names the layer in hits; fixed once mounted. Default `"beacons"`. */
		id?: string;
	};

/** "You are here" markers with a pulsing ring. They fade in and out as they come and go. The ref is the `BeaconsLayer`. */
export const Beacons = forwardRef<BeaconsLayer, BeaconsProps>(function Beacons({ beacons, onHover, onClick, ...opts }, ref) {
	const [layer] = useState(() => new BeaconsLayer(beacons, opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	useContent(beacons, (beacons) => layer.set(beacons));
	return <Layer layer={layer} onHover={onHover} onClick={onClick} />;
});

export type DaylightProps = Omit<DaylightOptions, "id"> & {
	/** names the layer; fixed once mounted. Default `"daylight"`. */
	id?: string;
};

/** Day and night, now or at `time`: where the sun has set, the land's dots thin out past a soft dusk. Put it first. The ref is the `DaylightLayer`. */
export const Daylight = forwardRef<DaylightLayer, DaylightProps>(function Daylight(opts, ref) {
	const [layer] = useState(() => new DaylightLayer(opts));
	useImperativeHandle(ref, () => layer, [layer]);
	// `time` is passed even when absent, so removing it goes back to following the clock
	useOptions(layer, opts);
	const live = opts.time === undefined;
	useEffect(() => {
		if (live) layer.setOptions({ time: undefined });
	}, [layer, live]);
	return <Layer layer={layer} />;
});

export type WeightedProps = Omit<WeightedOptions, "id"> &
	Handlers & {
		points: WeightedPoint[];
		/** names the layer in hits; fixed once mounted. Default `"weighted"`. */
		id?: string;
	};

/** Weighted places as warmth: the land's dots light up around them, denser where more are close. Hovering names the nearest point. The ref is the `WeightedLayer`. */
export const Weighted = forwardRef<WeightedLayer, WeightedProps>(function Weighted({ points, onHover, onClick, ...opts }, ref) {
	const [layer] = useState(() => new WeightedLayer(points, opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	useContent(points, (points) => layer.set(points));
	return <Layer layer={layer} onHover={onHover} onClick={onClick} />;
});

export type GraticuleProps = Omit<GraticuleOptions, "id"> & {
	/** names the layer; fixed once mounted. Default `"graticule"`. */
	id?: string;
};

/** Lines of longitude and latitude, dotted in the land's grid by default. The ref is the `GraticuleLayer`. */
export const Graticule = forwardRef<GraticuleLayer, GraticuleProps>(function Graticule(opts, ref) {
	const [layer] = useState(() => new GraticuleLayer(opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	return <Layer layer={layer} />;
});

export type ScrimProps = Omit<ScrimOptions, "id"> & {
	/** a selector for the content to darken behind, anywhere on the page (default `"[data-map-scrim]"`); `false` for none */
	target?: string | false;
	id?: string;
};

/** A soft darkening behind page content, so text over the map reads. Put it last. Its color defaults to the map's background. */
export const Scrim = forwardRef<ScrimLayer, ScrimProps>(function Scrim({ target = "[data-map-scrim]", ...opts }, ref) {
	const { map, background } = useContext(MapContext);
	const color = opts.color ?? background ?? "#000000";
	const [layer] = useState(() => new ScrimLayer({ ...opts, color }));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, { ...opts, color });
	// tracking needs the layer attached, so it waits for the map (and starts again if the map is made anew)
	useEffect(() => {
		if (!map || !target) return;
		return layer.track(target);
	}, [map, layer, target]);
	return <Layer layer={layer} />;
});

export type FitBoundsProps = Pick<FitOptions, "padding" | "margin" | "fill" | "maxZoom" | "singleZoom" | "ifNeeded" | "easing" | "rate"> & {
	/** places to keep in view */
	points?: LonLat[];
	/** arcs to keep in view, bulge and all */
	arcs?: Pick<Arc, "from" | "to">[];
};

/**
 * Flies the camera to fit some places or arcs whenever they change, and again if a resize leaves them out of view. With
 * nothing to fit it goes back home. Draws nothing.
 */
export const FitBounds = ({ points, arcs, ...opts }: FitBoundsProps) => {
	const map = useMap();
	const latest = useLatest({ points, arcs, opts });
	const key = contentKey([points, arcs?.map((arc) => [arc.from, arc.to]), opts]);
	// whether the camera is on what was framed, across changes: emptied, it goes home only if it had left
	const framed = useRef(false);

	useEffect(() => {
		if (!map) return;
		const frame = () => {
			const { points = [], arcs = [], opts } = latest.current;
			const all = [...points, ...arcs.flatMap((arc) => greatCircle(arc.from, arc.to))];
			if (!all.length) {
				if (framed.current) map.goHome();
				framed.current = false;
				return;
			}
			framed.current = true;
			map.fitBounds(all, opts);
		};
		frame();
		// a resize can leave it all out of view: frame it again
		let size = `${map.canvas.clientWidth}x${map.canvas.clientHeight}`;
		const observer = new ResizeObserver(() => {
			const next = `${map.canvas.clientWidth}x${map.canvas.clientHeight}`;
			if (next !== size && framed.current) frame();
			size = next;
		});
		observer.observe(map.canvas);
		return () => observer.disconnect();
	}, [map, latest, key]);

	return null;
};

export type DevtoolsProps = Omit<DevtoolsOptions, "id"> & {
	/** fixed once mounted. Default `"devtools"`. */
	id?: string;
};

/**
 * A panel of live numbers for debugging the map: frame rate and cost, why it's redrawing, the renderer and pixel ratio,
 * the camera, the pointer, hit tests, and each layer's time. Where it goes in the JSX doesn't matter: it draws nothing
 * on the map. The ref is the `DevtoolsLayer`, whose `snapshot()` gives the same numbers.
 */
export const Devtools = forwardRef<DevtoolsLayer, DevtoolsProps>(function Devtools(opts, ref) {
	const [layer] = useState(() => new DevtoolsLayer(opts));
	useImperativeHandle(ref, () => layer, [layer]);
	useOptions(layer, opts);
	return <Layer layer={layer} />;
});
