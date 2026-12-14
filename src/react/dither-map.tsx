import {
	forwardRef,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
	type ComponentPropsWithoutRef,
	type CSSProperties,
	type ReactNode,
} from "react";
import { DitherMap as Engine, type DitherMapOptions, type Hit, type MapLayer } from "../engine";
import type { Camera, LonLat, Padding } from "../geo";
import { attachInteraction, type InteractionOptions } from "../interaction";
import type { DitherStyle, PresetName } from "../style";
import { MapContext, RegistryContext, type LayerEntry, type Registry } from "./context";
import { createHoverStore, HoverContext } from "./hover";
import { useLatest } from "./use-latest";

type MapProps = {
	/** a preset name, or overrides on the quiet preset. Changes are applied live. */
	mapStyle?: PresetName | Partial<DitherStyle>;
	/** the resting view. A function gets the box's size, so a phone can get its own view (see `heroHome`). */
	home?: DitherMapOptions["home"];
	/** fills the canvas under the land; `null` (default) leaves it transparent */
	background?: string | null;
	renderer?: DitherMapOptions["renderer"];
	/** the furthest out (default 1), or `"home"`: no further out than the home view */
	minZoom?: DitherMapOptions["minZoom"];
	maxZoom?: number;
	/** `true` (default) pans round the world forever; `{ margin }` stops that many degrees past the date line */
	wrap?: DitherMapOptions["wrap"];
	/** near the minimum zoom, pull the center home (`true`, or over how much zoom above it). Default off. */
	homeSnap?: DitherMapOptions["homeSnap"];
	/** space over the map covered by other content, CSS pixels: framing and `wrap` keep clear of it */
	padding?: Partial<Padding>;
	reducedMotion?: DitherMapOptions["reducedMotion"];
	/** without WebGL 2, hold still as under reduced motion (default false) */
	freezeOnCpu?: boolean;
	/** load the finer coastline once zoomed in (default true), or `"idle"`: fetch it early */
	detail?: DitherMapOptions["detail"];
	/** the highest device pixel ratio drawn at (default 2) */
	maxDpr?: number;
	/** fly here whenever it changes */
	camera?: Partial<Camera> | null;
	/** drag to pan and wheel to zoom (`true`), or finer control. Function options are always called as last rendered. */
	interactive?: boolean | Omit<InteractionOptions, "onHover" | "onClick">;
	/** anything under the pointer changed, in any layer. Layers also take their own `onHover`. */
	onHover?: (hit: Hit | null, at: LonLat | null) => void;
	onClick?: (hit: Hit | null, at: LonLat | null) => void;
	className?: string;
	style?: CSSProperties;
	/** layers (`<Arcs>`, `<Pins>`, `<Layer>`…), drawn in order, and any HTML to put over the map */
	children?: ReactNode;
};

/** The map's props, and any other attribute for its `<div>` (`aria-hidden`, `data-*`, `id`). */
export type DitherMapProps = MapProps & Omit<ComponentPropsWithoutRef<"div">, keyof MapProps>;

type AnyFunction = (...args: unknown[]) => unknown;

/** A key for interaction options that changes when they do: functions count by presence, elements and windows by identity. */
const targets = new WeakMap<object, number>();
let targetCount = 0;
const interactionKeyOf = (interactive: DitherMapProps["interactive"]) =>
	JSON.stringify(interactive ?? false, (_, value: unknown) => {
		if (typeof value === "function") return "fn";
		if (typeof value === "object" && value !== null && "addEventListener" in value) {
			if (!targets.has(value)) targets.set(value, ++targetCount);
			return `target:${targets.get(value)}`;
		}
		return value;
	});

// bit set when the argument follows the node, in tree order
const FOLLOWING = 4;

const byTreeOrder = (a: LayerEntry, b: LayerEntry) => {
	if (!a.marker || !b.marker) return 0;
	return a.marker.compareDocumentPosition(b.marker) & FOLLOWING ? -1 : 1;
};

/** A dithered world map that fills its box, with layers as its children. The ref (and `useMap()` inside it) is the engine. */
export const DitherMap = forwardRef<Engine | null, DitherMapProps>(function DitherMap(props, ref) {
	const {
		mapStyle,
		home,
		background = null,
		renderer,
		minZoom,
		maxZoom,
		wrap,
		homeSnap,
		padding,
		reducedMotion,
		freezeOnCpu,
		detail,
		maxDpr,
		camera,
		interactive,
		onHover: _onHover,
		onClick: _onClick,
		className,
		style,
		children,
		...divProps
	} = props;
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [map, setMap] = useState<Engine | null>(null);
	useImperativeHandle(ref, () => map!, [map]);
	const latest = useLatest(props);

	// the layer registry lives in refs: registering a layer shouldn't re-render the map
	const entries = useRef(new Set<LayerEntry>());
	const engine = useRef<Engine | null>(null);
	const [listeners, setListeners] = useState(0);
	const hovered = useRef<LayerEntry | null>(null);
	// what's hovered, for children (a tooltip); one reading it counts as a listener
	const hoverStore = useMemo(() => createHoverStore((delta) => setListeners((n) => n + delta)), []);
	const limitsKey = JSON.stringify([wrap ?? true, homeSnap ?? false]);

	const registry = useMemo((): Registry => {
		let queued = false;
		const sorted = (): MapLayer[] => [...entries.current].sort(byTreeOrder).map((entry) => entry.layer);
		const sync = () => {
			queued = false;
			const map = engine.current;
			if (!map) return;
			const next = sorted();
			const current = map.layers;
			// setLayers redraws: skip it when a re-render left the order alone
			if (next.length === current.length && next.every((layer, i) => layer === current[i])) return;
			map.setLayers(next);
		};
		const requestSort = () => {
			if (queued) return;
			queued = true;
			queueMicrotask(sync);
		};
		return {
			requestSort,
			register(entry) {
				for (const other of entries.current) {
					if (other.layer !== entry.layer && other.layer.id === entry.layer.id) {
						console.warn(`dither-maps: two layers share the id "${entry.layer.id}", so hits can't tell them apart. Give one an \`id\`.`);
					}
				}
				entries.current.add(entry);
				if (entry.listens) setListeners((n) => n + 1);
				requestSort();
				return () => {
					entries.current.delete(entry);
					if (entry.listens) setListeners((n) => n - 1);
					if (hovered.current === entry) hovered.current = null;
					requestSort();
				};
			},
			// read by the map's create effect, which runs after every child has registered
			sorted,
		};
	}, []);

	useEffect(() => {
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) return;
		// the canvas fills the box, so the box has to be positioned; only if nothing (a class, a style) already did
		if (getComputedStyle(container).position === "static") container.style.position = "relative";
		const { mapStyle, home, background, padding, wrap, homeSnap } = latest.current;
		const layers = registry.sorted();
		const created = new Engine(canvas, {
			style: mapStyle,
			home,
			background,
			renderer,
			minZoom,
			maxZoom,
			wrap,
			homeSnap,
			padding,
			reducedMotion,
			freezeOnCpu,
			detail,
			maxDpr,
			layers,
			container,
		});
		engine.current = created;
		setMap(created);
		return () => {
			created.destroy();
			engine.current = null;
			setMap(null);
		};
		// the limits are set when the map is made: keyed by content, a change makes it anew
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [latest, registry, renderer, minZoom, maxZoom, limitsKey, reducedMotion, freezeOnCpu, detail, maxDpr]);

	const paddingKey = JSON.stringify(padding ?? null);
	useEffect(() => {
		if (map && padding) map.setPadding(padding);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, paddingKey]);

	const styleKey = typeof mapStyle === "string" ? mapStyle : JSON.stringify(mapStyle ?? null);
	useEffect(() => {
		if (map && mapStyle) map.setStyle(mapStyle);
		// keyed by content, so an inline object doesn't reapply every render
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, styleKey]);

	useEffect(() => {
		map?.setBackground(background);
	}, [map, background]);

	const homeKey = typeof home === "function" ? home : JSON.stringify(home ?? null);
	useEffect(() => {
		if (map && home) map.setHome(home);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, homeKey]);

	const cameraKey = JSON.stringify(camera ?? null);
	useEffect(() => {
		if (map && camera) map.flyTo(camera);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, cameraKey]);

	const listening = Boolean(interactive || props.onHover || props.onClick || listeners > 0);
	const interactionKey = interactionKeyOf(interactive);
	useEffect(() => {
		if (!map || !listening) return;
		const given = typeof interactive === "object" ? interactive : interactive ? {} : { pan: false, zoom: false };
		// function options call the latest render's, so a new closure each render doesn't attach it all again
		const opts: Record<string, unknown> = { ...given };
		for (const [name, value] of Object.entries(given)) {
			if (typeof value !== "function") continue;
			opts[name] = (...args: unknown[]) => {
				const current = latest.current.interactive;
				return typeof current === "object" ? ((current as Record<string, unknown>)[name] as AnyFunction | undefined)?.(...args) : undefined;
			};
		}
		const entryFor = (hit: Hit | null) => {
			if (!hit) return null;
			for (const entry of entries.current) if (entry.layer.id === hit.layer) return entry;
			return null;
		};
		const detach = attachInteraction(map, {
			...opts,
			onDrag: (dragging) => {
				hoverStore.set({ dragging });
				(opts.onDrag as InteractionOptions["onDrag"])?.(dragging);
			},
			onHover: (hit, at) => {
				hoverStore.set({ hit, at });
				const entry = entryFor(hit);
				// the layer the pointer left hears about it, then the one it's over
				if (hovered.current && hovered.current !== entry) hovered.current.handlers.current.onHover?.(null);
				hovered.current = entry;
				if (entry && hit) entry.handlers.current.onHover?.(hit.id);
				latest.current.onHover?.(hit, at);
			},
			onClick: (hit, at) => {
				if (hit) entryFor(hit)?.handlers.current.onClick?.(hit.id, at);
				latest.current.onClick?.(hit, at);
			},
		});
		return () => {
			detach();
			// detaching doesn't report the hover clearing: a tooltip would stay up
			hoverStore.set({ hit: null, at: null, dragging: false });
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, listening, interactionKey]);

	const context = useMemo(() => ({ map, background }), [map, background]);
	// the canvas fills the box, so the box is positioned in the HTML itself, unless a style does it, or a class might (a
	// class can't beat an inline style, so it's left to the class, and made relative once mounted if the class didn't)
	const boxPosition = style?.position ?? (className ? undefined : "relative");

	return (
		<RegistryContext.Provider value={registry}>
			<MapContext.Provider value={context}>
				<HoverContext.Provider value={hoverStore}>
					<div {...divProps} ref={containerRef} className={className} style={{ position: boxPosition, overflow: "hidden", ...style }}>
						<canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
						{children}
					</div>
				</HoverContext.Provider>
			</MapContext.Provider>
		</RegistryContext.Provider>
	);
});
