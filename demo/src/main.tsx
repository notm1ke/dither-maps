import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Arc, DitherMap } from "dither-maps";
import { BeaconsLayer, CountriesLayer, countryFocus } from "dither-maps/features";
import { DitherMapView, FlightsMap, RouteMap, type RoutePin } from "dither-maps/react";
import { renderStaticSvg } from "dither-maps/static";
import { RangeRingsLayer } from "../../test/fixtures/range-rings-layer";
import { AIRPORTS, ROUTES } from "./data";

declare global {
	interface Window {
		maps: Record<string, DitherMap>;
	}
}
window.maps = {};
const keep = (name: string) => (map: DitherMap | null) => {
	if (map) window.maps[name] = map;
};

const ll = (iata: string) => AIRPORTS[iata] as [number, number];

const TRIPS: Record<string, string[]> = {
	"SFO → LHR": ["SFO", "LHR"],
	"JFK → SIN via IST": ["JFK", "IST", "SIN"],
	"NRT → GRU via LAX": ["NRT", "LAX", "GRU"],
};

const Route = () => {
	const [trip, setTrip] = useState("JFK → SIN via IST");
	const [hovered, setHovered] = useState<string | null>(null);
	const stops = TRIPS[trip];
	const { pins, arcs } = useMemo(() => {
		const arcs: Arc[] = stops.slice(1).map((to, i) => ({ id: `${stops[i]}-${to}`, from: ll(stops[i]), to: ll(to), weight: 0.6 }));
		const pins: RoutePin[] = stops.map((id, i) => ({
			id,
			label: id,
			lon: ll(id)[0],
			lat: ll(id)[1],
			role: i === 0 ? "origin" : i === stops.length - 1 ? "destination" : "stop",
			arcs: arcs.filter((a) => a.id.includes(id)).map((a) => a.id),
		}));
		return { pins, arcs };
	}, [stops]);

	return (
		<>
			<div className="card" data-testid="route">
				<div className="tag">RouteMap · quiet · {hovered ?? "hover an arc"}</div>
				<RouteMap
					ref={keep("route")}
					pins={pins}
					arcs={arcs}
					highlight={hovered ? [hovered] : null}
					colors={{ land: "#86a8ec", ink: "#eef3ff", halo: "#0b0b0f" }}
					interactive
					onHoverArc={setHovered}
					style={{ height: "100%" }}
				/>
			</div>
			<div style={{ display: "flex", gap: 8, marginTop: 8 }}>
				{Object.keys(TRIPS).map((t) => (
					<button key={t} onClick={() => setTrip(t)} style={{ opacity: t === trip ? 1 : 0.6 }}>
						{t}
					</button>
				))}
			</div>
		</>
	);
};

const Countries = ({ renderer }: { renderer: "gpu" | "cpu" }) => {
	const [layer] = useState(() => new CountriesLayer());
	const [beacons] = useState(() => new BeaconsLayer([{ id: "zrh", lon: 8.55, lat: 47.46, label: "you are here" }]));
	// a layer written outside the library: the add-ons skill's worked example
	const [rings] = useState(() => new RangeRingsLayer([{ id: "zrh-1500", center: [8.55, 47.46], km: 1500 }], { color: "#f3eeff" }));
	const [name, setName] = useState<string | null>(null);
	const layers = useMemo(() => [layer, rings, beacons], [layer, rings, beacons]);
	return (
		<div className="card" data-testid={`countries-${renderer}`}>
			<div className="tag">
				{renderer.toUpperCase()} renderer · CountriesLayer · {name ?? "hover a country"}
			</div>
			<DitherMapView
				ref={keep(`countries-${renderer}`)}
				renderer={renderer}
				mapStyle={{ landColor: "#c9b8ff", landAlpha: 0.5, landDensity: 0.55, pixelSize: 2 }}
				home={{ zoom: 1.6, centerLon: 12, centerLat: 48 }}
				layers={layers}
				interactive
				onHover={(hit) => {
					const country = hit?.layer === "countries" ? hit.id : null;
					setName(country);
					layer.set(country ? [country] : null);
				}}
				onClick={(hit) => {
					const map = window.maps[`countries-${renderer}`];
					if (hit?.layer === "countries") map.fitBounds(countryFocus(hit.id) ?? [], { margin: 40 });
					else map.goHome();
				}}
				style={{ height: "100%" }}
			/>
		</div>
	);
};

const svg = renderStaticSvg({
	width: 1200,
	height: 630,
	background: "#000",
	arcs: ROUTES.map((r) => ({ from: ll(r.from), to: ll(r.to) })),
	planes: [
		{ from: ll("SFO"), to: ll("BOS"), along: 0.5 },
		{ from: ll("JFK"), to: ll("WAW"), along: 0.5 },
		{ from: ll("NRT"), to: ll("SFO"), along: 0.6 },
	],
	pins: Object.values(AIRPORTS).map((a) => ({ lon: (a as number[])[0], lat: (a as number[])[1], size: 4 })),
});

const App = () => (
	<>
		<div className="hero" data-testid="hero">
			<FlightsMap ref={keep("hero")} airports={AIRPORTS} routes={ROUTES} style={{ position: "absolute", inset: 0 }} />
			<h1 data-map-scrim>
				dither-maps
				<p>FlightsMap · hero preset · scrim behind this text</p>
			</h1>
		</div>
		<section>
			<h2>Route map</h2>
			<Route />
		</section>
		<section>
			<h2>GPU and CPU renderers, same pixels</h2>
			<div className="grid">
				<Countries renderer="gpu" />
				<Countries renderer="cpu" />
			</div>
		</section>
		<section>
			<h2>Recipes from the customize skill</h2>
			<div className="grid">
				<div className="card" data-testid="light" style={{ background: "#f6f5f1" }}>
					<div className="tag" style={{ color: "#6b6860" }}>light page</div>
					<RouteMap
						ref={keep("light")}
						pins={[
							{ id: "SFO", label: "SFO", lon: -122.38, lat: 37.62, role: "origin" },
							{ id: "NRT", label: "NRT", lon: 140.39, lat: 35.77, role: "destination" },
						]}
						arcs={[{ id: "SFO-NRT", from: ll("SFO"), to: ll("NRT") }]}
						colors={{ land: "#4a5d86", ink: "#1d2333", halo: "#f6f5f1" }}
						mapStyle={{ landAlpha: 0.38, landDensity: 0.5, pixelSize: 2 }}
						style={{ height: "100%" }}
					/>
				</div>
				<div className="card" data-testid="retro" style={{ background: "#10140f" }}>
					<div className="tag">chunky retro</div>
					<DitherMapView
						ref={keep("retro")}
						mapStyle={{ landColor: "#7dff9b", landAlpha: 0.7, landDensity: 0.6, oceanDensity: 0, pixelSize: 4, bayer: 4, blur: 1, noiseAmount: 0.35, noiseSpeed: 0.2 }}
						home={{ zoom: 1.2, centerLon: -40, centerLat: 30 }}
						style={{ height: "100%" }}
					/>
				</div>
			</div>
		</section>
		<section>
			<h2>Static SVG (for OG images)</h2>
			<div className="static" data-testid="static" dangerouslySetInnerHTML={{ __html: svg }} />
		</section>
	</>
);

createRoot(document.getElementById("root")!).render(<App />);
