import { geoArea, geoBounds, geoContains } from "d3-geo";
import type { Feature, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import countries110 from "world-atlas/countries-110m.json";
import { wrap180, type LonLat } from "../../geo";

export type CountryShape = Feature<Polygon | MultiPolygon, { name?: string }>;

export type Country = {
	/** world-atlas's name: "United States of America", "Dominican Rep.", … */
	name: string;
	shape: CountryShape;
	/** [[west, south], [east, north]]; a country over the antimeridian has west > east */
	bounds: [[number, number], [number, number]];
	wraps: boolean;
};

/** `boundsOf` lets a finer set reuse the bounds already worked out for the coarse one (working them out is slow). */
const build = (topology: unknown, boundsOf?: (name: string) => Country["bounds"] | undefined): Country[] => {
	const t = topology as Topology<{ countries: GeometryCollection<{ name?: string }> }>;
	const shapes = feature(t, t.objects.countries).features as unknown as CountryShape[];

	return shapes
		.filter((shape) => shape.properties?.name)
		.map((shape) => {
			const name = shape.properties.name!;
			const known = boundsOf?.(name);
			// a little room, since the finer outline has bits (islands) the coarse one doesn't
			const bounds: Country["bounds"] = known
				? [[known[0][0] - 0.5, known[0][1] - 0.5], [known[1][0] + 0.5, known[1][1] + 0.5]]
				: (geoBounds(shape) as Country["bounds"]);
			return { name, shape, bounds, wraps: bounds[0][0] > bounds[1][0] };
		});
};

let coarse: Country[] | null = null;
let coarseByName: Map<string, Country> | null = null;
let fine: Country[] | null = null;
let fineTopology: unknown = null;
const fineByName = new Map<string, Country>();
let fineLoading: Promise<void> | null = null;

const coarseList = () => {
	if (!coarse) {
		coarse = build(countries110);
		coarseByName = new Map(coarse.map((c) => [c.name, c]));
	}
	return coarse;
};

/** Every country (1:110m outlines). */
export const countries = (): readonly Country[] => coarseList();

/** Loads the finer (1:50m) country outlines (a lazy chunk, ~0.75 MB) once, however often it's called. */
export const loadCountryDetail = (): Promise<void> =>
	(fineLoading ??= import("world-atlas/countries-50m.json").then((m) => {
		coarseList();
		fineTopology = (m as { default: unknown }).default ?? m;
		fine = build(fineTopology, (name) => coarseByName!.get(name)?.bounds);
		fineByName.clear();
		for (const country of fine) fineByName.set(country.name, country);
	}));

export const hasCountryDetail = () => fine !== null;

/** Outline arcs, each once: only those two countries share (land borders), or every arc (coastlines too). */
const meshOf = (topology: unknown, coast: boolean): MultiLineString => {
	const t = topology as Topology<{ countries: GeometryCollection }>;
	return coast ? mesh(t, t.objects.countries) : mesh(t, t.objects.countries, (a, b) => a !== b);
};

const meshes = new Map<string, MultiLineString>();

/** Every land border, and the coastlines with `coast`, from the finer outlines once they're loaded and asked for. */
export const countryBorders = (detailed = false, coast = false): MultiLineString => {
	const fine = detailed && fineTopology !== null;
	const key = `${fine}|${coast}`;
	let lines = meshes.get(key);
	if (!lines) meshes.set(key, (lines = meshOf(fine ? fineTopology : countries110, coast)));
	return lines;
};

export const countryShape = (name: string, detailed = false): CountryShape | undefined => {
	coarseList();
	return (detailed ? fineByName.get(name) : undefined)?.shape ?? coarseByName!.get(name)?.shape;
};

let last: Country | null = null;

/** The country at a longitude and latitude, if it's land: a bounding box test, then the exact one on what's left. */
export const countryAt = (lon: number, lat: number, detailed = false): Country | null => {
	const list = (detailed && fine) || coarseList();
	const wrapped = wrap180(lon);

	const hit = (country: Country) => {
		const [[w, s], [e, n]] = country.bounds;
		if (lat < s || lat > n) return false;
		if (country.wraps ? wrapped < w && wrapped > e : wrapped < w || wrapped > e) return false;
		return geoContains(country.shape, [wrapped, lat]);
	};

	if (last && list.includes(last) && hit(last)) return last;
	for (const country of list) if (hit(country)) return (last = country);
	return null;
};

/**
 * The points that frame a country for `map.fitBounds`: the corners of its biggest piece (so the US isn't framed with
 * Alaska and the Aleutians, or France with Guiana), plus any `extra` places that should be in view too (its airports).
 */
export const countryFocus = (name: string, extra: LonLat[] = []): LonLat[] | null => {
	coarseList();
	const country = coarseByName!.get(name);
	if (!country) return null;

	const geometry = country.shape.geometry;
	const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
	let biggest = polygons[0];
	let area = -1;
	for (const coordinates of polygons) {
		const a = geoArea({ type: "Polygon", coordinates });
		if (a > area) {
			area = a;
			biggest = coordinates;
		}
	}

	const [[w, s], [e0, n]] = geoBounds({ type: "Polygon", coordinates: biggest });
	const e = e0 < w ? e0 + 360 : e0;
	return [[w, s], [e, n], ...extra];
};
