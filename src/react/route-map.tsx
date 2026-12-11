import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";
import type { DitherMap } from "../engine";
import type { Padding } from "../geo";
import { ArcsLayer, type Arc } from "../layers/arcs";
import { PinsLayer, type Pin } from "../layers/pins";
import { PRESETS, type DitherStyle, type PresetName } from "../style";
import { DitherMapView } from "./dither-map-view";
import { useLatest } from "./use-latest";

export type RoutePin = {
	id: string;
	label?: string;
	lon: number;
	lat: number;
	/** an end of the route is a solid square (origin) or an outline (destination); a stop is smaller and dims unless one of its arcs is highlighted */
	role: "origin" | "destination" | "stop";
	/** the arcs that touch it, so a stop is shown while one of them is highlighted */
	arcs?: string[];
};

export type RouteMapColors = {
	/** the dithered land */
	land: string;
	/** pins, arcs and labels */
	ink: string;
	/** drawn around pins and labels so they read over the land: the page background. Read from `<body>` when absent. */
	halo?: string;
};

export type RouteMapProps = {
	pins: RoutePin[];
	arcs: Arc[];
	/** dim every arc but these; `null` shows them evenly */
	highlight?: string[] | null;
	/** colors for some highlighted arcs, by arc id */
	highlightColors?: Record<string, string> | null;
	/** fly the camera to fit the route when there is one (default). Off, the map stays on its home view. */
	autoFrame?: boolean;
	/** frame just these arcs instead of all of them */
	focus?: string[] | null;
	/** space over the map that framing should avoid (a floating sidebar), CSS pixels */
	padding?: Partial<Padding>;
	/** drag to pan and wheel to zoom */
	interactive?: boolean;
	colors?: RouteMapColors;
	/** the dither; the quiet preset by default */
	mapStyle?: PresetName | Partial<DitherStyle>;
	home?: { zoom: number; centerLon: number; centerLat: number };
	onHoverArc?: (id: string | null) => void;
	onClickArc?: (id: string) => void;
	onHoverPin?: (id: string | null) => void;
	onClickPin?: (id: string) => void;
	className?: string;
	style?: CSSProperties;
	children?: React.ReactNode;
};

const DEFAULT_COLORS: RouteMapColors = { land: "#b8c6dc", ink: "#ffffff" };

/** Pins and great-circle arcs over a quiet dithered map, that flies to fit the route. */
export const RouteMap = forwardRef<DitherMap | null, RouteMapProps>(function RouteMap(props, ref) {
	const { pins, arcs, highlight = null, highlightColors = null, autoFrame = true, focus = null, padding, interactive = false, colors = DEFAULT_COLORS, mapStyle = "quiet", home, className, style, children } = props;
	const [arcsLayer] = useState(() => new ArcsLayer());
	const [pinsLayer] = useState(() => new PinsLayer());
	const layers = useMemo(() => [arcsLayer, pinsLayer], [arcsLayer, pinsLayer]);
	const [map, setMap] = useState<DitherMap | null>(null);
	useImperativeHandle(ref, () => map!, [map]);
	const framed = useRef(false);

	const latest = useLatest(props);

	// the land color is a color like the others, so it comes with them
	const resolvedStyle = useMemo(
		() => ({ ...(typeof mapStyle === "string" ? PRESETS[mapStyle] : mapStyle), landColor: colors.land }),
		[mapStyle, colors.land],
	);

	useEffect(() => {
		const halo = colors.halo ?? (typeof document !== "undefined" ? getComputedStyle(document.body).backgroundColor : "#000");
		arcsLayer.setOptions({ color: colors.ink });
		pinsLayer.setOptions({ ink: colors.ink, halo: halo || "#000" });
	}, [arcsLayer, pinsLayer, colors.ink, colors.halo]);

	const sceneKey = `${pins.map((p) => `${p.id}:${p.lon},${p.lat}:${p.role}`).join()}|${arcs.map((a) => `${a.id}:${a.from}:${a.to}`).join()}`;
	const highlightKey = highlight?.join("|") ?? null;
	useEffect(() => {
		const lit = highlight ? new Set(highlight) : null;
		arcsLayer.set(arcs);
		arcsLayer.setHighlight(lit, highlightColors);
		pinsLayer.set(
			pins.map((pin): Pin => {
				const touches = Boolean(lit && pin.arcs?.some((id) => lit.has(id)));
				const stop = pin.role === "stop";
				return {
					id: pin.id,
					lon: pin.lon,
					lat: pin.lat,
					label: pin.label,
					size: stop ? 4 : 5,
					shape: pin.role === "destination" ? "outline" : "square",
					alpha: !stop ? 1 : lit ? (touches ? 1 : 0.3) : 0.8,
					// ends first, then busier stops, so when labels collide the important ones win
					priority: (stop ? 1000 : 0) - (pin.arcs?.length ?? 0) - (touches ? 5000 : 0),
				};
			}),
		);
		// keyed by content, not array identity
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [arcsLayer, pinsLayer, sceneKey, highlightKey, highlightColors]);

	const focusKey = focus?.join("|") ?? "";
	useEffect(() => {
		if (!map) return;
		const frame = () => {
			if (arcs.length === 0 || !autoFrame) {
				if (framed.current) {
					framed.current = false;
					map.goHome();
				}
				return;
			}
			const points = arcsLayer.points(focus && focus.length ? focus : null);
			if (!points.length) return;
			framed.current = true;
			map.fitBounds(points, { padding });
		};
		frame();
		// a resize can leave the route out of view: frame it again
		let size = `${map.canvas.clientWidth}x${map.canvas.clientHeight}`;
		const observer = new ResizeObserver(() => {
			const next = `${map.canvas.clientWidth}x${map.canvas.clientHeight}`;
			if (next !== size && framed.current) frame();
			size = next;
		});
		observer.observe(map.canvas);
		return () => observer.disconnect();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, sceneKey, focusKey, autoFrame, padding?.top, padding?.right, padding?.bottom, padding?.left]);

	const hasHover = Boolean(props.onHoverArc || props.onHoverPin);
	const hasClick = Boolean(props.onClickArc || props.onClickPin);

	return (
		<DitherMapView
			onReady={setMap}
			mapStyle={resolvedStyle}
			home={home}
			layers={layers}
			interactive={interactive}
			onHover={
				hasHover
					? (hit) => {
							latest.current.onHoverArc?.(hit?.layer === "arcs" ? hit.id : null);
							latest.current.onHoverPin?.(hit?.layer === "pins" ? hit.id : null);
						}
					: undefined
			}
			onClick={
				hasClick
					? (hit) => {
							if (hit?.layer === "arcs") latest.current.onClickArc?.(hit.id);
							if (hit?.layer === "pins") latest.current.onClickPin?.(hit.id);
						}
					: undefined
			}
			className={className}
			style={{ cursor: interactive ? "grab" : undefined, ...style }}
		>
			{children}
		</DitherMapView>
	);
});
