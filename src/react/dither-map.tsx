import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DitherMap as Engine, type DitherMapOptions, type Hit, type MapLayer } from "../engine";
import type { Camera, LonLat } from "../geo";
import { attachInteraction, type InteractionOptions } from "../interaction";
import type { DitherStyle, PresetName } from "../style";
import { MapContext, RegistryContext, type LayerEntry, type Registry } from "./context";
import { useLatest } from "./use-latest";

export type DitherMapProps = {
	/** a preset name, or overrides on the quiet preset. Changes are applied live. */
	mapStyle?: PresetName | Partial<DitherStyle>;
	/** the resting view. A function gets the box's size, so a phone can get its own view (see `heroHome`). */
	home?: DitherMapOptions["home"];
	/** fills the canvas under the land; `null` (default) leaves it transparent */
	background?: string | null;
	renderer?: DitherMapOptions["renderer"];
	minZoom?: number;
	maxZoom?: number;
	reducedMotion?: DitherMapOptions["reducedMotion"];
	/** load the finer coastline once zoomed in (default true) */
	detail?: boolean;
	/** the highest device pixel ratio drawn at (default 2) */
	maxDpr?: number;
	/** fly here whenever it changes */
	camera?: Partial<Camera> | null;
	/** drag to pan and wheel to zoom (`true`), or finer control */
	interactive?: boolean | Omit<InteractionOptions, "onHover" | "onClick">;
	/** anything under the pointer changed, in any layer. Layers also take their own `onHover`. */
	onHover?: (hit: Hit | null, at: LonLat | null) => void;
	onClick?: (hit: Hit | null, at: LonLat | null) => void;
	className?: string;
	style?: CSSProperties;
	/** layers (`<Arcs>`, `<Pins>`, `<Layer>`…), drawn in order, and any HTML to put over the map */
	children?: ReactNode;
};

// bit set when the argument follows the node, in tree order
const FOLLOWING = 4;

const byTreeOrder = (a: LayerEntry, b: LayerEntry) => {
	if (!a.marker || !b.marker) return 0;
	return a.marker.compareDocumentPosition(b.marker) & FOLLOWING ? -1 : 1;
};

/**
 * A dithered world map that fills its box, and the layers inside it:
 *
 * ```tsx
 * <DitherMap mapStyle="quiet" interactive style={{ height: 400 }}>
 *   <Arcs arcs={arcs} />
 *   <Pins pins={pins} />
 * </DitherMap>
 * ```
 *
 * The ref (and `useMap()` inside it) is the engine, for flying the camera.
 */
export const DitherMap = forwardRef<Engine | null, DitherMapProps>(function DitherMap(props, ref) {
	const { mapStyle, home, background = null, renderer, minZoom, maxZoom, reducedMotion, detail, maxDpr, camera, interactive, className, style, children } = props;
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
		const { mapStyle, home, background } = latest.current;
		const layers = registry.sorted();
		const created = new Engine(canvas, { style: mapStyle, home, background, renderer, minZoom, maxZoom, reducedMotion, detail, maxDpr, layers, container });
		engine.current = created;
		setMap(created);
		return () => {
			created.destroy();
			engine.current = null;
			setMap(null);
		};
	}, [latest, registry, renderer, minZoom, maxZoom, reducedMotion, detail, maxDpr]);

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
	const interactionKey = JSON.stringify(interactive ?? false);
	useEffect(() => {
		if (!map || !listening) return;
		const opts = typeof interactive === "object" ? interactive : interactive ? {} : { pan: false, zoom: false };
		const entryFor = (hit: Hit | null) => {
			if (!hit) return null;
			for (const entry of entries.current) if (entry.layer.id === hit.layer) return entry;
			return null;
		};
		return attachInteraction(map, {
			...opts,
			onHover: (hit, at) => {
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
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, listening, interactionKey]);

	const context = useMemo(() => ({ map, background }), [map, background]);

	return (
		<RegistryContext.Provider value={registry}>
			<MapContext.Provider value={context}>
				<div ref={containerRef} className={className} style={{ position: "relative", overflow: "hidden", ...style }}>
					<canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
					{children}
				</div>
			</MapContext.Provider>
		</RegistryContext.Provider>
	);
});
