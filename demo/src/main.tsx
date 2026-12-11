import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Arc, Pin } from "dither-maps";
import { countryFocus } from "dither-maps/features";
import { Arcs, Beacons, Countries, DitherMap, FitBounds, Flights, Layer, Pins, Scrim, heroHome, useMap, type DitherMapInstance } from "dither-maps/react";
import { renderStaticSvg } from "dither-maps/static";
import { RangeRingsLayer, type RangeRing } from "../../test/fixtures/range-rings-layer";
import { AIRPORTS, ROUTES } from "./data";

declare global {
	interface Window {
		maps: Record<string, DitherMapInstance>;
	}
}
window.maps = {};
const keep = (name: string) => (map: DitherMapInstance | null) => {
	if (map) window.maps[name] = map;
};

const ll = (iata: string) => AIRPORTS[iata] as [number, number];

// a layer written outside the library, as a component: the add-ons skill's example
const RangeRings = ({ rings, color }: { rings: RangeRing[]; color?: string }) => {
	const [layer] = useState(() => new RangeRingsLayer(rings, { id: "range-rings", color }));
	useEffect(() => layer.set(rings), [layer, rings]);
	return <Layer layer={layer} />;
};

const TRIPS: Record<string, string[]> = {
	"SFO → LHR": ["SFO", "LHR"],
	"JFK → SIN via IST": ["JFK", "IST", "SIN"],
	"NRT → GRU via LAX": ["NRT", "LAX", "GRU"],
};

// the README's route recipe (skyfares)
const Route = () => {
	const [trip, setTrip] = useState("JFK → SIN via IST");
	const [hovered, setHovered] = useState<string | null>(null);
	const stops = TRIPS[trip];

	const arcs: Arc[] = stops.slice(1).map((to, i) => ({ id: `${stops[i]}-${to}`, from: ll(stops[i]), to: ll(to), weight: 0.6 }));
	const touching = new Set(hovered?.split("-"));
	const pins: Pin[] = stops.map((id, i) => {
		const end = i === 0 || i === stops.length - 1;
		const lit = touching.has(id);
		return {
			id,
			label: id,
			lon: ll(id)[0],
			lat: ll(id)[1],
			shape: i === stops.length - 1 ? "outline" : "square",
			size: end ? 5 : 4,
			// a stop dims unless one of its arcs is hovered; ends win label collisions
			alpha: end ? 1 : hovered ? (lit ? 1 : 0.3) : 0.8,
			priority: end ? 0 : 1000,
		};
	});

	return (
		<>
			<div className="card" data-testid="route">
				<div className="tag">Arcs + Pins + FitBounds · quiet · {hovered ?? "hover an arc"}</div>
				<DitherMap ref={keep("route")} mapStyle={{ landColor: "#86a8ec" }} interactive style={{ height: "100%" }}>
					<Arcs arcs={arcs} color="#eef3ff" highlight={hovered ? [hovered] : null} onHover={setHovered} />
					<Pins pins={pins} ink="#eef3ff" halo="#0b0b0f" />
					<FitBounds arcs={arcs} />
				</DitherMap>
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

// a control inside the map reaches the engine with useMap()
const HomeButton = () => {
	const map = useMap();
	return (
		<button className="map-button" onClick={() => map?.goHome()}>
			home
		</button>
	);
};

const ZRH = { lon: 8.55, lat: 47.46 };

const CountriesCard = ({ renderer }: { renderer: "gpu" | "cpu" }) => {
	const [name, setName] = useState<string | null>(null);
	const [rings, setRings] = useState(true);
	const ringList = useMemo(() => [{ id: "zrh-1500", center: [ZRH.lon, ZRH.lat] as [number, number], km: 1500 }], []);
	const id = `countries-${renderer}`;
	return (
		<div className="card" data-testid={id}>
			<div className="tag">
				{renderer.toUpperCase()} renderer · Countries · {name ?? "hover a country"}
			</div>
			<DitherMap
				ref={keep(id)}
				renderer={renderer}
				mapStyle={{ landColor: "#c9b8ff", landAlpha: 0.5, landDensity: 0.55, pixelSize: 2 }}
				home={{ zoom: 1.6, centerLon: 12, centerLat: 48 }}
				interactive
				onClick={(hit) => {
					if (hit?.layer !== "countries") window.maps[id].goHome();
				}}
				style={{ height: "100%" }}
			>
				<Countries
					highlight={name ? [name] : null}
					onHover={setName}
					onClick={(country) => window.maps[id].fitBounds(countryFocus(country) ?? [], { margin: 40 })}
				/>
				{/* mounted later, it still draws between the countries and the beacon */}
				{rings && <RangeRings rings={ringList} color="#f3eeff" />}
				<Beacons beacons={[{ id: "zrh", ...ZRH, label: "you are here" }]} />
				<HomeButton />
			</DitherMap>
			<button className="toggle" data-testid={`${id}-rings`} onClick={() => setRings((on) => !on)}>
				rings
			</button>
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
		{/* the README's hero recipe (m1ke.co) */}
		<div className="hero" data-testid="hero">
			<DitherMap ref={keep("hero")} mapStyle="hero" background="#000000" home={heroHome} style={{ position: "absolute", inset: 0 }}>
				<Flights airports={AIRPORTS} routes={ROUTES} />
				<Scrim target="[data-map-scrim]" />
			</DitherMap>
			<h1 data-map-scrim>
				dither-maps
				<p>Flights + Scrim · hero preset · scrim behind this text</p>
			</h1>
		</div>
		<section>
			<h2>Route map</h2>
			<Route />
		</section>
		<section>
			<h2>GPU and CPU renderers, same pixels</h2>
			<div className="grid">
				<CountriesCard renderer="gpu" />
				<CountriesCard renderer="cpu" />
			</div>
		</section>
		<section>
			<h2>Recipes from the customize skill</h2>
			<div className="grid">
				<div className="card" data-testid="light" style={{ background: "#f6f5f1" }}>
					<div className="tag" style={{ color: "#6b6860" }}>
						light page
					</div>
					<DitherMap ref={keep("light")} mapStyle={{ landColor: "#4a5d86", landAlpha: 0.38, landDensity: 0.5, pixelSize: 2 }} style={{ height: "100%" }}>
						<Arcs arcs={[{ id: "SFO-NRT", from: ll("SFO"), to: ll("NRT") }]} color="#1d2333" />
						<Pins
							pins={[
								{ id: "SFO", label: "SFO", lon: -122.38, lat: 37.62 },
								{ id: "NRT", label: "NRT", lon: 140.39, lat: 35.77, shape: "outline" },
							]}
							ink="#1d2333"
							halo="#f6f5f1"
						/>
						<FitBounds arcs={[{ from: ll("SFO"), to: ll("NRT") }]} />
					</DitherMap>
				</div>
				<div className="card" data-testid="retro" style={{ background: "#10140f" }}>
					<div className="tag">chunky retro</div>
					<DitherMap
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

// StrictMode mounts everything twice in development: the maps and layers must come out the same
createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
