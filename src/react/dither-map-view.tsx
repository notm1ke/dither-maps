import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from "react";
import { useLatest } from "./use-latest";
import { DitherMap, type DitherMapOptions, type Hit, type MapLayer } from "../engine";
import type { Camera, LonLat } from "../geo";
import { attachInteraction, type InteractionOptions } from "../interaction";
import type { DitherStyle, PresetName } from "../style";

export type DitherMapViewProps = {
	/** a preset name, or overrides on the quiet preset. Changes are applied live. */
	mapStyle?: PresetName | Partial<DitherStyle>;
	home?: DitherMapOptions["home"];
	background?: string | null;
	renderer?: DitherMapOptions["renderer"];
	minZoom?: number;
	maxZoom?: number;
	reducedMotion?: DitherMapOptions["reducedMotion"];
	/** drawn in order over the land. Keep the array stable (`useMemo`): a new array swaps the layers. */
	layers?: MapLayer[];
	/** fly here whenever it changes */
	camera?: Partial<Camera> | null;
	/** drag to pan and wheel to zoom (`true`), or finer control */
	interactive?: boolean | Omit<InteractionOptions, "onHover" | "onClick">;
	onHover?: (hit: Hit | null, at: LonLat | null) => void;
	onClick?: (hit: Hit | null, at: LonLat | null) => void;
	/** the map exists (and on every new one) */
	onReady?: (map: DitherMap) => void;
	className?: string;
	style?: CSSProperties;
	children?: React.ReactNode;
};

/** A `DitherMap` that fills its box. The ref is the `DitherMap`, for flying the camera and the like. */
export const DitherMapView = forwardRef<DitherMap | null, DitherMapViewProps>(function DitherMapView(props, ref) {
	const { mapStyle, home, background = null, renderer, minZoom, maxZoom, reducedMotion, layers, camera, interactive, className, style, children } = props;
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [map, setMap] = useState<DitherMap | null>(null);
	useImperativeHandle(ref, () => map!, [map]);

	// the latest callbacks, so listeners bound once never go stale
	const latest = useLatest(props);

	useEffect(() => {
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) return;
		const { mapStyle, home, background, layers } = latest.current;
		const created = new DitherMap(canvas, { style: mapStyle, home, background, renderer, minZoom, maxZoom, reducedMotion, layers, container });
		setMap(created);
		latest.current.onReady?.(created);
		return () => {
			created.destroy();
			setMap(null);
		};
	}, [latest, renderer, minZoom, maxZoom, reducedMotion]);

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

	useEffect(() => {
		if (map && layers) map.setLayers(layers);
	}, [map, layers]);

	const cameraKey = JSON.stringify(camera ?? null);
	useEffect(() => {
		if (map && camera) map.flyTo(camera);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, cameraKey]);

	const interactionKey = JSON.stringify(interactive ?? false);
	useEffect(() => {
		const hasHandlers = Boolean(latest.current.onHover || latest.current.onClick);
		if (!map || (!interactive && !hasHandlers)) return;
		const opts = typeof interactive === "object" ? interactive : interactive ? {} : { pan: false, zoom: false };
		return attachInteraction(map, {
			...opts,
			onHover: (hit, at) => latest.current.onHover?.(hit, at),
			onClick: (hit, at) => latest.current.onClick?.(hit, at),
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, interactionKey, Boolean(props.onHover || props.onClick)]);

	return (
		<div ref={containerRef} className={className} style={{ position: "relative", overflow: "hidden", ...style }}>
			<canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
			{children}
		</div>
	);
});
