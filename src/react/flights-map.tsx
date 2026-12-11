import { forwardRef, useEffect, useImperativeHandle, useMemo, useState, type CSSProperties } from "react";
import type { DitherMap, MapLayer } from "../engine";
import type { Camera } from "../geo";
import { FlightsLayer, type Airports, type FlightsOptions, type Route } from "../features/flights";
import { ScrimLayer, type ScrimOptions } from "../features/scrim";
import type { DitherStyle, PresetName } from "../style";
import { DitherMapView } from "./dither-map-view";

export type FlightsMapProps = {
	airports: Airports;
	routes: Route[];
	/** plane, route and airport settings */
	flights?: Omit<FlightsOptions, "id">;
	/** the dither; the hero preset by default */
	mapStyle?: PresetName | Partial<DitherStyle>;
	background?: string | null;
	/** the resting view; by default the world, and North America on a portrait screen */
	home?: Camera | ((width: number, height: number) => Camera);
	/** a selector for the content to darken the map behind (`false` for none), and how */
	scrim?: string | false;
	scrimOptions?: Omit<ScrimOptions, "id">;
	/** more layers over the flights, under the scrim */
	layers?: MapLayer[];
	className?: string;
	style?: CSSProperties;
	children?: React.ReactNode;
};

/** m1ke.co's home view: the world, or North America on a phone. */
export const heroHome = (width: number, height: number): Camera =>
	width / height < 0.9 ? { zoom: 1.35, centerLon: -97, centerLat: 50 } : { zoom: 1, centerLon: 0, centerLat: 41 };

/** The world as a background that pixel planes fly across along your routes. Takes no pointer events. */
export const FlightsMap = forwardRef<DitherMap | null, FlightsMapProps>(function FlightsMap(props, ref) {
	const { airports, routes, flights, mapStyle = "hero", background = "#000000", home = heroHome, scrim = "[data-map-scrim]", scrimOptions, layers: extra, className, style, children } = props;
	const [flightsLayer] = useState(() => new FlightsLayer(airports, routes, flights));
	const [scrimLayer] = useState(() => new ScrimLayer({ color: background ?? "#000000", ...scrimOptions }));
	const [map, setMap] = useState<DitherMap | null>(null);
	useImperativeHandle(ref, () => map!, [map]);

	const layers = useMemo(() => [flightsLayer, ...(extra ?? []), scrimLayer], [flightsLayer, scrimLayer, extra]);

	const dataKey = JSON.stringify([airports, routes]);
	useEffect(() => {
		flightsLayer.set(airports, routes);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [flightsLayer, dataKey]);

	const optionsKey = JSON.stringify(flights ?? {});
	useEffect(() => {
		if (flights) flightsLayer.setOptions(flights);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [flightsLayer, optionsKey]);

	useEffect(() => {
		scrimLayer.setOptions({ color: background ?? "#000000", ...scrimOptions });
	}, [scrimLayer, background, scrimOptions]);

	useEffect(() => {
		if (!map || !scrim) return;
		return scrimLayer.track(scrim);
	}, [map, scrimLayer, scrim]);

	return (
		<DitherMapView
			onReady={setMap}
			mapStyle={mapStyle}
			background={background}
			home={home}
			layers={layers}
			className={className}
			style={{ pointerEvents: "none", ...style }}
		>
			{children}
		</DitherMapView>
	);
});
